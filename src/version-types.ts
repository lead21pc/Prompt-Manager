import type { FileStats } from './workspace-types';
import type { RuntimeVerification } from './changelog-types';

export type VersionKind = 'major' | 'patch';
/** active: the current version kept for its target. It says nothing about what is pasted on the platform. */
export type VersionStatus = 'experiment' | 'active' | 'archived' | 'rejected';
/** succeeds: next step of a line. distilled: rewritten for another budget from the parent's meaning. */
export type VersionRelation = 'succeeds' | 'distilled';
export interface InstructionVersion {
  id: string;
  workspaceId: string;
  documentId: string;
  revisionId: string;
  label: string;
  kind: VersionKind;
  target: string;
  status: VersionStatus;
  parentId: string | null;
  relation: VersionRelation;
  /** suggested: derived from version numbers, which do not prove lineage. */
  parentBasis: 'suggested' | 'confirmed';
  /** The version of another line this text took its core from; it can live in another folder. */
  coreId: string | null;
  note: string;
  createdAt: string;
  deployedAt: string | null;
  // Derived on read, never stored twice.
  relativePath: string;
  contentHash: string;
  file: 'same' | 'changed' | 'missing';
  stats?: FileStats;
  runtime: RuntimeVerification[];
}
/** What happened to the borrowed core since. Sentences are compared as text; whether a missing one matters is for a person to judge. */
export interface CoreReport {
  core: VersionName;
  /** The version its line uses now, when that is not the one borrowed from. */
  latest?: VersionName;
  total: number;
  kept: number;
  missing: string[];
  /** Sentences the newer core gained that this text does not have. */
  pending: string[];
}
export type VersionName = Pick<
  InstructionVersion,
  'id' | 'label' | 'target' | 'revisionId' | 'workspaceId' | 'relativePath'
>;
export interface RegisterVersionsRequest {
  workspaceId: string;
  target: string;
  status: VersionStatus;
  suggestParents: boolean;
  items: { documentId: string; expectedHash: string; label: string; kind: VersionKind }[];
}
