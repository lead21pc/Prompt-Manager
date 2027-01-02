import type { ComparisonSource, ComparisonProvenance, DocumentComparison, FileStats } from './workspace-types';
export interface FrozenSource extends ComparisonProvenance {
  snapshotRevisionId: string;
  revisionObservedAt: string;
}
export interface RecordedChange {
  id: string;
  workspaceId: string;
  observedAt: string;
  left: FrozenSource;
  right: FrozenSource;
}
export interface ChangeEvidence {
  change: RecordedChange;
  available: boolean;
  comparison?: DocumentComparison;
  stats?: { left: FileStats; right: FileStats };
  labels?: { left?: string; right?: string };
  error?: string;
}
/** Behavioural evidence for the exact recorded version, kept apart from what the text or the file shows. */
export interface RuntimeVerification {
  status: 'not-run' | 'user-reported' | 'controlled';
  note: string;
  runId?: string;
}
export interface HistoricalDateProposal {
  value: string;
  basis: string;
  uncertainty: string;
  source: 'llm' | 'user';
  status: 'proposed';
}
export interface ChangelogEntry {
  id: string;
  workspaceId: string;
  status: 'proposed' | 'accepted' | 'rejected';
  origin: 'manual' | 'llm';
  text: string;
  entryCreatedAt: string;
  acceptedAt: string | null;
  metadata: {
    proposedHistoricalDate?: HistoricalDateProposal;
    uncertainties?: string[];
    rationale?: string;
    runtime?: RuntimeVerification;
    generation?: {
      provider: string;
      requestedModel: string;
      actualModel?: string;
      generatedAt: string;
      originalText: string;
      sources: { changeId: string; leftHash: string; rightHash: string }[];
    };
  };
  evidence: ChangeEvidence[];
}
export interface RecordChangeRequest {
  workspaceId: string;
  left: ComparisonSource;
  right: ComparisonSource;
  leftHash: string;
  rightHash: string;
}
export interface ProposeChangelogRequest {
  workspaceId: string;
  changeIds: string[];
  provider: string;
  model: string;
  userRequest?: string;
}
