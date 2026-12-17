import { useCallback, useEffect, useState } from 'react';
import { Plus, Save, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AgentConfig, AgentTool } from '../types.ts';

interface AgentConfigViewProps {
  tenantId: number;
}

export function AgentConfigView({ tenantId }: AgentConfigViewProps) {
  const [config, setConfig] = useState<AgentConfig | null>(null);
  const [tools, setTools] = useState<AgentTool[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');

  // Custom webhook tool form
  const [newToolName, setNewToolName] = useState('');
  const [newToolDesc, setNewToolDesc] = useState('');
  const [newToolEndpoint, setNewToolEndpoint] = useState('');
  const [newToolSchema, setNewToolSchema] = useState(
    '{\n  "type": "object",\n  "properties": {\n    "customerId": { "type": "string", "description": "CRM customer ID" }\n  },\n  "required": ["customerId"]\n}',
  );

  const loadConfig = useCallback(async () => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/agent`);
      const data = await res.json();
      if (res.ok) {
        setConfig(data.config);
        setTools(data.tools || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    setLoading(true);
    loadConfig();
  }, [tenantId, loadConfig]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    setError('');
    setSavedMsg('');
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/agent`, {
        method: 'PATCH',
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save configuration');
      setConfig(data.config);
      setSavedMsg('Agent rules, guardrails, and compliance policies saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTool = async (tool: AgentTool) => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/tools/${tool.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !tool.enabled }),
      });
      if (res.ok) {
        setTools((prev) =>
          prev.map((t) => (t.id === tool.id ? { ...t, enabled: !t.enabled } : t)),
        );
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddCustomTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newToolName.trim() || !newToolDesc.trim()) return;
    setError('');
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/tools`, {
        method: 'POST',
        body: JSON.stringify({
          name: newToolName.trim(),
          description: newToolDesc.trim(),
          endpointUrl: newToolEndpoint.trim(),
          schemaJson: newToolSchema,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add tool');
      setTools((prev) => [...prev, data.tool]);
      setNewToolName('');
      setNewToolDesc('');
      setNewToolEndpoint('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to add tool');
    }
  };

  const handleDeleteTool = async (toolId: number) => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/tools/${toolId}`, {
        method: 'DELETE',
      });
      if (res.ok) setTools((prev) => prev.filter((t) => t.id !== toolId));
    } catch (err) {
      console.error(err);
    }
  };

  if (loading || !config) {
    return <div className="h-96 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Main Agent Persona & Guardrails Form */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 lg:col-span-7"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              AI Persona, Guardrails & Orchestration
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Changes apply immediately to incoming WhatsApp chats and the Live Simulator
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        {savedMsg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {savedMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">Agent Name</label>
            <input
              type="text"
              value={config.agentName}
              onChange={(e) => setConfig({ ...config, agentName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Response Tone
            </label>
            <select
              value={config.tone}
              onChange={(e) => setConfig({ ...config, tone: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="friendly">Friendly & Approachable</option>
              <option value="formal">Formal & Executive</option>
              <option value="concise">Concise & Direct</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Business Domain
            </label>
            <input
              type="text"
              value={config.businessDomain}
              onChange={(e) => setConfig({ ...config, businessDomain: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Primary Gemini Model
            </label>
            <select
              value={config.primaryModel}
              onChange={(e) => setConfig({ ...config, primaryModel: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced RAG & Tools)</option>
              <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Ultra-Low Latency)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700">
            Custom Behavioral Instructions
          </label>
          <textarea
            rows={4}
            value={config.systemInstructions}
            onChange={(e) =>
              setConfig({ ...config, systemInstructions: e.target.value })
            }
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Operating Schedule
            </label>
            <select
              value={config.operatingMode}
              onChange={(e) => setConfig({ ...config, operatingMode: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="24_7">24/7 Full Automation</option>
              <option value="after_hours">Outside Business Hours Only</option>
              <option value="tier1_triage">Tier-1 Triage Before Human</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Message Debounce (sec)
            </label>
            <input
              type="number"
              min={1}
              max={10}
              value={config.debounceSeconds}
              onChange={(e) =>
                setConfig({ ...config, debounceSeconds: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Spam Limit (msgs/min)
            </label>
            <input
              type="number"
              min={3}
              max={60}
              value={config.spamMaxPerMin}
              onChange={(e) =>
                setConfig({ ...config, spamMaxPerMin: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700">
            Auto-Escalation Trigger Keywords (comma-separated)
          </label>
          <input
            type="text"
            value={config.escalationKeywords}
            onChange={(e) =>
              setConfig({ ...config, escalationKeywords: e.target.value })
            }
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            Compliance & Anti-Hallucination Controls
          </div>

          {(
            [
              [
                'businessOnlyCompliance',
                'Meta Business-Specific AI Mandate (CR-01)',
                'Restrict replies strictly to workspace business inquiries; refuse open-ended general-purpose chatbot requests.',
              ],
              [
                'zeroRetentionMode',
                'Zero-Data-Retention LLM Mode (CR-02)',
                'Enforces store: false on every Gemini interaction so customer chats are never retained for model training.',
              ],
              [
                'multilingualAutoDetect',
                'Multilingual & Code-Mixed Auto-Detection (FR-3.2)',
                'Automatically reply in English, Hindi, Hinglish, or the customer’s regional language.',
              ],
              [
                'antiHallucinationStrict',
                'Strict RAG Grounding & Anti-Hallucination (FR-3.3)',
                'Only quote prices, SKUs, and policies verified in tenant Knowledge Base chunks or deterministic tools.',
              ],
            ] as const
          ).map(([field, label, desc]) => (
            <label
              key={field}
              className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border border-slate-200/80 bg-slate-50/50 p-3"
            >
              <div>
                <div className="text-xs font-medium text-slate-900">{label}</div>
                <div className="mt-0.5 text-[11px] text-slate-500">{desc}</div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(config[field])}
                onChange={(e) => setConfig({ ...config, [field]: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-emerald-700"
              />
            </label>
          ))}
        </div>
      </form>

      {/* Right: Structured Tool Calling & Custom Webhooks */}
      <div className="space-y-6 lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Wrench className="h-4 w-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Structured Tool Calling (FR-3.5)
            </h2>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {tools.map((tool) => (
              <div
                key={tool.id}
                className="flex items-start justify-between gap-3 py-3 first:pt-0"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {tool.name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      · {tool.toolType.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600">{tool.description}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleTool(tool)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      tool.enabled
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {tool.enabled ? 'Enabled' : 'Paused'}
                  </button>
                  {tool.toolType === 'custom_webhook' && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTool(tool.id)}
                      className="rounded-md border border-slate-200 p-1 text-slate-500 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Add Custom JSON-Schema Webhook Tool */}
        <form
          onSubmit={handleAddCustomTool}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-3.5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Add Custom REST Webhook Tool
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Expose external CRM, ERP, or inventory APIs via JSON Schema parameters.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Function Name
            </label>
            <input
              type="text"
              value={newToolName}
              onChange={(e) => setNewToolName(e.target.value)}
              placeholder="e.g. check_warranty_status"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Description for AI Model
            </label>
            <input
              type="text"
              value={newToolDesc}
              onChange={(e) => setNewToolDesc(e.target.value)}
              placeholder="Check product warranty coverage by serial number"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              HTTPS Webhook Endpoint
            </label>
            <input
              type="url"
              value={newToolEndpoint}
              onChange={(e) => setNewToolEndpoint(e.target.value)}
              placeholder="https://api.yourcompany.com/webhooks/warranty"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              JSON Schema Parameters
            </label>
            <textarea
              rows={4}
              value={newToolSchema}
              onChange={(e) => setNewToolSchema(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-[11px] text-slate-800 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-900 bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Register Webhook Tool
          </button>
        </form>
      </div>
    </div>
  );
}
