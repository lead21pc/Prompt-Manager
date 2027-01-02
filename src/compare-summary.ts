import { createTwoFilesPatch } from 'diff';
import { DIFFERENCE_KINDS, similarity, tokens, unitKey } from './differences';
import type { Difference, DifferenceKind, Meaning, MeaningItem } from './differences';
import type { Pair } from './settings';

export type Counts = Record<DifferenceKind, number>;
export const count = (list: Difference[]): Counts =>
  Object.fromEntries(DIFFERENCE_KINDS.map(kind => [kind, list.filter(d => d.kind === kind).length])) as Counts;
/** The heading a difference sits under: in A for a lost sentence, in B for the rest. '' before the first heading. */
export const sectionOf = (d: Difference) => (d.kind === 'lost' ? d.oldSection : (d.newSection ?? d.oldSection)) || '';

export type SectionRow = { name: string; counts: Counts; total: number; other?: boolean };
/** Differences per section, most first. Past the first few, the rest share one row. */
export function bySection(list: Difference[], keep = 6): SectionRow[] {
  const groups = new Map<string, Difference[]>();
  for (const d of list) {
    const name = sectionOf(d);
    groups.set(name, [...(groups.get(name) || []), d]);
  }
  const rows = [...groups]
    .map(([name, items]) => ({ name, counts: count(items), total: items.length }))
    .sort((x, y) => y.total - x.total);
  if (rows.length <= keep) return rows;
  const rest = rows.slice(keep - 1).flatMap(row => list.filter(d => sectionOf(d) === row.name));
  return [...rows.slice(0, keep - 1), { name: '', counts: count(rest), total: rest.length, other: true }];
}

