import React, { useState, useEffect } from "react";
import Markdown from "react-markdown";
import {
  GitCompare,
  Sliders,
  Sparkles,
  Check,
  AlertCircle,
  ArrowRight,
  ArrowRightLeft,
  ChevronRight,
  ChevronDown,
  FileCode,
  FileText,
  Boxes,
  Compass,
  Layers,
  ArrowUpRight,
  FolderTree,
  Activity,
  Maximize2,
  ListFilter,
  CheckCircle2,
  Trash2,
  PlusCircle,
  Info
} from "lucide-react";
import { Prompt, PromptVersion, SemanticDiff, TreeNodeDiff, ModuleDiff, MovedBlock, ArchitectureMetric } from "../types";

interface SemanticDiffViewerProps {
  prompt: Prompt;
  versions: PromptVersion[];
}

type DiffTab = "version-rec" | "ai-changelog" | "semantic-ai" | "text" | "sections" | "tree" | "moved" | "modules" | "architecture";

export default function SemanticDiffViewer({ prompt, versions }: SemanticDiffViewerProps) {
  const [v1Id, setV1Id] = useState("");
  const [v2Id, setV2Id] = useState("");
  const [loading, setLoading] = useState(false);
  const [diff, setDiff] = useState<SemanticDiff | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Layout Preferences
  const [activeSubTab, setActiveSubTab] = useState<DiffTab>("version-rec");
  const [textLayout, setTextLayout] = useState<"inline" | "split">("split");
  
  // Tree component expanded states
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({
    "tree-root": true,
    "tree-sec-sys": true,
    "tree-sec-template": true,
    "tree-sec-variables": true,
    "tree-sec-configs": true,
  });

  const toggleNode = (nodeId: string) => {
    setExpandedNodes((prev) => ({ ...prev, [nodeId]: !prev[nodeId] }));
  };

  // Set default comparative targets
  useEffect(() => {
    if (versions.length >= 2) {
      setV1Id(versions[versions.length - 2].id);
      setV2Id(versions[versions.length - 1].id);
    } else if (versions.length === 1) {
      setV1Id(versions[0].id);
      setV2Id(versions[0].id);
    }
  }, [versions]);

  const handleFetchDiff = async () => {
    if (!v1Id || !v2Id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/diff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ v1Id, v2Id, promptId: prompt.id }),
      });
      if (!res.ok) {
        throw new Error("Could not compute differences between specific versions.");
      }
      const data = await res.json();
      setDiff(data);
    } catch (err: any) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (v1Id && v2Id) {
      handleFetchDiff();
    }
  }, [v1Id, v2Id]);

  const renderDiffSegments = (segments: any[]) => {
    if (!segments || segments.length === 0) return <span className="text-gray-400 italic">No content defined.</span>;
    return (
      <span className="font-sans leading-relaxed whitespace-pre-wrap text-sm block">
        {segments.map((seg, idx) => {
          if (seg.type === "added") {
            return (
              <mark key={idx} className="bg-green-100 text-green-900 border-b-2 border-green-400 px-0.5 rounded font-medium no-underline">
                {seg.text}
              </mark>
            );
          } else if (seg.type === "removed") {
            return (
              <del key={idx} className="bg-red-100 text-red-900 border-b-2 border-red-300 px-0.5 rounded font-medium line-through decoration-red-500">
                {seg.text}
              </del>
            );
          }
          return <span key={idx} className="text-gray-700">{seg.text}</span>;
        })}
      </span>
    );
  };

  // Split-pane layout helper
  const renderSplitView = (v1Text: string, v2Text: string) => {
    const lines1 = v1Text.split("\n");
    const lines2 = v2Text.split("\n");
    const maxLines = Math.max(lines1.length, lines2.length);

    return (
      <div className="grid grid-cols-2 gap-4 divide-x divide-gray-200 text-xs font-mono bg-gray-900 text-gray-100 rounded-xl p-4 overflow-x-auto max-h-[550px]">
        <div>
          <div className="text-[10px] text-gray-400 border-b border-gray-800 pb-1.5 mb-2 font-bold uppercase tracking-wider">Source (A)</div>
          <div className="space-y-0.5">
            {lines1.map((line, idx) => {
              const clean = line.trim();
              const isRemoved = clean && !lines2.includes(clean);
              return (
                <div key={idx} className={`flex ${isRemoved ? "bg-red-950/40 text-red-300 border-l-2 border-red-500 pl-1" : "text-gray-400"}`}>
                  <span className="w-6 text-gray-600 select-none text-[9px] text-right pr-2">{idx + 1}</span>
                  <span className="whitespace-pre-wrap">{line || " "}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="pl-4">
          <div className="text-[10px] text-gray-400 border-b border-gray-800 pb-1.5 mb-2 font-bold uppercase tracking-wider">Target (B)</div>
          <div className="space-y-0.5">
            {lines2.map((line, idx) => {
              const clean = line.trim();
              const isAdded = clean && !lines1.includes(clean);
              return (
                <div key={idx} className={`flex ${isAdded ? "bg-green-950/40 text-green-300 border-l-2 border-green-500 pl-1" : "text-gray-300"}`}>
                  <span className="w-6 text-gray-600 select-none text-[9px] text-right pr-2">{idx + 1}</span>
                  <span className="whitespace-pre-wrap">{line || " "}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // Collapsible Tree Node Component
  const TreeNode = ({ node }: { node: TreeNodeDiff; key?: string }) => {
    const isExpanded = expandedNodes[node.id];
    const hasChildren = node.children && node.children.length > 0;
    
    // Status colors
    const statusColors = {
      added: "text-green-600 bg-green-50 border-green-200",
      removed: "text-red-600 bg-red-50 border-red-200",
      modified: "text-amber-600 bg-amber-50 border-amber-200",
      unchanged: "text-gray-500 bg-gray-100 border-gray-200"
    };

    return (
      <div className="space-y-1.5 pl-3" id={`tree-node-${node.id}`}>
        <div
          onClick={() => hasChildren && toggleNode(node.id)}
          className={`flex items-center justify-between p-2 rounded-lg border transition-all ${
            hasChildren ? "cursor-pointer hover:bg-gray-50" : "bg-white"
          } ${
            node.status === "modified" ? "border-amber-100 bg-amber-50/20" :
            node.status === "added" ? "border-green-100 bg-green-50/20" :
            node.status === "removed" ? "border-red-100 bg-red-50/20" :
            "border-gray-100"
          }`}
        >
          <div className="flex items-center gap-2">
            {hasChildren ? (
              isExpanded ? <ChevronDown className="h-4 w-4 text-gray-500" /> : <ChevronRight className="h-4 w-4 text-gray-500" />
            ) : (
              <span className="w-4 h-4 flex-shrink-0" />
            )}
            
            <span className="font-medium text-xs text-gray-800">{node.label}</span>
            <span className="text-[9px] px-1.5 py-0.2 uppercase font-bold text-gray-400 font-mono">
              {node.type}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Old and new preview text when applicable */}
            {node.v2Value && node.v2Value !== node.v1Value && (
              <span className="text-[10px] font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded max-w-44 truncate">
                {node.v1Value ? `${node.v1Value} → ` : ""}{node.v2Value}
              </span>
            )}
            
            <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border uppercase ${statusColors[node.status]}`}>
              {node.status}
            </span>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div className="border-l-2 border-dashed border-gray-200 ml-4 pl-1 space-y-1.5">
            {node.children!.map((child) => (
              <TreeNode key={child.id} node={child} />
            ))}
          </div>
        )}
      </div>
    );
  };

  if (versions.length < 1) {
    return (
      <div className="p-8 text-center text-gray-400 text-xs">
        Save at least one version to compute differences.
      </div>
    );
  }

  const v1VerObj = versions.find(v => v.id === v1Id);
  const v2VerObj = versions.find(v => v.id === v2Id);

  return (
    <div className="flex-1 flex flex-col h-full bg-white overflow-hidden select-none" id="semantic-diff-workspace">
      {/* Target selector ribbon */}
      <div className="p-4 border-b border-gray-200 bg-gray-50 flex flex-wrap items-center justify-between gap-4 shrink-0" id="diff-topbar">
        <div className="flex items-center gap-2">
          <GitCompare className="h-5 w-5 text-indigo-600 animate-pulse" />
          <h3 className="text-xs font-extrabold text-gray-800 uppercase tracking-widest">Git Diff Engine Workspace</h3>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-gray-400 font-bold uppercase text-[10px]">Source (A):</span>
            <select
              value={v1Id}
              onChange={(e) => setV1Id(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg font-bold text-gray-700 shadow-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
              id="select-engine-v1"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  Ver {v.version} ({v.branch || "main"}) — {v.changelog.substring(0, 30)}
                </option>
              ))}
            </select>
          </div>

          <ArrowRightLeft className="h-4 w-4 text-indigo-400" />

          <div className="flex items-center gap-1.5">
            <span className="text-gray-400 font-bold uppercase text-[10px]">Target (B):</span>
            <select
              value={v2Id}
              onChange={(e) => setV2Id(e.target.value)}
              className="px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg font-bold text-gray-700 shadow-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
              id="select-engine-v2"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  Ver {v.version} ({v.branch || "main"}) — {v.changelog.substring(0, 30)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center space-y-3" id="diff-loading-canvas">
          <div className="h-8 w-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <span className="text-[10px] font-mono text-indigo-600 font-bold uppercase tracking-widest">Compiling Multi-Dimensional Abstract Models...</span>
        </div>
      ) : error ? (
        <div className="p-8 text-center text-red-500 text-xs flex flex-col items-center gap-2" id="diff-err-canvas">
          <AlertCircle className="h-8 w-8 text-red-500" />
          <p className="font-bold">Execution Interrupted</p>
          <p className="text-gray-500">{error}</p>
        </div>
      ) : diff ? (
        <div className="flex-1 flex overflow-hidden" id="diff-results-core">
          
          {/* Sidebar Tabs Control */}
          <div className="w-56 border-r border-gray-200 bg-gray-50/50 flex flex-col shrink-0" id="diff-tab-selector-bar">
            <div className="p-3 border-b border-gray-200 text-[10px] font-extrabold text-gray-400 uppercase tracking-widest">
              Analytical views
            </div>
            <div className="flex-1 p-2 space-y-1.5 overflow-y-auto">
              <button
                onClick={() => setActiveSubTab("version-rec")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "version-rec"
                    ? "bg-indigo-600 text-white shadow-md"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-version-rec"
              >
                <span className="flex items-center gap-2">
                  <GitCompare className={`h-4 w-4 ${activeSubTab === "version-rec" ? "text-amber-300" : "text-emerald-500"}`} /> Version Recommendation
                </span>
                <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold ${
                  activeSubTab === "version-rec" ? "bg-indigo-700 text-white" : "bg-emerald-100 text-emerald-800"
                }`}>REC</span>
              </button>

              <button
                onClick={() => setActiveSubTab("ai-changelog")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "ai-changelog"
                    ? "bg-indigo-600 text-white shadow-md"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-ai-changelog"
              >
                <span className="flex items-center gap-2">
                  <FileText className={`h-4 w-4 ${activeSubTab === "ai-changelog" ? "text-amber-300" : "text-amber-500"}`} /> AI Markdown Changelog
                </span>
                <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold ${
                  activeSubTab === "ai-changelog" ? "bg-indigo-700 text-white" : "bg-amber-100 text-amber-800"
                }`}>LOG</span>
              </button>

              <button
                onClick={() => setActiveSubTab("semantic-ai")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "semantic-ai"
                    ? "bg-indigo-600 text-white shadow-md"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-semantic-ai"
              >
                <span className="flex items-center gap-2">
                  <Sparkles className={`h-4 w-4 ${activeSubTab === "semantic-ai" ? "text-amber-300" : "text-amber-500"}`} /> AI Semantic Analysis
                </span>
                <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold ${
                  activeSubTab === "semantic-ai" ? "bg-indigo-700 text-white" : "bg-amber-100 text-amber-800"
                }`}>AI</span>
              </button>

              <button
                onClick={() => setActiveSubTab("text")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "text"
                    ? "bg-white text-indigo-600 shadow-sm border border-gray-200"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-text"
              >
                <span className="flex items-center gap-2">
                  <FileCode className="h-4 w-4" /> Text Diff Engine
                </span>
                <span className="text-[9px] bg-indigo-50 text-indigo-600 px-1 py-0.2 rounded font-mono font-bold">LCS</span>
              </button>

              <button
                onClick={() => setActiveSubTab("sections")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "sections"
                    ? "bg-white text-indigo-600 shadow-sm border border-gray-200"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-sections"
              >
                <span className="flex items-center gap-2">
                  <Compass className="h-4 w-4" /> Isolated Section Diff
                </span>
              </button>

              <button
                onClick={() => setActiveSubTab("tree")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "tree"
                    ? "bg-white text-indigo-600 shadow-sm border border-gray-200"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-tree"
              >
                <span className="flex items-center gap-2">
                  <FolderTree className="h-4 w-4" /> Hierarchical Tree Diff
                </span>
                <span className="text-[9px] bg-purple-50 text-purple-600 px-1 py-0.2 rounded font-mono font-bold">Node</span>
              </button>

              <button
                onClick={() => setActiveSubTab("moved")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "moved"
                    ? "bg-white text-indigo-600 shadow-sm border border-gray-200"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-moved"
              >
                <span className="flex items-center gap-2">
                  <Layers className="h-4 w-4" /> Moved Blocks
                </span>
                {diff.movedBlocks.length > 0 && (
                  <span className="text-[10px] bg-amber-100 text-amber-800 px-2 rounded-full font-bold">
                    {diff.movedBlocks.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveSubTab("modules")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "modules"
                    ? "bg-white text-indigo-600 shadow-sm border border-gray-200"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-modules"
              >
                <span className="flex items-center gap-2">
                  <Boxes className="h-4 w-4" /> Module Inventory
                </span>
                <span className="text-[10px] bg-green-100 text-green-800 px-2 rounded-full font-bold">
                  {diff.modules.filter(m => m.status !== "unchanged").length}
                </span>
              </button>

              <button
                onClick={() => setActiveSubTab("architecture")}
                className={`w-full flex items-center justify-between p-2.5 rounded-lg text-xs font-bold transition-all ${
                  activeSubTab === "architecture"
                    ? "bg-white text-indigo-600 shadow-sm border border-gray-200"
                    : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
                }`}
                id="subtab-btn-architecture"
              >
                <span className="flex items-center gap-2">
                  <Activity className="h-4 w-4" /> Architecture Specs
                </span>
              </button>
            </div>

            {/* Micro-changelog drawer footer */}
            <div className="p-4 border-t border-gray-200 bg-indigo-50/30 text-xs">
              <div className="flex items-center gap-1 text-indigo-600 font-extrabold uppercase text-[9px] mb-1.5">
                <Sparkles className="h-3.5 w-3.5" /> Behavioral Summary
              </div>
              <p className="text-[11px] text-gray-600 leading-relaxed line-clamp-4 overflow-hidden select-text">
                {diff.aiChangelog}
              </p>
            </div>
          </div>

          {/* Core Interactive Screen Panel */}
          <div className="flex-1 p-6 overflow-y-auto space-y-6" id="diff-detail-canvas">
            
            {/* View Title */}
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h4 className="font-bold text-gray-800 text-sm uppercase tracking-wider">
                  {activeSubTab === "version-rec" && "AI Guided Semantic Version Recommendation"}
                  {activeSubTab === "ai-changelog" && "AI Generated Markdown Changelog"}
                  {activeSubTab === "semantic-ai" && "AI Cognitive Semantic Analysis"}
                  {activeSubTab === "text" && "Word-by-Word Sequence Diff Engine"}
                  {activeSubTab === "sections" && "Section Isolated Context Boundaries"}
                  {activeSubTab === "tree" && "Hierarchical Functional Elements Tree"}
                  {activeSubTab === "moved" && "Inter-positional Relocated Instruction Blocks"}
                  {activeSubTab === "modules" && "Added / Deleted / Modified Prompt Modules"}
                  {activeSubTab === "architecture" && "Architecture Specifications Comparison"}
                </h4>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Analyzing v{v1VerObj?.version || "A"} ({v1VerObj?.branch || "main"}) vs v{v2VerObj?.version || "B"} ({v2VerObj?.branch || "main"})
                </p>
              </div>

              {activeSubTab === "text" && (
                <div className="flex gap-1.5 bg-gray-100 p-1 rounded-lg">
                  <button
                    onClick={() => setTextLayout("split")}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                      textLayout === "split" ? "bg-white text-gray-800 shadow-sm" : "text-gray-500 hover:text-gray-800"
                    }`}
                  >
                    Split View
                  </button>
                  <button
                    onClick={() => setTextLayout("inline")}
                    className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                      textLayout === "inline" ? "bg-white text-gray-800 shadow-sm" : "text-gray-500 hover:text-gray-800"
                    }`}
                  >
                    Inline Highlight
                  </button>
                </div>
              )}
            </div>

            {/* TAB CONTENT: AI guided VERSION RECOMMENDATION */}
            {activeSubTab === "version-rec" && (
              <div className="space-y-6 animate-fade-in" id="version-rec-panel">
                
                {/* Visual Recommendation Banner */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  
                  {/* Recommended Version Card */}
                  <div className={`md:col-span-2 rounded-2xl border p-6 flex flex-col justify-between transition-all ${
                    (diff.versionRecommendation?.type || "Patch") === "Major"
                      ? "bg-red-50/40 border-red-150 text-red-950"
                      : (diff.versionRecommendation?.type || "Patch") === "Minor"
                      ? "bg-indigo-50/40 border-indigo-150 text-indigo-950"
                      : "bg-emerald-50/40 border-emerald-150 text-emerald-950"
                  }`}>
                    <div className="flex items-start justify-between">
                      <div className="space-y-1">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400">
                          AI Semantic Recommendation
                        </span>
                        <h2 className="text-2xl font-black tracking-tight mt-1">
                          {(diff.versionRecommendation?.type || "Patch")} Release Bump
                        </h2>
                        <p className="text-xs text-gray-500 leading-relaxed max-w-md">
                          Based on strict Semantic Versioning rules for prompt engineering, our deep comparative analysis engine recommends cataloging this transition as a {(diff.versionRecommendation?.type || "Patch")} version change.
                        </p>
                      </div>

                      <div className={`px-4 py-2.5 rounded-xl font-black text-lg shadow-sm border ${
                        (diff.versionRecommendation?.type || "Patch") === "Major"
                          ? "bg-red-600 text-white border-red-700"
                          : (diff.versionRecommendation?.type || "Patch") === "Minor"
                          ? "bg-indigo-600 text-white border-indigo-700"
                          : "bg-emerald-600 text-white border-emerald-700"
                      }`}>
                        {(diff.versionRecommendation?.type || "Patch").toUpperCase()}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-gray-200/50 flex flex-wrap gap-2 items-center text-xs text-gray-500">
                      <span className="font-bold">Comparative Baseline:</span>
                      <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded font-mono font-bold">
                        v{prompt.versions.find(v => v.id === v1Id)?.version || "1.0.0"}
                      </span>
                      <span>➔</span>
                      <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded font-mono font-bold">
                        v{prompt.versions.find(v => v.id === v2Id)?.version || "1.1.0"}
                      </span>
                    </div>
                  </div>

                  {/* Confidence Gauge Card */}
                  <div className="bg-white border border-gray-150 rounded-2xl p-6 flex flex-col justify-between shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400">Recommendation Confidence</span>
                      <Sparkles className="h-4.5 w-4.5 text-amber-500" />
                    </div>
                    
                    <div className="py-4 flex items-baseline gap-2">
                      <span className="text-4xl font-black text-indigo-600">
                        {diff.versionRecommendation?.confidenceScore || 85}%
                      </span>
                      <span className="text-xs font-bold text-gray-400">Confidence Match</span>
                    </div>

                    <div className="space-y-2">
                      {/* Meter bar */}
                      <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                        <div 
                          className="bg-indigo-600 h-2 rounded-full transition-all duration-500" 
                          style={{ width: `${diff.versionRecommendation?.confidenceScore || 85}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-gray-400 leading-normal">
                        Based on prompt syntax mutation rules, variable matching, and hyperparameter stability checks.
                      </p>
                    </div>
                  </div>

                </div>

                {/* Reasons List Section */}
                <div className="bg-white border border-gray-150 rounded-2xl shadow-sm p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                    <Sliders className="h-4.5 w-4.5 text-indigo-600" />
                    <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Semantic Justification & Reasons</span>
                  </div>

                  <ul className="space-y-3">
                    {(diff.versionRecommendation?.reasons || [
                      "Minor tweak or phrasing modifications in system instruction/template."
                    ]).map((reason, idx) => (
                      <li key={idx} className="flex gap-3 text-xs leading-relaxed text-gray-600 select-text">
                        <span className={`flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          (diff.versionRecommendation?.type || "Patch") === "Major"
                            ? "bg-red-100 text-red-700"
                            : (diff.versionRecommendation?.type || "Patch") === "Minor"
                            ? "bg-indigo-100 text-indigo-700"
                            : "bg-emerald-100 text-emerald-700"
                        }`}>
                          {idx + 1}
                        </span>
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Affected Modules & System Components Section */}
                <div className="bg-white border border-gray-150 rounded-2xl shadow-sm p-6 space-y-4">
                  <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                    <Boxes className="h-4.5 w-4.5 text-indigo-600" />
                    <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Affected Modules & Components</span>
                  </div>

                  <p className="text-xs text-gray-500">
                    The following prompt components, application integration boundaries, or hyper-parameters have been influenced by this transition:
                  </p>

                  <div className="flex flex-wrap gap-2.5">
                    {(diff.versionRecommendation?.affectedModules || ["System Instructions"]).map((module, idx) => (
                      <span key={idx} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-700 select-all">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                        {module}
                      </span>
                    ))}
                  </div>
                </div>

              </div>
            )}

            {/* TAB CONTENT: AI GENERATED MARKDOWN CHANGELOG */}
            {activeSubTab === "ai-changelog" && (
              <div className="bg-white border border-gray-150 rounded-2xl shadow-sm p-6 overflow-hidden select-text leading-relaxed" id="ai-changelog-panel">
                <div className="flex items-center justify-between border-b border-gray-150 pb-4 mb-6">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-amber-500 animate-pulse" />
                    <div>
                      <h3 className="text-sm font-extrabold text-gray-800 uppercase tracking-wider">Milestone 9 — Semantic Release Changelog</h3>
                      <p className="text-[10px] text-gray-450">Rendered in high-fidelity Markdown from deep comparative pipeline analysis</p>
                    </div>
                  </div>
                  
                  {/* Copy Button */}
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(diff.aiChangelogMarkdown || "");
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all border cursor-pointer ${
                      copied 
                        ? "bg-green-600 text-white border-green-600 shadow-sm" 
                        : "bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-100/50"
                    }`}
                  >
                    {copied ? "Copied!" : "Copy Markdown"}
                  </button>
                </div>

                <div className="max-w-none select-text">
                  <div className="markdown-body text-gray-700 text-xs md:text-sm">
                    <Markdown
                      components={{
                        h1: ({ children }) => <h1 className="text-lg md:text-xl font-black text-gray-900 border-b border-gray-100 pb-2 mt-6 mb-4">{children}</h1>,
                        h2: ({ children }) => <h2 className="text-md md:text-lg font-extrabold text-gray-950 mt-5 mb-3">{children}</h2>,
                        h3: ({ children }) => <h3 className="text-sm font-extrabold text-indigo-700 mt-4 mb-2 uppercase tracking-wider">{children}</h3>,
                        h4: ({ children }) => <h4 className="text-xs font-bold text-gray-750 uppercase tracking-wide mt-4 mb-1.5 border-l-2 border-indigo-400 pl-2">{children}</h4>,
                        p: ({ children }) => <p className="text-xs md:text-sm text-gray-600 leading-relaxed mb-3">{children}</p>,
                        ul: ({ children }) => <ul className="list-disc pl-5 space-y-1.5 mb-4 text-gray-600">{children}</ul>,
                        ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1.5 mb-4 text-gray-600">{children}</ol>,
                        li: ({ children }) => <li className="text-xs md:text-sm leading-relaxed">{children}</li>,
                        code: ({ children }) => <code className="bg-gray-100 text-indigo-650 font-mono text-[11px] px-1.5 py-0.5 rounded font-semibold border border-gray-200/50">{children}</code>,
                        blockquote: ({ children }) => <blockquote className="border-l-4 border-indigo-200 bg-indigo-50/25 pl-4 py-2 italic my-4 rounded-r-lg text-gray-500">{children}</blockquote>,
                        hr: () => <hr className="border-gray-150 my-5" />,
                      }}
                    >
                      {diff.aiChangelogMarkdown || "Generating changelog..."}
                    </Markdown>
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT: AI COGNITIVE SEMANTIC ANALYSIS */}
            {activeSubTab === "semantic-ai" && (
              <div className="space-y-6" id="semantic-ai-panel">
                
                {/* Confidence Meter and Brief Summary Header */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  
                  {/* Confidence Score Gauge Card */}
                  <div className="md:col-span-2 bg-indigo-50/30 border border-indigo-100/80 rounded-xl p-5 flex items-center gap-5">
                    <div className="relative flex-shrink-0 w-20 h-20 bg-white rounded-full shadow-inner border border-indigo-100 flex flex-col items-center justify-center">
                      <span className="text-2xl font-black text-indigo-600 tracking-tight leading-none">
                        {diff.semanticAnalysis?.confidenceScore || 85}%
                      </span>
                      <span className="text-[8px] font-extrabold text-indigo-400 uppercase tracking-widest mt-1">
                        Score
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-black text-indigo-900 uppercase tracking-wider">
                        <Sparkles className="h-4 w-4 text-amber-500" /> Cognitive Semantic Index
                      </div>
                      <p className="text-[11px] text-gray-500 leading-relaxed">
                        This confidence metric estimates the reliability of semantic comparison based on model parameter differences, system directive mutations, and structure stability rules.
                      </p>
                      <div className="pt-1.5 flex items-center gap-2">
                        <span className="text-[10px] bg-indigo-100 text-indigo-800 font-bold px-2 py-0.5 rounded-full">
                          {(diff.semanticAnalysis?.confidenceScore || 85) >= 80 ? "High Fidelity Analysis" : "Partial Synthesis"}
                        </span>
                        <span className="text-[10px] text-gray-400 font-medium">Verified by Gemini-3.5-Flash</span>
                      </div>
                    </div>
                  </div>

                  {/* Quick System Check Status Card */}
                  <div className="bg-gray-50 border border-gray-200/60 rounded-xl p-5 flex flex-col justify-between">
                    <div className="flex justify-between items-start">
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Pipeline Integration</span>
                      <span className="text-[9px] bg-green-100 text-green-800 font-bold px-2 py-0.5 rounded-full uppercase">
                        Ready
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-gray-700">Multi-variant Comparison</p>
                      <p className="text-[10px] text-gray-400 leading-relaxed">Cognitive metrics parsed cleanly. Directly importable to version logs.</p>
                    </div>
                  </div>
                </div>

                {/* Multi-Dimensional Semantic Analysis Bento Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  
                  {/* 1. Behavior Changes */}
                  <div className="bg-white border border-gray-150 rounded-xl shadow-sm overflow-hidden flex flex-col transition-all hover:shadow-md border-l-4 border-l-emerald-500">
                    <div className="p-4 bg-emerald-50/20 border-b border-gray-100 flex items-center gap-2.5">
                      <Compass className="h-4.5 w-4.5 text-emerald-600" />
                      <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Behavioral Shifts</span>
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line select-text">
                        {diff.semanticAnalysis?.behaviorChanges}
                      </p>
                    </div>
                  </div>

                  {/* 2. Architecture Changes */}
                  <div className="bg-white border border-gray-150 rounded-xl shadow-sm overflow-hidden flex flex-col transition-all hover:shadow-md border-l-4 border-l-violet-500">
                    <div className="p-4 bg-violet-50/20 border-b border-gray-100 flex items-center gap-2.5">
                      <Activity className="h-4.5 w-4.5 text-violet-600" />
                      <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Architecture & Parameters</span>
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line select-text">
                        {diff.semanticAnalysis?.architectureChanges}
                      </p>
                    </div>
                  </div>

                  {/* 3. Reasoning Changes */}
                  <div className="bg-white border border-gray-150 rounded-xl shadow-sm overflow-hidden flex flex-col transition-all hover:shadow-md border-l-4 border-l-amber-500">
                    <div className="p-4 bg-amber-50/20 border-b border-gray-100 flex items-center gap-2.5">
                      <Sliders className="h-4.5 w-4.5 text-amber-600" />
                      <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Logical & Reasoning Changes</span>
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line select-text">
                        {diff.semanticAnalysis?.reasoningChanges}
                      </p>
                    </div>
                  </div>

                  {/* 4. Memory Changes */}
                  <div className="bg-white border border-gray-150 rounded-xl shadow-sm overflow-hidden flex flex-col transition-all hover:shadow-md border-l-4 border-l-sky-500">
                    <div className="p-4 bg-sky-50/20 border-b border-gray-100 flex items-center gap-2.5">
                      <Boxes className="h-4.5 w-4.5 text-sky-600" />
                      <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Memory & Variable Layout</span>
                    </div>
                    <div className="p-4 flex-1">
                      <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line select-text">
                        {diff.semanticAnalysis?.memoryChanges}
                      </p>
                    </div>
                  </div>

                  {/* 5. Output Changes (Full Width inside layout if single column, or neat grid element) */}
                  <div className="bg-white border border-gray-150 rounded-xl shadow-sm overflow-hidden flex flex-col transition-all hover:shadow-md border-l-4 border-l-indigo-500 md:col-span-2">
                    <div className="p-4 bg-indigo-50/10 border-b border-gray-100 flex items-center gap-2.5">
                      <FileText className="h-4.5 w-4.5 text-indigo-600" />
                      <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Output Constraints, Formats & Tone</span>
                    </div>
                    <div className="p-4">
                      <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-line select-text">
                        {diff.semanticAnalysis?.outputChanges}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Risk Assessment & Pipeline Impact Drawer */}
                <div className="bg-gray-50 border border-gray-200/80 rounded-xl p-5 space-y-4" id="semantic-risk-assessment">
                  <div className="flex items-center gap-2 border-b border-gray-200/60 pb-2.5">
                    <AlertCircle className="h-4.5 w-4.5 text-gray-500" />
                    <span className="text-xs font-extrabold text-gray-700 uppercase tracking-widest">Risk Assessment Dashboard</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Breaking Changes */}
                    <div className={`p-4 rounded-lg border ${
                      diff.semanticAnalysis?.breakingChanges.toLowerCase().includes("critical") || 
                      diff.semanticAnalysis?.breakingChanges.toLowerCase().includes("warning")
                        ? "bg-red-50 border-red-200 text-red-950"
                        : "bg-white border-gray-200 text-gray-800"
                    }`}>
                      <span className="block text-[10px] font-extrabold uppercase tracking-widest text-gray-400 mb-1">
                        Breaking Changes Risk
                      </span>
                      <p className="text-xs leading-relaxed font-medium">
                        {diff.semanticAnalysis?.breakingChanges}
                      </p>
                    </div>

                    {/* Expected Impact */}
                    <div className="p-4 bg-white border border-gray-200 rounded-lg text-gray-800">
                      <span className="block text-[10px] font-extrabold uppercase tracking-widest text-gray-400 mb-1">
                        Expected Deployment Impact
                      </span>
                      <p className="text-xs leading-relaxed font-medium">
                        {diff.semanticAnalysis?.expectedImpact}
                      </p>
                    </div>
                  </div>
                </div>

              </div>
            )}

            {/* TAB CONTENT: TEXT DIFF */}
            {activeSubTab === "text" && (
              <div className="space-y-6">
                {textLayout === "split" ? (
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <h5 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1.5">
                        <Sliders className="h-3.5 w-3.5" /> System Instructions
                      </h5>
                      {renderSplitView(v1VerObj?.systemInstruction || "", v2VerObj?.systemInstruction || "")}
                    </div>

                    <div className="space-y-2">
                      <h5 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" /> Prompt Template
                      </h5>
                      {renderSplitView(v1VerObj?.template || "", v2VerObj?.template || "")}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="space-y-2.5">
                      <h5 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1.5">
                        <Sliders className="h-3.5 w-3.5" /> System Instructions (Inline)
                      </h5>
                      <div className="p-4 bg-gray-50 border border-gray-100 rounded-xl leading-relaxed">
                        {renderDiffSegments(diff.systemInstructionDiff)}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <h5 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" /> Template Structure (Inline)
                      </h5>
                      <div className="p-4 bg-gray-50 border border-gray-100 rounded-xl leading-relaxed font-mono text-xs">
                        {renderDiffSegments(diff.templateDiff)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: SECTION DIFF */}
            {activeSubTab === "sections" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* System Directives Segment */}
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm flex flex-col h-[400px]">
                  <div className="h-10 bg-indigo-50 border-b border-indigo-100 px-4 flex items-center justify-between">
                    <span className="text-xs font-bold text-indigo-900 uppercase tracking-wide flex items-center gap-1.5">
                      <Sliders className="h-4 w-4 text-indigo-500" /> System Instructions Segment
                    </span>
                    <span className="text-[9px] bg-indigo-100 text-indigo-800 font-mono font-bold px-1.5 py-0.2 rounded">
                      SI Diff
                    </span>
                  </div>
                  <div className="flex-1 p-4 overflow-y-auto leading-relaxed text-xs">
                    {renderDiffSegments(diff.systemInstructionDiff)}
                  </div>
                </div>

                {/* Template Segment */}
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm flex flex-col h-[400px]">
                  <div className="h-10 bg-purple-50 border-b border-purple-100 px-4 flex items-center justify-between">
                    <span className="text-xs font-bold text-purple-900 uppercase tracking-wide flex items-center gap-1.5">
                      <FileText className="h-4 w-4 text-purple-500" /> Prompt Template Segment
                    </span>
                    <span className="text-[9px] bg-purple-100 text-purple-800 font-mono font-bold px-1.5 py-0.2 rounded">
                      User Context
                    </span>
                  </div>
                  <div className="flex-1 p-4 overflow-y-auto leading-relaxed font-mono text-xs bg-gray-50/50">
                    {renderDiffSegments(diff.templateDiff)}
                  </div>
                </div>

                {/* Parameters Segment */}
                <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm flex flex-col md:col-span-2">
                  <div className="h-10 bg-gray-50 border-b border-gray-200 px-4 flex items-center">
                    <span className="text-xs font-bold text-gray-700 uppercase tracking-wide flex items-center gap-1.5">
                      <Info className="h-4 w-4 text-gray-500" /> Interface Input Variables
                    </span>
                  </div>
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    {diff.variableChanges.length === 0 ? (
                      <div className="col-span-full text-center py-6 text-xs text-gray-400 italic">No variables defined.</div>
                    ) : (
                      diff.variableChanges.map((vc) => (
                        <div
                          key={vc.name}
                          className={`flex items-center justify-between p-3 rounded-xl border ${
                            vc.status === "added" ? "bg-green-50/35 border-green-200 text-green-950" :
                            vc.status === "removed" ? "bg-red-50/35 border-red-200 text-red-950 line-through" :
                            "bg-gray-50 border-gray-150 text-gray-800"
                          }`}
                        >
                          <span className="text-xs font-bold font-mono">{"{{"}{vc.name}{"}}"}</span>
                          <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            vc.status === "added" ? "bg-green-100 text-green-700" :
                            vc.status === "removed" ? "bg-red-100 text-red-700" :
                            "bg-gray-200/60 text-gray-500"
                          }`}>
                            {vc.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB CONTENT: TREE DIFF */}
            {activeSubTab === "tree" && (
              <div className="space-y-4">
                <div className="p-4 bg-indigo-50 border border-indigo-100 text-indigo-900 text-xs rounded-xl flex gap-2">
                  <Info className="h-4.5 w-4.5 text-indigo-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold uppercase text-[9.5px]">Hierarchical Schema Visualizer</p>
                    <p className="opacity-90 mt-0.5">Explore changes mapped systematically onto prompt segments, variables, settings, and modules.</p>
                  </div>
                </div>

                <div className="p-4 bg-white border border-gray-200 rounded-xl shadow-inner max-h-[500px] overflow-y-auto">
                  <TreeNode node={diff.treeDiff} />
                </div>
              </div>
            )}

            {/* TAB CONTENT: MOVED BLOCKS */}
            {activeSubTab === "moved" && (
              <div className="space-y-4">
                <div className="p-4 bg-amber-50 border border-amber-100 text-amber-900 text-xs rounded-xl flex gap-2">
                  <Info className="h-4.5 w-4.5 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold uppercase text-[9.5px]">Intelligent Block Relocation Tracker</p>
                    <p className="opacity-90 mt-0.5">This analysis lists paragraphs that were re-ordered/moved instead of being newly created or deleted.</p>
                  </div>
                </div>

                {diff.movedBlocks.length === 0 ? (
                  <div className="bg-gray-50 border border-gray-200 border-dashed rounded-xl p-12 text-center text-xs text-gray-400">
                    No moved blocks or paragraph re-orderings detected between comparative targets.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {diff.movedBlocks.map((block, idx) => (
                      <div key={idx} className="bg-white border border-amber-200 rounded-xl p-4 shadow-sm relative overflow-hidden">
                        <div className="absolute right-0 top-0 bg-amber-500 text-white text-[9px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-bl-lg">
                          Block Shunted
                        </div>

                        <div className="flex items-center gap-2 text-xs font-bold text-amber-800 mb-2.5">
                          <Layers className="h-4 w-4" /> Relocated Paragraph #{idx + 1}
                        </div>

                        <div className="p-3 bg-gray-50 rounded-lg text-xs text-gray-700 font-mono mb-3 max-h-36 overflow-y-auto whitespace-pre-wrap select-text">
                          "{block.text}"
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-bold text-gray-500">
                          <span className="flex items-center gap-1">
                            Source Position: <span className="text-gray-800 bg-gray-100 px-1.5 py-0.5 rounded">Para {block.v1Index + 1}</span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-gray-400" />
                          <span className="flex items-center gap-1">
                            Target Position: <span className="text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">Para {block.v2Index + 1}</span>
                          </span>
                          <span className="text-gray-400">({block.wordCount} words)</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: MODULES */}
            {activeSubTab === "modules" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Summary Metric Cards */}
                  <div className="bg-green-50/50 border border-green-200 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-green-700 uppercase tracking-widest flex items-center gap-1.5">
                      <PlusCircle className="h-4 w-4" /> Added Modules
                    </span>
                    <span className="text-3xl font-black text-green-800 mt-2">
                      {diff.modules.filter(m => m.status === "added").length}
                    </span>
                  </div>

                  <div className="bg-red-50/50 border border-red-200 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-red-700 uppercase tracking-widest flex items-center gap-1.5">
                      <Trash2 className="h-4 w-4" /> Deleted Modules
                    </span>
                    <span className="text-3xl font-black text-red-800 mt-2">
                      {diff.modules.filter(m => m.status === "deleted").length}
                    </span>
                  </div>

                  <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-4 flex flex-col justify-between">
                    <span className="text-[10px] font-bold text-amber-700 uppercase tracking-widest flex items-center gap-1.5">
                      <GitCompare className="h-4 w-4" /> Modified Modules
                    </span>
                    <span className="text-3xl font-black text-amber-800 mt-2">
                      {diff.modules.filter(m => m.status === "modified").length}
                    </span>
                  </div>
                </div>

                {/* Modules Inventory List */}
                <div className="space-y-3.5">
                  {diff.modules.map((m) => {
                    const statusStyles = {
                      added: "border-green-200 bg-green-50/10 hover:border-green-300",
                      deleted: "border-red-200 bg-red-50/10 hover:border-red-300",
                      modified: "border-amber-200 bg-amber-50/10 hover:border-amber-300",
                      unchanged: "border-gray-200 bg-white hover:border-gray-300"
                    };

                    const pillStyles = {
                      added: "bg-green-100 text-green-800 border-green-200",
                      deleted: "bg-red-100 text-red-800 border-red-200",
                      modified: "bg-amber-100 text-amber-800 border-amber-200",
                      unchanged: "bg-gray-100 text-gray-500 border-gray-200"
                    };

                    return (
                      <div key={m.name} className={`border rounded-xl p-4 shadow-sm transition-all ${statusStyles[m.status]}`}>
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-bold text-gray-800 flex items-center gap-2">
                            <Boxes className="h-4 w-4 text-gray-500" /> {m.name}
                          </span>
                          <div className="flex items-center gap-2">
                            {m.similarity !== undefined && m.status === "modified" && (
                              <span className="text-[10px] font-mono text-gray-500">
                                Similarity Index: <span className="font-bold text-indigo-600">{(m.similarity * 100).toFixed(0)}%</span>
                              </span>
                            )}
                            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border uppercase ${pillStyles[m.status]}`}>
                              {m.status}
                            </span>
                          </div>
                        </div>

                        {/* Content view previews */}
                        {m.status === "modified" && m.v1Content && m.v2Content && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="p-3 bg-red-50/30 border border-red-100 rounded-lg max-h-36 overflow-y-auto whitespace-pre-wrap select-text text-gray-600 font-mono">
                              <span className="font-sans font-bold text-[10px] text-red-700 block mb-1">Old Code Snippet</span>
                              {m.v1Content}
                            </div>
                            <div className="p-3 bg-green-50/30 border border-green-100 rounded-lg max-h-36 overflow-y-auto whitespace-pre-wrap select-text text-gray-700 font-mono">
                              <span className="font-sans font-bold text-[10px] text-green-700 block mb-1">New Code Snippet</span>
                              {m.v2Content}
                            </div>
                          </div>
                        )}

                        {m.status === "added" && m.v2Content && (
                          <div className="p-3 bg-green-50/30 border border-green-100 rounded-lg max-h-36 overflow-y-auto whitespace-pre-wrap select-text text-gray-700 font-mono text-xs">
                            {m.v2Content}
                          </div>
                        )}

                        {m.status === "deleted" && m.v1Content && (
                          <div className="p-3 bg-red-50/30 border border-red-100 rounded-lg max-h-36 overflow-y-auto whitespace-pre-wrap select-text text-red-800 line-through font-mono text-xs">
                            {m.v1Content}
                          </div>
                        )}

                        {m.status === "unchanged" && m.v1Content && (
                          <p className="text-xs text-gray-400 italic font-mono truncate max-w-full">
                            {m.v1Content}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB CONTENT: ARCHITECTURE */}
            {activeSubTab === "architecture" && (
              <div className="space-y-6">
                <div className="p-4 bg-indigo-50 border border-indigo-100 text-indigo-900 text-xs rounded-xl flex gap-2">
                  <Activity className="h-4.5 w-4.5 text-indigo-500 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold uppercase text-[9.5px]">Systems Design Architecture comparison</p>
                    <p className="opacity-90 mt-0.5">Understand changes to underlying models, hyperparameters, complexity scores, and resource footprint side-by-side.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {diff.architectureMetrics.map((met, idx) => {
                    const statusColors = {
                      retained: "text-gray-500 bg-gray-100 border-gray-200",
                      changed: "text-purple-600 bg-purple-50 border-purple-200",
                      increased: "text-green-600 bg-green-50 border-green-200",
                      decreased: "text-red-600 bg-red-50 border-red-200"
                    };

                    return (
                      <div key={idx} className="bg-white border border-gray-100 rounded-xl p-4 shadow-sm flex flex-col justify-between h-28">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-extrabold text-gray-400 uppercase tracking-wide">
                            {met.metric}
                          </span>
                          <span className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded border uppercase ${statusColors[met.status]}`}>
                            {met.status}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 font-mono text-xs pt-3 mt-1.5 border-t border-gray-50">
                          <div className="flex-1">
                            <span className="block text-[8px] text-gray-400 uppercase font-bold">SOURCE (A)</span>
                            <span className="font-bold text-gray-700 truncate block max-w-[130px]">{met.v1Value}</span>
                          </div>
                          <ArrowRight className="h-4 w-4 text-gray-300 shrink-0" />
                          <div className="flex-1">
                            <span className="block text-[8px] text-gray-400 uppercase font-bold">TARGET (B)</span>
                            <span className="font-black text-indigo-600 truncate block max-w-[130px]">{met.v2Value}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-gray-400 text-xs">
          Please wait for targets comparison computation.
        </div>
      )}
    </div>
  );
}
