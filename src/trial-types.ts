import type { ComparisonProvenance, ComparisonSource } from './workspace-types';
import type { ComparisonSelection } from './sessions/comparison-selection';
import type { GraphSnapshot } from './graph';

export const SURFACES = [
  'delta',
  'reader',
  'home',
  'diff',
  'audit',
  'log',
  'ver',
  'lib',
  'set',
  'plug',
  'config',
  'scenario',
  'trial',
] as const;
export type Surface = (typeof SURFACES)[number];
export type Placement = 'embedded' | 'floating' | 'docked';
export type CanvasItem = 'A' | 'B' | 'editor' | Surface | `file:${string}`;
export const isSurface = (id: string): id is Surface => (SURFACES as readonly string[]).includes(id);
export type TrialConfigInput = {
  name: string;
  kind: 'agents' | 'ci' | 'prompt';
  route: 'cli' | 'api' | 'browser-external' | 'browser-internal';
  provider: string;
  model: string;
  effort: string;
  target: string;
  sampleWorkspaceId: string;
};
export type TrialScenarioInput = { name: string; task: string; expected: string };
export type TrialRecord<T> = T & { id: string; workspaceId: string; revision: number; updatedAt: number };
export type TrialConfig = TrialRecord<TrialConfigInput>;
export type TrialScenario = TrialRecord<TrialScenarioInput>;
export type FrozenSource = { content: string; provenance: ComparisonProvenance; workspaceId: string | null };
export type TrialManifest = {
  id: string;
  workspaceId: string;
  name: string;
  createdAt: number;
  status: 'prepared';
  execution: null;
  config: TrialConfig;
  scenario: TrialScenario;
  left: FrozenSource;
  right: FrozenSource;
  inputPlacement: 'instruction-file' | 'api-instructions' | 'instruction-field' | 'user-message';
  evidenceKind: 'cli-test-drive' | 'api-response-comparison' | 'browser-external' | 'browser-internal';
};
export type CanvasSnapshot = {
  version: 1;
  nodes: { id: CanvasItem; position: { x: number; y: number }; width: number; height?: number; zIndex?: number }[];
  active: CanvasItem[];
  placement: Record<Surface, Placement>;
  reading: 'document' | 'left' | 'right';
  viewport: { x: number; y: number; zoom: number };
  comparison: ComparisonSelection;
  configId: string;
  scenarioId: string;
  manifestId: string;
};
export type SavedCanvas = { revision: number; snapshot: CanvasSnapshot | GraphSnapshot };
export type TrialStudio = {
  configs: TrialConfig[];
  scenarios: TrialScenario[];
  manifests: TrialManifest[];
  canvas: SavedCanvas | null;
};
export type PrepareTrial = {
  name: string;
  confirmed: boolean;
  configId: string;
  configRevision: number;
  scenarioId: string;
  scenarioRevision: number;
  left: ComparisonSource;
  right: ComparisonSource;
  leftHash: string;
  rightHash: string;
};
