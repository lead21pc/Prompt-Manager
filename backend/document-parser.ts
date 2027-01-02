import { isMap, isSeq, LineCounter, parseDocument } from 'yaml';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { splitFrontmatter } from '../src/instruction-platforms';
import type { ParsedDocument, WorkspaceDocument } from '../src/workspace-types';

export function parseSource(source: string, type: WorkspaceDocument['type']): ParsedDocument {
  const lines = source.split(/\r?\n/);
  if (type === 'text') return { entries: [{ path: '', title: '', line: 1, endLine: lines.length }] };
  if (type === 'markdown') {
    const entries: ParsedDocument['entries'] = [];
    const stack: { level: number; index: number }[] = [];
    function text(node: any): string {
      return node.value ?? node.alt ?? node.children?.map(text).join('') ?? '';
    }
    function visit(node: any) {
      if (node.type === 'heading') {
        const level = node.depth,
          start = node.position.start.line;
        while (stack.length && stack.at(-1)!.level >= level) entries[stack.pop()!.index].endLine = start - 1;
        const title = text(node);
        entries.push({ path: title, title, line: start, endLine: lines.length, parent: stack.at(-1)?.index });
        stack.push({ level, index: entries.length - 1 });
      } else node.children?.forEach(visit);
    }
    // Blank the frontmatter, keeping line numbers: Markdown would read its closing --- as a heading underline.
    const { raw, body } = splitFrontmatter(source);
    visit(fromMarkdown(raw.replace(/[^\r\n]/g, '') + body));
    return { entries };
  }
  const counter = new LineCounter();
  const parsed = parseDocument(source, { lineCounter: counter, uniqueKeys: true });
  if (parsed.errors.length) return { entries: [], error: parsed.errors.map(e => e.message).join('\n') };
  const entries: ParsedDocument['entries'] = [];
  // Walk syntax nodes directly: aliases are never expanded into a second corpus.
  function visit(node: any, keyPath: string, parent?: number, keyStart?: number) {
    if (!node) return;
    const range = node.range || [0, 0];
    const title = isMap(node)
      ? keyPath
      : isSeq(node)
        ? keyPath
        : `${keyPath}: ${String(node.value ?? node.source ?? '')}`;
    const index = entries.length;
    entries.push({
      path: keyPath,
      title,
      line: counter.linePos(keyStart ?? range[0]).line,
      endLine: counter.linePos(range[1]).line,
      parent,
    });
    if (isMap(node))
      for (const pair of node.items)
        visit(
          pair.value,
          keyPath ? `${keyPath}.${String((pair.key as any)?.value)}` : String((pair.key as any)?.value),
          index,
          (pair.key as any)?.range?.[0],
        );
    if (isSeq(node)) node.items.forEach((item, i) => visit(item, `${keyPath}[${i}]`, index));
  }
  visit(parsed.contents, '');
  return { entries };
}
