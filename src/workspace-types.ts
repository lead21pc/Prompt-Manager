import type { DocumentKind } from './document-kind';

export interface Workspace {
  id: string;
  rootPath: string;
  createdAt: string;
  lastOpenedAt: string;
}
export interface WorkspaceDocument {
  id: string;
  workspaceId: string;
  relativePath: string;
  type: 'text' | 'markdown' | 'yaml';
  currentHash: string;
  missing: number;
  /** null: the app could not tell. guessed: read from the name and text again on every scan. */
  kind: DocumentKind | null;
  kindBasis: 'guessed' | 'set';
  structure?: ParsedDocument;
}
/** Unsaved text, with the hash of the file it was written on. */
export interface Draft {
  documentId: string;
  content: string;
  expectedHash: string;
  updatedAt: string;
}
export interface RecoveryCopy {
  id: string;
  documentId: string;
  content: string;
  createdAt: string;
}
export interface Revision {
  id: string;
  documentId: string;
  contentHash: string;
  snapshotRef: string;
  observedAt: string;
}
export interface StructureEntry {
  path: string;
  title: string;
  line: number;
  endLine: number;
  parent?: number;
}
export interface ParsedDocument {
  entries: StructureEntry[];
  error?: string;
}
/** Measured from stored bytes. chars excludes a BOM and counts CRLF as two; pasteChars counts it as one. */
export interface FileStats {
  chars: number;
  pasteChars: number;
  bytes: number;
  lineBreaks: number;
  lineEnding: 'LF' | 'CRLF' | 'mixed';
  finalNewline: boolean;
  trailingWhitespaceLines: number;
  bom: boolean;
  sha256: string;
}
export interface OpenDocument {
  document: WorkspaceDocument;
  content: string;
  hash: string;
  bom: boolean;
  lineEnding: 'LF' | 'CRLF' | 'mixed';
  parsed: ParsedDocument;
  revisions: Revision[];
  stats: FileStats;
}
export interface SearchHit {
  document: WorkspaceDocument;
  line: number;
  preview: string;
}
export type ComparisonSource =
  | { kind: 'current'; documentId: string }
  | { kind: 'revision'; revisionId: string }
  /** Pasted text is not changelog evidence. M3 may explicitly freeze it in a saved canvas or trial manifest. */
  | { kind: 'text'; text: string };
export interface ComparisonProvenance {
  kind: 'current' | 'revision' | 'text';
  documentId: string;
  revisionId?: string;
  contentHash: string;
  relativePath: string;
  type: WorkspaceDocument['type'];
}
export interface DocumentComparison extends DocumentDiff {
  left: ComparisonProvenance;
  right: ComparisonProvenance;
}
export interface WordPart {
  value: string;
  added?: boolean;
  removed?: boolean;
}
export interface DiffRow {
  oldLine?: number;
  newLine?: number;
  oldText?: string;
  newText?: string;
  type: 'unchanged' | 'added' | 'removed' | 'modified';
  words?: WordPart[];
  factId?: string;
}
export interface DiffFact {
  id: string;
  type: 'added' | 'removed' | 'modified';
  oldRange?: { start: number; end: number };
  newRange?: { start: number; end: number };
}
export interface DocumentDiff {
  oldRevisionId?: string;
  newRevisionId?: string;
  rows: DiffRow[];
  facts: DiffFact[];
  oldStructure?: ParsedDocument;
  newStructure?: ParsedDocument;
}
