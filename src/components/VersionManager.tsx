import React, { useState } from "react";
import {
  GitBranch,
  GitMerge,
  GitPullRequest,
  CheckCircle2,
  Trash2,
  Edit2,
  Copy,
  Plus,
  ArrowRight,
  Sparkles,
  Info,
  Calendar,
  X,
  FileCode,
  Sliders,
  Check,
  AlertTriangle
} from "lucide-react";
import { Prompt, PromptVersion, ModelConfig } from "../types";

interface VersionManagerProps {
  prompt: Prompt;
  onRefresh: () => Promise<void>;
  onSelectActiveVersion: (versionId: string) => Promise<void>;
}

export default function VersionManager({
  prompt,
  onRefresh,
  onSelectActiveVersion,
}: VersionManagerProps) {
  // Branch management states
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>("all");
  const [newBranchName, setNewBranchName] = useState("");
  const [showCreateBranch, setShowCreateBranch] = useState(false);

  // Selected version for details preview
  const [previewVersionId, setPreviewVersionId] = useState<string>(
    prompt.activeVersionId || (prompt.versions[0]?.id ?? "")
  );

  // Editing version metadata states
  const [editingVersionId, setEditingVersionId] = useState<string | null>(null);
  const [editVersionName, setEditVersionName] = useState("");
  const [editBranch, setEditBranch] = useState("");
  const [editChangelog, setEditChangelog] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Duplicating version states
  const [duplicatingVersionId, setDuplicatingVersionId] = useState<string | null>(null);
  const [dupVersionName, setDupVersionName] = useState("");
  const [dupBranch, setDupBranch] = useState("");
  const [isDuplicating, setIsDuplicating] = useState(false);

  // Merging states
  const [showMergePanel, setShowMergePanel] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState("");
  const [mergeTargetId, setMergeTargetId] = useState("");
  const [mergedSys, setMergedSys] = useState("");
  const [mergedTemp, setMergedTemp] = useState("");
  const [mergedChangelog, setMergedChangelog] = useState("");
  const [mergedVersionName, setMergedVersionName] = useState("");
  const [mergedBranch, setMergedBranch] = useState("main");
  const [isMerging, setIsMerging] = useState(false);

  // Gather unique branch names from prompt's versions
  const uniqueBranches = Array.from(
    new Set(prompt.versions.map((v) => v.branch || "main"))
  );

  // Filter versions by selected branch
  const filteredVersions = prompt.versions.filter((v) => {
    if (selectedBranchFilter === "all") return true;
    return (v.branch || "main") === selectedBranchFilter;
  });

  const previewVersion = prompt.versions.find((v) => v.id === previewVersionId) || prompt.versions[0];

  // Actions
  const handleCreateBranch = (e: React.FormEvent) => {
    e.preventDefault();
    const branch = newBranchName.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-");
    if (!branch) return;
    setSelectedBranchFilter(branch);
    setNewBranchName("");
    setShowCreateBranch(false);
  };

  const handleStartEdit = (ver: PromptVersion) => {
    setEditingVersionId(ver.id);
    setEditVersionName(ver.version);
    setEditChangelog(ver.changelog || "");
    setEditBranch(ver.branch || "main");
  };

  const handleSaveEdit = async () => {
    if (!editingVersionId) return;
    setIsSavingEdit(true);
    try {
      const res = await fetch(`/api/prompts/${prompt.id}/versions/${editingVersionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: editVersionName,
          branch: editBranch,
          changelog: editChangelog,
        }),
      });
      if (res.ok) {
        await onRefresh();
        setEditingVersionId(null);
      } else {
        const err = await res.json();
        alert(err.error || "Failed to edit version metadata.");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteVersion = async (versionId: string) => {
    if (prompt.versions.length <= 1) {
      alert("A prompt must have at least one version remaining.");
      return;
    }
    if (!confirm("Are you sure you want to delete this specific prompt version? This cannot be undone.")) {
      return;
    }
    try {
      const res = await fetch(`/api/prompts/${prompt.id}/versions/${versionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        if (previewVersionId === versionId) {
          // Reset preview selection to another existing version
          const remaining = prompt.versions.filter((v) => v.id !== versionId);
          setPreviewVersionId(remaining[0]?.id || "");
        }
        await onRefresh();
      } else {
        const err = await res.json();
        alert(err.error || "Failed to delete version.");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleStartDuplicate = (ver: PromptVersion) => {
    setDuplicatingVersionId(ver.id);
    const parts = ver.version.split(".").map(Number);
    if (parts.length === 3 && !parts.some(isNaN)) {
      setDupVersionName(`${parts[0]}.${parts[1]}.${parts[2] + 1}`);
    } else {
      setDupVersionName(`${ver.version}-copy`);
    }
    setDupBranch(ver.branch || "main");
  };

  const handleExecuteDuplicate = async () => {
    if (!duplicatingVersionId) return;
    setIsDuplicating(true);
    try {
      const res = await fetch(`/api/prompts/${prompt.id}/versions/${duplicatingVersionId}/duplicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetVersionName: dupVersionName,
          targetBranch: dupBranch,
        }),
      });
      if (res.ok) {
        await onRefresh();
        setDuplicatingVersionId(null);
      } else {
        const err = await res.json();
        alert(err.error || "Failed to duplicate version.");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsDuplicating(false);
    }
  };

  const handleStartMerge = () => {
    setShowMergePanel(true);
    // Suggest some initial merge versions if possible
    if (prompt.versions.length >= 2) {
      const otherVersions = prompt.versions.filter((v) => v.id !== prompt.activeVersionId);
      setMergeSourceId(otherVersions[0]?.id || "");
      setMergeTargetId(prompt.activeVersionId);

      // Pre-fill fields with source
      const src = otherVersions[0] || prompt.versions[0];
      setMergedSys(src?.systemInstruction || "");
      setMergedTemp(src?.template || "");
      setMergedVersionName(`merged-${Date.now().toString().slice(-4)}`);
      setMergedChangelog(`Merged version ${src?.version} into target version.`);
    }
  };

  const handleMergeSelectionsChange = (srcId: string, tgtId: string) => {
    setMergeSourceId(srcId);
    setMergeTargetId(tgtId);
    const src = prompt.versions.find((v) => v.id === srcId);
    const tgt = prompt.versions.find((v) => v.id === tgtId);
    if (src && tgt) {
      setMergedSys(src.systemInstruction);
      setMergedTemp(src.template);
      setMergedChangelog(`Merged branch ${src.branch || "main"} (${src.version}) into branch ${tgt.branch || "main"} (${tgt.version})`);
    }
  };

  const handleExecuteMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeSourceId || !mergeTargetId) return;
    setIsMerging(true);
    try {
      const tgt = prompt.versions.find((v) => v.id === mergeTargetId);
      const res = await fetch(`/api/prompts/${prompt.id}/merge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceVersionId: mergeSourceId,
          targetVersionId: mergeTargetId,
          mergedSystemInstruction: mergedSys,
          mergedTemplate: mergedTemp,
          targetVersionName: mergedVersionName,
          targetBranch: mergedBranch,
          changelog: mergedChangelog,
          mergedModelConfig: tgt?.modelConfig,
        }),
      });
      if (res.ok) {
        await onRefresh();
        setShowMergePanel(false);
      } else {
        const err = await res.json();
        alert(err.error || "Merge failed.");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-white select-none overflow-hidden" id="version-manager-workspace">
      {/* Floating Modal for Duplicating */}
      {duplicatingVersionId && (
        <div className="fixed inset-0 bg-gray-900/40 backdrop-blur-sm flex items-center justify-center z-50 p-4" id="duplicate-modal">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 border border-gray-100 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5 uppercase tracking-wide">
                <Copy className="h-4.5 w-4.5 text-purple-600" /> Duplicate Version
              </h3>
              <button onClick={() => setDuplicatingVersionId(null)} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">TARGET VERSION ID</label>
                <input
                  type="text"
                  value={dupVersionName}
                  onChange={(e) => setDupVersionName(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  id="dup-version-name-field"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">TARGET BRANCH</label>
                <input
                  type="text"
                  value={dupBranch}
                  onChange={(e) => setDupBranch(e.target.value)}
                  placeholder="e.g., main, staging, experimental"
                  className="w-full px-3 py-1.5 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  id="dup-branch-field"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setDuplicatingVersionId(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExecuteDuplicate}
                  disabled={isDuplicating}
                  className="px-4 py-2 text-xs font-semibold bg-purple-600 hover:bg-purple-700 text-white rounded-lg shadow-sm"
                  id="confirm-dup-btn"
                >
                  {isDuplicating ? "Duplicating..." : "Duplicate Version"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Modal for Merge Panel Workspace */}
      {showMergePanel && (
        <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4 overflow-y-auto" id="merge-modal">
          <form
            onSubmit={handleExecuteMerge}
            className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-gray-100 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="h-12 border-b border-gray-200 px-6 bg-gray-50 flex justify-between items-center">
              <h3 className="font-bold text-gray-900 text-sm flex items-center gap-2 uppercase tracking-wide">
                <GitMerge className="h-5 w-5 text-indigo-600" /> Version Control Merge Engine
              </h3>
              <button type="button" onClick={() => setShowMergePanel(false)} className="text-gray-400 hover:text-gray-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 p-6 overflow-y-auto space-y-5" id="merge-body">
              {/* Version Select Dropdowns */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-gray-600">SOURCE VERSION (MERGE FROM)</label>
                  <select
                    value={mergeSourceId}
                    onChange={(e) => handleMergeSelectionsChange(e.target.value, mergeTargetId)}
                    className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none"
                    id="merge-source-select"
                  >
                    {prompt.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        Ver {v.version} ({v.branch || "main"}) — {v.changelog.substring(0, 30)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-gray-600">TARGET VERSION (MERGE INTO)</label>
                  <select
                    value={mergeTargetId}
                    onChange={(e) => handleMergeSelectionsChange(mergeSourceId, e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none"
                    id="merge-target-select"
                  >
                    {prompt.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        Ver {v.version} ({v.branch || "main"}) — {v.changelog.substring(0, 30)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Strategy helper info */}
              <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-lg flex gap-2 text-xs text-indigo-800">
                <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Interactive Smart Integration</p>
                  <p className="opacity-90 mt-0.5">
                    Choose properties to retain from the source version, target version, or customize them below before saving. A new version will be created.
                  </p>
                </div>
              </div>

              {/* Merging properties visualizer / editor */}
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">System Instructions Merge Sandbox</label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const src = prompt.versions.find((v) => v.id === mergeSourceId);
                          if (src) setMergedSys(src.systemInstruction);
                        }}
                        className="text-[10px] bg-gray-100 hover:bg-gray-200 text-gray-600 px-2 py-0.5 rounded"
                      >
                        Use Source
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const tgt = prompt.versions.find((v) => v.id === mergeTargetId);
                          if (tgt) setMergedSys(tgt.systemInstruction);
                        }}
                        className="text-[10px] bg-gray-100 hover:bg-gray-200 text-gray-600 px-2 py-0.5 rounded"
                      >
                        Use Target
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={mergedSys}
                    onChange={(e) => setMergedSys(e.target.value)}
                    className="w-full h-24 p-3 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono"
                    id="merged-sys-textarea"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-gray-600 uppercase tracking-wider">Prompt Template Merge Sandbox</label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const src = prompt.versions.find((v) => v.id === mergeSourceId);
                          if (src) setMergedTemp(src.template);
                        }}
                        className="text-[10px] bg-gray-100 hover:bg-gray-200 text-gray-600 px-2 py-0.5 rounded"
                      >
                        Use Source
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const tgt = prompt.versions.find((v) => v.id === mergeTargetId);
                          if (tgt) setMergedTemp(tgt.template);
                        }}
                        className="text-[10px] bg-gray-100 hover:bg-gray-200 text-gray-600 px-2 py-0.5 rounded"
                      >
                        Use Target
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={mergedTemp}
                    onChange={(e) => setMergedTemp(e.target.value)}
                    className="w-full h-28 p-3 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono"
                    id="merged-temp-textarea"
                  />
                </div>

                {/* New version names */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">NEW VERSION ID</label>
                    <input
                      type="text"
                      required
                      value={mergedVersionName}
                      onChange={(e) => setMergedVersionName(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg"
                      id="merged-version-name-field"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 mb-1">TARGET BRANCH</label>
                    <input
                      type="text"
                      required
                      value={mergedBranch}
                      onChange={(e) => setMergedBranch(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg animate-pulse"
                      id="merged-branch-field"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-xs font-semibold text-gray-600 mb-1">COMMIT CHANGELOG</label>
                    <input
                      type="text"
                      required
                      value={mergedChangelog}
                      onChange={(e) => setMergedChangelog(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg"
                      id="merged-changelog-field"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="h-14 border-t border-gray-200 px-6 bg-gray-50 flex justify-end items-center gap-3">
              <button
                type="button"
                onClick={() => setShowMergePanel(false)}
                className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isMerging}
                className="px-5 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-md flex items-center gap-1.5"
                id="submit-merge-btn"
              >
                <GitMerge className="h-4 w-4" />
                {isMerging ? "Committing Merge..." : "Complete Integration & Release"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Primary Layout Grid */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Column: List of version entities */}
        <div className="w-1/2 flex flex-col border-r border-gray-200 overflow-hidden bg-gray-50/50">
          {/* Header toolbar */}
          <div className="p-4 border-b border-gray-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4.5 w-4.5 text-gray-500" />
              <select
                value={selectedBranchFilter}
                onChange={(e) => setSelectedBranchFilter(e.target.value)}
                className="px-2 py-1 bg-gray-50 border border-gray-200 rounded text-xs font-bold text-gray-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                id="select-branch-filter"
              >
                <option value="all">All Branches</option>
                {uniqueBranches.map((br) => (
                  <option key={br} value={br}>
                    Branch: {br}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowCreateBranch(!showCreateBranch)}
                className="p-1 px-2 text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 rounded font-semibold flex items-center gap-1"
                id="btn-trigger-create-branch"
              >
                <Plus className="h-3 w-3" /> Branch
              </button>
              <button
                onClick={handleStartMerge}
                className="p-1 px-2.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white rounded font-bold flex items-center gap-1 shadow-sm"
                id="btn-trigger-merge"
              >
                <GitPullRequest className="h-3 w-3" /> Merge Branches
              </button>
            </div>
          </div>

          {/* Inline Create Branch Row */}
          {showCreateBranch && (
            <form onSubmit={handleCreateBranch} className="p-3 bg-blue-50/50 border-b border-gray-200 flex gap-2 items-center shrink-0">
              <input
                type="text"
                required
                placeholder="branch-name (e.g. experimental-gpt-tone)"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                className="flex-1 px-2.5 py-1 text-xs border border-gray-300 rounded focus:outline-none bg-white font-mono"
                id="new-branch-name-field"
              />
              <button type="submit" className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded">
                Create
              </button>
              <button type="button" onClick={() => setShowCreateBranch(false)} className="text-gray-400">
                <X className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* Versions list */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3" id="versions-scroller">
            {filteredVersions.length === 0 ? (
              <div className="text-center py-12 text-gray-400 text-xs">
                No versions found on branch "{selectedBranchFilter}".
              </div>
            ) : (
              filteredVersions.map((v) => {
                const isActiveTarget = prompt.activeVersionId === v.id;
                const isSelectedForPreview = previewVersionId === v.id;
                const isEditing = editingVersionId === v.id;

                return (
                  <div
                    key={v.id}
                    onClick={() => !isEditing && setPreviewVersionId(v.id)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer relative bg-white ${
                      isSelectedForPreview
                        ? "border-blue-500 shadow-md ring-1 ring-blue-500/10"
                        : "border-gray-100 hover:border-gray-200 shadow-sm"
                    }`}
                    id={`version-card-${v.id}`}
                  >
                    {isEditing ? (
                      <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[9px] font-bold text-gray-400 block uppercase">Version ID</label>
                            <input
                              type="text"
                              value={editVersionName}
                              onChange={(e) => setEditVersionName(e.target.value)}
                              className="w-full px-2 py-1 text-xs border border-gray-300 rounded font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-bold text-gray-400 block uppercase">Branch</label>
                            <input
                              type="text"
                              value={editBranch}
                              onChange={(e) => setEditBranch(e.target.value)}
                              className="w-full px-2 py-1 text-xs border border-gray-300 rounded font-mono"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-[9px] font-bold text-gray-400 block uppercase">Changelog</label>
                          <textarea
                            value={editChangelog}
                            onChange={(e) => setEditChangelog(e.target.value)}
                            className="w-full p-2 text-xs border border-gray-300 rounded h-14 resize-none"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => setEditingVersionId(null)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-gray-500 hover:bg-gray-100 rounded"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={handleSaveEdit}
                            disabled={isSavingEdit}
                            className="px-3 py-1 text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded"
                          >
                            {isSavingEdit ? "Saving..." : "Apply Changes"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Header information */}
                        <div className="flex items-start justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sm text-gray-900 bg-gray-100 px-2 py-0.5 rounded border border-gray-200">
                              v{v.version}
                            </span>
                            <span className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded text-[9px] font-mono font-bold border border-blue-100">
                              {v.branch || "main"}
                            </span>

                            {isActiveTarget && (
                              <span className="flex items-center gap-1 text-[9px] font-bold text-green-600 bg-green-50 border border-green-100 px-2 py-0.5 rounded-full uppercase tracking-wider">
                                <CheckCircle2 className="h-3 w-3" /> Active Release
                              </span>
                            )}
                          </div>

                          {/* Controls bar */}
                          <div className="flex items-center gap-1.5 opacity-0 hover:opacity-100 group-hover:opacity-100 absolute right-3 top-3.5" id="card-controls">
                            {!isActiveTarget && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectActiveVersion(v.id);
                                }}
                                className="p-1 hover:bg-green-50 text-gray-400 hover:text-green-600 rounded"
                                title="Promote as active target"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            )}

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartEdit(v);
                              }}
                              className="p-1 hover:bg-gray-100 text-gray-400 hover:text-blue-500 rounded"
                              title="Edit metadata"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStartDuplicate(v);
                              }}
                              className="p-1 hover:bg-gray-100 text-gray-400 hover:text-purple-500 rounded"
                              title="Duplicate version"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>

                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteVersion(v.id);
                              }}
                              className="p-1 hover:bg-red-50 text-gray-400 hover:text-red-500 rounded"
                              title="Delete version"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Description / changelog */}
                        <p className="text-xs text-gray-600 font-medium line-clamp-2 mb-2">
                          {v.changelog || <span className="text-gray-400 italic">No description provided.</span>}
                        </p>

                        {/* Meta information footer */}
                        <div className="flex items-center justify-between text-[10px] text-gray-400 font-mono pt-1.5 border-t border-gray-50">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(v.createdAt).toLocaleDateString(undefined, {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit",
                            })}
                          </span>
                          <span>Model: {v.modelConfig?.modelName}</span>
                        </div>
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Code Snapshot & Configuration Parameter summary */}
        <div className="w-1/2 flex flex-col overflow-y-auto p-6 space-y-6 bg-white" id="version-detail-pane">
          {previewVersion ? (
            <div className="space-y-5" id="version-preview-details">
              {/* Top summary title */}
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div>
                  <h3 className="font-bold text-gray-900 text-sm uppercase tracking-wide">Version Snapshot</h3>
                  <p className="text-xs text-gray-400 mt-0.5">Parameters for Ver {previewVersion.version} ({previewVersion.branch || "main"})</p>
                </div>

                <div className="flex items-center gap-2">
                  {prompt.activeVersionId !== previewVersion.id && (
                    <button
                      onClick={() => onSelectActiveVersion(previewVersion.id)}
                      className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition-all"
                      id="btn-rollback"
                    >
                      <Check className="h-3.5 w-3.5" /> Promote to Active (Rollback)
                    </button>
                  )}
                </div>
              </div>

              {/* Configurations parameters */}
              <div className="p-4 bg-gray-50 rounded-xl space-y-2.5">
                <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1">
                  <Sliders className="h-3.5 w-3.5 text-gray-500" /> Model Configurations Settings
                </h4>
                <div className="grid grid-cols-2 gap-4 text-xs font-mono text-gray-700">
                  <div>
                    <span className="text-gray-400 block text-[9px] uppercase font-bold">MODEL NAME</span>
                    <span className="font-bold">{previewVersion.modelConfig?.modelName}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[9px] uppercase font-bold">TEMPERATURE</span>
                    <span className="font-bold">{previewVersion.modelConfig?.temperature}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[9px] uppercase font-bold">MAX OUT TOKENS</span>
                    <span className="font-bold">{previewVersion.modelConfig?.maxOutputTokens || "Auto"}</span>
                  </div>
                  <div>
                    <span className="text-gray-400 block text-[9px] uppercase font-bold">TAGS/VARS COUNT</span>
                    <span className="font-bold">{previewVersion.variables?.length || 0} variables</span>
                  </div>
                </div>
              </div>

              {/* Directives view */}
              <div className="space-y-1.5">
                <h4 className="text-[10px] font-bold text-blue-500 uppercase tracking-wider flex items-center gap-1">
                  <FileCode className="h-3.5 w-3.5" /> System Directives
                </h4>
                <div className="p-4 bg-gray-900 text-gray-100 rounded-xl font-mono text-xs leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto select-text">
                  {previewVersion.systemInstruction || <span className="text-gray-500 italic">[Empty system directives]</span>}
                </div>
              </div>

              {/* Template view */}
              <div className="space-y-1.5">
                <h4 className="text-[10px] font-bold text-purple-500 uppercase tracking-wider flex items-center gap-1">
                  <FileCode className="h-3.5 w-3.5" /> Prompt Template Body
                </h4>
                <div className="p-4 bg-gray-900 text-gray-100 rounded-xl font-mono text-xs leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto select-text">
                  {previewVersion.template || <span className="text-gray-500 italic">[Empty prompt template body]</span>}
                </div>
              </div>

              {/* Variables preview list */}
              {previewVersion.variables && previewVersion.variables.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Required Input parameters</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {previewVersion.variables.map((variable) => (
                      <span key={variable} className="px-2 py-0.5 bg-blue-50 text-blue-600 border border-blue-100 rounded text-[11px] font-mono font-bold">
                        {variable}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center text-gray-400 p-6">
              <GitBranch className="h-10 w-10 text-gray-300 mb-2 animate-bounce" />
              <p className="text-xs">Select a version on the left to inspect its active snapshot directives.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
