import React, { useState, useEffect } from "react";
import { Sparkles, Terminal, Sliders, GitCompare, Code2, AlertTriangle, ShieldCheck, Plus, Tag, HelpCircle, Layers, GitBranch, Activity, Network, Cpu } from "lucide-react";
import { Prompt, PromptVersion, ExecutionRun, ModelConfig } from "./types";
import PromptExplorer from "./components/PromptExplorer";
import PromptEditor from "./components/PromptEditor";
import PromptPlayground from "./components/PromptPlayground";
import SemanticDiffViewer from "./components/SemanticDiffViewer";
import VersionManager from "./components/VersionManager";
import PromptBenchmark from "./components/PromptBenchmark";
import PromptArchitectureViewer from "./components/PromptArchitectureViewer";
import PromptGitIntegration from "./components/PromptGitIntegration";
import PromptAIIntegration from "./components/PromptAIIntegration";
import PromptPlugins from "./components/PromptPlugins";
import DocumentWorkspace from "./components/DocumentWorkspace";

type ViewTab = "editor" | "playground" | "diff" | "versions" | "benchmark" | "architecture" | "git" | "ai" | "plugins";

export default function App() {
  const [mode, setMode] = useState<'workspace' | 'legacy'>('workspace');
  return <div className="h-screen flex flex-col bg-gray-100">
    <nav className="bg-gray-900 text-white px-4 py-2 flex gap-4 items-center">
      <strong>Prompt Manager</strong>
      <button aria-pressed={mode === 'workspace'} onClick={() => setMode('workspace')}>Workspace tài liệu</button>
      <button aria-pressed={mode === 'legacy'} onClick={() => setMode('legacy')}>Thư viện prompt cũ</button>
    </nav>
    <div className={mode === 'workspace' ? 'flex flex-col flex-1 min-h-0' : 'hidden'}><DocumentWorkspace /></div>
    {mode === 'legacy' && <div className="flex-1 min-h-0 overflow-auto"><LegacyApp /></div>}
  </div>;
}

