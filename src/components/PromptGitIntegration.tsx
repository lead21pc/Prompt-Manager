import React, { useState, useEffect } from "react";
import { 
  GitBranch, GitCommit, GitPullRequest, GitMerge, Settings, HelpCircle, Plus, Link as LinkIcon, 
  RefreshCw, Check, CheckCircle2, ChevronRight, AlertTriangle, ArrowRight, Download, Eye, Globe
} from "lucide-react";
import { Prompt, PromptVersion, GitCommit as GitCommitType, GitBranch as GitBranchType, GitRepository as GitRepositoryType, GitIntegrationState } from "../types";

interface PromptGitIntegrationProps {
  prompts: Prompt[];
  onRefreshPrompts: () => Promise<void>;
}

export default function PromptGitIntegration({ prompts, onRefreshPrompts }: PromptGitIntegrationProps) {
  const [gitState, setGitState] = useState<GitIntegrationState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Compare states
  const [compareV1, setCompareV1] = useState<string>("");
  const [compareV2, setCompareV2] = useState<string>("");
  const [compareResult, setCompareResult] = useState<any>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState<boolean>(false);

  // Repo import states
  const [importName, setImportName] = useState<string>("");
  const [importUrl, setImportUrl] = useState<string>("");
  const [importBranch, setImportBranch] = useState<string>("main");
  const [importing, setImporting] = useState<boolean>(false);
  const [importSuccess, setImportSuccess] = useState<boolean>(false);

  // New branch states
  const [newBranchName, setNewBranchName] = useState<string>("");
  const [showCreateBranch, setShowCreateBranch] = useState<boolean>(false);

  // New manual commit states
  const [commitMessage, setCommitMessage] = useState<string>("");
  const [showCreateCommit, setShowCreateCommit] = useState<boolean>(false);

  // Link version states
  const [linkingCommitSha, setLinkingCommitSha] = useState<string | null>(null);
  const [linkingPromptId, setLinkingPromptId] = useState<string>("");
  const [linkingVersionId, setLinkingVersionId] = useState<string>("");

  const [activeRightTab, setActiveRightTab] = useState<"compare" | "import">("compare");

  const fetchGitState = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/git/state");
      if (!res.ok) throw new Error("Failed to load Git Integration state.");
      const data = await res.json();
      setGitState(data);
      
      // Auto-populate default compare revisions if available
      if (data.commits && data.commits.length >= 2) {
        setCompareV1(data.commits[1].sha);
        setCompareV2(data.commits[0].sha);
      } else if (data.branches && data.branches.length > 0) {
        setCompareV1("main");
      }
    } catch (err: any) {
      setError(err.message || "Unknown error loading Git state");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGitState();
  }, []);

  const handleUpdateGitSettings = async (updates: Partial<GitIntegrationState>) => {
    try {
      const res = await fetch("/api/git/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates)
      });
      if (!res.ok) throw new Error("Failed to save Git settings.");
      const data = await res.json();
      setGitState(data);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchName.trim()) return;

    try {
      const res = await fetch("/api/git/branch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newBranchName.trim() })
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to create branch");
      }
      const data = await res.json();
      setGitState(data);
      setNewBranchName("");
      setShowCreateBranch(false);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCreateCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitMessage.trim()) return;

    try {
      const res = await fetch("/api/git/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: commitMessage.trim() })
      });
      if (!res.ok) throw new Error("Failed to create commit");
      await res.json();
      setCommitMessage("");
      setShowCreateCommit(false);
      await fetchGitState();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleLinkVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkingCommitSha || !linkingPromptId || !linkingVersionId) return;

    try {
      const res = await fetch("/api/git/link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commitSha: linkingCommitSha,
          promptId: linkingPromptId,
          versionId: linkingVersionId
        })
      });
      if (!res.ok) throw new Error("Failed to link prompt version to commit");
      await res.json();
      setLinkingCommitSha(null);
      setLinkingPromptId("");
      setLinkingVersionId("");
      await fetchGitState();
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleCompareRevisions = async () => {
    if (!compareV1 || !compareV2) return;
    try {
      setIsComparing(true);
      setCompareError(null);
      setCompareResult(null);

      const res = await fetch(`/api/git/compare?v1=${encodeURIComponent(compareV1)}&v2=${encodeURIComponent(compareV2)}`);
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to compare git revisions");
      }
      const data = await res.json();
      setCompareResult(data);
    } catch (err: any) {
      setCompareError(err.message || "Unknown error during revision comparison");
    } finally {
      setIsComparing(false);
    }
  };

  const handleImportRepository = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;

    try {
      setImporting(true);
      setImportSuccess(false);
      const res = await fetch("/api/git/repo/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: importName.trim() || undefined,
          url: importUrl.trim(),
          defaultBranch: importBranch.trim() || undefined
        })
      });
      if (!res.ok) throw new Error("Failed to import remote Git repository");
      await res.json();
      
      setImportSuccess(true);
      setImportName("");
      setImportUrl("");
      
      // Refresh both local git state and parent prompts list
      await Promise.all([fetchGitState(), onRefreshPrompts()]);
    } catch (err: any) {
      alert(err.message);
    } finally {
      setImporting(false);
    }
  };

  const selectedLinkingPrompt = prompts.find(p => p.id === linkingPromptId);

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50/50 overflow-hidden" id="git-workspace">
      
      {/* Title Header area */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4 select-none">
        <div>
          <span className="text-[9px] font-black uppercase tracking-widest text-blue-600 block">Development Infrastructure</span>
          <h2 className="text-sm font-extrabold text-gray-800 uppercase tracking-wide flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-blue-500 animate-pulse" />
            Git Version Control Integration
          </h2>
        </div>

        {/* Git settings controls */}
        {gitState && (
          <div className="flex items-center gap-4">
            {/* Auto Commit Toggle */}
            <div className="flex items-center gap-2 bg-gray-50 border border-gray-100 rounded-xl px-3 py-1.5">
              <span className="text-[10px] font-black text-gray-400 uppercase">Auto Commit</span>
              <button
                onClick={() => handleUpdateGitSettings({ autoCommitEnabled: !gitState.autoCommitEnabled })}
                className={`w-9 h-5 rounded-full p-0.5 transition-colors duration-200 focus:outline-none cursor-pointer ${
                  gitState.autoCommitEnabled ? "bg-emerald-500" : "bg-gray-300"
                }`}
              >
                <div className={`bg-white w-4 h-4 rounded-full shadow-sm transform transition-transform duration-200 ${
                  gitState.autoCommitEnabled ? "translate-x-4" : "translate-x-0"
                }`} />
              </button>
            </div>

            <button
              onClick={fetchGitState}
              className="p-2 bg-white hover:bg-gray-50 border border-gray-200 rounded-xl text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
              title="Refresh repository state"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center space-y-3">
          <RefreshCw className="h-8 w-8 text-blue-500 animate-spin" />
          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Syncing Local Git Cache...</span>
        </div>
      ) : error ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 space-y-4 text-center">
          <AlertTriangle className="h-10 w-10 text-amber-500 animate-bounce" />
          <p className="text-xs text-gray-500 max-w-sm font-bold">{error}</p>
          <button
            onClick={fetchGitState}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg cursor-pointer"
          >
            Retry Git Handshake
          </button>
        </div>
      ) : !gitState ? null : (
        <div className="flex-1 flex overflow-hidden">
          
          {/* Left panel: Commits and timeline */}
          <div className="w-110 border-r border-gray-200 bg-white flex flex-col overflow-hidden shrink-0">
            
            {/* Branch display list and creation trigger */}
            <div className="p-4 border-b border-gray-200 bg-gray-50/50 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[9px] font-extrabold text-gray-400 uppercase tracking-wider block">Branch Context</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <GitBranch className="h-4 w-4 text-gray-500" />
                    <select
                      value={gitState.activeBranch}
                      onChange={(e) => handleUpdateGitSettings({ activeBranch: e.target.value })}
                      className="text-xs font-extrabold text-gray-800 bg-transparent border-none focus:ring-0 p-0 cursor-pointer focus:outline-none"
                    >
                      {gitState.branches.map(b => (
                        <option key={b.name} value={b.name}>
                          {b.name} {b.isDefault ? "(default)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  onClick={() => setShowCreateBranch(!showCreateBranch)}
                  className="px-2 py-1 bg-white hover:bg-gray-50 border border-gray-200 rounded text-[10px] font-bold text-gray-600 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  New Branch
                </button>
              </div>

              {/* Expandable New Branch Form */}
              {showCreateBranch && (
                <form onSubmit={handleCreateBranch} className="bg-white border border-gray-200 p-3 rounded-xl space-y-2.5 shadow-sm animate-fade-in">
                  <div>
                    <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Branch Name</label>
                    <input
                      type="text"
                      required
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="e.g. feature/rem-diagnostic"
                      className="w-full text-xs border border-gray-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowCreateBranch(false)}
                      className="px-2 py-1.5 border border-gray-100 rounded-lg text-[10px] font-bold text-gray-500 hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      Create & Switch
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Commits Tree Timeline */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col">
              
              <div className="flex items-center justify-between mb-4">
                <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">
                  Timeline History ({gitState.commits.length} commits)
                </span>

                <button
                  onClick={() => setShowCreateCommit(!showCreateCommit)}
                  className="px-2 py-1 bg-gray-50 hover:bg-gray-100 rounded text-[10px] font-bold text-gray-600 flex items-center gap-1 cursor-pointer"
                >
                  <GitCommit className="h-3 w-3" />
                  Create Commit
                </button>
              </div>

              {/* Expandable manual commit form */}
              {showCreateCommit && (
                <form onSubmit={handleCreateCommit} className="bg-gray-50 border border-gray-200 p-3 rounded-xl mb-4 space-y-2.5">
                  <div>
                    <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Commit Message</label>
                    <input
                      type="text"
                      required
                      value={commitMessage}
                      onChange={(e) => setCommitMessage(e.target.value)}
                      placeholder="e.g. docs: refine safety rules"
                      className="w-full text-xs bg-white border border-gray-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowCreateCommit(false)}
                      className="px-2 py-1.5 border border-gray-100 rounded-lg text-[10px] font-bold text-gray-500 hover:bg-gray-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      Commit Changes
                    </button>
                  </div>
                </form>
              )}

              {/* Commit Nodes rendering */}
              <div className="relative border-l-2 border-gray-100 pl-4 space-y-6">
                {gitState.commits.map((commit, idx) => {
                  const linkedPrompt = prompts.find(p => p.id === commit.promptId);
                  const linkedVer = linkedPrompt?.versions.find(v => v.id === commit.linkedVersionId);
                  const isActiveCompareTarget = compareV1 === commit.sha || compareV2 === commit.sha;

                  return (
                    <div key={commit.sha} className="relative group select-text">
                      
                      {/* Timeline dot */}
                      <span className={`absolute -left-[25px] top-1.5 w-4 h-4 rounded-full border-2 bg-white flex items-center justify-center transition-all ${
                        isActiveCompareTarget 
                          ? "border-blue-600 ring-4 ring-blue-50 scale-110" 
                          : "border-gray-300 group-hover:border-gray-500"
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isActiveCompareTarget ? "bg-blue-600" : "bg-gray-300"}`} />
                      </span>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold text-gray-400 bg-gray-50 border border-gray-100 rounded-lg px-1.5 py-0.5 select-all">
                            {commit.sha.slice(0, 7)}
                          </span>
                          <span className="text-[9px] font-bold text-gray-400">
                            {new Date(commit.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>

                        <h4 className="text-xs font-bold text-gray-800 leading-normal">
                          {commit.message}
                        </h4>

                        <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
                          <span className="font-extrabold">{commit.author}</span>
                          <span>•</span>
                          <span>{new Date(commit.date).toLocaleDateString()}</span>
                        </div>

                        {/* Associated/Linked prompt section */}
                        {linkedPrompt && linkedVer ? (
                          <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg p-2 flex items-center justify-between gap-2 mt-1.5">
                            <div className="overflow-hidden">
                              <span className="text-[8px] font-extrabold text-emerald-600 uppercase block tracking-wider">Linked Prompt Version</span>
                              <span className="text-[10px] text-gray-700 font-extrabold block truncate">{linkedPrompt.name}</span>
                              <span className="text-[9px] font-mono font-bold text-emerald-700 block">Version: {linkedVer.version}</span>
                            </div>
                            <button
                              onClick={() => {
                                setLinkingCommitSha(commit.sha);
                                setLinkingPromptId(commit.promptId || "");
                                setLinkingVersionId(commit.linkedVersionId || "");
                              }}
                              className="px-1.5 py-0.5 bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-50 rounded text-[9px] font-bold shrink-0 cursor-pointer"
                            >
                              Relink
                            </button>
                          </div>
                        ) : (
                          <div className="pt-1.5">
                            {linkingCommitSha === commit.sha ? (
                              <form onSubmit={handleLinkVersion} className="bg-blue-50/30 border border-blue-100 p-2.5 rounded-lg space-y-2">
                                <div className="space-y-1">
                                  <label className="text-[8px] font-extrabold text-blue-600 uppercase block tracking-wide">Target Prompt</label>
                                  <select
                                    required
                                    value={linkingPromptId}
                                    onChange={(e) => {
                                      setLinkingPromptId(e.target.value);
                                      setLinkingVersionId("");
                                    }}
                                    className="w-full text-[10px] font-bold border border-gray-200 rounded p-1 focus:outline-none"
                                  >
                                    <option value="">-- Select prompt --</option>
                                    {prompts.map(p => (
                                      <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                  </select>
                                </div>

                                {selectedLinkingPrompt && (
                                  <div className="space-y-1">
                                    <label className="text-[8px] font-extrabold text-blue-600 uppercase block tracking-wide">Target Version</label>
                                    <select
                                      required
                                      value={linkingVersionId}
                                      onChange={(e) => setLinkingVersionId(e.target.value)}
                                      className="w-full text-[10px] font-bold border border-gray-200 rounded p-1 focus:outline-none"
                                    >
                                      <option value="">-- Select version --</option>
                                      {selectedLinkingPrompt.versions.map(v => (
                                        <option key={v.id} value={v.id}>{v.version} ({v.changelog})</option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                <div className="flex justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setLinkingCommitSha(null)}
                                    className="px-1.5 py-1 bg-white border border-gray-200 rounded text-[9px] font-bold text-gray-500 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    disabled={!linkingPromptId || !linkingVersionId}
                                    className="px-2 py-1 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 text-white rounded text-[9px] font-bold cursor-pointer"
                                  >
                                    Save Link
                                  </button>
                                </div>
                              </form>
                            ) : (
                              <button
                                onClick={() => setLinkingCommitSha(commit.sha)}
                                className="px-2 py-1 border border-dashed border-gray-200 text-gray-400 hover:text-blue-600 hover:border-blue-200 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <LinkIcon className="h-3 w-3" />
                                Link Prompt Version
                              </button>
                            )}
                          </div>
                        )}

                        {/* Set as Compare target helpers */}
                        <div className="flex gap-2 pt-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => {
                              setCompareV1(commit.sha);
                              if (activeRightTab !== "compare") setActiveRightTab("compare");
                            }}
                            className="text-[9px] font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            Set Compare Base (A)
                          </button>
                          <span className="text-[9px] text-gray-300">|</span>
                          <button
                            onClick={() => {
                              setCompareV2(commit.sha);
                              if (activeRightTab !== "compare") setActiveRightTab("compare");
                            }}
                            className="text-[9px] font-bold text-blue-600 hover:underline cursor-pointer"
                          >
                            Set Compare Target (B)
                          </button>
                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>

            </div>
          </div>

          {/* Right Panel: Repository Actions & Side-by-side Revision Compare */}
          <div className="flex-1 flex flex-col overflow-hidden bg-gray-50/50">
            
            {/* Tab selection */}
            <div className="bg-white border-b border-gray-200 px-6 py-3 shrink-0 flex items-center justify-between select-none">
              <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl">
                <button
                  onClick={() => setActiveRightTab("compare")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeRightTab === "compare"
                      ? "bg-white text-gray-900 shadow-sm font-black"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  Side-by-Side Compare
                </button>
                <button
                  onClick={() => setActiveRightTab("import")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeRightTab === "import"
                      ? "bg-white text-gray-900 shadow-sm font-black"
                      : "text-gray-500 hover:text-gray-800"
                  }`}
                >
                  Import Repository
                </button>
              </div>

              {activeRightTab === "compare" && (
                <button
                  onClick={handleCompareRevisions}
                  disabled={!compareV1 || !compareV2 || isComparing}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200 text-white font-bold text-xs rounded-lg cursor-pointer flex items-center gap-1.5 transition-colors"
                >
                  {isComparing ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      Computing Diff...
                    </>
                  ) : (
                    <>
                      <GitMerge className="h-3.5 w-3.5" />
                      Compare Revisions
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Sub-tab content */}
            <div className="flex-1 overflow-y-auto p-6">
              
              {activeRightTab === "compare" ? (
                <div className="space-y-6">
                  
                  {/* Revision pickers */}
                  <div className="grid grid-cols-2 gap-4 bg-white p-4 rounded-2xl border border-gray-200 shadow-sm">
                    <div>
                      <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Base revision (A)</label>
                      <select
                        value={compareV1}
                        onChange={(e) => setCompareV1(e.target.value)}
                        className="w-full text-xs font-bold border border-gray-200 rounded-lg p-2 focus:outline-none"
                      >
                        <option value="">-- Select Base --</option>
                        <optgroup label="Branches">
                          {gitState.branches.map(b => (
                            <option key={`b1-${b.name}`} value={b.name}>{b.name}</option>
                          ))}
                        </optgroup>
                        <optgroup label="Commits">
                          {gitState.commits.map(c => (
                            <option key={`c1-${c.sha}`} value={c.sha}>{c.message} ({c.sha.slice(0,7)})</option>
                          ))}
                        </optgroup>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Target revision (B)</label>
                      <select
                        value={compareV2}
                        onChange={(e) => setCompareV2(e.target.value)}
                        className="w-full text-xs font-bold border border-gray-200 rounded-lg p-2 focus:outline-none"
                      >
                        <option value="">-- Select Target --</option>
                        <optgroup label="Branches">
                          {gitState.branches.map(b => (
                            <option key={`b2-${b.name}`} value={b.name}>{b.name}</option>
                          ))}
                        </optgroup>
                        <optgroup label="Commits">
                          {gitState.commits.map(c => (
                            <option key={`c2-${c.sha}`} value={c.sha}>{c.message} ({c.sha.slice(0,7)})</option>
                          ))}
                        </optgroup>
                      </select>
                    </div>
                  </div>

                  {/* Comparer output content */}
                  {isComparing ? (
                    <div className="flex flex-col items-center justify-center p-12 space-y-3 bg-white border border-gray-200 rounded-2xl">
                      <RefreshCw className="h-6 w-6 text-blue-500 animate-spin" />
                      <span className="text-xs text-gray-400 font-bold uppercase tracking-wider">Parsing code diff sequences...</span>
                    </div>
                  ) : compareError ? (
                    <div className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl space-y-1.5">
                      <div className="flex items-center gap-1.5 font-bold text-xs uppercase tracking-wide">
                        <AlertTriangle className="h-4 w-4 text-red-600" />
                        Comparison Failure
                      </div>
                      <p className="text-xs leading-relaxed">{compareError}</p>
                    </div>
                  ) : compareResult ? (
                    <div className="space-y-6">
                      
                      {/* Comparison overview banner */}
                      <div className="bg-white border border-gray-200 p-4 rounded-2xl flex items-center justify-between shadow-sm">
                        <div>
                          <span className="text-[8px] font-extrabold text-blue-600 uppercase block tracking-wider">Common Parent Scope</span>
                          <h3 className="text-sm font-extrabold text-gray-800 uppercase tracking-wide">{compareResult.promptName}</h3>
                          <span className="text-[10px] font-mono font-bold text-gray-400 block mt-0.5">
                            Revisions: {compareResult.v1Version} ➔ {compareResult.v2Version}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-gray-400 font-mono bg-gray-100 p-1 rounded">
                            {compareResult.commit1.sha.slice(0, 7)}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-gray-400" />
                          <span className="text-xs font-bold text-blue-600 font-mono bg-blue-50 p-1 rounded border border-blue-100">
                            {compareResult.commit2.sha.slice(0, 7)}
                          </span>
                        </div>
                      </div>

                      {/* Side-by-side prompt diff sections */}
                      <div className="space-y-4 select-text">
                        
                        {/* System instructions diff visualizer */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">System Instructions Diff</span>
                          <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm font-mono text-[11px] leading-relaxed max-h-72 overflow-y-auto whitespace-pre-wrap">
                            {compareResult.systemInstructionDiff.map((segment: any, sIdx: number) => (
                              <span
                                key={`sys-s-${sIdx}`}
                                className={
                                  segment.type === "added" 
                                    ? "bg-emerald-100 text-emerald-800 font-black px-0.5" 
                                    : segment.type === "removed" 
                                      ? "bg-red-100 text-red-800 line-through px-0.5" 
                                      : "text-gray-700"
                                }
                              >
                                {segment.text}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Prompt templates diff visualizer */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">User Template Diff</span>
                          <div className="bg-white border border-gray-200 rounded-2xl p-4 shadow-sm font-mono text-[11px] leading-relaxed max-h-72 overflow-y-auto whitespace-pre-wrap">
                            {compareResult.templateDiff.map((segment: any, sIdx: number) => (
                              <span
                                key={`tpl-s-${sIdx}`}
                                className={
                                  segment.type === "added" 
                                    ? "bg-emerald-100 text-emerald-800 font-black px-0.5" 
                                    : segment.type === "removed" 
                                      ? "bg-red-100 text-red-800 line-through px-0.5" 
                                      : "text-gray-700"
                                }
                              >
                                {segment.text}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Variables and configurations differences tables */}
                        <div className="grid grid-cols-2 gap-4">
                          
                          {/* Variables changed */}
                          <div className="space-y-1.5">
                            <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">Variable Actions</span>
                            <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-sm space-y-2 max-h-40 overflow-y-auto">
                              {compareResult.variableChanges.map((v: any, vIdx: number) => (
                                <div key={`var-${vIdx}`} className="flex items-center justify-between text-xs font-bold font-mono">
                                  <span className="text-gray-600">{v.name}</span>
                                  <span className={`text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded ${
                                    v.status === "added" 
                                      ? "bg-emerald-50 text-emerald-600 border border-emerald-100" 
                                      : v.status === "removed" 
                                        ? "bg-red-50 text-red-600 border border-red-100" 
                                        : "bg-gray-50 text-gray-400"
                                  }`}>
                                    {v.status}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Configuration parameters */}
                          <div className="space-y-1.5">
                            <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">Config Tuning Difference</span>
                            <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-sm space-y-2 max-h-40 overflow-y-auto">
                              {compareResult.configChanges.length > 0 ? (
                                compareResult.configChanges.map((cfg: any, cIdx: number) => (
                                  <div key={`cfg-${cIdx}`} className="space-y-0.5 text-xs">
                                    <span className="font-extrabold text-gray-500 uppercase text-[9px] block tracking-wide">{cfg.parameter}</span>
                                    <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold">
                                      <span className="text-gray-400">{cfg.v1Value}</span>
                                      <ArrowRight className="h-3 w-3 text-gray-300" />
                                      <span className="text-blue-600 font-extrabold">{cfg.v2Value}</span>
                                    </div>
                                  </div>
                                ))
                              ) : (
                                <span className="text-[10px] font-bold text-gray-400 block p-2 text-center uppercase tracking-wider">
                                  Configs remain identical
                                </span>
                              )}
                            </div>
                          </div>

                        </div>

                      </div>

                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center p-12 bg-white border border-gray-200 rounded-2xl text-center space-y-2">
                      <GitPullRequest className="h-8 w-8 text-gray-300 animate-pulse" />
                      <p className="text-xs text-gray-400 font-bold uppercase tracking-wider">Select and compare revisions to view code diffs</p>
                    </div>
                  )}

                </div>
              ) : (
                <div className="max-w-md mx-auto bg-white border border-gray-200 rounded-2xl p-6 shadow-sm space-y-5 animate-fade-in">
                  
                  <div className="text-center space-y-1.5 select-none">
                    <Globe className="h-10 w-10 text-blue-500 mx-auto animate-bounce" />
                    <h3 className="text-sm font-extrabold text-gray-800 uppercase tracking-wide">Import Prompt Templates</h3>
                    <p className="text-[11px] text-gray-400 leading-normal">
                      Connect remote GitHub repositories, import production templates, and backfill full commit timelines instantly!
                    </p>
                  </div>

                  {importSuccess && (
                    <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xl flex items-center gap-2.5">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                      <div className="text-xs text-emerald-800 leading-relaxed">
                        <span className="font-extrabold block">Import Complete!</span>
                        AeroSuite flight diagnostics prompt variables & commits linked successfully.
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleImportRepository} className="space-y-4">
                    <div>
                      <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Repository Name</label>
                      <input
                        type="text"
                        value={importName}
                        onChange={(e) => setImportName(e.target.value)}
                        placeholder="e.g. smart-flight-diagnostics"
                        className="w-full text-xs border border-gray-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Git Repository URL</label>
                      <input
                        type="url"
                        required
                        value={importUrl}
                        onChange={(e) => setImportUrl(e.target.value)}
                        placeholder="https://github.com/aerotech-corp/smart-flight-diagnostics.git"
                        className="w-full text-xs border border-gray-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Target Branch</label>
                        <input
                          type="text"
                          required
                          value={importBranch}
                          onChange={(e) => setImportBranch(e.target.value)}
                          placeholder="main"
                          className="w-full text-xs border border-gray-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-1">Security Authentication</label>
                        <input
                          type="password"
                          disabled
                          placeholder="•••••••••••••• (Public)"
                          className="w-full text-xs bg-gray-50 border border-gray-200 rounded-lg p-2 cursor-not-allowed text-gray-400"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={importing || !importUrl}
                      className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-200 text-white font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      {importing ? (
                        <>
                          <RefreshCw className="h-4 w-4 animate-spin" />
                          Analyzing telemetry remote files...
                        </>
                      ) : (
                        <>
                          <Download className="h-4 w-4" />
                          Clone & Import Prompts
                        </>
                      )}
                    </button>
                  </form>

                  {gitState.repositories.length > 0 && (
                    <div className="pt-4 border-t border-gray-100">
                      <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider block mb-2">Imported Repositories</span>
                      <div className="space-y-2">
                        {gitState.repositories.map(repo => (
                          <div key={repo.id} className="bg-gray-50/50 border border-gray-100 p-2.5 rounded-xl flex items-center justify-between gap-3 text-xs">
                            <div className="overflow-hidden">
                              <span className="font-extrabold text-gray-700 block truncate">{repo.name}</span>
                              <span className="font-mono text-[9px] text-gray-400 block truncate">{repo.url}</span>
                            </div>
                            <span className="text-[8px] font-mono font-bold text-gray-400 uppercase shrink-0">
                              {repo.defaultBranch}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </div>
              )}

            </div>
          </div>

        </div>
      )}

    </div>
  );
}
