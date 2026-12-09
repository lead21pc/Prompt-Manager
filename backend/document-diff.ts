import { diffArrays, diffWordsWithSpace } from 'diff';
import type { DocumentDiff, DiffRow } from '../src/workspace-types';

// CRLF and LF are equivalent for physical diff; final newline remains significant.
export function documentDiff(oldText: string, newText: string, oldRevisionId?: string, newRevisionId?: string): DocumentDiff {
  const parts = diffArrays(oldText.replace(/\r\n/g, '\n').split('\n'), newText.replace(/\r\n/g, '\n').split('\n'));
  const rows: DiffRow[] = [];
  const facts: DocumentDiff['facts'] = [];
  let oldLine = 1, newLine = 1;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part.added && !part.removed) {
      part.value.forEach(text => rows.push({ type: 'unchanged', oldLine: oldLine++, newLine: newLine++, oldText: text, newText: text }));
      continue;
    }
    const removed = part.removed ? part.value : [];
    const added = part.added ? part.value : parts[i + 1]?.added ? parts[++i].value : [];
    const id = `change-${facts.length + 1}`;
    const type = removed.length && added.length ? 'modified' : removed.length ? 'removed' : 'added';
    facts.push({ id, type, oldRange: removed.length ? { start: oldLine, end: oldLine + removed.length - 1 } : undefined,
      newRange: added.length ? { start: newLine, end: newLine + added.length - 1 } : undefined });
    for (let j = 0; j < Math.max(removed.length, added.length); j++) {
      const before = removed[j], after = added[j];
      rows.push({ type: before !== undefined && after !== undefined ? 'modified' : before !== undefined ? 'removed' : 'added',
        oldLine: before !== undefined ? oldLine++ : undefined, newLine: after !== undefined ? newLine++ : undefined,
        oldText: before, newText: after, factId: id,
        words: before !== undefined && after !== undefined ? diffWordsWithSpace(before, after) : undefined });
    }
  }
  return { oldRevisionId, newRevisionId, rows, facts };
}
