import { diffArrays, diffWordsWithSpace } from 'diff';
import type { DocumentDiff, DiffRow } from '../src/workspace-types';

const tokens = (line: string) => line.toLowerCase().match(/[\p{L}\p{M}\p{N}_]+/gu) || [];
function similarity(a: string[], b: string[]) {
  if (!a.length || !b.length) return 0;
  const counts = new Map<string, number>();
  for (const word of a) counts.set(word, (counts.get(word) || 0) + 1);
  let shared = 0;
  for (const word of b) { const left = counts.get(word) || 0; if (left) { shared++; counts.set(word, left - 1); } }
  return 2 * shared / (a.length + b.length);
}
// Pair the lines of one changed block. Similar lines anchor the alignment, so an inserted line does not shift
// every later pair; lines between anchors keep the plain positional pairing.
function pairLines(removed: string[], added: string[]): [number | undefined, number | undefined][] {
  const n = removed.length, m = added.length, anchors: [number, number][] = [];
  if (n && m && n + m > 2 && n * m <= 40000) {
    const left = removed.map(tokens), right = added.map(tokens);
    const score = left.map(a => right.map(b => { const s = similarity(a, b); return s >= 0.5 ? s : 0; }));
    const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], score[i][j] ? score[i][j] + best[i + 1][j + 1] : 0);
    for (let i = 0, j = 0; i < n && j < m;) {
      if (score[i][j] && best[i][j] === score[i][j] + best[i + 1][j + 1]) anchors.push([i++, j++]);
      else if (best[i][j] === best[i + 1][j]) i++; else j++;
    }
  }
  const pairs: [number | undefined, number | undefined][] = [];
  let i = 0, j = 0;
  for (const [nextI, nextJ] of [...anchors, [n, m]]) {
    while (i < nextI || j < nextJ) pairs.push([i < nextI ? i++ : undefined, j < nextJ ? j++ : undefined]);
    if (i < n && j < m) pairs.push([i++, j++]);
  }
  return pairs;
}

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
    for (const [oldIndex, newIndex] of pairLines(removed, added)) {
      const before = oldIndex === undefined ? undefined : removed[oldIndex], after = newIndex === undefined ? undefined : added[newIndex];
      rows.push({ type: before !== undefined && after !== undefined ? 'modified' : before !== undefined ? 'removed' : 'added',
        oldLine: before !== undefined ? oldLine++ : undefined, newLine: after !== undefined ? newLine++ : undefined,
        oldText: before, newText: after, factId: id,
        words: before !== undefined && after !== undefined ? diffWordsWithSpace(before, after) : undefined });
    }
  }
  return { oldRevisionId, newRevisionId, rows, facts };
}
