export interface ModelConfig { provider?: string; modelName: string; temperature?: number; maxOutputTokens?: number; topP?: number; effort?: string }
/** The prompt library of versions before 0.2, as stored in db.json. Read only by the export. */
export interface OldPrompt {
  id: string; name?: string; description?: string; tags?: string[]; activeVersionId?: string;
  versions: { id: string; version?: string; systemInstruction?: string; template?: string; createdAt?: string; changelog?: string; modelConfig?: Partial<ModelConfig> }[];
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
  /** The app version whose default models these are; older ones are moved to current models once. */
  models?: string;
}
