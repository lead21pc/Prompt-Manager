import type { ComparisonSource, ComparisonProvenance, DiffFact } from './workspace-types';
import type { Difference, MeaningItem } from './differences';

// Offsets are UTF-16 code units in LF-normalized decoded text; hashes identify original bytes.
export interface TextRange {
  start: number;
  end: number;
}
export interface TextSelection {
  documentId: string;
  source: ComparisonSource;
  contentHash: string;
  range: TextRange;
  selectedText: string;
}
export interface ContextSlice extends TextSelection {
  reason: string;
  truncated?: boolean;
}
/** meaning: diff names the two texts and factIds the differences (see differences.ts) to ask about. */
export type LlmOperation = 'explain' | 'audit' | 'improve' | 'predict' | 'parity' | 'meaning';
export type ParityStatus = 'kept' | 'weakened' | 'missing' | 'unclear';
/** One guarantee of selection A looked up in selection B. Wording parity only; behavior needs the same tests on both. */
export interface ParityItem {
  guarantee: string;
  sourceQuote: string;
  status: ParityStatus;
  targetQuote: string;
  difference: string;
  regressionTest: string;
  quoteVerified: boolean;
}
export interface OperationRequest {
  contractVersion: 'm2-v1';
  workspaceId: string;
  operation: LlmOperation;
  selections: TextSelection[];
  /** pairing: how alike two sentences must be, from 0.3 to 0.9, to count as one reworded sentence. joined: lost and added sentences a person joined, as [oldUnit, newUnit].
   * The same pairing and joined must be used to list the differences. */
  diff?: {
    left: ComparisonSource;
    right: ComparisonSource;
    leftHash: string;
    rightHash: string;
    factIds: string[];
    pairing?: number;
    joined?: [number, number][];
  };
  userRequest?: string;
  fullDocument?: boolean;
  provider: string;
  model: string;
  /** For an audit: the person's own checks, from a *.checks.md file. Data only. */
  checks?: { ask: string; look: string; must: string[]; never: string[] }[];
  /** Reasoning level; left out, the tool or provider decides. */
  effort?: string;
}
/** Text can establish these. It cannot establish that a model misbehaved, so no class claims an observed failure. */
export type AuditClass =
  | 'rule-conflict'
  | 'wording-regression'
  | 'regression-risk'
  | 'tradeoff'
  | 'compression'
  | 'ambiguity'
  | 'format-only'
  | 'unclassified';
export interface AuditFinding {
  finding: string;
  evidence: string;
  impact: string;
  uncertainty: string;
  classification: AuditClass;
  secondQuote: string;
  owner: string;
  smallestFix: string;
  regressionTest: string;
  /** Set by the application: every quote appears in the material that was sent. */
  quoteVerified: boolean;
}
export type OperationResult =
  | { operation: 'explain'; summary: string; details: string[]; uncertainties: string[] }
  | { operation: 'audit'; findings: AuditFinding[] }
  | { operation: 'parity'; guarantees: ParityItem[]; additions: string[] }
  | { operation: 'meaning'; items: MeaningItem[] }
  | { operation: 'improve'; replacement: string; rationale: string; preservedConstraints: string[] }
  | {
      operation: 'predict';
      observedChanges: string[];
      semanticEffects: string[];
      predictedEffects: string[];
      uncertainties: string[];
    };
export interface ResolvedOperation {
  selections: TextSelection[];
  context: ContextSlice[];
  /** Only for meaning. texts is absent when both whole texts are too long to send. */
  differences?: Difference[];
  texts?: { a: string; b: string };
  diff?: {
    left: ComparisonProvenance;
    right: ComparisonProvenance;
    facts: (DiffFact & { oldText: string; newText: string })[];
  };
}
export interface OperationResponse extends ResolvedOperation {
  operation: LlmOperation;
  result?: OperationResult;
  execution: {
    requestedProvider: string;
    requestedModel: string;
    actualProvider: string;
    actualModel?: string;
    success: boolean;
    error?: string;
    latencyMs: number;
    tokensUsed?: number;
    usage?: { input?: number; output?: number; reasoning?: number };
  };
}
