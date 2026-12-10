import React, { useState, useEffect, useRef } from "react";
import { 
  Network, GitBranch, GitCommit, Settings, Layers, Play, Copy, Check, Download, 
  RefreshCw, Cpu, Database, Server, Compass, FileCode, CheckCircle2, AlertCircle, Edit2
} from "lucide-react";
import mermaid from "mermaid";
import { Prompt, PromptVersion } from "../types";

// Initialize mermaid
mermaid.initialize({
  startOnLoad: false,
  theme: "neutral",
  securityLevel: "loose",
  fontFamily: "Inter, sans-serif",
  flowchart: {
    useMaxWidth: true,
    htmlLabels: true,
    curve: "basis"
  }
});

interface PromptArchitectureViewerProps {
  prompt: Prompt;
  activeVersion: PromptVersion;
}

type FlowType = "modules" | "instructions" | "execution" | "memory" | "output";

export default function PromptArchitectureViewer({ prompt, activeVersion }: PromptArchitectureViewerProps) {
  const [activeFlow, setActiveFlow] = useState<FlowType>("modules");
  const [mermaidCode, setMermaidCode] = useState<string>("");
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [renderId, setRenderId] = useState<number>(0);

  // Dynamic preset generator based on active prompt and version
  const generatePreset = (type: FlowType): string => {
    const isDroneSupport = prompt.id === "prompt-1" || prompt.name.toLowerCase().includes("drone") || prompt.name.toLowerCase().includes("support");
    
    if (isDroneSupport) {
      switch (type) {
        case "modules":
          return `graph TD
  subgraph Inputs [Dynamic Injections]
    V1[customerName] --> |Inject| PM1[Dynamic Greeting]
    V2[productName] --> |Inject| PM2[Hardware Diagnostic Segment]
    V3[issueType] --> |Inject| PM2
    V4[customerMessage] --> |Analyze| PM3[Guardrails Analyzer]
  end

  subgraph SystemInstruction [System Instructions]
    SI1[Empathy Policy]
    SI2[Safety Warnings Policy]
    SI3[Brand Voice Constraints]
  end

  subgraph PromptModules [Prompt Modular Breakdown]
    PM1 --> PM2
    PM2 --> PM3
    PM3 --> PM4[Numbered Remediation Steps]
    PM4 --> PM5[Premium Care Sign-Off Template]
  end

  SI1 & SI2 & SI3 --> |Inherits Style| PromptModules
  PromptModules --> |Final Payload| Model[Gemini Core Model]
  
  style Inputs fill:#f0fdf4,stroke:#16a34a,stroke-width:1px
  style SystemInstruction fill:#eff6ff,stroke:#2563eb,stroke-width:1px
  style PromptModules fill:#faf5ff,stroke:#7c3aed,stroke-width:1px
  style Model fill:#fff7ed,stroke:#ea580c,stroke-width:2px`;

        case "instructions":
          return `graph LR
  Start([Inbound Ticket]) --> Parse[Verify Input Schema]
  Parse --> Branch{Is Hardware Failure?}
  
  Branch -->|Yes| Step1A[Apply Empathy Tone]
  Step1A --> Step2A[Construct Numbered Diagnostics]
  Step2A --> Step3A[Append Premium Care Signature]
  
  Branch -->|No| Step1B[Standard Diagnostic Pipeline]
  Step1B --> Step2B[Verify Connectivity Status]
  
  Step3A & Step2B --> SafetyCheck{Negative Constraints Check}
  SafetyCheck -->|Passed| Return[Return Generated Answer]
  SafetyCheck -->|Violation| Fallback[Apply Safety Fallback Template]
  
  style Start fill:#f3f4f6,stroke:#4b5563
  style Branch fill:#fef3c7,stroke:#d97706
  style SafetyCheck fill:#fee2e2,stroke:#dc2626
  style Return fill:#ecfdf5,stroke:#059669`;

        case "execution":
          return `graph TD
  Payload[Inbound Variables Payload] --> Render[Hydrate Handlebars Template]
  Render --> FinalPrompt[Final Consolidated Prompt Text]
  
  subgraph ModelConfig [Inference Orchestration]
    FinalPrompt --> Run[Call API: ${activeVersion.modelConfig.modelName}]
    Temp[Temperature: ${activeVersion.modelConfig.modelName.includes("flash") ? 0.3 : activeVersion.modelConfig.temperature}] --> Run
    Tokens[Max Output Tokens: ${activeVersion.modelConfig.maxOutputTokens || "Max"}] --> Run
    TopP[TopP Config: ${activeVersion.modelConfig.topP || 0.95}] --> Run
  end
  
  Run --> Stream[Generate Content Stream]
  Stream --> TokenStats[Token Counter & Latency Meter]
  
  style ModelConfig fill:#f8fafc,stroke:#64748b,stroke-width:1px
  style Run fill:#e0f2fe,stroke:#0284c7,stroke-width:2px`;

        case "memory":
          return `graph TD
  subgraph ContextWindow [Gemini 1M Context Window]
    direction TB
    SI[Static System Instructions]
    DB[Historical Executions Memory]
    Inputs[Current Ticket State Variables]
    ModelReply[Pending Target Output]
  end

  SI --> |Prioritized Weight| ContextWindow
  DB --> |Semantic Reference| ContextWindow
  Inputs --> |Dynamic Context| ContextWindow
  ContextWindow --> ModelReply
  
  style ContextWindow fill:#faf5ff,stroke:#7c3aed,stroke-width:1.5px`;

        case "output":
          return `graph LR
  RawOutput[Raw Model Output Text] --> Analyzer[Safety & RegEx Filter]
  Analyzer --> Check1{Contains AeroTech?}
  Analyzer --> Check2{Has Canned Language?}
  
  Check1 -->|Yes| Passed1[Brand Rule Pass]
  Check1 -->|No| Failed1[Flag Missing Brand]
  
  Check2 -->|No| Passed2[Style Guard Pass]
  Check2 -->|Yes| Failed2[Flag Style Regression]
  
  Passed1 & Passed2 --> RenderUI[Render Client Presentation]
  Failed1 & Failed2 --> FallbackUI[Show Fallback Validation Warning]
  
  style RawOutput fill:#f8fafc,stroke:#475569
  style Check1 & Check2 fill:#fef3c7,stroke:#d97706
  style Failed1 & Failed2 fill:#fef2f2,stroke:#ef4444
  style RenderUI fill:#ecfdf5,stroke:#10b981`;
      }
    } else {
      // Default / HTML/CSS Prompt type presets
      switch (type) {
        case "modules":
          return `graph TD
  subgraph Variables [Injected Schema]
    C[columnCount] --> M1[Grid Template Generator]
    T[colorTheme] --> M2[Tailwind Palette Specifier]
  end

  System[Strict Code-Only Constraint] --> Framework[Core Template Assembler]
  M1 & M2 --> Framework
  Framework --> Model[Gemini LLM]
  
  style Variables fill:#f0fdf4,stroke:#16a34a`;

        case "instructions":
          return `graph LR
  Input[Prompt State] --> Guard[Validate Tailwind Mode]
  Guard --> Clean[Strip Markdown Explanations]
  Clean --> Render[Generate Raw HTML Code Node]
  
  style Input fill:#eff6ff,stroke:#2563eb`;

        case "execution":
          return `graph TD
  Assemble[Consolidate Framework Layout] --> ModelAPI[Model: ${activeVersion.modelConfig.modelName}]
  ModelAPI --> Parse[Regex Extract Div Content]
  
  style ModelAPI fill:#fff7ed,stroke:#ea580c`;

        case "memory":
          return `graph TD
  Sys[System CSS Guidelines] --> Context[Gemini Context]
  Vars[Grid Column Count] --> Context
  Context --> Render[Final HTML Output]`;

        case "output":
          return `graph LR
  Raw[Raw Output Stream] --> Extraction[Extract Code Blocks]
  Extraction --> Validation[Tailwind Schema Validator]
  Validation --> Client[Render Live Preview Frame]`;
      }
    }
  };

  useEffect(() => {
    // Generate code based on flow preset when it changes or active version/prompt updates
    if (!isEditing) {
      setMermaidCode(generatePreset(activeFlow));
    }
  }, [activeFlow, prompt.id, activeVersion.id, isEditing]);

  useEffect(() => {
    if (!mermaidCode) return;
    setRenderError(null);
    
    const element = containerRef.current;
    if (!element) return;

    // Clear previous SVG
    element.innerHTML = "";

    const uniqueId = `mermaid-chart-${Date.now()}-${renderId}`;
    
    const renderChart = async () => {
      try {
        const { svg } = await mermaid.render(uniqueId, mermaidCode);
        element.innerHTML = svg;
      } catch (err: any) {
        console.error("Mermaid parsing failed:", err);
        setRenderError(err.message || "Mermaid Syntax Error. Please check your nodes and connection links.");
      }
    };

    renderChart();
  }, [mermaidCode, renderId]);

  const handleCopy = () => {
    navigator.clipboard.writeText(mermaidCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50/50 overflow-hidden" id="architecture-viewer">
      
      {/* Upper Navigation & Tabs Dock */}
      <div className="bg-white border-b border-gray-200 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0 select-none">
        <div>
          <span className="text-[9px] font-black uppercase tracking-widest text-indigo-600 block">Prompt Blueprint Visualizer</span>
          <h2 className="text-sm font-extrabold text-gray-800 uppercase tracking-wide flex items-center gap-2">
            <Network className="h-4 w-4 text-indigo-500 animate-pulse" />
            Interactive Prompt Architecture Viewer
          </h2>
        </div>

        {/* View Flow toggles */}
        <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl">
          {(["modules", "instructions", "execution", "memory", "output"] as FlowType[]).map((type) => (
            <button
              key={type}
              onClick={() => {
                setActiveFlow(type);
                setIsEditing(false);
              }}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold capitalize transition-all cursor-pointer ${
                activeFlow === type
                  ? "bg-white text-gray-900 shadow-sm font-black"
                  : "text-gray-500 hover:text-gray-800"
              }`}
            >
              {type} Flow
            </button>
          ))}
        </div>
      </div>

      {/* Main Workspace Frame */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* Left Side: Code Editor / Info panel */}
        <div className="w-100 border-r border-gray-200 bg-white flex flex-col overflow-hidden shrink-0">
          
          <div className="p-4 border-b border-gray-200 bg-gray-50/50 flex items-center justify-between shrink-0">
            <span className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">
              {isEditing ? "Blueprint Code Editor" : "Flow Specification"}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setIsEditing(!isEditing)}
                className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors flex items-center gap-1 cursor-pointer ${
                  isEditing 
                    ? "bg-indigo-50 border-indigo-200 text-indigo-700 font-black" 
                    : "bg-white border-gray-200 text-gray-500 hover:bg-gray-50"
                }`}
              >
                <Edit2 className="h-3 w-3" />
                {isEditing ? "Close Editor" : "Edit Code"}
              </button>
              <button
                onClick={handleCopy}
                className="p-1 border border-gray-200 rounded text-gray-500 hover:bg-gray-50 cursor-pointer"
                title="Copy Mermaid string to Clipboard"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto flex flex-col">
            {isEditing ? (
              <div className="flex-1 flex flex-col p-4 space-y-4">
                <p className="text-[10px] text-gray-400 leading-relaxed font-bold uppercase tracking-wider bg-indigo-50/40 p-2.5 rounded-xl border border-indigo-100">
                  ✏️ Edit the live flowchart definitions below. Syntax is validated automatically on every keypress!
                </p>
                <textarea
                  value={mermaidCode}
                  onChange={(e) => {
                    setMermaidCode(e.target.value);
                    setRenderId(prev => prev + 1);
                  }}
                  className="flex-1 w-full font-mono text-[11px] leading-relaxed p-3.5 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent select-text"
                  placeholder="graph TD..."
                />
              </div>
            ) : (
              <div className="p-5 space-y-5">
                {/* Specific descriptions based on active tab */}
                {activeFlow === "modules" && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h4 className="text-xs font-black text-gray-800 uppercase">Prompt Modules & Dependencies</h4>
                      <p className="text-[11px] text-gray-400 leading-relaxed">
                        Maps how the dynamic input payload variables bind into custom prompt segments, inheriting instructions from the global system guidelines.
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-gray-100">
                      <span className="text-[9px] font-extrabold uppercase text-indigo-600 block">Identified Blocks:</span>
                      <div className="space-y-2">
                        <div className="flex items-start gap-2.5 text-xs">
                          <Database className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-extrabold text-gray-700 block">Dynamic Variables Injection</span>
                            <span className="text-[10px] text-gray-400 leading-relaxed block">
                              Active template expects variables: <span className="font-mono bg-gray-100 px-1 rounded font-extrabold">{activeVersion.variables.join(", ") || "none"}</span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-start gap-2.5 text-xs">
                          <Cpu className="h-4 w-4 text-indigo-600 mt-0.5 shrink-0" />
                          <div>
                            <span className="font-extrabold text-gray-700 block">System Guideline Constraints</span>
                            <span className="text-[10px] text-gray-400 leading-relaxed block">
                              Embeds empathetic support protocol, diagnostic criteria, and brand guidelines directly at inference runtime.
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeFlow === "instructions" && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h4 className="text-xs font-black text-gray-800 uppercase">Step-by-step Instruction Flow</h4>
                      <p className="text-[11px] text-gray-400 leading-relaxed">
                        Illustrates the cognitive steps expected of the LLM: parsing ticket details, resolving branch scenarios, applying safe remediations, and checking output constraints.
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-gray-100">
                      <span className="text-[9px] font-extrabold uppercase text-indigo-600 block">Instruction Goals:</span>
                      <div className="space-y-2 text-[11px] text-gray-500 leading-relaxed list-decimal pl-4">
                        <li className="font-bold text-gray-700">Validate the issue classification based on variables.</li>
                        <li className="font-bold text-gray-700">Retrieve relevant remediation/diagnostics procedures.</li>
                        <li className="font-bold text-gray-700">Inject brand tone constraints & check formatting rules before returning.</li>
                      </div>
                    </div>
                  </div>
                )}

                {activeFlow === "execution" && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h4 className="text-xs font-black text-gray-800 uppercase">API & Inference Execution</h4>
                      <p className="text-[11px] text-gray-400 leading-relaxed">
                        Specifies the API orchestration pipeline: bundling model overrides, running inference over Google GenAI API, and tracking token overhead stats.
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-gray-100">
                      <span className="text-[9px] font-extrabold uppercase text-indigo-600 block">Runtime Target Configuration:</span>
                      <div className="bg-gray-50 rounded-xl p-3 border border-gray-100 space-y-2 text-[10px] font-mono">
                        <div className="flex justify-between">
                          <span className="text-gray-400 font-bold">Inference Model:</span>
                          <span className="text-gray-700 font-extrabold">{activeVersion.modelConfig.modelName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-400 font-bold">Temperature:</span>
                          <span className="text-gray-700 font-extrabold">{activeVersion.modelConfig.temperature}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-gray-400 font-bold">Max Output Tokens:</span>
                          <span className="text-gray-700 font-extrabold">{activeVersion.modelConfig.maxOutputTokens || "Auto"}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeFlow === "memory" && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h4 className="text-xs font-black text-gray-800 uppercase">Context & Memory Flow</h4>
                      <p className="text-[11px] text-gray-400 leading-relaxed">
                        Describes how context elements stack in the Gemini 1M context window to preserve the global state, variables, and historical ticket logs.
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-gray-100">
                      <span className="text-[9px] font-extrabold uppercase text-indigo-600 block">Key Context Domains:</span>
                      <div className="space-y-2">
                        <div className="p-2.5 bg-blue-50/40 rounded-xl border border-blue-100 text-[10px] leading-relaxed">
                          <span className="font-extrabold text-blue-800 block">Static Guidelines (High Priority)</span>
                          Guarantees systemic alignment on tone, brand, and safety policies.
                        </div>
                        <div className="p-2.5 bg-purple-50/40 rounded-xl border border-purple-100 text-[10px] leading-relaxed">
                          <span className="font-extrabold text-purple-800 block">Dynamic Variables (Context Domain)</span>
                          Injects user-specific customer parameters dynamically at run-time.
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {activeFlow === "output" && (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h4 className="text-xs font-black text-gray-800 uppercase">Response Extraction & Verification</h4>
                      <p className="text-[11px] text-gray-400 leading-relaxed">
                        Evaluates output validation: parsing JSON blocks, executing RegEx validations against negative guidelines, and warning UI if constraints are violated.
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-gray-100">
                      <span className="text-[9px] font-extrabold uppercase text-indigo-600 block">Active Assertion Compliance:</span>
                      <p className="text-[10px] text-gray-400 leading-relaxed">
                        Outputs are automatically ran against validation tests in the Benchmark tab to check brand criteria (e.g. presence of brand words, missing canned apologies).
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

        </div>

        {/* Right Side: Visual SVG Canvas Render Container */}
        <div className="flex-1 bg-gray-50 flex flex-col p-6 overflow-hidden relative select-none">
          {renderError ? (
            <div className="absolute inset-6 bg-red-50/90 border border-red-200 rounded-2xl flex flex-col items-center justify-center p-6 text-center space-y-3">
              <AlertCircle className="h-10 w-10 text-red-500 animate-bounce" />
              <div className="space-y-1 max-w-md">
                <h4 className="text-xs font-black text-red-700 uppercase">Mermaid Syntax Failure</h4>
                <p className="text-[11px] text-red-600 font-mono leading-relaxed bg-white/80 p-3 rounded-lg border border-red-100 max-h-36 overflow-y-auto">
                  {renderError}
                </p>
              </div>
              <button
                onClick={() => {
                  setMermaidCode(generatePreset(activeFlow));
                  setRenderError(null);
                }}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                Reset to Flow Preset
              </button>
            </div>
          ) : (
            <div className="flex-1 bg-white border border-gray-200 rounded-2xl p-6 shadow-sm flex items-center justify-center overflow-auto relative">
              <div ref={containerRef} className="max-w-full max-h-full flex items-center justify-center" id="mermaid-graph-canvas" />
            </div>
          )}

          <div className="mt-3 text-right">
            <span className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">
              ⚡ Live SVG Render Canvas • Double Click nodes to interact
            </span>
          </div>
        </div>

      </div>

    </div>
  );
}