function LegacyApp() {
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [runs, setRuns] = useState<ExecutionRun[]>([]);
  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ViewTab>("editor");
  const [hasApiKey, setHasApiKey] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  // Fetch prompts and health status on mount
  useEffect(() => {
    fetchHealthAndPrompts();
  }, []);

  const fetchHealthAndPrompts = async () => {
    setLoading(true);
    try {
      // 1. Fetch API health
      const healthRes = await fetch("/api/health");
      const healthData = await healthRes.json();
      if (!healthRes.ok) throw new Error(healthData.error || "Cannot read application state");
      setHasApiKey(healthData.hasApiKey);

      // 2. Fetch Prompts library
      const promptsRes = await fetch("/api/prompts");
      const promptsData = await promptsRes.json();
      if (!promptsRes.ok) throw new Error(promptsData.error || "Cannot read prompt library");
      setLoadError("");
      setPrompts(promptsData.prompts || []);
      setRuns(promptsData.runs || []);

      if (promptsData.prompts?.length > 0) {
        setSelectedPromptId(promptsData.prompts[0].id);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Cannot load application state");
    } finally {
      setLoading(false);
    }
  };

  const handleSelectPrompt = (id: string) => {
    setSelectedPromptId(id);
  };

  const handleCreatePrompt = async (name: string, description: string, tags: string[]) => {
    try {
      const res = await fetch("/api/prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description,
          tags,
          systemInstruction: "You are a professional assistant.",
          template: "Summarize this request:\n{{userInput}}",
          modelConfig: { modelName: "gemini-3.5-flash", temperature: 0.7 },
        }),
      });
      const newPrompt = await res.json();
      setPrompts((prev) => [newPrompt, ...prev]);
      setSelectedPromptId(newPrompt.id);
      setActiveTab("editor");
    } catch (err) {
      console.error("Failed to create prompt:", err);
    }
  };

  const handleDeletePrompt = async (id: string) => {
    try {
      const res = await fetch(`/api/prompts/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setPrompts((prev) => prev.filter((p) => p.id !== id));
        setRuns((prev) => prev.filter((r) => r.promptId !== id));
        if (selectedPromptId === id) {
          const remaining = prompts.filter((p) => p.id !== id);
          setSelectedPromptId(remaining.length > 0 ? remaining[0].id : null);
        }
      }
    } catch (err) {
      console.error("Failed to delete prompt:", err);
    }
  };

  const handleSaveNewVersion = async (
    versionName: string,
    systemInstruction: string,
    template: string,
    modelConfig: ModelConfig,
    changelog: string,
    setAsActive: boolean,
    branch?: string
  ) => {
    if (!selectedPromptId) throw new Error("No prompt selected");
    try {
      const res = await fetch(`/api/prompts/${selectedPromptId}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: versionName,
          branch: branch || "main",
          systemInstruction,
          template,
          modelConfig,
          changelog,
          setAsActive,
        }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || "Save failed");
      }
      if (res.ok) {
        const data = await res.json();
        // Update local state with updated prompt list
        setPrompts((prev) =>
          prev.map((p) => (p.id === selectedPromptId ? data.prompt : p))
        );
      }
    } catch (err) {
      throw err;
    }
  };

  const handleExecuteSandbox = async (versionId: string, variables: Record<string, string>) => {
    if (!selectedPromptId) throw new Error("No prompt selected");
    try {
      const res = await fetch(`/api/prompts/${selectedPromptId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId, variables }),
      });
      const execution: ExecutionRun = await res.json();
      if (!res.ok) throw new Error((execution as any).error || "Execution request failed");
      setRuns((prev) => [execution, ...prev]);
      return execution;
    } catch (err) {
      console.error("Execution failed:", err);
      throw err;
    }
  };

  const handleSelectActiveVersion = async (versionId: string) => {
    if (!selectedPromptId) return;
    try {
      const res = await fetch(`/api/prompts/${selectedPromptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activeVersionId: versionId }),
      });
      if (res.ok) {
        const updatedPrompt = await res.json();
        setPrompts((prev) =>
          prev.map((p) => (p.id === selectedPromptId ? updatedPrompt : p))
        );
      }
    } catch (err) {
      console.error("Failed to swap active target version:", err);
    }
  };

  // Find currently selected prompt and active version object
  const selectedPrompt = prompts.find((p) => p.id === selectedPromptId);
  const activeVersion = selectedPrompt
    ? selectedPrompt.versions.find((v) => v.id === selectedPrompt.activeVersionId) || selectedPrompt.versions[0]
    : null;

  return (
    <div className="flex flex-col h-screen bg-gray-100 text-gray-800" id="app-root-layout">
      {/* Top Professional Banner Header */}
      <header className="h-14 bg-gray-900 text-white px-6 flex items-center justify-between border-b border-gray-800 select-none shadow-md shrink-0" id="app-header">
        <div className="flex items-center gap-3">
          <div className="p-1.5 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg shadow-inner">
            <Layers className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-sm tracking-wide">PROMPT ENGINEER IDE</h1>
            <p className="text-[10px] text-gray-400 font-medium">Evolve Semantic Behavior & Model Alignment</p>
          </div>
        </div>

        {/* API connection indicator / settings suggestion */}
        <div className="flex items-center gap-4">
          {hasApiKey ? (
            <div className="flex items-center gap-1.5 bg-green-500/10 border border-green-500/20 px-3 py-1 rounded-full text-green-400 text-xs font-semibold" id="indicator-api-live">
              <ShieldCheck className="h-4 w-4" /> Đã cấu hình API key
            </div>
          ) : (
            <div className="flex items-center gap-1.5 bg-yellow-500/10 border border-yellow-500/20 px-3 py-1 rounded-full text-yellow-400 text-xs font-semibold" id="indicator-api-offline">
              <AlertTriangle className="h-4 w-4 animate-pulse" /> Chưa cấu hình API key
            </div>
          )}

          <a
            href="https://ai.studio"
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-gray-400 hover:text-white transition-colors flex items-center gap-1"
          >
            <HelpCircle className="h-3.5 w-3.5" /> Docs
          </a>
        </div>
      </header>

      {/* Main Workspace split */}
      {loadError && <div role="alert" className="p-3 bg-red-50 text-red-700">{loadError}</div>}
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center bg-white space-y-3" id="main-loader">
          <div className="h-8 w-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-mono text-indigo-600 uppercase tracking-widest font-bold">Mounting workspace core...</span>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden" id="workspace-grid">
          {/* Column 1: Prompts explorer list */}
          <PromptExplorer
            prompts={prompts}
            selectedPromptId={selectedPromptId}
            onSelectPrompt={handleSelectPrompt}
            onCreatePrompt={handleCreatePrompt}
            onDeletePrompt={handleDeletePrompt}
          />

          {/* Column 2: Editor / Playgrounds Workspace context */}
          {!selectedPrompt ? (
            <div className="flex-1 flex flex-col items-center justify-center bg-white p-12 text-center" id="empty-workspace-state">
              <Code2 className="h-12 w-12 text-gray-300 mb-3" />
              <h2 className="text-sm font-bold text-gray-700 uppercase tracking-wider">No Prompt Selected</h2>
              <p className="text-xs text-gray-400 max-w-sm mt-1 leading-relaxed">
                Click a prompt in the library list or tap "+ New" to formulate your first model architecture prompt layout.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col h-full overflow-hidden bg-white" id="active-workspace-context">
              {/* Workspace controller tab selection row */}
              <div className="h-12 border-b border-gray-200 px-6 flex items-center justify-between select-none bg-gray-50/50 shrink-0" id="tabs-navigation">
                <div className="flex items-center gap-6">
                  {/* Title / Description info */}
                  <div>
                    <h2 className="font-bold text-gray-900 text-sm leading-none flex items-center gap-2">
                      {selectedPrompt.name}
                      <span className="px-2 py-0.5 bg-gray-100 text-gray-500 rounded text-[10px] font-mono font-bold tracking-wider">
                        TARGET: {activeVersion?.version || "1.0.0"}
                      </span>
                    </h2>
                  </div>

                  {/* Tabs */}
                  <div className="flex gap-1.5" id="navigation-tabs-dock">
                    <button
                      onClick={() => setActiveTab("editor")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "editor"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-editor"
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      Evolve Directive
                    </button>

                    <button
                      onClick={() => setActiveTab("playground")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "playground"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-playground"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-purple-500" />
                      Sandbox Test bench
                    </button>

                    <button
                      onClick={() => setActiveTab("diff")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "diff"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-diff"
                    >
                      <GitCompare className="h-3.5 w-3.5" />
                      Semantic Difference Engine
                    </button>

                    <button
                      onClick={() => setActiveTab("versions")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "versions"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-versions"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      Version Control
                    </button>

                    <button
                      onClick={() => setActiveTab("benchmark")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "benchmark"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-benchmark"
                    >
                      <Activity className="h-3.5 w-3.5" />
                      Continuous Benchmarking
                    </button>

                    <button
                      onClick={() => setActiveTab("architecture")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "architecture"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-architecture"
                    >
                      <Network className="h-3.5 w-3.5" />
                      Prompt Architecture
                    </button>

                    <button
                      onClick={() => setActiveTab("git")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "git"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-git"
                    >
                      <GitBranch className="h-3.5 w-3.5" />
                      Git Integration
                    </button>

                    <button
                      onClick={() => setActiveTab("ai")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "ai"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-ai"
                    >
                      <Cpu className="h-3.5 w-3.5" />
                      AI Integration
                    </button>

                    <button
                      onClick={() => setActiveTab("plugins")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                        activeTab === "plugins"
                          ? "bg-white text-blue-600 shadow-sm border border-gray-200"
                          : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
                      }`}
                      id="tab-btn-plugins"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Plugin System
                    </button>
                  </div>
                </div>

                {/* Target Version swap list */}
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-gray-400 font-medium">Target Version:</span>
                  <select
                    value={selectedPrompt.activeVersionId}
                    onChange={(e) => handleSelectActiveVersion(e.target.value)}
                    className="px-2 py-1 bg-white border border-gray-200 rounded font-bold text-gray-700 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    id="select-target-active-version"
                  >
                    {selectedPrompt.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        Ver {v.version} ({v.createdAt.substring(0, 10)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Workspace context tab panels rendering */}
              <div className="flex-1 overflow-hidden" id="tab-panels-render">
                {activeTab === "editor" && activeVersion && (
                  <PromptEditor
                    prompt={selectedPrompt}
                    activeVersion={activeVersion}
                    onSaveNewVersion={handleSaveNewVersion}
                    onNavigateToPlayground={() => setActiveTab("playground")}
                  />
                )}

                {activeTab === "playground" && activeVersion && (
                  <PromptPlayground
                    prompt={selectedPrompt}
                    activeVersion={activeVersion}
                    runs={runs}
                    onExecute={handleExecuteSandbox}
                  />
                )}

                {activeTab === "diff" && (
                  <SemanticDiffViewer
                    prompt={selectedPrompt}
                    versions={selectedPrompt.versions}
                  />
                )}

                {activeTab === "versions" && (
                  <VersionManager
                    prompt={selectedPrompt}
                    onRefresh={fetchHealthAndPrompts}
                    onSelectActiveVersion={handleSelectActiveVersion}
                  />
                )}

                {activeTab === "benchmark" && activeVersion && (
                  <PromptBenchmark
                    prompt={selectedPrompt}
                    activeVersion={activeVersion}
                  />
                )}

                {activeTab === "architecture" && activeVersion && (
                  <PromptArchitectureViewer
                    prompt={selectedPrompt}
                    activeVersion={activeVersion}
                  />
                )}

                {activeTab === "git" && (
                  <PromptGitIntegration
                    prompts={prompts}
                    onRefreshPrompts={fetchHealthAndPrompts}
                  />
                )}

                {activeTab === "ai" && (
                  <PromptAIIntegration />
                )}

                {activeTab === "plugins" && (
                  <PromptPlugins />
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
