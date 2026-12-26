export interface ModelConfig {
  modelName: string;
  temperature: number;
  maxOutputTokens?: number;
  topP?: number;
  provider?: string; // 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'lmstudio' | 'ollama' | 'custom'
  stream?: boolean;
  enableFallback?: boolean;
  fallbackProvider?: string;
  fallbackModelName?: string;
}

export interface PromptVersion {
  id: string;
  promptId: string;
  version: string;
  branch?: string; // Optional branch name, e.g., 'main', 'experimental', 'v2-candidate'
  systemInstruction: string;
  template: string;
  variables: string[];
  createdAt: string;
  changelog: string;
  modelConfig: ModelConfig;
}

export interface Prompt {
  id: string;
  name: string;
  description: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  versions: PromptVersion[];
  activeVersionId: string;
}

export interface ExecutionRun {
  id: string;
  promptId: string;
  versionId: string;
  variables: Record<string, string>;
  response: string;
  latencyMs: number;
  tokensUsed?: number;
  createdAt: string;
  success: boolean;
  error?: string;
}

export interface DiffSegment {
  type: "added" | "removed" | "unchanged";
  text: string;
}

export interface ModuleDiff {
  name: string;
  status: "added" | "deleted" | "modified" | "unchanged";
  v1Content?: string;
  v2Content?: string;
  similarity?: number;
  wordCountChange?: number;
}

export interface MovedBlock {
  text: string;
  v1Index: number;
  v2Index: number;
  wordCount: number;
}

export interface TreeNodeDiff {
  id: string;
  label: string;
  type: "root" | "section" | "parameter" | "module" | "variable" | "config";
  status: "added" | "removed" | "deleted" | "modified" | "unchanged";
  v1Value?: string;
  v2Value?: string;
  children?: TreeNodeDiff[];
}

export interface ArchitectureMetric {
  metric: string;
  v1Value: string;
  v2Value: string;
  status: "retained" | "increased" | "decreased" | "changed";
}

export interface AISemanticComparison {
  behaviorChanges: string;
  architectureChanges: string;
  reasoningChanges: string;
  memoryChanges: string;
  outputChanges: string;
  breakingChanges: string;
  expectedImpact: string;
  confidenceScore: number; // 0-100 rating
}

export interface VersionRecommendation {
  type: "Major" | "Minor" | "Patch";
  reasons: string[];
  confidenceScore: number;
  affectedModules: string[];
}

export interface SemanticDiff {
  systemInstructionDiff: DiffSegment[];
  templateDiff: DiffSegment[];
  variableChanges: {
    name: string;
    status: "added" | "removed" | "retained";
  }[];
  configChanges: {
    parameter: string;
    v1Value: string;
    v2Value: string;
  }[];
  aiChangelog?: string;

  // Advanced Milestone 7 additions
  modules: ModuleDiff[];
  movedBlocks: MovedBlock[];
  treeDiff: TreeNodeDiff;
  architectureMetrics: ArchitectureMetric[];

  // Milestone 8 AI Semantic comparison addition
  semanticAnalysis?: AISemanticComparison;

  // Milestone 9 AI Changelog Markdown addition
  aiChangelogMarkdown?: string;

  // Milestone 10 AI Version Recommendation addition
  versionRecommendation?: VersionRecommendation;
}

export interface BenchmarkAssertion {
  id: string;
  type: "contains" | "not_contains" | "min_length" | "max_length" | "regex";
  value: string;
}

export interface BenchmarkTestCase {
  id: string;
  name: string;
  variables: Record<string, string>;
  assertions: BenchmarkAssertion[];
}

export interface BenchmarkSuite {
  id: string;
  promptId: string;
  name: string;
  description: string;
  testCases: BenchmarkTestCase[];
  createdAt: string;
}

export interface TestCaseResult {
  testCaseId: string;
  testCaseName: string;
  executionSuccess?: boolean;
  executionError?: string;
  assertionStatus?: "skipped" | "none" | "passed" | "failed";
  success: boolean;
  response: string;
  latencyMs: number;
  assertionResults: {
    assertionId: string;
    type: string;
    value: string;
    passed: boolean;
  }[];
}

export interface BenchmarkResult {
  id: string;
  suiteId: string;
  versionId: string;
  versionName: string;
  createdAt: string;
  passRate: number; // 0-100
  score: number; // 0-100 score (percentage of assertions passed)
  averageLatencyMs: number;
  results: TestCaseResult[];
}

export interface GitCommit {
  sha: string;
  author: string;
  email: string;
  date: string;
  message: string;
  linkedVersionId?: string;
  promptId?: string;
}

export interface GitBranch {
  name: string;
  isDefault: boolean;
  latestCommitSha: string;
}

export interface GitRepository {
  id: string;
  name: string;
  url: string;
  defaultBranch: string;
  importedAt: string;
}

export interface GitIntegrationState {
  repositories: GitRepository[];
  commits: GitCommit[];
  branches: GitBranch[];
  activeBranch: string;
  autoCommitEnabled: boolean;
}

export interface AIProviderConfig {
  id: string;
  name: string;
  enabled: boolean;
  apiKey?: string;
  hasApiKey?: boolean;
  /** Command-line tools only: the program was found on this computer. */
  installed?: boolean;
  baseUrl: string;
  defaultModel: string;
}

export interface AIIntegrationState {
  providers: Record<string, AIProviderConfig>;
}

export interface AeroPlugin {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  code: string;
  author: string;
  version: string;
  category: "transformer" | "evaluator" | "utility";
}