/** Words that make a rule absolute or narrow. Losing or changing one often changes what a rule guarantees. */
const STRONG =
  /(?<![\p{L}\p{N}])(never|always|must(?: not)?|do not|don't|only|every|any|all|none|required?|forbidden|không bao giờ|luôn(?: luôn)?|phải|không được|chỉ|mọi|tất cả|bắt buộc|cấm)(?![\p{L}\p{N}])/giu;
const strong = (text = '') => [...text.matchAll(STRONG)].map(m => m[1].toLowerCase());
const short = (text: string) => {
  const t = text.trim();
  return t.length > 28 ? `${t.slice(0, 27)}…` : t;
};

/** How strongly a rule binds, lowest first: it allows, it recommends, it requires. Only words of one of these levels count. */
const LEVELS: RegExp[] = [
  /(?<![\p{L}\p{N}])(may|can|could|might|optional(?:ly)?|có thể|được phép|tùy chọn)(?! not| ?n't)(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])(should(?: not)?|shouldn't|prefer(?:ably)?|recommended|nên|không nên|khuyến khích)(?![\p{L}\p{N}])/giu,
  /(?<![\p{L}\p{N}])(must(?: not)?|mustn't|shall(?: not)?|never|always|required?|forbidden|do not|don't|không bao giờ|luôn(?: luôn)?|phải|không được|bắt buộc|cấm|tuyệt đối)(?![\p{L}\p{N}])/giu,
];
/** Words that carve an exception out of a rule, and words that put a condition on it. */
const EXCEPTION =
  /(?<![\p{L}\p{N}])(unless|except(?: when| if)?|other than|trừ khi|trừ phi|ngoại trừ|trừ trường hợp)(?![\p{L}\p{N}])/giu;
const CONDITION = /(?<![\p{L}\p{N}])(only if|only when|if|when|whenever|nếu|khi)(?![\p{L}\p{N}])/giu;
const found = (pattern: RegExp, text: string) => [...text.matchAll(pattern)].map(m => m[1].toLowerCase());
/** The level of a rule and its strongest word, then its exceptions and conditions. */
function shape(text = '') {
  let level = 0,
    word = '';
  LEVELS.forEach((pattern, i) => {
    const hit = found(pattern, text)[0];
    if (hit) [level, word] = [i + 1, hit];
  });
  const exceptions = found(EXCEPTION, text),
    // "trừ khi" and "except when" hold a condition word of their own, so exceptions are taken out first.
    conditions = found(CONDITION, text.replace(EXCEPTION, ' '));
  return { level, word, exceptions, conditions };
}
/** What a rewording does to the reach of a rule, when the words show it. Both texts must state a level for a level change. */
export function reach(oldText = '', newText = ''): { reason: Pair; score: number } | null {
  const a = shape(oldText),
    b = shape(newText);
  const gained = (x: string[], y: string[]) => y.find(w => !x.includes(w)),
    addedException = gained(a.exceptions, b.exceptions),
    droppedException = gained(b.exceptions, a.exceptions);
  if (addedException)
    return {
      score: 3,
      reason: [`Đổi · thêm ngoại lệ “${addedException}”`, `Changed · adds the exception “${addedException}”`],
    };
  if (droppedException)
    return {
      score: 3,
      reason: [`Đổi · bỏ ngoại lệ “${droppedException}”`, `Changed · drops the exception “${droppedException}”`],
    };
  if (a.level && b.level && a.level > b.level)
    return {
      score: 3,
      reason: [`Đổi · hạ độ mạnh “${a.word}” thành “${b.word}”`, `Changed · weaker, “${a.word}” to “${b.word}”`],
    };
  const addedCondition = gained(a.conditions, b.conditions),
    droppedCondition = gained(b.conditions, a.conditions);
  if (addedCondition)
    return {
      score: 3,
      reason: [`Đổi · thêm điều kiện “${addedCondition}”`, `Changed · adds the condition “${addedCondition}”`],
    };
  if (droppedCondition)
    return {
      score: 3,
      reason: [`Đổi · bỏ điều kiện “${droppedCondition}”`, `Changed · drops the condition “${droppedCondition}”`],
    };
  if (a.level && b.level && a.level < b.level)
    return {
      score: 2,
      reason: [`Đổi · nâng độ mạnh “${a.word}” thành “${b.word}”`, `Changed · stronger, “${a.word}” to “${b.word}”`],
    };
  return null;
}

export type Review = { difference: Difference; reason: Pair };
/** What a person should read first: rules gone, reworded around a word such as "never", "only" or "must", or reworded to reach less or more far (an exception, a condition, a weaker or stronger word), then other lost and reworded rules. */
export function reviewFirst(list: Difference[], keep = 5): Review[] {
  const scored = list.flatMap((d, index) => {
    if (d.kind === 'lost') {
      const word = strong(d.oldText)[0];
      return [
        {
          d,
          index,
          score: word ? 3 : 2,
          reason: (word ? [`Mất · có “${word}”`, `Lost · says “${word}”`] : ['Mất', 'Lost']) as Pair,
        },
      ];
    }
    if (d.kind === 'changed') {
      // Parts that are not next to each other are joined with an ellipsis.
      const parts = (pick: (p: { added?: boolean; removed?: boolean }) => boolean) => {
        const runs: string[] = [];
        let run = '';
        for (const p of d.words || []) {
          if (pick(p)) run += p.value;
          else if (!(p.added || p.removed) && !/^\s*$/.test(p.value)) {
            if (run.trim()) runs.push(run.trim().replace(/\s+/g, ' '));
            run = '';
          } else if (!(p.added || p.removed)) run += p.value;
        }
        if (run.trim()) runs.push(run.trim().replace(/\s+/g, ' '));
        return runs;
      };
      const removed = parts(p => !!p.removed),
        added = parts(p => !!p.added),
        word = strong(removed.join(' '))[0] || strong(added.join(' '))[0];
      const touched = !!word,
        from = short(removed.join(' … ')),
        to = short(added.join(' … '));
      // Changed in many places, the sentence was rewritten: the word that matters says more than the pieces.
      const reason: Pair =
        removed.length + added.length > 3
          ? word
            ? [`Đổi · viết lại, quanh “${word}”`, `Changed · rewritten, around “${word}”`]
            : ['Đổi · viết lại cả câu', 'Changed · rewritten']
          : from && to
            ? [`Đổi · “${from}” thành “${to}”`, `Changed · “${from}” to “${to}”`]
            : from
              ? [`Đổi · bỏ “${from}”`, `Changed · drops “${from}”`]
              : [`Đổi · thêm “${to}”`, `Changed · adds “${to}”`];
      const shifted = reach(d.oldText, d.newText);
      return [shifted ? { d, index, ...shifted } : { d, index, score: touched ? 3 : 1, reason }];
    }
    if (d.kind === 'added') {
      // A new sentence with an exception may be an old rule that now reaches less far, so it is read before other new rules.
      const exception = shape(d.newText).exceptions[0],
        word = strong(d.newText)[0];
      if (exception)
        return [
          {
            d,
            index,
            score: 2,
            reason: [`Thêm · có ngoại lệ “${exception}”`, `Added · has the exception “${exception}”`] as Pair,
          },
        ];
      return word ? [{ d, index, score: 1, reason: [`Thêm · có “${word}”`, `Added · says “${word}”`] as Pair }] : [];
    }
    return [];
  });
  return scored
    .sort((x, y) => y.score - x.score || x.index - y.index)
    .slice(0, keep)
    .map(s => ({ difference: s.d, reason: s.reason }));
}

/** One sentence that says what matters most, in both languages. n formats a number. */
export function headline(list: Difference[], n: (value: number) => string): Pair {
  const c = count(list),
    top = (kind: DifferenceKind) => {
      const rows = bySection(
        list.filter(d => d.kind === kind),
        99,
      );
      return rows.length > 1 && rows[0].name ? rows[0].name : '';
    };
  const where = (kind: DifferenceKind): Pair => {
    const name = top(kind);
    return name ? [`, nhiều nhất ở phần ${name}`, `, most of them under ${name}`] : ['', ''];
  };
  const join = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]];
  if (!list.length) return ['Câu chữ hai bản giống nhau.', 'The wording of the two versions is the same.'];
  if (c.lost)
    return join(
      [
        `${n(c.lost)} câu của A không còn trong B`,
        `${n(c.lost)} ${c.lost === 1 ? 'sentence' : 'sentences'} of A ${c.lost === 1 ? 'is' : 'are'} not in B`,
      ],
      where('lost'),
    );
  if (c.changed)
    return join(
      [
        `${n(c.changed)} câu được viết lại`,
        `${n(c.changed)} ${c.changed === 1 ? 'sentence was' : 'sentences were'} reworded`,
      ],
      where('changed'),
    );
  if (c.added)
    return join(
      [`B có thêm ${n(c.added)} câu mới`, `B adds ${n(c.added)} new ${c.added === 1 ? 'sentence' : 'sentences'}`],
      where('added'),
    );
  return [
    `Chỉ có ${n(c.moved)} câu đổi chỗ; câu chữ vẫn vậy`,
    `Only ${n(c.moved)} ${c.moved === 1 ? 'sentence' : 'sentences'} moved; the wording is the same`,
  ];
}

