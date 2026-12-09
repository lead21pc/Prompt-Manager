import React, { useState, useEffect } from "react";
import { Play, RotateCcw, AlertTriangle, CheckCircle, Clock, Send, Cpu, Sparkles } from "lucide-react";
import { Prompt, PromptVersion, ExecutionRun } from "../types";

interface PromptPlaygroundProps {
  prompt: Prompt;
  activeVersion: PromptVersion;
  runs: ExecutionRun[];
  onExecute: (versionId: string, variables: Record<string, string>) => Promise<ExecutionRun>;
}

export default function PromptPlayground({
  prompt,
  activeVersion,
  runs,
  onExecute,
}: PromptPlaygroundProps) {
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [currentResult, setCurrentResult] = useState<ExecutionRun | null>(null);
  const [streamedText, setStreamedText] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [runError, setRunError] = useState("");

  // Sync variables based on the active template
  useEffect(() => {
    if (activeVersion && activeVersion.variables) {
      const initialVars: Record<string, string> = {};
      activeVersion.variables.forEach((v) => {
        // Retain existing variable inputs if their name matches
        initialVars[v] = variables[v] || "";
      });
      setVariables(initialVars);
    }
  }, [activeVersion]);

  const handleInputChange = (name: string, value: string) => {
    setVariables((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleRun = async () => {
    setRunError("");
    setIsRunning(true);
    setCurrentResult(null);
    setStreamedText("");
    setIsStreaming(false);

    if (activeVersion.modelConfig?.stream) {
      setIsStreaming(true);
      try {
        const response = await fetch(`/api/prompts/${prompt.id}/run/stream`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ versionId: activeVersion.id, variables }),
        });

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || "Streaming request failed");
        }
        if (!response.body) {
          throw new Error("Response body is not readable");
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            const cleanLine = line.trim();
            if (!cleanLine.startsWith("data: ")) continue;
            try {
              const parsed = JSON.parse(cleanLine.slice(6));
              if (parsed.type === "chunk") {
                setStreamedText((prev) => prev + parsed.text);
              } else if (parsed.type === "done") {
                if (parsed.execution) {
                  setCurrentResult(parsed.execution);
                }
              } else if (parsed.type === "error") {
                setRunError(parsed.message);
              }
            } catch (err) {
              // Ignore partial chunk parse error
            }
          }
        }
      } catch (err: any) {
        setRunError(err.message || "Streaming request failed");
        setStreamedText(`Streaming failed: ${err.message || err}`);
      } finally {
        setIsStreaming(false);
        setIsRunning(false);
      }
    } else {
      try {
        const res = await onExecute(activeVersion.id, variables);
        setCurrentResult(res);
      } catch (err) {
        setRunError(err instanceof Error ? err.message : "Execution request failed");
      } finally {
        setIsRunning(false);
      }
    }
  };

  const handleFillMockData = () => {
    const mocks: Record<string, string> = {
      customerName: "Jane Doe",
      productName: "SkyRanger Pro Drone",
      issueType: "Battery Drainage Issues",
      customerMessage: "Hi, my SkyRanger drone battery drains in less than 5 minutes. On the product page it says up to 25 minutes flight time. Can I get a replacement battery or is it a system firmware bug?",
      columnCount: "3",
      colorTheme: "Emerald Emerald/Slate",
    };

    const filled: Record<string, string> = {};
    activeVersion.variables.forEach((v) => {
      filled[v] = mocks[v] || `Test Value for ${v}`;
    });
    setVariables(filled);
  };

  // Filter runs specific to this version or general prompt
  const promptRuns = runs.filter((r) => r.promptId === prompt.id);

  return (
    <div className="flex-1 flex overflow-hidden h-full bg-white" id="playground-container">
      {runError && <div role="alert" className="p-3 text-red-700">{runError}</div>}
      {/* Dynamic input panels (Left) */}
      <div className="w-1/2 p-6 overflow-y-auto border-r border-gray-100 flex flex-col justify-between" id="playground-inputs">
        <div className="space-y-5">
          <div className="flex justify-between items-center border-b border-gray-100 pb-3">
            <div>
              <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">Dynamic Sandbox</h2>
              <p className="text-xs text-gray-400">Fill parameters below to compile the model's environment</p>
            </div>
            <button
              onClick={handleFillMockData}
              className="px-2.5 py-1 text-xs text-purple-600 hover:bg-purple-50 rounded border border-purple-200 font-semibold flex items-center gap-1 transition-all"
              id="btn-fill-mocks"
            >
              <Sparkles className="h-3 w-3" /> Quick Mock Data
            </button>
          </div>

          {activeVersion.variables.length === 0 ? (
            <div className="p-8 text-center bg-gray-50 border border-gray-100 rounded-xl space-y-2">
              <AlertTriangle className="h-6 w-6 text-yellow-500 mx-auto" />
              <h4 className="text-xs font-semibold text-gray-700">No parameters declared</h4>
              <p className="text-[11px] text-gray-400 leading-relaxed max-w-xs mx-auto">
                Go to the editor and add a variable like <code className="bg-gray-200 px-1 rounded font-mono">{"{{yourVariable}}"}</code> inside your prompt template.
              </p>
            </div>
          ) : (
            <div className="space-y-4" id="variables-input-grid">
              {activeVersion.variables.map((v) => (
                <div key={v} className="space-y-1">
                  <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider font-mono">
                    {v}
                  </label>
                  <textarea
                    value={variables[v] || ""}
                    onChange={(e) => handleInputChange(v, e.target.value)}
                    placeholder={`Provide test input value for variable "${v}"...`}
                    className="w-full min-h-[64px] max-h-36 p-2.5 text-xs text-gray-800 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 leading-normal"
                    id={`input-param-${v}`}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Compile Exec actions */}
        <div className="pt-6 border-t border-gray-100 flex justify-between gap-3 bg-white" id="sandbox-actions">
          <div className="flex gap-2">
            <button
              onClick={() => {
                const wiped: Record<string, string> = {};
                activeVersion.variables.forEach((v) => {
                  wiped[v] = "";
                });
                setVariables(wiped);
              }}
              className="p-2 text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              title="Reset sandbox inputs"
              id="btn-reset-sandbox"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          <button
            onClick={handleRun}
            disabled={isRunning}
            className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs shadow-sm flex items-center gap-2 transition-all"
            id="btn-execute-sandbox"
          >
            <Send className="h-3.5 w-3.5" />
            {isRunning ? (isStreaming ? "Streaming Output..." : "Awaiting response...") : "Execute Test Scenario"}
          </button>
        </div>
      </div>

      {/* Compiler Execution logs / Outputs (Right) */}
      <div className="w-1/2 bg-gray-50 p-6 flex flex-col h-full overflow-hidden" id="playground-outputs">
        <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Response & Diagnostic Output</h3>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1" id="sandbox-logs">
          {/* Streaming Live view */}
          {isStreaming && streamedText && (
            <div className="p-4 bg-white border border-blue-200 rounded-xl shadow-sm bg-blue-50/5" id="sandbox-streaming-result">
              <div className="flex items-center justify-between border-b border-gray-100 pb-2.5 mb-2.5 text-xs font-mono">
                <div className="flex items-center gap-1.5 font-bold text-blue-600">
                  <span className="h-2.5 w-2.5 bg-blue-500 rounded-full animate-ping" />
                  <span>STREAMING_LIVE</span>
                </div>
                <span className="text-[9px] text-gray-400 font-bold uppercase">{activeVersion.modelConfig?.provider || "gemini"} ({activeVersion.modelConfig?.modelName})</span>
              </div>
              <p className="text-xs text-gray-800 whitespace-pre-wrap font-sans leading-relaxed">
                {streamedText}
                <span className="inline-block w-1.5 h-3.5 bg-blue-600 ml-0.5 animate-pulse" />
              </p>
            </div>
          )}

          {/* Active result */}
          {isRunning && !isStreaming && (
            <div className="p-4 bg-white border border-gray-100 rounded-xl flex items-center gap-3 animate-pulse">
              <div className="h-2.5 w-2.5 bg-blue-500 rounded-full animate-ping" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-gray-200 rounded w-1/3" />
                <div className="h-3 bg-gray-200 rounded w-1/2" />
              </div>
            </div>
          )}

          {currentResult && (
            <div className={`p-4 bg-white border rounded-xl shadow-sm ${currentResult.success ? "border-green-100 bg-green-50/10" : "border-red-100 bg-red-50/10"}`} id="sandbox-current-result">
              <div className="flex items-center justify-between border-b border-gray-100 pb-2.5 mb-2.5 text-xs font-mono">
                <div className="flex items-center gap-1.5 font-bold">
                  {currentResult.success ? (
                    <CheckCircle className="h-4 w-4 text-green-500" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-red-500" />
                  )}
                  {currentResult.success ? "EXEC_SUCCESS" : "EXEC_FAILED"}
                </div>
                <div className="flex items-center gap-2.5 text-[10px] text-gray-400">
                  <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" /> {currentResult.latencyMs}ms</span>
                  <span className="px-1.5 py-0.2 bg-gray-100 rounded text-gray-600 font-bold uppercase">{prompt.versions.find((v) => v.id === currentResult.versionId)?.version || "1.0.0"}</span>
                </div>
              </div>
              <p className="text-xs text-gray-800 whitespace-pre-wrap font-sans leading-relaxed">
                {currentResult.response}
              </p>
            </div>
          )}

          {/* Prompt run historical logs */}
          <div className="space-y-2.5" id="sandbox-run-history">
            <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1">
              <Cpu className="h-3.5 w-3.5 text-gray-500" /> Historical Performance Logs ({promptRuns.length})
            </h4>

            {promptRuns.length === 0 ? (
              <p className="text-[11px] text-gray-400 italic py-2">No diagnostics logs registered yet.</p>
            ) : (
              promptRuns.map((run) => {
                const runVer = prompt.versions.find((v) => v.id === run.versionId);
                return (
                  <div key={run.id} className="p-3 bg-white border border-gray-100 rounded-lg hover:border-gray-200 transition-colors text-xs space-y-2">
                    <div className="flex justify-between items-center text-[10px] text-gray-400 font-mono">
                      <span className="font-semibold text-gray-600">Ver {runVer?.version || "1.0.0"} ({runVer?.modelConfig.modelName.replace("gemini-", "")})</span>
                      <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {run.latencyMs}ms</span>
                    </div>

                    <div className="text-[11px] text-gray-500 font-mono bg-gray-50 p-1.5 rounded space-y-0.5">
                      {Object.keys(run.variables).length === 0 ? (
                        <div className="italic text-[10px]">No parameters</div>
                      ) : (
                        Object.entries(run.variables).map(([k, v]) => (
                          <div key={k} className="truncate">
                            <span className="text-blue-600 font-semibold">{k}:</span> {v}
                          </div>
                        ))
                      )}
                    </div>

                    <div className="text-[11px] text-gray-700 font-sans leading-normal whitespace-pre-wrap line-clamp-3">
                      {run.response}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
