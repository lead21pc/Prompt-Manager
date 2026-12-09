import React, { useState, useEffect } from "react";
import { Cpu, CheckCircle2, AlertTriangle, Key, Link2, Shield, Settings, Zap, ArrowRight, Play, RefreshCw, Eye, EyeOff } from "lucide-react";
import { AIIntegrationState, AIProviderConfig } from "../types";

export default function PromptAIIntegration() {
  const [state, setState] = useState<AIIntegrationState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Handshake testing states
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { success: boolean; message: string }>>({});

  // Password visibility
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetchAIState();
  }, []);

  const fetchAIState = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/ai/state");
      if (res.ok) {
        const data = await res.json();
        setState(data);
      }
    } catch (err) {
      console.error("Failed to fetch AI Integration state:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleProvider = (providerId: string) => {
    if (!state) return;
    setState({
      ...state,
      providers: {
        ...state.providers,
        [providerId]: {
          ...state.providers[providerId],
          enabled: !state.providers[providerId].enabled
        }
      }
    });
  };

  const handleFieldChange = (providerId: string, field: keyof AIProviderConfig, value: string) => {
    if (!state) return;
    setState({
      ...state,
      providers: {
        ...state.providers,
        [providerId]: {
          ...state.providers[providerId],
          [field]: value
        }
      }
    });
  };

  const handleSaveState = async () => {
    if (!state) return;
    try {
      setSaving(true);
      setSaveSuccess(false);
      const res = await fetch("/api/ai/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: state.providers })
      });
      if (res.ok) {
        const data = await res.json();
        setState(data.aiState);
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      }
    } catch (err) {
      console.error("Failed to save AI Integration state:", err);
    } finally {
      setSaving(false);
    }
  };

  const handleTestHandshake = async (providerId: string) => {
    if (!state) return;
    const provider = state.providers[providerId];

    try {
      setTestingId(providerId);
      // Temporary clear
      setTestResults(prev => {
        const copy = { ...prev };
        delete copy[providerId];
        return copy;
      });

      const res = await fetch("/api/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId,
          apiKey: provider.apiKey,
          baseUrl: provider.baseUrl,
          modelName: provider.defaultModel
        })
      });

      const result = await res.json();
      setTestResults(prev => ({
        ...prev,
        [providerId]: {
          success: result.success,
          message: result.message
        }
      }));
    } catch (err: any) {
      setTestResults(prev => ({
        ...prev,
        [providerId]: {
          success: false,
          message: `Connection attempt aborted: ${err.message || err}`
        }
      }));
    } finally {
      setTestingId(null);
    }
  };

  const toggleKeyVisibility = (id: string) => {
    setShowKeys(prev => ({ ...prev, [id]: !prev[id] }));
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center h-full p-8 bg-gray-50 text-gray-500" id="ai-loading-view">
        <RefreshCw className="h-8 w-8 animate-spin text-blue-600 mb-4" />
        <span className="text-sm font-semibold font-mono">Syncing AI Gateway Channels...</span>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex-1 p-8 bg-gray-50 text-gray-500" id="ai-error-view">
        <div className="max-w-md mx-auto text-center py-12">
          <AlertTriangle className="h-12 w-12 text-yellow-500 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-gray-800">Connection Failure</h3>
          <p className="text-sm mt-1">Unable to initialize the global AI Provider configurations.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-50 overflow-y-auto" id="ai-integration-container">
      {/* AstroTech Sub-Header Panel */}
      <div className="bg-white border-b border-gray-200 px-8 py-6 flex items-center justify-between shadow-sm shrink-0" id="ai-integration-header">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-blue-500/10 text-blue-600 rounded-lg">
              <Cpu className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-bold text-gray-900 tracking-tight font-sans">Multi-Provider AI Gateway</h2>
          </div>
          <p className="text-xs text-gray-500 font-mono">
            Register secret keys, endpoints, and configure automatic provider-switching fallback chains.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {saveSuccess && (
            <span className="text-xs text-green-600 font-bold flex items-center gap-1 bg-green-50 px-2.5 py-1.5 rounded-lg border border-green-200">
              <CheckCircle2 className="h-3.5 w-3.5" /> Configurations Saved Successfully!
            </span>
          )}
          <button
            onClick={handleSaveState}
            disabled={saving}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-bold text-xs rounded-lg transition-colors shadow-sm flex items-center gap-1.5 font-mono"
            id="btn-save-ai-settings"
          >
            {saving ? "Saving Changes..." : "Commit Settings"}
          </button>
        </div>
      </div>

      {/* Main Grid View */}
      <div className="p-8 max-w-7xl mx-auto w-full space-y-6" id="ai-providers-grid-wrapper">
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex items-start gap-3 text-blue-800" id="ai-info-banner">
          <Shield className="h-5 w-5 shrink-0 text-blue-600 mt-0.5" />
          <div className="text-xs space-y-1">
            <span className="font-bold block">Lưu trữ API key cục bộ</span>
            <p>
              API key được giữ ở backend và không được trả về trình duyệt. Key hiện được lưu trong JSON cục bộ,
              chưa được mã hóa bằng kho bí mật của hệ điều hành. Thiếu cấu hình sẽ báo lỗi execution.
              Để trống ô key khi lưu để giữ key hiện có.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" id="providers-grid">
          {Object.values(state.providers).map((provider) => {
            const isEnabled = provider.enabled;
            const hasTestResult = testResults[provider.id] !== undefined;
            const testResult = testResults[provider.id];
            const isTesting = testingId === provider.id;

            return (
              <div
                key={provider.id}
                className={`bg-white border rounded-xl shadow-sm transition-all overflow-hidden flex flex-col justify-between ${
                  isEnabled ? "border-blue-500/30 ring-1 ring-blue-500/5" : "border-gray-200 opacity-80"
                }`}
                id={`provider-card-${provider.id}`}
              >
                {/* Provider Card Header */}
                <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
                  <div className="flex items-center gap-2.5">
                    <span className={`p-2 rounded-lg text-xs font-bold font-mono ${
                      isEnabled ? "bg-blue-50 text-blue-600" : "bg-gray-200 text-gray-500"
                    }`}>
                      {provider.id.toUpperCase()}
                    </span>
                    <div>
                      <h3 className="font-bold text-sm text-gray-900 font-sans">{provider.name}</h3>
                      <span className="text-[10px] text-gray-400 block font-mono">ID: {provider.id}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        onChange={() => handleToggleProvider(provider.id)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                    </label>
                  </div>
                </div>

                {/* Form Fields */}
                <div className="p-5 space-y-4 flex-1">
                  {/* API Key */}
                  {provider.id !== "lmstudio" && provider.id !== "ollama" && (
                    <div>
                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1 font-mono">
                        <Key className="h-3 w-3" /> API Credentials Secret Key
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type={showKeys[provider.id] ? "text" : "password"}
                          value={provider.apiKey || ""}
                          onChange={(e) => handleFieldChange(provider.id, "apiKey", e.target.value)}
                          placeholder={provider.hasApiKey ? "Đã cấu hình key; để trống để giữ nguyên" : "Chưa cấu hình key"}
                          className="w-full pl-3 pr-10 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => toggleKeyVisibility(provider.id)}
                          className="absolute right-3 text-gray-400 hover:text-gray-600 focus:outline-none"
                        >
                          {showKeys[provider.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Base URL */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1 font-mono">
                      <Link2 className="h-3 w-3" /> Connection Endpoint URL
                    </label>
                    <input
                      type="text"
                      value={provider.baseUrl}
                      onChange={(e) => handleFieldChange(provider.id, "baseUrl", e.target.value)}
                      placeholder={
                        provider.id === "openai" ? "https://api.openai.com/v1" :
                        provider.id === "anthropic" ? "https://api.anthropic.com/v1" :
                        provider.id === "openrouter" ? "https://openrouter.ai/api/v1" :
                        provider.id === "lmstudio" ? "http://localhost:1234/v1" :
                        provider.id === "ollama" ? "http://localhost:11434/v1" : "Custom https endpoint URL"
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                    />
                  </div>

                  {/* Default Model */}
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1 font-mono">
                      <Settings className="h-3 w-3" /> Standard Model Name Identifier
                    </label>
                    <input
                      type="text"
                      value={provider.defaultModel}
                      onChange={(e) => handleFieldChange(provider.id, "defaultModel", e.target.value)}
                      placeholder="e.g., gpt-4o, claude-3-5-sonnet, llama3"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                    />
                  </div>
                </div>

                {/* Handshake Result Box */}
                {hasTestResult && (
                  <div className={`mx-5 mb-4 p-3.5 border rounded-lg text-xs font-mono space-y-1 ${
                    testResult?.success
                      ? "bg-green-50 border-green-200 text-green-800"
                      : "bg-red-50 border-red-200 text-red-800"
                  }`}>
                    <div className="flex items-center gap-1.5 font-bold">
                      {testResult?.success ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-green-600" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                      )}
                      <span>{testResult?.success ? "Handshake Verification Passed" : "Handshake Failed"}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed break-words">{testResult?.message}</p>
                  </div>
                )}

                {/* Test Action */}
                <div className="p-5 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
                  <div className="text-[10px] text-gray-400 font-medium font-mono">
                    {isEnabled ? "Channel is online & switchable" : "Channel is deactivated"}
                  </div>
                  <button
                    onClick={() => handleTestHandshake(provider.id)}
                    disabled={isTesting || (!provider.apiKey && provider.id !== "lmstudio" && provider.id !== "ollama" && provider.id !== "gemini")}
                    className="px-3.5 py-1.5 bg-white border border-gray-200 hover:border-gray-300 rounded-lg text-xs font-bold text-gray-700 shadow-sm transition-all hover:bg-gray-50 flex items-center gap-1.5 font-mono disabled:opacity-40"
                    id={`btn-test-${provider.id}`}
                  >
                    {isTesting ? (
                      <>
                        <RefreshCw className="h-3 w-3 animate-spin text-blue-600" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3 text-blue-600" />
                        Run Connection Handshake
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