export const MEANING_ORDER: Meaning[] = ['lost', 'weaker', 'different', 'unclear', 'same', 'stronger', 'new'];
/**
 * How many answers say each meaning, and of the lost sentences: how many the agent called kept (same or stronger) with a quote found in B,
 * and how many came with such a quote but another opinion. A quote that is in B proves the sentence exists, not that it keeps the old demand,
 * so a lost sentence the agent calls weaker, different or unclear is never counted as kept, whatever it quotes.
 */
export function opinions(list: Difference[], answers: Record<string, MeaningItem>) {
  const asked = list.filter(d => answers[d.id]),
    by = Object.fromEntries(
      MEANING_ORDER.map(m => [m, asked.filter(d => answers[d.id].meaning === m).length]),
    ) as Record<Meaning, number>;
  const quoted = asked.filter(d => d.kind === 'lost' && answers[d.id].quote && answers[d.id].quoteVerified);
  const kept = quoted.filter(d => ['same', 'stronger'].includes(answers[d.id].meaning)).length;
  return { asked: asked.length, by, kept, quotedOnly: quoted.length - kept };
}

/** A unified diff that git apply and patch read, of the two texts exactly as compared: a missing final newline is marked, never added. */
export const patchText = (a: string, b: string, nameA: string, nameB: string) =>
  createTwoFilesPatch(`a/${nameA}`, `b/${nameB}`, a, b, '', '', { context: 3 });

/** A lost sentence of A and an added sentence of B that may be one rule reworded: too few shared words to pair on their own. */
export type Rewording = { lost: Difference; added: Difference; by: 'agent' | 'words'; score: number };
/** Below this share of words two sentences are rarely the same rule. */
export const REWORDING_FLOOR = 0.25;
const flat = (text = '') =>
  text
    .toLowerCase()
    .replace(/[\s*_`"“”‘’']+/g, ' ')
    .trim();
export const rewordingKey = (r: Pick<Rewording, 'lost' | 'added'>) => `${r.lost.oldUnit}>${r.added.newUnit}`;
/** Each lost sentence with at most one added sentence and the other way round, best first. An agent that quoted the added sentence as keeping the rule comes before shared words. */
export function rewordings(
  list: Difference[],
  answerOf: (d: Difference) => MeaningItem | undefined = () => undefined,
  rejected: ReadonlySet<string> = new Set(),
): Rewording[] {
  const lost = list.filter(d => d.kind === 'lost').slice(0, 800),
    added = list.filter(d => d.kind === 'added').slice(0, 800),
    words = new Map(added.map(d => [d, tokens(d.newText || '')]));
  const found: Rewording[] = [];
  for (const l of lost) {
    const answer = answerOf(l),
      quote =
        answer?.quoteVerified && ['same', 'weaker', 'stronger'].includes(answer.meaning) ? flat(answer.quote) : '';
    const own = tokens(l.oldText || '');
    for (const d of added) {
      const text = flat(d.newText);
      if (quote && text && (text.includes(quote) || (text.length >= 20 && quote.includes(text))))
        found.push({ lost: l, added: d, by: 'agent', score: 1 + similarity(own, words.get(d)!) });
      else {
        const score = similarity(own, words.get(d)!);
        if (score >= REWORDING_FLOOR) found.push({ lost: l, added: d, by: 'words', score });
      }
    }
  }
  const usedLost = new Set<Difference>(),
    usedAdded = new Set<Difference>();
  return found
    .filter(r => !rejected.has(rewordingKey(r)))
    .sort((x, y) => y.score - x.score || x.lost.oldUnit! - y.lost.oldUnit!)
    .filter(r => !usedLost.has(r.lost) && !usedAdded.has(r.added) && !!(usedLost.add(r.lost), usedAdded.add(r.added)));
}
/** Answers kept by sentence rather than by number, so they survive a new pairing or a join. */
export const answerKey = unitKey;
