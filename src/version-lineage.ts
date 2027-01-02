import type { VersionKind } from './version-types';

/** Reads "chatgpt v8.4.1-near.txt" as v8.4.1-near. Only a suggestion for the user to edit. */
export function suggestLabel(relativePath: string): string | undefined {
  const stem = relativePath
    .split(/[\\/]/)
    .at(-1)!
    .replace(/\.[^.]+$/, '');
  return /(?:^|[\s_.-])((?:v|rev)\s?\d+(?:\.\d+)*.*)$/i.exec(stem)?.[1].trim();
}
export const versionNumbers = (label: string) =>
  (/\d+(?:\.\d+)*/.exec(label)?.[0] || '').split('.').filter(Boolean).map(Number);
export const suggestKind = (label: string): VersionKind =>
  versionNumbers(label).slice(1).some(Boolean) ? 'patch' : 'major';
const plain = (label: string) => /^\D*\d+(?:\.\d+)*$/.test(label);
export function compareLabels(a: string, b: string) {
  const x = versionNumbers(a),
    y = versionNumbers(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++)
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return Number(plain(b)) - Number(plain(a)) || a.localeCompare(b);
}
/** Nearest strictly lower number; among equal numbers the unsuffixed label. */
export function suggestParent<T extends { label: string }>(label: string, pool: T[]): T | undefined {
  const own = versionNumbers(label).join('.'),
    base = `v${own}`;
  if (!own) return undefined;
  const lower = pool.filter(
    v => versionNumbers(v.label).length && compareLabels(`v${versionNumbers(v.label).join('.')}`, base) < 0,
  );
  const highest = lower
    .map(v => `v${versionNumbers(v.label).join('.')}`)
    .sort(compareLabels)
    .at(-1);
  return lower
    .filter(v => compareLabels(`v${versionNumbers(v.label).join('.')}`, highest!) === 0)
    .sort((a, b) => compareLabels(a.label, b.label))[0];
}

type Node = { id: string; label: string; target: string; parentId: string | null; relation: string };
/** Parents before children. A line keeps its depth; side branches are indented and come before the line continues. */
export function lineageOrder<T extends Node>(versions: T[]): { version: T; depth: number }[] {
  const ids = new Set(versions.map(v => v.id)),
    children = new Map<string | null, T[]>();
  for (const v of versions) {
    const key = v.parentId && ids.has(v.parentId) ? v.parentId : null;
    children.set(key, [...(children.get(key) || []), v]);
  }
  const height = new Map<string, number>(),
    preorder: T[] = [],
    pending = [...(children.get(null) || [])];
  while (pending.length) {
    const v = pending.pop()!;
    preorder.push(v);
    pending.push(...(children.get(v.id) || []));
  }
  for (const v of preorder.reverse())
    height.set(v.id, 1 + Math.max(0, ...(children.get(v.id) || []).map(c => height.get(c.id)!)));
  const result: { version: T; depth: number }[] = [];
  const stack = [...(children.get(null) || [])]
    .sort((a, b) => compareLabels(b.label, a.label))
    .map(version => ({ version, depth: 0 }));
  while (stack.length) {
    const item = stack.pop()!;
    result.push(item);
    const next = [...(children.get(item.version.id) || [])].sort((a, b) => compareLabels(a.label, b.label));
    const line = next
      .filter(c => c.relation === 'succeeds')
      .sort(
        (a, b) =>
          Number(b.target === item.version.target) - Number(a.target === item.version.target) ||
          height.get(b.id)! - height.get(a.id)!,
      )[0];
    if (line) stack.push({ version: line, depth: item.depth });
    for (const branch of next.filter(c => c !== line).reverse()) stack.push({ version: branch, depth: item.depth + 1 });
  }
  return result;
}
