import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Save,
  BadgeInfo,
  Sliders,
  Play,
  GitBranch,
  Undo2,
  Redo2,
  Search,
  Eye,
  Columns,
  Maximize2,
  Trash2,
  History,
  Languages,
  CheckCircle2,
  FileCode,
  X
} from "lucide-react";
import { Prompt, PromptVersion, ModelConfig } from "../types";

interface PromptEditorProps {
  prompt: Prompt;
  activeVersion: PromptVersion;
  onSaveNewVersion: (
    versionName: string,
    systemInstruction: string,
    template: string,
    modelConfig: ModelConfig,
    changelog: string,
    setAsActive: boolean,
    branch?: string
  ) => Promise<void>;
  onNavigateToPlayground: () => void;
}

interface HistoryState {
  systemInstruction: string;
  template: string;
}

export default function PromptEditor({
  prompt,
  activeVersion,
  onSaveNewVersion,
  onNavigateToPlayground,
}: PromptEditorProps) {
  // Main local state
  const [systemInstruction, setSystemInstruction] = useState("");
  const [template, setTemplate] = useState("");
  const [modelName, setModelName] = useState("gemini-3.5-flash");
  const [temperature, setTemperature] = useState(0.7);
  const [maxOutputTokens, setMaxOutputTokens] = useState<number | undefined>(undefined);
  const [provider, setProvider] = useState("gemini");
  const [stream, setStream] = useState(false);
  const [enableFallback, setEnableFallback] = useState(false);
  const [fallbackProvider, setFallbackProvider] = useState("openai");
  const [fallbackModelName, setFallbackModelName] = useState("gpt-4o-mini");

  // Sub-tabs for editor panels
  const [activeSubTab, setActiveSubTab] = useState<"system" | "template" | "combined">("system");
  // Split layout mode: "edit" (single), "split" (editor + markdown preview)
  const [layoutMode, setLayoutMode] = useState<"edit" | "split">("split");

  // Search/Replace bar states
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<number>(0);

  // Undo/Redo tracking
  const [historyStack, setHistoryStack] = useState<HistoryState[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const isUndoRedoAction = useRef(false);

  // Autosave status
  const [isDraftRestored, setIsDraftRestored] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<"synced" | "saving" | "unsaved">("synced");

  // New version submission details
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState("");
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [newVersionName, setNewVersionName] = useState("");
  const [branch, setBranch] = useState("main");
  const [changelog, setChangelog] = useState("");
  const [setAsActive, setSetAsActive] = useState(true);
  const [isAiSuggesting, setIsAiSuggesting] = useState(false);

  // Sync state with incoming activeVersion or restore saved local draft
  useEffect(() => {
    if (activeVersion) {
      const savedDraftStr = localStorage.getItem(`draft-prompt-${prompt.id}-${activeVersion.id}`);
      let initialSI = activeVersion.systemInstruction || "";
      let initialTemp = activeVersion.template || "";
      let initialModel = activeVersion.modelConfig?.modelName || "gemini-3.5-flash";
      let initialTempVar = activeVersion.modelConfig?.temperature ?? 0.7;
      let initialTokens = activeVersion.modelConfig?.maxOutputTokens;
      let initialProvider = activeVersion.modelConfig?.provider || "gemini";
      let initialStream = activeVersion.modelConfig?.stream ?? false;
      let initialEnableFallback = activeVersion.modelConfig?.enableFallback ?? false;
      let initialFallbackProvider = activeVersion.modelConfig?.fallbackProvider || "openai";
      let initialFallbackModelName = activeVersion.modelConfig?.fallbackModelName || "gpt-4o-mini";

      if (savedDraftStr) {
        try {
          const parsed = JSON.parse(savedDraftStr);
          initialSI = parsed.systemInstruction ?? initialSI;
          initialTemp = parsed.template ?? initialTemp;
          initialModel = parsed.modelName ?? initialModel;
          initialTempVar = parsed.temperature ?? initialTempVar;
          initialTokens = parsed.maxOutputTokens ?? initialTokens;
          initialProvider = parsed.provider ?? initialProvider;
          initialStream = parsed.stream ?? initialStream;
          initialEnableFallback = parsed.enableFallback ?? initialEnableFallback;
          initialFallbackProvider = parsed.fallbackProvider ?? initialFallbackProvider;
          initialFallbackModelName = parsed.fallbackModelName ?? initialFallbackModelName;
          setIsDraftRestored(true);
        } catch (e) {
          console.error("Failed to parse saved draft:", e);
        }
      } else {
        setIsDraftRestored(false);
      }

      setSystemInstruction(initialSI);
      setTemplate(initialTemp);
      setModelName(initialModel);
      setTemperature(initialTempVar);
      setMaxOutputTokens(initialTokens);
      setProvider(initialProvider);
      setStream(initialStream);
      setEnableFallback(initialEnableFallback);
      setFallbackProvider(initialFallbackProvider);
      setFallbackModelName(initialFallbackModelName);
      setBranch(activeVersion.branch || "main");

      // Reset local Undo/Redo stack for the new version scope
      setHistoryStack([{ systemInstruction: initialSI, template: initialTemp }]);
      setHistoryIndex(0);

      // Pre-fill version increment proposal
      const currentVerStr = activeVersion.version;
      const parts = currentVerStr.split(".").map(Number);
      if (parts.length === 3 && !parts.some(isNaN)) {
        setNewVersionName(`${parts[0]}.${parts[1] + 1}.0`);
      } else {
        setNewVersionName("1.1.0");
      }
      setChangelog("");
    }
  }, [prompt.id, activeVersion]);

  // Handle local state modifications & stack history updates
  const handleSystemInstructionChange = (val: string) => {
    setSystemInstruction(val);
    setAutosaveStatus("unsaved");
    if (!isUndoRedoAction.current) {
      const nextStack = historyStack.slice(0, historyIndex + 1);
      nextStack.push({ systemInstruction: val, template });
      if (nextStack.length > 50) nextStack.shift();
      setHistoryStack(nextStack);
      setHistoryIndex(nextStack.length - 1);
    }
    isUndoRedoAction.current = false;
  };

  const handleTemplateChange = (val: string) => {
    setTemplate(val);
    setAutosaveStatus("unsaved");
    if (!isUndoRedoAction.current) {
      const nextStack = historyStack.slice(0, historyIndex + 1);
      nextStack.push({ systemInstruction, template: val });
      if (nextStack.length > 50) nextStack.shift();
      setHistoryStack(nextStack);
      setHistoryIndex(nextStack.length - 1);
    }
    isUndoRedoAction.current = false;
  };

  // Undo / Redo mechanics
  const handleUndo = () => {
    if (historyIndex > 0) {
      isUndoRedoAction.current = true;
      const prevIndex = historyIndex - 1;
      setHistoryIndex(prevIndex);
      const state = historyStack[prevIndex];
      setSystemInstruction(state.systemInstruction);
      setTemplate(state.template);
      setAutosaveStatus("unsaved");
    }
  };

  const handleRedo = () => {
    if (historyIndex < historyStack.length - 1) {
      isUndoRedoAction.current = true;
      const nextIndex = historyIndex + 1;
      setHistoryIndex(nextIndex);
      const state = historyStack[nextIndex];
      setSystemInstruction(state.systemInstruction);
      setTemplate(state.template);
      setAutosaveStatus("unsaved");
    }
  };

  // Autosave execution block
  useEffect(() => {
    if (!activeVersion) return;
    setAutosaveStatus("saving");
    const timer = setTimeout(() => {
      const draftObj = {
        systemInstruction,
        template,
        modelName,
        temperature,
        maxOutputTokens,
        provider,
        stream,
        enableFallback,
        fallbackProvider,
        fallbackModelName,
      };
      localStorage.setItem(`draft-prompt-${prompt.id}-${activeVersion.id}`, JSON.stringify(draftObj));
      setAutosaveStatus("synced");
    }, 1200);

    draftTimer.current = timer;
    return () => clearTimeout(timer);
  }, [systemInstruction, template, modelName, temperature, maxOutputTokens, provider, stream, enableFallback, fallbackProvider, fallbackModelName, prompt.id, activeVersion]);

  // Clear current draft state
  const handleDiscardDraft = () => {
    if (confirm("Discard unsaved changes and revert to committed version parameters?")) {
      localStorage.removeItem(`draft-prompt-${prompt.id}-${activeVersion.id}`);
      setSystemInstruction(activeVersion.systemInstruction || "");
      setTemplate(activeVersion.template || "");
      setModelName(activeVersion.modelConfig?.modelName || "gemini-3.5-flash");
      setTemperature(activeVersion.modelConfig?.temperature ?? 0.7);
      setMaxOutputTokens(activeVersion.modelConfig?.maxOutputTokens);
      setProvider(activeVersion.modelConfig?.provider || "gemini");
      setStream(activeVersion.modelConfig?.stream ?? false);
      setEnableFallback(activeVersion.modelConfig?.enableFallback ?? false);
      setFallbackProvider(activeVersion.modelConfig?.fallbackProvider || "openai");
      setFallbackModelName(activeVersion.modelConfig?.fallbackModelName || "gpt-4o-mini");
      setIsDraftRestored(false);
      setHistoryStack([{ systemInstruction: activeVersion.systemInstruction, template: activeVersion.template }]);
      setHistoryIndex(0);
    }
  };

  // Real-time variables parsing
  const [detectedVars, setDetectedVars] = useState<string[]>([]);
  useEffect(() => {
    const matches = template.match(/\{\{([^}]+)\}\}/g);
    if (!matches) {
      setDetectedVars([]);
      return;
    }
    const vars = matches.map((m) => m.slice(2, -2).trim());
    setDetectedVars(Array.from(new Set(vars)));
  }, [template]);

  // Word count & Token Estimator (1 token ~= 4 chars rule of thumb)
  const getStats = (txt: string) => {
    const charCount = txt.length;
    const wordCount = txt.trim() === "" ? 0 : txt.trim().split(/\s+/).length;
    const estimatedTokens = Math.ceil(charCount / 3.8);
    return { charCount, wordCount, estimatedTokens };
  };

  const sysStats = getStats(systemInstruction);
  const tempStats = getStats(template);
  const totalEstimatedTokens = sysStats.estimatedTokens + tempStats.estimatedTokens;

  // Search matches calculator
  useEffect(() => {
    if (!searchQuery) {
      setSearchMatches(0);
      return;
    }
    const escapedQuery = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escapedQuery, "gi");
    const sysCount = (systemInstruction.match(regex) || []).length;
    const tempCount = (template.match(regex) || []).length;
    setSearchMatches(sysCount + tempCount);
  }, [searchQuery, systemInstruction, template]);

  // Simple Search/Replace executing action
  const handleReplaceAll = () => {
    if (!searchQuery) return;
    const escapedQuery = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escapedQuery, "gi");
    const nextSys = systemInstruction.replace(regex, replaceQuery);
    const nextTemp = template.replace(regex, replaceQuery);
    handleSystemInstructionChange(nextSys);
    handleTemplateChange(nextTemp);
  };

  // AI commit message/changelog suggestion proxy
  const handleSuggestChangelog = async () => {
    setIsAiSuggesting(true);
    try {
      const res = await fetch("/api/suggest-changelog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction,
          template,
          oldSystemInstruction: activeVersion.systemInstruction,
          oldTemplate: activeVersion.template,
        }),
      });
      const data = await res.json();
      setChangelog(data.suggestion || "Refined prompt guidelines.");
    } catch (e) {
      setChangelog("Updated prompts variables and system instruction.");
    } finally {
      setIsAiSuggesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVersionName.trim()) return;
    setIsSubmitting(true);
    setSaveError("");
    const draftKey = `draft-prompt-${prompt.id}-${activeVersion.id}`;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    try {
      // Persist before awaiting the server so failed saves retain the latest edits.
      localStorage.setItem(draftKey, JSON.stringify({ systemInstruction, template, modelName, temperature,
        maxOutputTokens, provider, stream, enableFallback, fallbackProvider, fallbackModelName }));
      await onSaveNewVersion(
        newVersionName,
        systemInstruction,
        template,
        {
          modelName,
          temperature,
          maxOutputTokens: maxOutputTokens ? Number(maxOutputTokens) : undefined,
          provider,
          stream,
          enableFallback,
          fallbackProvider,
          fallbackModelName,
        },
        changelog || "Refined guidelines",
        setAsActive,
        branch
      );
      // Clean draft after successful save
      localStorage.removeItem(draftKey);
      setIsDraftRestored(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Không lưu được phiên bản; bản nháp được giữ lại.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Compile prompt markdown to customized raw HTML safely
  const compileMarkdownToHtml = (text: string): string => {
    if (!text) return '<p class="text-gray-400 italic">No content to preview.</p>';

    let html = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    // Variables highlights: {{var}}
    html = html.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, varName) => {
      return `<span class="px-1.5 py-0.5 mx-0.5 rounded bg-blue-100 text-blue-700 font-mono font-bold text-xs border border-blue-200">${varName.trim()}</span>`;
    });

    // Triple codeblocks
    html = html.replace(/```([\s\S]*?)```/g, (_, code) => {
      return `<pre class="bg-gray-900 text-gray-100 p-3 rounded-lg my-3 font-mono text-xs overflow-x-auto whitespace-pre">${code.trim()}</pre>`;
    });

    // Inline codeblocks
    html = html.replace(/`([^`\n]+)`/g, (_, code) => {
      return `<code class="bg-gray-100 text-purple-600 px-1 py-0.5 rounded font-mono text-xs">${code}</code>`;
    });

    // Headers
    html = html.replace(/^### (.*$)/gim, '<h3 class="text-sm font-bold text-gray-800 mt-4 mb-2">$1</h3>');
    html = html.replace(/^## (.*$)/gim, '<h2 class="text-base font-bold text-gray-900 mt-5 mb-2.5 border-b border-gray-200 pb-1">$1</h2>');
    html = html.replace(/^# (.*$)/gim, '<h1 class="text-lg font-bold text-gray-900 mt-6 mb-3">$1</h1>');

    // Bold / Italic
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-bold text-gray-900">$1</strong>');
    html = html.replace(/\*([^*]+)\*/g, '<em class="italic text-gray-700">$1</em>');

    // Blockquotes
    html = html.replace(/^\> (.*$)/gim, '<blockquote class="border-l-4 border-gray-300 pl-4 italic text-gray-600 my-2">$1</blockquote>');

    // Lists
    html = html.replace(/^\s*-\s+(.*$)/gim, '<li class="list-disc list-inside ml-4 my-1 text-gray-700">$1</li>');
    html = html.replace(/^\s*\*\s+(.*$)/gim, '<li class="list-disc list-inside ml-4 my-1 text-gray-700">$1</li>');

    const lines = html.split("\n");
    const processedLines = lines.map((line) => {
      if (line.trim() === "") return "<br/>";
      if (line.startsWith("<h") || line.startsWith("<li") || line.startsWith("<blockquote") || line.startsWith("<pre") || line.startsWith("</pre")) {
        return line;
      }
      return `<p class="my-1 text-gray-700 leading-relaxed">${line}</p>`;
    });

    return processedLines.join("\n");
  };

  const hasChanges =
    systemInstruction !== (activeVersion?.systemInstruction || "") ||
    template !== (activeVersion?.template || "") ||
    modelName !== (activeVersion?.modelConfig?.modelName || "gemini-3.5-flash") ||
    temperature !== (activeVersion?.modelConfig?.temperature ?? 0.7) ||
    maxOutputTokens !== activeVersion?.modelConfig?.maxOutputTokens ||
    provider !== (activeVersion?.modelConfig?.provider || "gemini") ||
    stream !== (activeVersion?.modelConfig?.stream ?? false) ||
    enableFallback !== (activeVersion?.modelConfig?.enableFallback ?? false) ||
    fallbackProvider !== (activeVersion?.modelConfig?.fallbackProvider || "openai") ||
    fallbackModelName !== (activeVersion?.modelConfig?.fallbackModelName || "gpt-4o-mini");

  return (
    <fieldset disabled={isSubmitting} className="flex-1 flex flex-col h-full min-w-0 p-0 border-0 bg-white overflow-hidden" id="editor-workspace-canvas">
      {/* Search & Replace Floating Panel */}
      {showSearch && (
        <div className="bg-gray-50 border-b border-gray-200 px-6 py-3 flex flex-wrap items-center justify-between gap-4 select-none shrink-0" id="search-replace-tray">
          <div className="flex items-center gap-3 flex-1 min-w-[280px]">
            <Search className="h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Find text..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="px-2 py-1 text-xs bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-500 w-48"
              id="search-query-field"
            />
            <input
              type="text"
              placeholder="Replace with..."
              value={replaceQuery}
              onChange={(e) => setReplaceQuery(e.target.value)}
              className="px-2 py-1 text-xs bg-white border border-gray-300 rounded focus:outline-none focus:border-blue-500 w-48"
              id="replace-query-field"
            />
            <button
              onClick={handleReplaceAll}
              className="px-2.5 py-1 bg-gray-200 hover:bg-gray-300 rounded text-[11px] font-semibold text-gray-700"
              id="btn-replace-all"
            >
              Replace All
            </button>
          </div>

          <div className="flex items-center gap-3">
            {searchQuery && (
              <span className="text-xs font-mono text-gray-500 bg-gray-200/60 px-2 py-0.5 rounded">
                Matches: {searchMatches}
              </span>
            )}
            <button
              onClick={() => {
                setShowSearch(false);
                setSearchQuery("");
                setReplaceQuery("");
              }}
              className="text-gray-400 hover:text-gray-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Editor Control Ribbon */}
      <div className="h-11 border-b border-gray-200 px-6 bg-gray-50/50 flex items-center justify-between select-none shrink-0" id="editor-control-ribbon">
        <div className="flex items-center gap-3">
          {/* Layout Mode switches */}
          <button
            onClick={() => setLayoutMode("edit")}
            className={`p-1.5 rounded hover:bg-gray-200 text-gray-500 transition-colors ${
              layoutMode === "edit" ? "bg-gray-200 text-gray-800" : ""
            }`}
            title="Single Editor View"
            id="layout-btn-single"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            onClick={() => setLayoutMode("split")}
            className={`p-1.5 rounded hover:bg-gray-200 text-gray-500 transition-colors ${
              layoutMode === "split" ? "bg-gray-200 text-gray-800" : ""
            }`}
            title="Split Editor & Markdown Preview"
            id="layout-btn-split"
          >
            <Columns className="h-4 w-4" />
          </button>

          <span className="h-4 w-[1px] bg-gray-300" />

          {/* Undo / Redo */}
          <button
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            className="p-1.5 rounded hover:bg-gray-200 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            title="Undo last change"
            id="editor-btn-undo"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={historyIndex >= historyStack.length - 1}
            className="p-1.5 rounded hover:bg-gray-200 text-gray-500 disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            title="Redo next change"
            id="editor-btn-redo"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <span className="h-4 w-[1px] bg-gray-300" />

          {/* Search Trigger */}
          <button
            onClick={() => setShowSearch(!showSearch)}
            className={`p-1.5 rounded hover:bg-gray-200 text-gray-500 transition-colors ${
              showSearch ? "bg-gray-200 text-gray-800" : ""
            }`}
            title="Search & Replace"
            id="editor-btn-search"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {/* Autosave status indicator */}
        <div className="flex items-center gap-2 text-xs select-none">
          {isDraftRestored && (
            <div className="flex items-center gap-1 text-purple-600 bg-purple-50 border border-purple-100 px-2 py-0.5 rounded font-semibold text-[10px]">
              <History className="h-3 w-3" /> Draft Restored
              <button
                onClick={handleDiscardDraft}
                className="hover:bg-purple-200 rounded p-0.5 ml-1 text-purple-700"
                title="Discard draft and revert"
                id="btn-discard-draft"
              >
                <Trash2 className="h-2.5 w-2.5" />
              </button>
            </div>
          )}

          {autosaveStatus === "synced" && (
            <span className="text-green-600 font-semibold flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5 text-green-500" /> Synced
            </span>
          )}
          {autosaveStatus === "saving" && (
            <span className="text-amber-500 font-medium flex items-center gap-1 animate-pulse">
              <div className="h-1.5 w-1.5 bg-amber-500 rounded-full" /> Saving Draft...
            </span>
          )}
          {autosaveStatus === "unsaved" && (
            <span className="text-gray-400 font-medium flex items-center gap-1">
              <div className="h-1.5 w-1.5 bg-gray-400 rounded-full" /> Pending save
            </span>
          )}
        </div>
      </div>

      {/* Editor Main Board split */}
      <div className="flex-1 flex overflow-hidden" id="editor-grid">
        {/* Left column: Sub-tab editor interface */}
        <div className="flex-1 flex flex-col overflow-hidden border-r border-gray-100" id="editor-workspace-pane">
          {/* Sub-tab selection bar */}
          <div className="h-10 bg-gray-50 border-b border-gray-200 flex items-center px-4 justify-between" id="subtab-selector-bar">
            <div className="flex gap-1" id="subtabs-dock">
              <button
                onClick={() => setActiveSubTab("system")}
                className={`px-3 py-1 text-xs font-semibold rounded-t-md transition-all ${
                  activeSubTab === "system"
                    ? "bg-white text-gray-900 border-t-2 border-blue-500 shadow-sm"
                    : "text-gray-500 hover:text-gray-800"
                }`}
                id="subtab-system"
              >
                System Instruction
              </button>
              <button
                onClick={() => setActiveSubTab("template")}
                className={`px-3 py-1 text-xs font-semibold rounded-t-md transition-all ${
                  activeSubTab === "template"
                    ? "bg-white text-gray-900 border-t-2 border-blue-500 shadow-sm"
                    : "text-gray-500 hover:text-gray-800"
                }`}
                id="subtab-template"
              >
                Prompt Template
              </button>
              <button
                onClick={() => setActiveSubTab("combined")}
                className={`px-3 py-1 text-xs font-semibold rounded-t-md transition-all ${
                  activeSubTab === "combined"
                    ? "bg-white text-gray-900 border-t-2 border-blue-500 shadow-sm"
                    : "text-gray-500 hover:text-gray-800"
                }`}
                id="subtab-combined"
              >
                Combined System Preview
              </button>
            </div>

            {/* Live statistics */}
            <div className="text-[10px] text-gray-400 font-mono flex items-center gap-3" id="editor-stat-pills">
              <span>Chars: {activeSubTab === "system" ? sysStats.charCount : activeSubTab === "template" ? tempStats.charCount : (sysStats.charCount + tempStats.charCount)}</span>
              <span>Words: {activeSubTab === "system" ? sysStats.wordCount : activeSubTab === "template" ? tempStats.wordCount : (sysStats.wordCount + tempStats.wordCount)}</span>
              <span className="bg-blue-50 text-blue-600 px-1.5 py-0.2 rounded font-bold">~{activeSubTab === "system" ? sysStats.estimatedTokens : activeSubTab === "template" ? tempStats.estimatedTokens : totalEstimatedTokens} Tokens</span>
            </div>
          </div>

          {/* Sub-tab view areas */}
          <div className="flex-1 overflow-y-auto p-6" id="subtab-viewports">
            {activeSubTab === "system" && (
              <div className="h-full flex flex-col space-y-2">
                <div className="flex items-center gap-1.5 mb-1 text-xs text-gray-500 font-semibold uppercase tracking-wider">
                  <Sliders className="h-4 w-4 text-blue-500" /> Directives, Guardrails, & System Character
                </div>
                <textarea
                  value={systemInstruction}
                  onChange={(e) => handleSystemInstructionChange(e.target.value)}
                  placeholder="e.g., You are a strict compliance auditor specializing in Fintech systems. Restrain outputs to standardized compliance formats. No pleasantries."
                  className="w-full flex-1 min-h-[300px] p-4 text-sm text-gray-800 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-sans leading-relaxed resize-none focus:outline-none shadow-inner"
                  id="textarea-system-instruction"
                />
              </div>
            )}

            {activeSubTab === "template" && (
              <div className="h-full flex flex-col space-y-2">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-xs text-gray-500 font-semibold uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-purple-500" /> Structure Prompt Body & Variables
                  </span>
                  <span className="text-[10px] text-purple-600 font-mono">Variables flagged in {"{{...}}"}</span>
                </div>
                <textarea
                  value={template}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  placeholder="e.g., Conduct an end-to-end security audit review for systems module '{{moduleName}}' against compliance criteria '{{complianceId}}'."
                  className="w-full flex-1 min-h-[300px] p-4 text-sm text-gray-800 border border-gray-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-mono leading-relaxed resize-none focus:outline-none shadow-inner"
                  id="textarea-prompt-template"
                />
              </div>
            )}

            {activeSubTab === "combined" && (
              <div className="space-y-4" id="combined-preview-panel">
                <div className="p-3 bg-yellow-50 border border-yellow-100 rounded-lg text-xs text-yellow-800 flex gap-2">
                  <BadgeInfo className="h-4 w-4 flex-shrink-0 mt-0.5" />
                  <p>
                    Below is the unified compiled snapshot that is dispatched to Gemini. Variables are marked in color blocks.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Unified Context Dispatched</h4>
                  <div className="p-4 bg-gray-900 text-gray-100 rounded-xl font-mono text-xs leading-relaxed space-y-4 select-text">
                    <div>
                      <span className="text-blue-400 font-bold block mb-1"># SYSTEM DIRECTIVES:</span>
                      <p className="whitespace-pre-wrap">{systemInstruction || "[No custom system directives compiled]"}</p>
                    </div>
                    <hr className="border-gray-800" />
                    <div>
                      <span className="text-purple-400 font-bold block mb-1"># USER TEMPLATE BODY:</span>
                      {/* Highlight variables inline dynamically */}
                      <p
                        className="whitespace-pre-wrap"
                        dangerouslySetInnerHTML={{ __html: template ? template.replace(/\{\{\s*([^}]+)\s*\}\}/g, '<span class="bg-purple-900/80 text-purple-200 border border-purple-700/50 px-1 rounded font-bold font-mono">$1</span>') : "[No template body compiled]" }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Template variables block summary dock */}
          <div className="p-4 border-t border-gray-200 bg-gray-50 flex items-center justify-between" id="editor-variables-dock">
            <div className="space-y-1">
              <h4 className="text-[10px] font-bold text-gray-500 uppercase tracking-wide">Template Parameters</h4>
              <div className="flex flex-wrap gap-1.5">
                {detectedVars.length === 0 ? (
                  <span className="text-[11px] text-gray-400 italic">No variables declared yet.</span>
                ) : (
                  detectedVars.map((v) => (
                    <span
                      key={v}
                      className="px-2 py-0.5 bg-blue-50 text-blue-600 border border-blue-100 rounded text-[11px] font-mono font-bold"
                    >
                      {v}
                    </span>
                  ))
                )}
              </div>
            </div>
            {detectedVars.length > 0 && (
              <button
                onClick={onNavigateToPlayground}
                className="px-3 py-1 text-xs font-semibold text-blue-600 hover:bg-blue-50 border border-blue-200 rounded-lg flex items-center gap-1 transition-all"
                id="btn-nav-playground"
              >
                <Play className="h-3.5 w-3.5" /> Sandbox Test
              </button>
            )}
          </div>
        </div>

        {/* Middle column: Live Markdown Editor / Render Panel (Rendered only in split mode) */}
        {layoutMode === "split" && (
          <div className="w-96 border-r border-gray-200 bg-gray-50/30 flex flex-col h-full overflow-hidden" id="markdown-preview-pane">
            <div className="h-10 bg-gray-50 border-b border-gray-200 flex items-center px-4 justify-between" id="preview-header">
              <span className="text-xs font-bold text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                <Eye className="h-4 w-4 text-purple-600" /> Markdown Live Preview
              </span>
              <span className="text-[10px] text-gray-400 font-medium">Auto-rendering layout changes</span>
            </div>
            <div className="flex-1 overflow-y-auto p-5 select-text bg-white" id="markdown-compiled-content">
              {activeSubTab === "system" ? (
                <div
                  className="prose prose-sm max-w-none"
                  dangerouslySetInnerHTML={{ __html: compileMarkdownToHtml(systemInstruction) }}
                />
              ) : activeSubTab === "template" ? (
                <div
                  className="prose prose-sm max-w-none"
                  dangerouslySetInnerHTML={{ __html: compileMarkdownToHtml(template) }}
                />
              ) : (
                <div className="space-y-4">
                  <div>
                    <h5 className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mb-1">System Instructions Compiled</h5>
                    <div
                      className="prose prose-sm max-w-none p-3 bg-gray-50/80 rounded-lg border border-gray-100"
                      dangerouslySetInnerHTML={{ __html: compileMarkdownToHtml(systemInstruction) }}
                    />
                  </div>
                  <div>
                    <h5 className="text-[10px] font-bold text-purple-500 uppercase tracking-widest mb-1">User Template Compiled</h5>
                    <div
                      className="prose prose-sm max-w-none p-3 bg-gray-50/80 rounded-lg border border-gray-100"
                      dangerouslySetInnerHTML={{ __html: compileMarkdownToHtml(template) }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right column: Model Config & Evolve release drawer */}
        <div className="w-80 p-6 bg-gray-50 flex flex-col h-full overflow-y-auto space-y-6" id="editor-config-col">
          {/* Section 1: Configurations settings */}
          <div className="space-y-4" id="model-config-settings">
            <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Model Configurations</h3>

            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">AI Provider</label>
              <select
                value={provider}
                onChange={(e) => {
                  const val = e.target.value;
                  setProvider(val);
                  // set sensible default models
                  if (val === "gemini") setModelName("gemini-3.5-flash");
                  else if (val === "openai") setModelName("gpt-4o");
                  else if (val === "anthropic") setModelName("claude-3-5-sonnet-latest");
                  else if (val === "openrouter") setModelName("meta-llama/llama-3-8b-instruct");
                  else if (val === "lmstudio") setModelName("local-model");
                  else if (val === "ollama") setModelName("llama3");
                  else setModelName("custom-model");
                }}
                className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono font-semibold"
                id="select-provider"
              >
                <option value="gemini">Google Gemini</option>
                <option value="openai">OpenAI GPT</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="openrouter">OpenRouter</option>
                <option value="lmstudio">LM Studio (Local)</option>
                <option value="ollama">Ollama (Local)</option>
                <option value="custom">Custom API</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Model Name</label>
              {provider === "gemini" ? (
                <select
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  id="select-model"
                >
                  <option value="gemini-3.5-flash">Gemini 3.5 Flash</option>
                  <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro</option>
                  <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
                  <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
                </select>
              ) : provider === "openai" ? (
                <select
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  id="select-model"
                >
                  <option value="gpt-4o">gpt-4o</option>
                  <option value="gpt-4o-mini">gpt-4o-mini</option>
                  <option value="gpt-4-turbo">gpt-4-turbo</option>
                  <option value="o1-mini">o1-mini</option>
                </select>
              ) : provider === "anthropic" ? (
                <select
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  id="select-model"
                >
                  <option value="claude-3-5-sonnet-latest">claude-3-5-sonnet-latest</option>
                  <option value="claude-3-5-haiku-latest">claude-3-5-haiku-latest</option>
                  <option value="claude-3-opus-latest">claude-3-opus-latest</option>
                </select>
              ) : (
                <input
                  type="text"
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  placeholder="Enter model identifier"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  id="input-model"
                />
              )}
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">TEMPERATURE ({temperature})</label>
                <span className="text-[9px] text-gray-400 font-medium">{temperature === 0 ? "Deterministic" : temperature >= 1.2 ? "Creative" : "Balanced"}</span>
              </div>
              <input
                type="range"
                min="0"
                max="2"
                step="0.1"
                value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
                id="input-temperature"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">MAX OUTPUT TOKENS</label>
              <input
                type="number"
                placeholder="Auto"
                value={maxOutputTokens || ""}
                onChange={(e) => setMaxOutputTokens(e.target.value ? Number(e.target.value) : undefined)}
                className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                id="input-max-tokens"
              />
            </div>

            {/* Streaming Toggle */}
            <div className="flex items-center justify-between py-1.5 border-t border-b border-gray-100">
              <div>
                <span className="block text-[11px] font-bold text-gray-700">Real-time Streaming</span>
                <span className="block text-[9px] text-gray-400 font-mono">Stream words chunk-by-chunk</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={stream}
                  onChange={() => setStream(!stream)}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            {/* Fallback Configuration */}
            <div className="space-y-3 pt-1 border-t border-gray-100">
              <div className="flex items-center justify-between">
                <div>
                  <span className="block text-[11px] font-bold text-gray-700">Fallback Failover</span>
                  <span className="block text-[9px] text-gray-400 font-mono">Retry on alternate provider on error</span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableFallback}
                    onChange={() => setEnableFallback(!enableFallback)}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-4 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              {enableFallback && (
                <div className="p-3 bg-gray-100 border border-gray-200 rounded-lg space-y-2.5" id="fallback-inputs">
                  <div>
                    <label className="block text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-1">Fallback Provider</label>
                    <select
                      value={fallbackProvider}
                      onChange={(e) => setFallbackProvider(e.target.value)}
                      className="w-full px-2 py-1 text-xs bg-white border border-gray-200 rounded-lg font-mono font-semibold"
                    >
                      <option value="gemini">Google Gemini</option>
                      <option value="openai">OpenAI GPT</option>
                      <option value="anthropic">Anthropic Claude</option>
                      <option value="openrouter">OpenRouter</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[9px] font-bold text-gray-400 uppercase tracking-wider mb-1">Fallback Model Name</label>
                    <input
                      type="text"
                      value={fallbackModelName}
                      onChange={(e) => setFallbackModelName(e.target.value)}
                      placeholder="e.g. gpt-4o-mini"
                      className="w-full px-2 py-1 text-xs bg-white border border-gray-200 rounded-lg font-mono"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <hr className="border-gray-200" />

          {/* Section 2: Evolve Prompt release commit */}
          <div className="space-y-4" id="release-commit-module">
            <div className="flex items-center gap-1.5">
              <GitBranch className="h-4.5 w-4.5 text-purple-600" />
              <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Evolve prompt version</h3>
            </div>

            {!hasChanges ? (
              <div className="p-3 bg-blue-50/50 border border-blue-100 rounded-lg flex gap-2">
                <BadgeInfo className="h-4 w-4 text-blue-500 flex-shrink-0 mt-0.5" />
                <p className="text-[11px] text-blue-600 leading-relaxed">
                  Modify system instructions or templates on the left to release a new version.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-3" id="form-release-version">
                {saveError && <p role="alert" className="text-xs text-red-700">{saveError}</p>}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">VERSION ID</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., 1.1.0"
                      value={newVersionName}
                      onChange={(e) => setNewVersionName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                      id="input-new-version-name"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 mb-1">TARGET BRANCH</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., main"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                      id="input-target-branch-name"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-semibold text-gray-600">SEMANTIC CHANGELOG</label>
                    <button
                      type="button"
                      disabled={isAiSuggesting}
                      onClick={handleSuggestChangelog}
                      className="text-[10px] font-semibold text-purple-600 hover:text-purple-700 flex items-center gap-0.5"
                      id="btn-ai-changelog"
                    >
                      <Sparkles className="h-3 w-3" />
                      {isAiSuggesting ? "Analyzing..." : "Draft with AI"}
                    </button>
                  </div>
                  <textarea
                    required
                    placeholder="Describe behavioral differences from version A..."
                    value={changelog}
                    onChange={(e) => setChangelog(e.target.value)}
                    className="w-full h-24 p-2.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
                    id="input-changelog-msg"
                  />
                </div>

                <div className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    id="check-active"
                    checked={setAsActive}
                    onChange={(e) => setSetAsActive(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500/20 accent-blue-600"
                  />
                  <label htmlFor="check-active" className="text-xs text-gray-600 font-medium cursor-pointer">
                    Set as active target version
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-lg font-bold text-xs shadow-sm flex items-center justify-center gap-1.5 transition-all"
                  id="btn-release-commit"
                >
                  <Save className="h-3.5 w-3.5" />
                  {isSubmitting ? "Releasing version..." : "Commit Version Release"}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </fieldset>
  );
}
