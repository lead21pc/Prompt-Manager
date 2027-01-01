import type { VersionName } from './version-types';

export interface Installation {
  id: string;
  workspaceId: string;
  name: string;
  instructionPath: string;
  configPaths: string[];
  createdAt: string;
  version: VersionName & { contentHash: string };
}
export interface InstallationFile {
  path: string;
  status: 'observed' | 'missing' | 'unreadable' | 'blocked';
  hash: string | null;
  bytes: number | null;
}
/** A disk observation, never a claim that an agent loaded or followed these files. */
export interface InstallationTrace {
  id: string;
  workspaceId: string;
  checkedAt: string;
  installation: Installation;
  status: 'same' | 'changed' | 'missing' | 'unreadable' | 'blocked';
  instruction: InstallationFile;
  configs: InstallationFile[];
  matchingVersions: VersionName[];
}
export interface InstallationState {
  installations: Installation[];
  traces: InstallationTrace[];
}
