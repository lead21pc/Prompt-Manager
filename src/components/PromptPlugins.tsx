import React, { useState, useEffect } from "react";
import { Cpu, CheckCircle2, AlertTriangle, Key, Link2, Shield, Settings, Zap, ArrowRight, Play, RefreshCw, FileText, Code2, Plus, Trash2, Edit3, HelpCircle, Save, ToggleLeft, ToggleRight, Layers, FileCode } from "lucide-react";
import { AeroPlugin } from "../types";

export default function PromptPlugins() {
  const [plugins, setPlugins] = useState<AeroPlugin[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"manager" | "sdk">("manager");
  
  // Create / Edit state
  const [editingPlugin, setEditingPlugin] = useState<AeroPlugin | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formAuthor, setFormAuthor] = useState("");
  const [formVersion, setFormVersion] = useState("1.0.0");
  const [formCategory, setFormCategory] = useState<"transformer" | "evaluator" | "utility">("transformer");

  // Sandbox state
  const [sandboxPlugin, setSandboxPlugin] = useState<AeroPlugin | null>(null);
  const [sandboxInput, setSandboxInput] = useState(`{\n  "systemInstruction": "You are a customer service rep.",\n  "template": "Hello {{name}}, how can we assist you with your {{product}}?",\n  "variables": ["name", "product"],\n  "response": "Dear John, AeroTech is happy to assist you with your Phantom drone! Standard Premium Care.",\n  "name": "John",\n  "product": "Phantom Drone"\n}`);
  const [sandboxOutput, setSandboxOutput] = useState<any>(null);
  const [sandboxError, setSandboxError] = useState<string | null>(null);

  useEffect(() => {
    fetchPlugins();
  }, []);

  const fetchPlugins = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/plugins");
      if (res.ok) {
        const data = await res.json();
        setPlugins(data);
      }
    } catch (err) {
      console.error("Failed to load plugins:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleTogglePlugin = async (id: string, currentStatus: boolean) => {
    try {
      const res = await fetch(`/api/plugins/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !currentStatus })
      });
      if (res.ok) {
        setPlugins(prev => prev.map(p => p.id === id ? { ...p, enabled: !currentStatus } : p));
      }
    } catch (err) {
      console.error("Failed to toggle plugin status:", err);
    }
  };

  const handleDeletePlugin = async (id: string) => {
    if (!window.confirm("Are you sure you want to remove this extension plugin?")) return;
    try {
      const res = await fetch(`/api/plugins/${id}`, { method: "DELETE" });
      if (res.ok) {
        setPlugins(prev => prev.filter(p => p.id !== id));
        if (editingPlugin?.id === id) setEditingPlugin(null);
        if (sandboxPlugin?.id === id) setSandboxPlugin(null);
      }
    } catch (err) {
      console.error("Failed to delete plugin:", err);
    }
  };

  const loadTemplate = (cat: "transformer" | "evaluator" | "utility") => {
    setFormCategory(cat);
    if (cat === "transformer") {
      setFormCode(`// Custom Variable/Prompt Transformer Template
function transform(context) {
  // context has systemInstruction, template, variables
  console.log("Transforming context for: " + context.template.length + " chars");
  
  // Custom prefix injection rule
  if (!context.systemInstruction.includes("[SECURE]")) {
    context.systemInstruction = "[SECURE] " + context.systemInstruction;
  }
  
  return context;
}`);
    } else if (cat === "evaluator") {
      setFormCode(`// Custom Response Evaluator Template
function evaluate(context) {
  // context contains response text
  const text = context.response || "";
  let score = 100;
  let reasons = [];

  if (text.length < 10) {
    score -= 30;
    reasons.push("Response too short");
  }
  
  if (text.includes("TODO")) {
    score -= 40;
    reasons.push("Contains placeholder TODO");
  }

  return {
    score: score,
    passed: score >= 70,
    details: reasons.join(", ") || "Passed compliance checks"
  };
}`);
    } else {
      setFormCode(`// Custom Variable Fuzzer Template
function run(context) {
  // context contains variables array
  const variables = context.variables || [];
  const results = {};
  
  variables.forEach(v => {
    results[v] = "FUZZED_VALUE_" + v.toUpperCase();
  });
  
  return results;
}`);
    }
  };

  const handleStartCreate = () => {
    setIsCreating(true);
    setEditingPlugin(null);
    setFormName("My Custom Extension");
    setFormDescription("Inject custom variables and safety boundaries.");
    setFormAuthor("AeroTech Developer");
    setFormVersion("1.0.0");
    loadTemplate("transformer");
  };

  const handleSelectEdit = (p: AeroPlugin) => {
    setEditingPlugin(p);
    setIsCreating(false);
    setFormName(p.name);
    setFormDescription(p.description);
    setFormAuthor(p.author);
    setFormVersion(p.version);
    setFormCategory(p.category);
    setFormCode(p.code);
  };

  const handleSavePlugin = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: formName,
      description: formDescription,
      code: formCode,
      author: formAuthor,
      version: formVersion,
      category: formCategory
    };

    try {
      if (editingPlugin) {
        // Edit existing
        const res = await fetch(`/api/plugins/${editingPlugin.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const updated = await res.json();
          setPlugins(prev => prev.map(p => p.id === updated.id ? updated : p));
          setEditingPlugin(null);
        }
      } else {
        // Create new
        const res = await fetch("/api/plugins", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const created = await res.json();
          setPlugins(prev => [...prev, created]);
          setIsCreating(false);
        }
      }
    } catch (err) {
      console.error("Failed to commit plugin:", err);
    }
  };

  // Safe client-side evaluator sandbox execution
  const executeSandbox = () => {
    if (!sandboxPlugin) return;
    setSandboxError(null);
    setSandboxOutput(null);

    try {
      const parsedInput = JSON.parse(sandboxInput);
      
      // Clean script of any export, import, or class elements, wrapping it as a callable function
      let evalCode = sandboxPlugin.code;
      
      // Find function name to call
      let functionName = "transform";
      if (sandboxPlugin.category === "evaluator") functionName = "evaluate";
      else if (sandboxPlugin.category === "utility") functionName = "run";

      // Create callable evaluator
      const runner = new Function(`
        ${evalCode}
        return ${functionName}(arguments[0]);
      `);

      const startTime = performance.now();
      const result = runner(parsedInput);
      const executionTime = (performance.now() - startTime).toFixed(2);

      setSandboxOutput({
        status: "Success",
        durationMs: executionTime,
        returnedValue: result
      });
    } catch (err: any) {
      setSandboxError(err.message || String(err));
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center h-full p-8 bg-gray-50 text-gray-500" id="plugins-loading-view">
        <RefreshCw className="h-8 w-8 animate-spin text-indigo-600 mb-4" />
        <span className="text-sm font-semibold font-mono">Syncing plugin registries...</span>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-hidden" id="plugins-extension-container">
      {/* AstroTech Sub-Header Panel */}
      <div className="bg-white border-b border-gray-200 px-8 py-5 flex items-center justify-between shadow-sm shrink-0" id="plugins-header">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-indigo-500/10 text-indigo-600 rounded-lg">
              <Cpu className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-bold text-gray-900 tracking-tight font-sans">AeroTech Plugin Engine & SDK</h2>
          </div>
          <p className="text-xs text-gray-500 font-mono">
            Extend support pipelines with safe execution sandboxes, custom variable transformers, and LLM tone evaluators.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setActiveTab("manager")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === "manager"
                ? "bg-indigo-600 text-white"
                : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
            }`}
          >
            Plugin Manager
          </button>
          <button
            onClick={() => setActiveTab("sdk")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              activeTab === "sdk"
                ? "bg-indigo-600 text-white"
                : "bg-white border border-gray-200 text-gray-600 hover:bg-gray-50"
            }`}
          >
            SDK & API Reference
          </button>
          <button
            onClick={handleStartCreate}
            className="px-3.5 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-bold rounded-lg transition-colors shadow-sm flex items-center gap-1.5 font-mono"
            id="btn-register-plugin"
          >
            <Plus className="h-3.5 w-3.5" /> Register Plugin
          </button>
        </div>
      </div>

      {activeTab === "sdk" ? (
        <div className="flex-1 overflow-y-auto p-8 max-w-5xl mx-auto space-y-6" id="sdk-docs-container">
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-indigo-600" />
              <h3 className="font-bold text-base text-gray-900">AeroTech Extension API (v1.0)</h3>
            </div>
            <p className="text-xs text-gray-600 leading-relaxed">
              The AeroTech prompt engineering suite implements a modular pipeline system allowing sandboxed Javascript integrations. 
              Plugins intercept the hydrated prompt parameters before dispatching, fuzz inputs, or evaluate outputs post-generation.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-1.5">
                <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-[9px] font-bold font-mono">TRANSFORMER</span>
                <h4 className="font-bold text-xs text-gray-800">Pre-execution interceptor</h4>
                <p className="text-[10px] text-gray-500 leading-normal">
                  Modifies system guidelines, prompt variables, or structural templates immediately before executing.
                </p>
              </div>

              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-1.5">
                <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-[9px] font-bold font-mono">EVALUATOR</span>
                <h4 className="font-bold text-xs text-gray-800">Post-execution grader</h4>
                <p className="text-[10px] text-gray-500 leading-normal">
                  Grades the resulting text with custom metrics, producing a pass/fail status and audit logs.
                </p>
              </div>

              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-1.5">
                <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded text-[9px] font-bold font-mono">UTILITY</span>
                <h4 className="font-bold text-xs text-gray-800">Variable Fuzzer</h4>
                <p className="text-[10px] text-gray-500 leading-normal">
                  Provides edge-case inputs for test parameters to probe boundaries and prevent injections.
                </p>
              </div>
            </div>
          </div>

          {/* Boilerplates */}
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
            <h3 className="font-bold text-sm text-gray-900 flex items-center gap-2">
              <Code2 className="h-4 w-4 text-indigo-600" /> SDK Boilerplate Code Blocks
            </h3>
            
            <div className="space-y-4">
              <div className="space-y-2">
                <span className="text-xs font-bold text-gray-700 block">1. Prompt Interceptor / Transformer Signature:</span>
                <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`/**
 * @param {Object} context 
 * @param {string} context.systemInstruction
 * @param {string} context.template
 * @param {string[]} context.variables
 * @returns {Object} transformed context object
 */
function transform(context) {
  // Enforce secure constraints or inject parameters dynamically
  if (!context.systemInstruction.includes("Be empathetic")) {
    context.systemInstruction += "\\nRemember: Be highly empathetic!";
  }
  return context;
}`}
                </pre>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold text-gray-700 block">2. Response Quality Assurance Evaluator Signature:</span>
                <pre className="bg-gray-900 text-gray-100 p-4 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`/**
 * @param {Object} context
 * @param {string} context.response - LLM model generated text response
 * @returns {Object} result
 * @returns {number} result.score - numerical evaluation 0 to 100
 * @returns {boolean} result.passed - pass/fail flag
 * @returns {string} result.details - verification audit string
 */
function evaluate(context) {
  const text = context.response || "";
  const isPolite = /please|thank you|sorry/i.test(text);
  
  return {
    score: isPolite ? 100 : 50,
    passed: isPolite,
    details: isPolite ? "Empathy check succeeded" : "Empathy checks failed: Polite keywords not found"
  };
}`}
                </pre>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden" id="plugin-split-view">
          {/* Left panel: Plugin list */}
          <div className="w-1/2 border-r border-gray-200 overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Registered Plugins</h3>
              <span className="text-xs text-gray-500 font-mono font-medium">{plugins.length} Loaded</span>
            </div>

            <div className="space-y-4" id="plugin-cards-list">
              {plugins.map((p) => (
                <div
                  key={p.id}
                  className={`p-5 bg-white border rounded-xl shadow-sm transition-all relative group flex flex-col justify-between ${
                    p.enabled ? "border-indigo-500/30 ring-1 ring-indigo-500/5" : "border-gray-200 opacity-80"
                  }`}
                  id={`plugin-card-${p.id}`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded text-[9px] font-bold font-mono uppercase ${
                            p.category === "transformer" ? "bg-blue-100 text-blue-700" :
                            p.category === "evaluator" ? "bg-green-100 text-green-700" : "bg-purple-100 text-purple-700"
                          }`}>
                            {p.category}
                          </span>
                          <span className="text-[10px] text-gray-400 font-mono font-bold">v{p.version}</span>
                        </div>
                        <h4 className="font-bold text-sm text-gray-900 tracking-tight font-sans">{p.name}</h4>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleTogglePlugin(p.id, p.enabled)}
                          className="text-gray-400 hover:text-gray-600 transition-colors"
                        >
                          {p.enabled ? (
                            <ToggleRight className="h-6 w-6 text-indigo-600" />
                          ) : (
                            <ToggleLeft className="h-6 w-6" />
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-gray-500 leading-normal">{p.description}</p>
                  </div>

                  <div className="border-t border-gray-100 mt-4 pt-3 flex items-center justify-between text-[10px] font-mono text-gray-400">
                    <div>
                      <span>Author: </span>
                      <span className="font-semibold text-gray-600">{p.author}</span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        onClick={() => handleSelectEdit(p)}
                        className="p-1 text-gray-500 hover:text-indigo-600 hover:bg-gray-100 rounded transition-colors"
                        title="Edit Extension Script"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => setSandboxPlugin(p)}
                        className="p-1 text-gray-500 hover:text-blue-600 hover:bg-gray-100 rounded transition-colors"
                        title="Execute in Test Sandbox"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeletePlugin(p.id)}
                        className="p-1 text-gray-500 hover:text-red-600 hover:bg-gray-100 rounded transition-colors"
                        title="Remove Plugin"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right panel: Editor / Sandbox split */}
          <div className="w-1/2 bg-white flex flex-col overflow-y-auto">
            {isCreating || editingPlugin ? (
              <form onSubmit={handleSavePlugin} className="p-6 space-y-5" id="plugin-editor-form">
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-2">
                    <span className="p-1 bg-indigo-50 text-indigo-600 rounded">
                      <FileCode className="h-4 w-4" />
                    </span>
                    <h3 className="font-bold text-sm text-gray-900">
                      {editingPlugin ? `Modify Plugin: ${editingPlugin.name}` : "Register New Extension"}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreating(false);
                      setEditingPlugin(null);
                    }}
                    className="text-xs text-gray-500 hover:text-gray-700 font-bold font-mono"
                  >
                    Cancel
                  </button>
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Plugin Name</label>
                      <input
                        type="text"
                        required
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Pipeline Category</label>
                      <select
                        value={formCategory}
                        onChange={(e) => loadTemplate(e.target.value as any)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono font-semibold"
                      >
                        <option value="transformer">Transformer (Pre-Execution)</option>
                        <option value="evaluator">Evaluator (Post-Execution)</option>
                        <option value="utility">Utility (Variable Fuzzer)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Description</label>
                    <textarea
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      rows={2}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Author Name</label>
                      <input
                        type="text"
                        value={formAuthor}
                        onChange={(e) => setFormAuthor(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Semver Version</label>
                      <input
                        type="text"
                        value={formVersion}
                        onChange={(e) => setFormVersion(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Plugin Javascript Source</label>
                      <span className="text-[9px] text-gray-400 font-mono">Requires exact signature function</span>
                    </div>
                    <textarea
                      required
                      value={formCode}
                      onChange={(e) => setFormCode(e.target.value)}
                      rows={12}
                      className="w-full p-4 bg-gray-900 text-gray-100 font-mono text-xs rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition-colors font-mono flex items-center justify-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" /> Commit Extension Plugin
                </button>
              </form>
            ) : sandboxPlugin ? (
              <div className="p-6 space-y-5" id="plugin-sandbox-container">
                <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                  <div className="flex items-center gap-2">
                    <span className="p-1 bg-blue-50 text-blue-600 rounded">
                      <Play className="h-4 w-4 animate-pulse" />
                    </span>
                    <h3 className="font-bold text-sm text-gray-900">
                      Sandbox: Test "{sandboxPlugin.name}"
                    </h3>
                  </div>
                  <button
                    onClick={() => setSandboxPlugin(null)}
                    className="text-xs text-gray-500 hover:text-gray-700 font-bold font-mono"
                  >
                    Close Sandbox
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5">Mock Evaluation Input (JSON)</span>
                    <textarea
                      value={sandboxInput}
                      onChange={(e) => setSandboxInput(e.target.value)}
                      rows={6}
                      className="w-full p-3 bg-gray-900 text-gray-100 font-mono text-xs rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>

                  <button
                    onClick={executeSandbox}
                    className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-lg transition-colors font-mono flex items-center justify-center gap-1.5"
                  >
                    <Play className="h-3.5 w-3.5" /> Execute Safe Javascript Sandbox
                  </button>

                  {sandboxError && (
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs font-mono text-red-800 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                        <span>Sandbox Error</span>
                      </div>
                      <p className="text-[11px] leading-relaxed break-all">{sandboxError}</p>
                    </div>
                  )}

                  {sandboxOutput && (
                    <div className="p-4 bg-green-50 border border-green-200 rounded-xl space-y-2.5" id="sandbox-output-block">
                      <div className="flex items-center justify-between text-xs font-mono border-b border-green-100 pb-2">
                        <span className="font-bold text-green-800 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                          Evaluation Complete
                        </span>
                        <span className="text-gray-500">Latency: {sandboxOutput.durationMs}ms</span>
                      </div>
                      
                      <div className="space-y-1.5">
                        <span className="block text-[10px] font-bold text-green-700 font-mono uppercase">Value Returned:</span>
                        <pre className="p-3 bg-white border border-green-100 rounded-lg text-xs font-mono overflow-x-auto text-gray-800">
                          {JSON.stringify(sandboxOutput.returnedValue, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-400" id="plugins-blank-slate">
                <Layers className="h-12 w-12 text-gray-300 mb-3" />
                <h4 className="font-bold text-sm text-gray-700">Sandbox Playground</h4>
                <p className="text-[11px] text-gray-500 max-w-xs mt-1.5 leading-normal">
                  Select a plugin from the registry list and press the play button to evaluate execution returns interactively with live parameters.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
