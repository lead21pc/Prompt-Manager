import { WorkspaceError, WorkspaceStore } from './workspace';
import type { OldPrompt } from '../src/types';

const FOLDER = 'prompt-cu';
const safe = (name: string | undefined, fallback: string) => (name || '').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().slice(0, 80).replace(/[. ]+$/, '') || fallback;

/** Writes the old library as ordinary files: one folder per prompt, one file per version, plus its history. Nothing is replaced and the old data stays where it is. */
export function exportOldPrompts(store: WorkspaceStore, workspaceId: string, prompts: OldPrompt[]) {
  let created = 0, skipped = 0;
  const taken = new Set<string>();
  const unique = (name: string) => { let next = name; for (let i = 2; taken.has(next.toLowerCase()); i++) next = `${name} (${i})`; taken.add(next.toLowerCase()); return next; };
  const write = (name: string, content: string, kind?: 'prompt') => {
    try { store.create(workspaceId, `${FOLDER}/${name}`, content, kind); created++; }
    catch (error) { if (error instanceof WorkspaceError && error.status === 409) skipped++; else throw error; }
  };
  for (const prompt of prompts) {
    // A prefix keeps names such as "con" legal on Windows.
    const folder = unique(safe(prompt.name && /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(prompt.name) ? `prompt ${prompt.name}` : prompt.name, prompt.id)), history: string[] = [];
    for (const v of prompt.versions) {
      const file = `${folder}/${unique(`${folder}/v${safe(v.version, v.id)}`).split('/').at(-1)}.md`;
      write(file, [v.systemInstruction?.trim() && `<system>\n${v.systemInstruction.trim()}\n</system>`, v.template?.trim()].filter(Boolean).join('\n\n') + '\n', 'prompt');
      history.push(`## ${v.version || v.id}${v.id === prompt.activeVersionId ? ' (đang dùng)' : ''}\n\n${[v.createdAt, v.changelog, v.modelConfig?.modelName && `Model: ${v.modelConfig.modelName}`].filter(Boolean).join('\n\n')}\n`);
    }
    write(`${folder}/README.md`, [`# ${prompt.name || prompt.id}`, prompt.description, prompt.tags?.length && `Tag: ${prompt.tags.join(', ')}`, ...history].filter(Boolean).join('\n\n'));
  }
  return { folder: FOLDER, created, skipped };
}
