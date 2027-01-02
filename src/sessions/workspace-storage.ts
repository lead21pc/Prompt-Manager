// What the workspace session keeps in the browser store: drafts, the files opened lately and the folders listed.
import { keep, stored } from '../storage';

export const normalized = (text: string) => text.replace(/\r\n/g, '\n');
export const draftKey = (id: string) => `document-draft-${id}`;
export type Draft = { content: string; expectedHash: string };
/** Files opened lately, newest first, and where the caret was in the newest: the app starts again from there. */
export const RECENT = 'pm-recent',
  CARET = 'pm-caret';
export const SIMPLE_DOCUMENT = 'pm-simple-document',
  CANVAS_DOCUMENT = 'pm-canvas-document';
export const lastDocuments = (key: string): Record<string, string> => {
  const value = stored<any>(key, {});
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
};
export const rememberDocument = (key: string, workspaceId: string, documentId: string) =>
  keep(key, { ...lastDocuments(key), [workspaceId]: documentId });
/** Folders listed in Compare, in the order they were opened. */
export const FOLDERS = 'pm-folders';
export const recent = () => {
  const list = stored<unknown>(RECENT, []);
  return Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
};
