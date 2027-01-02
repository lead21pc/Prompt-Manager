/** Without a document, the side is the pasted text. */
export type ComparisonSide = { documentId: string; revisionId: string; text: string };
export type SideName = 'left' | 'right';
/** run goes up when picking a file completes the pair, which compares it at once. */
export type ComparisonSelection = { candidates: string[]; left: ComparisonSide; right: ComparisonSide; run: number };
export const SIDES = ['left', 'right'] as const,
  LABEL = { left: 'A', right: 'B' } as const;
const emptySide = (): ComparisonSide => ({ documentId: '', revisionId: '', text: '' });
export const emptyComparison = (): ComparisonSelection => ({
  candidates: [],
  left: emptySide(),
  right: emptySide(),
  run: 0,
});
export const complete = (c: ComparisonSelection): ComparisonSelection =>
  c.left.documentId && c.right.documentId ? { ...c, run: c.run + 1 } : c;
/** Puts a file on one side. A file that already stands on the other side changes places with this one. */
export function put(c: ComparisonSelection, side: SideName, documentId: string): ComparisonSelection {
  const other = side === 'left' ? 'right' : 'left',
    candidates = c.candidates.includes(documentId) ? c.candidates : [...c.candidates, documentId];
  if (c[side].documentId === documentId) return c;
  if (c[other].documentId === documentId) return complete({ ...c, left: c.right, right: c.left });
  return complete({ ...c, candidates, [side]: { ...c[side], documentId, revisionId: '' } });
}
export function tick(c: ComparisonSelection, id: string): ComparisonSelection {
  if (c.candidates.includes(id)) {
    const without = (side: ComparisonSide) => (side.documentId === id ? { ...emptySide(), text: side.text } : side);
    return {
      ...c,
      candidates: c.candidates.filter(candidate => candidate !== id),
      left: without(c.left),
      right: without(c.right),
    };
  }
  // A ticked file goes to the first side that has neither a file nor pasted text.
  const side = SIDES.find(s => !c[s].documentId && !c[s].text.trim());
  return side ? put(c, side, id) : { ...c, candidates: [...c.candidates, id] };
}
