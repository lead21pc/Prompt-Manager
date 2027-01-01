/** Offsets are UTF-16 units in LF text, as the editor holds it. A section ends where the next heading of any level starts. */
export interface Section {
  title: string;
  level: number;
  line: number;
  start: number;
  end: number;
}
export interface Part {
  titles: string[];
  line: number;
  start: number;
  end: number;
}
export interface SimilarRules {
  a: RuleLine;
  b: RuleLine;
  same: boolean;
}
export interface RuleLine {
  line: number;
  text: string;
  section: string;
}

/** Markdown headings and lines holding only an opening <tag>, both outside code fences. Text before the first one is a section without a title. */
export function splitSections(text: string): Section[] {
  const sections: Section[] = [{ title: '', level: 0, line: 1, start: 0, end: text.length }];
  let offset = 0,
    fence = '';
  text.split('\n').forEach((line, i) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && !fence) fence = mark;
    else if (mark && mark[0] === fence[0] && mark.length >= fence.length && !line.trim().slice(mark.length).trim())
      fence = '';
    else if (!fence) {
      const heading = /^ {0,3}(#{1,6})[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line),
        tag = /^<([\p{L}][\p{L}\p{N}_-]*)(?:\s[^<>]*)?>[ \t]*$/u.exec(line);
      if (heading || tag) {
        sections.at(-1)!.end = offset;
        sections.push({
          title: heading ? heading[2] : `<${tag![1]}>`,
          level: heading ? heading[1].length : 1,
          line: i + 1,
          start: offset,
          end: text.length,
        });
      }
    }
    offset += line.length + 1;
  });
  return sections.length > 1 && !text.slice(0, sections[0].end).trim() ? sections.slice(1) : sections;
}

/** Pieces small enough for one model call. Neighbouring short sections travel together; a section over the limit is cut at a blank line, else at a line end. */
export function splitParts(text: string, max = 12000): Part[] {
  const parts: Part[] = [];
  for (const section of splitSections(text)) {
    const last = parts.at(-1);
    if (last && section.end - last.start <= max) {
      last.end = section.end;
      if (section.title) last.titles.push(section.title);
      continue;
    }
    let from = section.start;
    while (from < section.end) {
      let to = section.end;
      if (to - from > max) {
        const piece = text.slice(from, from + max),
          blank = piece.lastIndexOf('\n\n'),
          line = piece.lastIndexOf('\n');
        to = from + (blank > max / 2 ? blank + 2 : line > 0 ? line + 1 : max);
      }
      if (text.slice(from, to).trim())
        parts.push({
          titles: section.title ? [section.title] : [],
          line: text.slice(0, from).split('\n').length,
          start: from,
          end: to,
        });
      from = to;
    }
  }
  return parts;
}

const plain = (line: string) =>
  line
    .replace(/^\s*(?:[-*+>]+|\d+[.)])\s+/, '')
    .replace(/[*_`]/g, '')
    .trim();
/** Lines that share most of their words. It compares wording only: rules can clash in different words, and similar lines can both be needed. */
export function similarRules(text: string, threshold = 0.7): SimilarRules[] {
  const sections = splitSections(text),
    rules: (RuleLine & { words: Set<string> })[] = [],
    counts = new Map<string, number>();
  let at = 0,
    fence = false;
  text.split('\n').forEach((line, i) => {
    while (sections[at + 1] && sections[at + 1].line <= i + 1) at++;
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return;
    }
    if (fence || /^\s*(#|\||<)/.test(line)) return;
    const words = new Set(
      plain(line)
        .toLocaleLowerCase()
        .match(/[\p{L}\p{N}]+/gu) || [],
    );
    if (words.size < 5) return;
    rules.push({ line: i + 1, text: plain(line), section: sections[at]?.title || '', words });
    for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  });
  // Two sets this similar must share one of their rarest words, so only those are indexed.
  const index = new Map<string, number[]>(),
    found: SimilarRules[] = [];
  rules.forEach((rule, i) => {
    const rare = [...rule.words]
      .sort((x, y) => counts.get(x)! - counts.get(y)! || (x < y ? -1 : 1))
      .slice(0, rule.words.size - Math.ceil(threshold * rule.words.size) + 1);
    for (const j of new Set(rare.flatMap(word => index.get(word) || []))) {
      const other = rules[j];
      let shared = 0;
      for (const word of rule.words) if (other.words.has(word)) shared++;
      if (shared / (rule.words.size + other.words.size - shared) < threshold) continue;
      const pick = ({ line, text, section }: RuleLine) => ({ line, text, section });
      found.push({
        a: pick(other),
        b: pick(rule),
        same: other.text.toLocaleLowerCase() === rule.text.toLocaleLowerCase(),
      });
    }
    for (const word of rare) {
      const list = index.get(word);
      if (list) list.push(i);
      else index.set(word, [i]);
    }
  });
  return found.sort((x, y) => Number(y.same) - Number(x.same) || x.a.line - y.a.line || x.b.line - y.b.line);
}
