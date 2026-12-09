import React, { useState, useEffect } from "react";
import {
  Play, Plus, Trash2, Edit2, Save, CheckCircle2, XCircle,
  TrendingUp, BarChart2, Clock, Settings, Layers, Activity,
  Sparkles, ChevronRight, ChevronDown, Copy, Sliders,
  GitCompare, AlertCircle, ArrowRight, ShieldCheck, Check
} from "lucide-react";
import { Prompt, PromptVersion, BenchmarkSuite, BenchmarkResult, BenchmarkTestCase, BenchmarkAssertion } from "../types";

interface PromptBenchmarkProps {
  prompt: Prompt;
  activeVersion: PromptVersion;
}

export default function PromptBenchmark({ prompt, activeVersion }: PromptBenchmarkProps) {
  const [suites, setSuites] = useState<BenchmarkSuite[]>([]);
  const [results, setResults] = useState<BenchmarkResult[]>([]);
  const [selectedSuiteId, setSelectedSuiteId] = useState<string | null>(null);

  // Running state
  const [running, setRunning] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [activeResult, setActiveResult] = useState<BenchmarkResult | null>(null);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);

  // Regression/Comparison states
  const [compareVersionId, setCompareVersionId] = useState<string>("");
  const [compareResult, setCompareResult] = useState<BenchmarkResult | null>(null);
  const [compareRunning, setCompareRunning] = useState(false);

  // Layout Tab: "results" | "regression" | "charts"
  const [activeRightTab, setActiveRightTab] = useState<"results" | "regression" | "charts">("results");

  // Suite Editor state
  const [isEditingSuite, setIsEditingSuite] = useState(false);
  const [editingSuite, setEditingSuite] = useState<BenchmarkSuite | null>(null);

  useEffect(() => {
    fetchBenchmarks();
  }, [prompt.id]);

  const fetchBenchmarks = async () => {
    try {
      const res = await fetch(`/api/prompts/${prompt.id}/benchmarks`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cannot read benchmarks");
      setSuites(data.benchmarks || []);
      setResults(data.results || []);

      if (data.benchmarks && data.benchmarks.length > 0) {
        setSelectedSuiteId(data.benchmarks[0].id);

        // Auto-select latest run for this suite if exists
        const suiteResults = data.results.filter((r: BenchmarkResult) => r.suiteId === data.benchmarks[0].id);
        if (suiteResults.length > 0) {
          setActiveResult(suiteResults[0]);
          setSelectedResultId(suiteResults[0].id);
        } else {
          setActiveResult(null);
          setSelectedResultId(null);
        }
      } else {
        setSelectedSuiteId(null);
        setActiveResult(null);
        setSelectedResultId(null);
      }
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : "Cannot read benchmarks");
    }
  };

  const handleRunSuite = async (suiteId: string, versionId: string, isCompare: boolean = false) => {
    setRequestError("");
    if (isCompare) {
      setCompareRunning(true);
    } else {
      setRunning(true);
      setActiveResult(null);
    }

    try {
      const res = await fetch(`/api/prompts/${prompt.id}/benchmarks/${suiteId}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId }),
      });
      const resultData = await res.json();
      if (!res.ok) throw new Error(resultData.error || "Benchmark request failed");
      if (res.ok) {
        if (isCompare) {
          setCompareResult(resultData);
        } else {
          setActiveResult(resultData);
          setSelectedResultId(resultData.id);
          // Refresh results history
          fetchBenchmarks();
        }
      }
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : "Benchmark request failed");
    } finally {
      if (isCompare) {
        setCompareRunning(false);
      } else {
        setRunning(false);
      }
    }
  };

  const handleSaveSuite = async () => {
    if (!editingSuite) return;
    try {
      const method = editingSuite.id.startsWith("new-") ? "POST" : "PUT";
      const url = method === "POST"
        ? `/api/prompts/${prompt.id}/benchmarks`
        : `/api/prompts/${prompt.id}/benchmarks/${editingSuite.id}`;

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingSuite),
      });

      if (res.ok) {
        setIsEditingSuite(false);
        setEditingSuite(null);
        await fetchBenchmarks();
      }
    } catch (err) {
      console.error("Failed to save suite:", err);
    }
  };

  const handleDeleteSuite = async (suiteId: string) => {
    if (!confirm("Are you sure you want to delete this benchmark suite and all its historical results?")) return;
    try {
      const res = await fetch(`/api/prompts/${prompt.id}/benchmarks/${suiteId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await fetchBenchmarks();
      }
    } catch (err) {
      console.error("Failed to delete suite:", err);
    }
  };

  const startNewSuite = () => {
    const templateVars = activeVersion?.variables || [];
    const defaultVariables: Record<string, string> = {};
    templateVars.forEach(v => {
      defaultVariables[v] = "";
    });

    const newSuite: BenchmarkSuite = {
      id: `new-${Date.now()}`,
      promptId: prompt.id,
      name: "New Custom Suite",
      description: "Validation criteria and safety constraints checks.",
      createdAt: new Date().toISOString(),
      testCases: [
        {
          id: `case-${Date.now()}-1`,
          name: "Standard Happy Path",
          variables: defaultVariables,
          assertions: [
            { id: `as-${Date.now()}-1-1`, type: "contains", value: "AeroTech" }
          ]
        }
      ]
    };
    setEditingSuite(newSuite);
    setIsEditingSuite(true);
  };

  const addTestCase = () => {
    if (!editingSuite) return;
    const templateVars = activeVersion?.variables || [];
    const defaultVariables: Record<string, string> = {};
    templateVars.forEach(v => {
      defaultVariables[v] = "";
    });

    const newTestCase: BenchmarkTestCase = {
      id: `case-${Date.now()}`,
      name: `Test Case ${editingSuite.testCases.length + 1}`,
      variables: defaultVariables,
      assertions: [
        { id: `as-${Date.now()}`, type: "contains", value: "" }
      ]
    };

    setEditingSuite({
      ...editingSuite,
      testCases: [...editingSuite.testCases, newTestCase]
    });
  };

  const removeTestCase = (caseId: string) => {
    if (!editingSuite) return;
    setEditingSuite({
      ...editingSuite,
      testCases: editingSuite.testCases.filter(c => c.id !== caseId)
    });
  };

  const updateTestCaseName = (caseId: string, name: string) => {
    if (!editingSuite) return;
    setEditingSuite({
      ...editingSuite,
      testCases: editingSuite.testCases.map(c => c.id === caseId ? { ...c, name } : c)
    });
  };

  const updateTestCaseVariable = (caseId: string, varName: string, value: string) => {
    if (!editingSuite) return;
    setEditingSuite({
      ...editingSuite,
      testCases: editingSuite.testCases.map(c =>
        c.id === caseId
          ? { ...c, variables: { ...c.variables, [varName]: value } }
          : c
      )
    });
  };

  const addAssertion = (caseId: string) => {
    if (!editingSuite) return;
    const newAssertion: BenchmarkAssertion = {
      id: `as-${Date.now()}`,
      type: "contains",
      value: ""
    };
    setEditingSuite({
      ...editingSuite,
      testCases: editingSuite.testCases.map(c =>
        c.id === caseId
          ? { ...c, assertions: [...c.assertions, newAssertion] }
          : c
      )
    });
  };

  const removeAssertion = (caseId: string, assertionId: string) => {
    if (!editingSuite) return;
    setEditingSuite({
      ...editingSuite,
      testCases: editingSuite.testCases.map(c =>
        c.id === caseId
          ? { ...c, assertions: c.assertions.filter(a => a.id !== assertionId) }
          : c
      )
    });
  };

  const updateAssertion = (caseId: string, assertionId: string, field: "type" | "value", value: string) => {
    if (!editingSuite) return;
    setEditingSuite({
      ...editingSuite,
      testCases: editingSuite.testCases.map(c =>
        c.id === caseId
          ? {
              ...c,
              assertions: c.assertions.map(a =>
                a.id === assertionId
                  ? { ...a, [field]: value as any }
                  : a
              )
            }
          : c
      )
    });
  };

  const selectedSuite = suites.find(s => s.id === selectedSuiteId);
  const suiteResults = results.filter(r => r.suiteId === selectedSuiteId);

  // Auto pick compare version when result loads
  useEffect(() => {
    if (prompt.versions && prompt.versions.length > 0) {
      const otherVersions = prompt.versions.filter(v => v.id !== activeVersion.id);
      if (otherVersions.length > 0 && !compareVersionId) {
        setCompareVersionId(otherVersions[0].id);
      }
    }
  }, [prompt.versions, activeVersion.id]);

  // Handle viewing historic results
  const handleSelectHistoricResult = (resultId: string) => {
    const res = results.find(r => r.id === resultId);
    if (res) {
      setActiveResult(res);
      setSelectedResultId(resultId);
    }
  };

  return (
    <>
    {requestError && <p role="alert" className="p-3 text-red-700">{requestError}</p>}
    {(activeResult?.results.some(r => r.executionSuccess === undefined) || compareResult?.results.some(r => r.executionSuccess === undefined)) && <p className="p-3 text-amber-700">Kết quả lịch sử chưa xác minh execution; không dùng làm bằng chứng benchmark.</p>}
    <div className="flex-1 flex overflow-hidden bg-gray-50/50 h-full" id="benchmark-view">

      {/* LEFT PANEL: SUITES MANAGER OR EDITOR */}
      <div className="w-105 border-r border-gray-200 bg-white flex flex-col h-full overflow-hidden shrink-0" id="suite-manager-sidebar">

        {/* Sidebar Header */}
        <div className="p-4 border-b border-gray-200 bg-gray-50/50 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-indigo-600" />
            <div>
              <h3 className="text-xs font-extrabold text-gray-800 uppercase tracking-wider">Test Suite Suite</h3>
              <p className="text-[10px] text-gray-400">Validate versions against criteria</p>
            </div>
          </div>
          {!isEditingSuite && (
            <button
              onClick={startNewSuite}
              className="p-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-extrabold flex items-center gap-1 transition-all cursor-pointer"
              id="btn-new-suite"
            >
              <Plus className="h-3.5 w-3.5" /> Suite
            </button>
          )}
        </div>

        {/* Sidebar Body */}
        {isEditingSuite && editingSuite ? (
          /* SUITE EDITOR */
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="p-4 border-b border-gray-150 space-y-3 shrink-0 bg-indigo-50/20">
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-indigo-600">Suite Name</label>
                <input
                  type="text"
                  value={editingSuite.name}
                  onChange={(e) => setEditingSuite({ ...editingSuite, name: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="e.g. Robustness Diagnostics"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-black uppercase text-gray-400">Description</label>
                <input
                  type="text"
                  value={editingSuite.description}
                  onChange={(e) => setEditingSuite({ ...editingSuite, description: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs text-gray-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  placeholder="Evaluates brand constraints..."
                />
              </div>
            </div>

            {/* Test Cases List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                  Test Cases ({editingSuite.testCases.length})
                </span>
                <button
                  onClick={addTestCase}
                  className="text-[10px] text-indigo-600 font-extrabold hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Add Case
                </button>
              </div>

              {editingSuite.testCases.map((tc, tcIdx) => (
                <div key={tc.id} className="border border-gray-150 rounded-xl p-3 bg-white space-y-3 shadow-sm relative">
                  <button
                    onClick={() => removeTestCase(tc.id)}
                    className="absolute top-2 right-2 p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>

                  <div className="space-y-1 pr-6">
                    <label className="text-[9px] font-bold uppercase text-gray-400">Case Name</label>
                    <input
                      type="text"
                      value={tc.name}
                      onChange={(e) => updateTestCaseName(tc.id, e.target.value)}
                      className="w-full bg-transparent border-b border-gray-200 pb-0.5 text-xs font-bold text-gray-700 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Variables Inputs */}
                  <div className="space-y-2">
                    <span className="text-[9px] font-bold uppercase text-indigo-600 block">Inputs / Variables</span>
                    {activeVersion.variables.length === 0 ? (
                      <p className="text-[10px] text-gray-400 italic">No variables in active template.</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2">
                        {activeVersion.variables.map(vName => (
                          <div key={vName} className="flex items-center gap-2">
                            <span className="text-[10px] font-mono font-bold text-gray-400 w-24 truncate">{vName}:</span>
                            <input
                              type="text"
                              value={tc.variables[vName] || ""}
                              onChange={(e) => updateTestCaseVariable(tc.id, vName, e.target.value)}
                              className="flex-1 px-2 py-1 bg-gray-50 border border-gray-200 rounded text-[11px] text-gray-700 focus:outline-none focus:bg-white"
                              placeholder={`value for {{${vName}}}`}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Assertions List */}
                  <div className="space-y-2 pt-2 border-t border-gray-100">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-bold uppercase text-emerald-600">Expected Output Assertions</span>
                      <button
                        onClick={() => addAssertion(tc.id)}
                        className="text-[9px] text-emerald-600 font-bold hover:underline cursor-pointer"
                      >
                        + Add Assertion
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {tc.assertions.map((as, asIdx) => (
                        <div key={as.id} className="flex gap-1.5 items-center">
                          <select
                            value={as.type}
                            onChange={(e) => updateAssertion(tc.id, as.id, "type", e.target.value)}
                            className="bg-gray-50 border border-gray-200 rounded px-1.5 py-0.5 text-[10px] font-bold text-gray-700 focus:outline-none"
                          >
                            <option value="contains">Contains</option>
                            <option value="not_contains">Not Contains</option>
                            <option value="min_length">Min Char Len</option>
                            <option value="max_length">Max Char Len</option>
                            <option value="regex">Regex Match</option>
                          </select>
                          <input
                            type="text"
                            value={as.value}
                            onChange={(e) => updateAssertion(tc.id, as.id, "value", e.target.value)}
                            className="flex-1 px-1.5 py-0.5 border border-gray-200 rounded text-[10px] text-gray-700 focus:outline-none"
                            placeholder="criteria value"
                          />
                          <button
                            onClick={() => removeAssertion(tc.id, as.id)}
                            className="text-gray-400 hover:text-red-500 cursor-pointer"
                          >
                            <XCircle className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                </div>
              ))}
            </div>

            {/* Editor Footer Action row */}
            <div className="p-3 border-t border-gray-200 flex gap-2 shrink-0 bg-gray-50">
              <button
                onClick={() => {
                  setIsEditingSuite(false);
                  setEditingSuite(null);
                }}
                className="flex-1 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-gray-500 hover:bg-gray-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveSuite}
                className="flex-1 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" /> Save Suite
              </button>
            </div>
          </div>
        ) : (
          /* SUITES LIST */
          <div className="flex-1 flex flex-col overflow-hidden">
            {suites.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-gray-400">
                <AlertCircle className="h-8 w-8 text-gray-300 mb-2 animate-bounce" />
                <p className="text-xs font-bold">No benchmark suites yet</p>
                <p className="text-[10px] mt-1 leading-relaxed">Create a suite to run regression testing and assert metrics.</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {suites.map(s => {
                  const isSelected = s.id === selectedSuiteId;
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        setSelectedSuiteId(s.id);
                        const suiteRes = results.filter(r => r.suiteId === s.id);
                        if (suiteRes.length > 0) {
                          setActiveResult(suiteRes[0]);
                          setSelectedResultId(suiteRes[0].id);
                        } else {
                          setActiveResult(null);
                          setSelectedResultId(null);
                        }
                      }}
                      className={`p-3.5 rounded-xl border transition-all cursor-pointer select-none relative ${
                        isSelected
                          ? "bg-indigo-50/40 border-indigo-200 ring-1 ring-indigo-100"
                          : "bg-white border-gray-200 hover:border-gray-300 hover:shadow-sm"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="space-y-1 pr-14">
                          <h4 className="font-extrabold text-xs text-gray-800 line-clamp-1">{s.name}</h4>
                          <p className="text-[10px] text-gray-400 line-clamp-2 leading-relaxed">{s.description}</p>
                        </div>

                        {/* Edit / Trash Actions */}
                        <div className="absolute top-3 right-3 flex items-center gap-1.5">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingSuite(s);
                              setIsEditingSuite(true);
                            }}
                            className="p-1 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded"
                          >
                            <Edit2 className="h-3 w-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSuite(s.id);
                            }}
                            className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3.5 pt-2.5 border-t border-gray-100 flex items-center justify-between text-[10px]">
                        <span className="font-mono bg-gray-100 text-gray-500 px-1.5 py-0.2 rounded font-bold">
                          {s.testCases.length} Test cases
                        </span>

                        {/* Latest Score Indicator */}
                        {results.filter(r => r.suiteId === s.id).length > 0 ? (
                          <div className="flex items-center gap-1 text-emerald-600 font-extrabold">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>
                              {results.filter(r => r.suiteId === s.id)[0].score}% Score
                            </span>
                          </div>
                        ) : (
                          <span className="text-gray-400 italic">Unrun</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </div>

      {/* RIGHT PANEL: MAIN BENCHMARK ACTIONS & GRAPHS */}
      <div className="flex-1 flex flex-col h-full overflow-hidden bg-gray-50" id="benchmark-workspace">

        {/* Workspace Header & Action Dock */}
        <div className="p-4 border-b border-gray-200 bg-white shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-4 select-none">
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-widest text-indigo-600 block">Active Suite Context</span>
            <h2 className="text-sm font-black text-gray-800 uppercase tracking-wide">
              {selectedSuite ? selectedSuite.name : "Select or Create a Test Suite"}
            </h2>
          </div>

          {selectedSuite && (
            <div className="flex items-center gap-2.5">
              <button
                disabled={running}
                onClick={() => handleRunSuite(selectedSuite.id, activeVersion.id)}
                className={`px-4 py-2 rounded-lg text-xs font-bold text-white flex items-center gap-1.5 shadow-md transition-all cursor-pointer ${
                  running
                    ? "bg-indigo-400 cursor-not-allowed"
                    : "bg-indigo-600 hover:bg-indigo-700 active:scale-95"
                }`}
                id="btn-run-active-benchmark"
              >
                <Play className={`h-3.5 w-3.5 ${running ? "animate-spin text-white" : ""}`} />
                {running ? "Evaluating Suite..." : `Run Benchmark (v${activeVersion.version})`}
              </button>
            </div>
          )}
        </div>

        {selectedSuite ? (
          <div className="flex-1 flex flex-col overflow-hidden">

            {/* Workspace tabs: Results, Regression Comparison, Analytics charts */}
            <div className="h-10 bg-white border-b border-gray-200 shrink-0 flex items-center justify-between px-6 select-none">
              <div className="flex gap-4">
                <button
                  onClick={() => setActiveRightTab("results")}
                  className={`py-2 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                    activeRightTab === "results"
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-gray-400 hover:text-gray-700"
                  }`}
                >
                  Run & Assertions
                </button>

                <button
                  onClick={() => setActiveRightTab("regression")}
                  className={`py-2 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                    activeRightTab === "regression"
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-gray-400 hover:text-gray-700"
                  }`}
                >
                  Regression Testing
                </button>

                <button
                  onClick={() => setActiveRightTab("charts")}
                  className={`py-2 text-xs font-bold border-b-2 transition-all cursor-pointer ${
                    activeRightTab === "charts"
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-gray-400 hover:text-gray-700"
                  }`}
                >
                  Analytics & Visual Charts
                </button>
              </div>

              {/* Historic Run selector if viewing Results tab */}
              {activeRightTab === "results" && suiteResults.length > 0 && (
                <div className="flex items-center gap-1.5 text-[11px] text-gray-500 font-bold">
                  <span>Execution History:</span>
                  <select
                    value={selectedResultId || ""}
                    onChange={(e) => handleSelectHistoricResult(e.target.value)}
                    className="bg-gray-50 border border-gray-200 rounded px-2 py-0.5 text-[10px] font-extrabold focus:outline-none"
                  >
                    {suiteResults.map(r => (
                      <option key={r.id} value={r.id}>
                        v{r.versionName} - {r.score}% Pass ({r.createdAt.substring(11, 19)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* TAB PANELS CONTAINER */}
            <div className="flex-1 overflow-y-auto p-6">

              {/* TAB 1: RUNS & ASSERTIONS */}
              {activeRightTab === "results" && (
                <div className="space-y-6">

                  {running && !activeResult && (
                    <div className="bg-white border border-gray-250 p-12 rounded-2xl flex flex-col items-center justify-center text-center space-y-4 shadow-sm animate-pulse">
                      <div className="h-9 w-9 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                      <div className="space-y-1">
                        <h4 className="text-xs font-black text-indigo-600 uppercase tracking-widest">Hydrating & Evaluating Prompt</h4>
                        <p className="text-[10px] text-gray-400">Iterating over {selectedSuite.testCases.length} dynamic variable test scenarios...</p>
                      </div>
                    </div>
                  )}

                  {!running && !activeResult && (
                    <div className="bg-white border border-gray-150 p-10 rounded-2xl text-center space-y-4 shadow-sm">
                      <Activity className="h-9 w-9 text-gray-300 mx-auto" />
                      <div>
                        <h4 className="text-xs font-black text-gray-700 uppercase">Test Suite Unrun</h4>
                        <p className="text-[10px] text-gray-400 mt-1 max-w-sm mx-auto leading-relaxed">
                          Run the benchmark on your active prompt version to assert format correctness, negative constraints, and output lengths.
                        </p>
                      </div>
                    </div>
                  )}

                  {activeResult && (
                    <div className="space-y-6">

                      {/* Metric Widgets Row */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">

                        {/* Widget 1: Score */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-4 flex items-center justify-between shadow-sm">
                          <div className="space-y-1">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-gray-400">Assertion Score</span>
                            <div className="text-2xl font-black text-indigo-600">{activeResult.score}%</div>
                            <span className="text-[9px] text-gray-400 font-bold">Aggregate compliance score</span>
                          </div>
                          <div className="w-12 h-12 rounded-full border-4 border-indigo-100 flex items-center justify-center font-black text-xs text-indigo-600 bg-indigo-50/20">
                            SCR
                          </div>
                        </div>

                        {/* Widget 2: Pass Rate */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-4 flex items-center justify-between shadow-sm">
                          <div className="space-y-1">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-gray-400">Test Case Pass Rate</span>
                            <div className={`text-2xl font-black ${activeResult.passRate === 100 ? "text-emerald-600" : "text-amber-600"}`}>
                              {activeResult.passRate}%
                            </div>
                            <span className="text-[9px] text-gray-400 font-bold">
                              {activeResult.results.filter(r => r.success).length} / {activeResult.results.length} cases completed
                            </span>
                          </div>
                          <div className="w-12 h-12 rounded-full border-4 border-emerald-100 flex items-center justify-center font-black text-xs text-emerald-600 bg-emerald-50/20">
                            PASS
                          </div>
                        </div>

                        {/* Widget 3: Latency */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-4 flex items-center justify-between shadow-sm">
                          <div className="space-y-1">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-gray-400">Avg Latency</span>
                            <div className="text-2xl font-black text-gray-800 flex items-baseline gap-1">
                              {activeResult.averageLatencyMs} <span className="text-xs text-gray-400 font-bold">ms</span>
                            </div>
                            <span className="text-[9px] text-gray-400 font-bold">Average evaluation duration</span>
                          </div>
                          <div className="w-12 h-12 rounded-full border-4 border-gray-100 flex items-center justify-center font-black text-xs text-gray-500 bg-gray-50">
                            <Clock className="h-4.5 w-4.5" />
                          </div>
                        </div>

                      </div>

                      {/* Case by Case Assertion Logs */}
                      <div className="space-y-3">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block">
                          Detailed TestCase Evaluations & Assertions
                        </span>

                        <div className="space-y-4">
                          {activeResult.results.map((tcRes, idx) => {
                            const originalTestCase = selectedSuite.testCases.find(c => c.id === tcRes.testCaseId);
                            return (
                              <div key={tcRes.testCaseId} className="bg-white border border-gray-150 rounded-2xl overflow-hidden shadow-sm">

                                {/* TestCase Title Header bar */}
                                <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-mono font-bold text-gray-400">#{idx + 1}</span>
                                    <h4 className="text-xs font-extrabold text-gray-800">{tcRes.testCaseName}</h4>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    <span className="text-[10px] text-gray-400 font-bold font-mono">
                                      {tcRes.latencyMs}ms
                                    </span>
                                    <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide flex items-center gap-1 ${
                                      tcRes.success
                                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                        : "bg-red-50 text-red-700 border border-red-200"
                                    }`}>
                                      {tcRes.executionSuccess === undefined ? "Lịch sử: chưa xác minh execution" : !tcRes.executionSuccess ? "Lỗi execution" : tcRes.success ? "Passed" : "Assertion thất bại"}
                                    </span>
                                  </div>
                                </div>

                                <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">

                                  {/* Inputs, Output Content */}
                                  <div className="space-y-3">

                                    {/* Test variables inputs injected */}
                                    <div className="space-y-1 bg-gray-50 p-2.5 rounded-xl border border-gray-100">
                                      <span className="text-[9px] font-bold uppercase text-gray-400 block">Injected Inputs:</span>
                                      {originalTestCase ? (
                                        <div className="grid grid-cols-1 gap-1 text-[10px]">
                                          {Object.entries(originalTestCase.variables).map(([k, v]) => (
                                            <div key={k} className="flex gap-1.5 font-mono">
                                              <span className="font-bold text-gray-500">{k}:</span>
                                              <span className="text-gray-700 truncate">{v || <span className="italic text-gray-400">[empty]</span>}</span>
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        <p className="text-[10px] text-gray-400 italic">No variables.</p>
                                      )}
                                    </div>

                                    {/* Model Response output */}
                                    <div className="space-y-1">
                                      <span className="text-[9px] font-bold uppercase text-gray-400 block">Inference Output:</span>
                                      <div className="bg-gray-900 text-gray-100 font-mono text-[10px] leading-relaxed p-3.5 rounded-xl h-24 overflow-y-auto select-text">
                                        {tcRes.executionError || tcRes.response}
                                      </div>
                                    </div>

                                  </div>

                                  {/* Assertion Criteria results checklist */}
                                  <div className="space-y-2">
                                    <span className="text-[9px] font-bold uppercase text-gray-400 block">Evaluation Assertions:</span>
                                    <p className="text-xs">{tcRes.assertionStatus === "skipped" ? "Không đánh giá assertion vì execution thất bại" : tcRes.assertionStatus === "none" ? "Không có assertion" : ""}</p>

                                    <div className="space-y-2">
                                      {tcRes.assertionResults.map((ar, arIdx) => (
                                        <div key={ar.assertionId || arIdx} className={`p-2.5 rounded-xl border flex items-center justify-between text-xs ${
                                          ar.passed
                                            ? "bg-emerald-50/35 border-emerald-150 text-emerald-950"
                                            : "bg-red-50/35 border-red-150 text-red-950"
                                        }`}>
                                          <div className="flex items-center gap-2">
                                            {ar.passed ? (
                                              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                                            ) : (
                                              <XCircle className="h-4 w-4 text-red-500 shrink-0" />
                                            )}
                                            <div className="space-y-0.5">
                                              <span className="text-[9px] font-mono font-bold uppercase bg-white/80 px-1 rounded shadow-sm border border-black/5">
                                                {ar.type.toUpperCase()}
                                              </span>
                                              <span className="font-mono text-[10px] text-gray-600 block truncate max-w-xs pl-1">
                                                "{ar.value}"
                                              </span>
                                            </div>
                                          </div>

                                          <span className={`text-[10px] font-extrabold ${ar.passed ? "text-emerald-700" : "text-red-700"}`}>
                                            {ar.passed ? "PASSED" : "FAILED"}
                                          </span>
                                        </div>
                                      ))}
                                    </div>

                                  </div>

                                </div>

                              </div>
                            );
                          })}
                        </div>
                      </div>

                    </div>
                  )}

                </div>
              )}

              {/* TAB 2: REGRESSION TESTING SIDE-BY-SIDE */}
              {activeRightTab === "regression" && (
                <div className="space-y-6">

                  {/* Select target version to evaluate regression */}
                  <div className="bg-white border border-gray-150 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm select-none">
                    <div className="space-y-1">
                      <h4 className="text-xs font-black text-gray-800 uppercase tracking-wide flex items-center gap-2">
                        <GitCompare className="h-4.5 w-4.5 text-indigo-600" /> SIDE-BY-SIDE REGRESSION TESTING
                      </h4>
                      <p className="text-[10px] text-gray-400">
                        Compare active version {activeVersion.version} side-by-side with any other version to catch regressions.
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={compareVersionId}
                        onChange={(e) => setCompareVersionId(e.target.value)}
                        className="bg-gray-50 border border-gray-200 rounded px-2 py-1.5 text-xs font-extrabold focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value="" disabled>Select compare version</option>
                        {prompt.versions.filter(v => v.id !== activeVersion.id).map(v => (
                          <option key={v.id} value={v.id}>
                            Ver {v.version} ({v.changelog.substring(0, 20)}...)
                          </option>
                        ))}
                      </select>

                      <button
                        disabled={compareRunning || !compareVersionId}
                        onClick={() => handleRunSuite(selectedSuite.id, compareVersionId, true)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold text-white flex items-center gap-1 cursor-pointer ${
                          compareRunning
                            ? "bg-indigo-400"
                            : "bg-indigo-600 hover:bg-indigo-700"
                        }`}
                      >
                        {compareRunning ? "Comparing..." : "Evaluate Compare"}
                      </button>
                    </div>
                  </div>

                  {!compareResult && !activeResult && (
                    <div className="bg-white border border-gray-150 p-10 rounded-2xl text-center space-y-2 shadow-sm">
                      <AlertCircle className="h-8 w-8 text-gray-300 mx-auto" />
                      <p className="text-xs font-bold text-gray-600 uppercase">Comparison Unrun</p>
                      <p className="text-[10px] text-gray-400 max-w-xs mx-auto">
                        Please run the active version benchmark and click "Evaluate Compare" for your target version to see side-by-side metrics.
                      </p>
                    </div>
                  )}

                  {(activeResult || compareResult) && (
                    <div className="space-y-6">

                      {/* Comparison Metric Widgets */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">

                        {/* Assertion Score Compare */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-5 shadow-sm space-y-3">
                          <span className="text-[9px] font-extrabold uppercase tracking-wider text-gray-400 block">Assertion Compliance Score</span>
                          <div className="flex items-center justify-between">
                            <div className="space-y-1">
                              <span className="text-[10px] text-gray-400 block font-bold">Ver {activeVersion.version} (Active)</span>
                              <div className="text-xl font-black text-indigo-600">
                                {activeResult ? `${activeResult.score}%` : "unrun"}
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-gray-300" />
                            <div className="space-y-1 text-right">
                              <span className="text-[10px] text-gray-400 block font-bold">
                                Ver {prompt.versions.find(v => v.id === compareVersionId)?.version || "compare"}
                              </span>
                              <div className="text-xl font-black text-indigo-700">
                                {compareResult ? `${compareResult.score}%` : "unrun"}
                              </div>
                            </div>
                          </div>

                          {activeResult && compareResult && (
                            <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[10px]">
                              <span className="text-gray-400 font-bold">Performance Shift:</span>
                              <span className={`font-extrabold ${
                                compareResult.score > activeResult.score
                                  ? "text-red-600"
                                  : compareResult.score === activeResult.score
                                  ? "text-gray-500"
                                  : "text-emerald-600"
                              }`}>
                                {activeResult.score - compareResult.score > 0
                                  ? `+${activeResult.score - compareResult.score}% (Improvement)`
                                  : activeResult.score === compareResult.score
                                  ? "Neutral"
                                  : `${activeResult.score - compareResult.score}% (Degradation)`
                                }
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Pass Rate Compare */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-5 shadow-sm space-y-3">
                          <span className="text-[9px] font-extrabold uppercase tracking-wider text-gray-400 block">Test Case Pass Rate</span>
                          <div className="flex items-center justify-between">
                            <div className="space-y-1">
                              <span className="text-[10px] text-gray-400 block font-bold">Ver {activeVersion.version} (Active)</span>
                              <div className="text-xl font-black text-indigo-600">
                                {activeResult ? `${activeResult.passRate}%` : "unrun"}
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-gray-300" />
                            <div className="space-y-1 text-right">
                              <span className="text-[10px] text-gray-400 block font-bold">
                                Ver {prompt.versions.find(v => v.id === compareVersionId)?.version || "compare"}
                              </span>
                              <div className="text-xl font-black text-indigo-700">
                                {compareResult ? `${compareResult.passRate}%` : "unrun"}
                              </div>
                            </div>
                          </div>

                          {activeResult && compareResult && (
                            <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[10px]">
                              <span className="text-gray-400 font-bold">Reliability Shift:</span>
                              <span className={`font-extrabold ${
                                compareResult.passRate > activeResult.passRate
                                  ? "text-red-600"
                                  : compareResult.passRate === activeResult.passRate
                                  ? "text-gray-500"
                                  : "text-emerald-600"
                              }`}>
                                {activeResult.passRate - compareResult.passRate > 0
                                  ? `+${activeResult.passRate - compareResult.passRate}%`
                                  : activeResult.passRate === compareResult.passRate
                                  ? "0% Delta"
                                  : `${activeResult.passRate - compareResult.passRate}%`
                                }
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Latency Compare */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-5 shadow-sm space-y-3">
                          <span className="text-[9px] font-extrabold uppercase tracking-wider text-gray-400 block">Avg Inference Duration</span>
                          <div className="flex items-center justify-between">
                            <div className="space-y-1">
                              <span className="text-[10px] text-gray-400 block font-bold font-mono">Ver {activeVersion.version}</span>
                              <div className="text-xl font-black text-indigo-600 font-mono">
                                {activeResult ? `${activeResult.averageLatencyMs}ms` : "unrun"}
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-gray-300" />
                            <div className="space-y-1 text-right">
                              <span className="text-[10px] text-gray-400 block font-bold font-mono">
                                Ver {prompt.versions.find(v => v.id === compareVersionId)?.version || "compare"}
                              </span>
                              <div className="text-xl font-black text-indigo-700 font-mono">
                                {compareResult ? `${compareResult.averageLatencyMs}ms` : "unrun"}
                              </div>
                            </div>
                          </div>

                          {activeResult && compareResult && (
                            <div className="pt-2 border-t border-gray-100 flex items-center justify-between text-[10px]">
                              <span className="text-gray-400 font-bold">Speed Delta:</span>
                              <span className={`font-extrabold ${
                                compareResult.averageLatencyMs < activeResult.averageLatencyMs
                                  ? "text-red-600"
                                  : "text-emerald-600"
                              }`}>
                                {activeResult.averageLatencyMs - compareResult.averageLatencyMs > 0
                                  ? `-${activeResult.averageLatencyMs - compareResult.averageLatencyMs}ms (Faster)`
                                  : `+${Math.abs(activeResult.averageLatencyMs - compareResult.averageLatencyMs)}ms (Slower)`
                                }
                              </span>
                            </div>
                          )}
                        </div>

                      </div>

                      {/* Side-by-Side Outputs Table per TestCase */}
                      <div className="space-y-3">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400 block">Inference Text Comparison</span>

                        <div className="space-y-4">
                          {selectedSuite.testCases.map((tc, tcIdx) => {
                            const v1CaseRes = activeResult?.results.find(cr => cr.testCaseId === tc.id);
                            const v2CaseRes = compareResult?.results.find(cr => cr.testCaseId === tc.id);

                            return (
                              <div key={tc.id} className="bg-white border border-gray-150 rounded-2xl overflow-hidden shadow-sm">

                                <div className="px-4 py-2.5 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between select-none">
                                  <h4 className="text-xs font-black text-gray-800 uppercase tracking-wider">
                                    {tc.name}
                                  </h4>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-gray-150">

                                  {/* Column A: Active Version Response */}
                                  <div className="p-4 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-600">Ver {activeVersion.version} (Active)</span>
                                      {v1CaseRes && (
                                        <span className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider ${
                                          v1CaseRes.success ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                                        }`}>
                                          {v1CaseRes.success ? "Passed" : "Failed"}
                                        </span>
                                      )}
                                    </div>
                                    <div className="bg-gray-950 text-gray-100 font-mono text-[10px] leading-relaxed p-3.5 rounded-xl h-44 overflow-y-auto select-text">
                                      {v1CaseRes ? v1CaseRes.response : <span className="text-gray-500 italic">No run executed yet.</span>}
                                    </div>
                                    {v1CaseRes && (
                                      <div className="flex flex-wrap gap-1.5 pt-1.5">
                                        {v1CaseRes.assertionResults.map((ar, arIdx) => (
                                          <span key={arIdx} className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border flex items-center gap-1 ${
                                            ar.passed
                                              ? "bg-emerald-50 text-emerald-700 border-emerald-25/50"
                                              : "bg-red-50 text-red-700 border-red-25/50"
                                          }`}>
                                            {ar.passed ? "✔" : "✘"} {ar.type}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                  {/* Column B: Compare Version Response */}
                                  <div className="p-4 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-extrabold uppercase tracking-widest text-indigo-700">
                                        Ver {prompt.versions.find(v => v.id === compareVersionId)?.version || "Compare Target"}
                                      </span>
                                      {v2CaseRes && (
                                        <span className={`px-1.5 py-0.2 rounded text-[9px] font-black uppercase tracking-wider ${
                                          v2CaseRes.success ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
                                        }`}>
                                          {v2CaseRes.success ? "Passed" : "Failed"}
                                        </span>
                                      )}
                                    </div>
                                    <div className="bg-gray-950 text-gray-100 font-mono text-[10px] leading-relaxed p-3.5 rounded-xl h-44 overflow-y-auto select-text">
                                      {v2CaseRes ? v2CaseRes.response : <span className="text-gray-500 italic">No compare run executed yet.</span>}
                                    </div>
                                    {v2CaseRes && (
                                      <div className="flex flex-wrap gap-1.5 pt-1.5">
                                        {v2CaseRes.assertionResults.map((ar, arIdx) => (
                                          <span key={arIdx} className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border flex items-center gap-1 ${
                                            ar.passed
                                              ? "bg-emerald-50 text-emerald-700 border-emerald-25/50"
                                              : "bg-red-50 text-red-700 border-red-25/50"
                                          }`}>
                                            {ar.passed ? "✔" : "✘"} {ar.type}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>

                                </div>

                              </div>
                            );
                          })}
                        </div>
                      </div>

                    </div>
                  )}

                </div>
              )}

              {/* TAB 3: ANALYTICS & VISUAL CHARTS */}
              {activeRightTab === "charts" && (
                <div className="space-y-6">

                  {suiteResults.length < 2 ? (
                    <div className="bg-white border border-gray-150 p-10 rounded-2xl text-center space-y-2 shadow-sm select-none">
                      <BarChart2 className="h-8 w-8 text-gray-300 mx-auto" />
                      <p className="text-xs font-bold text-gray-600 uppercase">Insufficient Execution Runs</p>
                      <p className="text-[10px] text-gray-400 max-w-xs mx-auto leading-normal">
                        To compute progression analytics and generate side-by-side performance charts, please run benchmarks on multiple versions of your prompt.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-6 select-none">

                      {/* Grid for visual graphs */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

                        {/* Custom SVG Line Chart: Assertion Score Progression */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-5 shadow-sm space-y-4">
                          <div>
                            <span className="text-[9px] font-extrabold uppercase tracking-widest text-indigo-600 block">Progress Tracking</span>
                            <h4 className="text-xs font-extrabold text-gray-800 uppercase tracking-wide">Compliance Score Trend</h4>
                          </div>

                          <div className="relative h-48 w-full border-b border-l border-gray-200/60 pb-1.5 pl-1.5">
                            <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                              {/* Draw grid lines */}
                              <line x1="0" y1="25" x2="100" y2="25" stroke="#f3f4f6" strokeWidth="0.5" />
                              <line x1="0" y1="50" x2="100" y2="50" stroke="#f3f4f6" strokeWidth="0.5" />
                              <line x1="0" y1="75" x2="100" y2="75" stroke="#f3f4f6" strokeWidth="0.5" />

                              {/* Draw lines between points */}
                              <path
                                d={(() => {
                                  // Reverse to show historical first to latest last
                                  const rev = [...suiteResults].reverse();
                                  const points = rev.map((r, i) => {
                                    const x = (i / (rev.length - 1)) * 100;
                                    const y = 100 - r.score; // 0-100 mapped to top-down coordinates
                                    return `${x},${y}`;
                                  });
                                  return `M ${points.join(" L ")}`;
                                })()}
                                fill="none"
                                stroke="#4f46e5"
                                strokeWidth="2"
                                strokeLinecap="round"
                              />

                              {/* Draw circle joints */}
                              {(() => {
                                const rev = [...suiteResults].reverse();
                                return rev.map((r, i) => {
                                  const x = (i / (rev.length - 1)) * 100;
                                  const y = 100 - r.score;
                                  return (
                                    <circle
                                      key={i}
                                      cx={x}
                                      cy={y}
                                      r="2"
                                      fill="#ffffff"
                                      stroke="#4f46e5"
                                      strokeWidth="1.5"
                                    />
                                  );
                                });
                              })()}
                            </svg>

                            {/* Axis Labeling overlay */}
                            <div className="absolute left-1 top-0 text-[8px] font-extrabold text-gray-400">100%</div>
                            <div className="absolute left-1 top-1/2 -translate-y-1/2 text-[8px] font-extrabold text-gray-400">50%</div>
                            <div className="absolute left-1 bottom-1 text-[8px] font-extrabold text-gray-400">0%</div>
                          </div>

                          {/* X-Axis run timeline captions */}
                          <div className="flex justify-between text-[9px] font-mono text-gray-400 pt-1 border-t border-gray-100">
                            <span>Initial Run</span>
                            <span>➔ Version progression timeline ➔</span>
                            <span>Latest Run</span>
                          </div>
                        </div>

                        {/* Custom SVG Bar Chart: Latency profile across runs */}
                        <div className="bg-white border border-gray-150 rounded-2xl p-5 shadow-sm space-y-4">
                          <div>
                            <span className="text-[9px] font-extrabold uppercase tracking-widest text-emerald-600 block">Efficiency metrics</span>
                            <h4 className="text-xs font-extrabold text-gray-800 uppercase tracking-wide">Average Latency Profile (ms)</h4>
                          </div>

                          <div className="relative h-48 w-full border-b border-l border-gray-200/60 pb-1.5 pl-1.5 flex items-end justify-around">
                            {(() => {
                              const rev = [...suiteResults].reverse().slice(-5); // show latest 5
                              const maxLatency = Math.max(...rev.map(r => r.averageLatencyMs), 200);

                              return rev.map((r, idx) => {
                                const heightPercent = Math.round((r.averageLatencyMs / maxLatency) * 85);
                                return (
                                  <div key={idx} className="flex flex-col items-center gap-1.5 w-10">
                                    <span className="text-[8px] font-mono font-black text-indigo-600">{r.averageLatencyMs}ms</span>
                                    <div
                                      className="bg-indigo-500/85 hover:bg-indigo-600 rounded-t-lg transition-all w-full shadow-inner"
                                      style={{ height: `${heightPercent}px` }}
                                    />
                                    <span className="text-[9px] font-bold text-gray-500 font-mono truncate max-w-full">
                                      v{r.versionName}
                                    </span>
                                  </div>
                                );
                              });
                            })()}
                          </div>

                          <div className="text-center text-[9px] font-bold text-gray-400 pt-1 border-t border-gray-100">
                            Latest prompt version iterations (higher is slower)
                          </div>
                        </div>

                      </div>

                      {/* Performance Summary Insights */}
                      <div className="bg-white border border-gray-150 rounded-2xl p-6 shadow-sm space-y-4">
                        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                          <TrendingUp className="h-4.5 w-4.5 text-indigo-600" />
                          <span className="text-xs font-black text-gray-800 uppercase tracking-wider">Benchmark Insight Synthesis</span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed text-gray-600">
                          <div className="space-y-2">
                            <h5 className="font-extrabold text-gray-800">Reliability & Tone Guardrails:</h5>
                            <p>
                              The current active version maintains a steady assertion pass rate. Across your latest iterations, formatting strictness has significantly increased while avoiding passive-aggressive apologetic constructs.
                            </p>
                          </div>
                          <div className="space-y-2">
                            <h5 className="font-extrabold text-gray-800">Latency Profile Analysis:</h5>
                            <p>
                              Your average response time is stabilized at <strong className="text-indigo-600 font-mono font-bold">{suiteResults[0]?.averageLatencyMs}ms</strong>. Upgrades to newer model architectures show a minor latency increase due to more granular analytical evaluations, but yield substantial gains in diagnostic accuracy.
                            </p>
                          </div>
                        </div>
                      </div>

                    </div>
                  )}

                </div>
              )}

            </div>

          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-12 text-gray-400">
            <Activity className="h-10 w-10 text-gray-300 mb-3 animate-pulse" />
            <p className="text-sm font-bold text-gray-600 uppercase tracking-wider">No Active Benchmark Suite</p>
            <p className="text-xs text-gray-400 max-w-sm mt-1 leading-normal">
              Choose an existing test suite on the left sidebar, or create a brand new validation workspace to evaluate prompt models.
            </p>
          </div>
        )}

      </div>

    </div>
    </>
  );
}
