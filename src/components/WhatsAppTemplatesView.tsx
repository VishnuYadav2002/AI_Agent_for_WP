import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { TemplateItem, Workspace } from '../types.ts';

interface WhatsAppTemplatesViewProps {
  workspace: Workspace;
  onWorkspaceUpdated: (updated: Workspace) => void;
}

export function WhatsAppTemplatesView({
  workspace,
  onWorkspaceUpdated,
}: WhatsAppTemplatesViewProps) {
  const [phone, setPhone] = useState(workspace.whatsappPhoneNumber || '+1 (415) 555-0194');
  const [displayName, setDisplayName] = useState(
    workspace.whatsappDisplayName || workspace.name,
  );
  const [phoneNumberId, setPhoneNumberId] = useState(
    workspace.whatsappPhoneNumberId || '109482716450129',
  );
  const [wabaId, setWabaId] = useState(workspace.whatsappWabaId || '448102938471625');
  const [connectionMode, setConnectionMode] = useState<'connected' | 'coexistence'>(
    workspace.whatsappStatus === 'connected' ? 'connected' : 'coexistence',
  );
  const [savingConn, setSavingConn] = useState(false);
  const [copied, setCopied] = useState(false);

  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState<'utility' | 'authentication' | 'marketing'>(
    'utility',
  );
  const [tplLanguage, setTplLanguage] = useState('en_US');
  const [tplBody, setTplBody] = useState(
    'Hi {{1}}, your order {{2}} is confirmed and scheduled for delivery on {{3}}.',
  );
  const [creatingTpl, setCreatingTpl] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const webhookUrl = `${window.location.origin}/api/webhooks/whatsapp/${workspace.slug}`;

  const loadTemplates = useCallback(async () => {
    try {
      const res = await authFetch(`/api/tenants/${workspace.id}/templates`);
      const data = await res.json();
      if (res.ok) setTemplates(data.templates || []);
    } catch (err) {
      console.error(err);
    }
  }, [workspace.id]);

  useEffect(() => {
    setPhone(workspace.whatsappPhoneNumber || '');
    setDisplayName(workspace.whatsappDisplayName || workspace.name);
    setPhoneNumberId(workspace.whatsappPhoneNumberId || '');
    setWabaId(workspace.whatsappWabaId || '');
    loadTemplates();
  }, [workspace, loadTemplates]);

  const handleSaveConnection = async (status: 'connected' | 'coexistence' | 'disconnected') => {
    setSavingConn(true);
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/tenants/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          whatsappPhoneNumber: phone,
          whatsappDisplayName: displayName,
          whatsappPhoneNumberId: phoneNumberId,
          whatsappWabaId: wabaId,
          whatsappStatus: status,
          metaQualityRating: 'green',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Connection update failed');
      onWorkspaceUpdated(data.workspace);
      setNotice(
        status === 'disconnected'
          ? 'WhatsApp Business number disconnected.'
          : 'Meta Embedded Signup v4 configuration saved and webhook subscribed.',
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update channel');
    } finally {
      setSavingConn(false);
    }
  };

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || !tplBody.trim()) return;
    setCreatingTpl(true);
    setError('');
    try {
      const res = await authFetch(`/api/tenants/${workspace.id}/templates`, {
        method: 'POST',
        body: JSON.stringify({
          name: tplName,
          category: tplCategory,
          language: tplLanguage,
          bodyText: tplBody,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Template submission failed');
      setTplName('');
      await loadTemplates();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Template creation failed');
    } finally {
      setCreatingTpl(false);
    }
  };

  const handleDeleteTemplate = async (id: number) => {
    try {
      const res = await authFetch(`/api/tenants/${workspace.id}/templates/${id}`, {
        method: 'DELETE',
      });
      if (res.ok) setTemplates((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {/* Meta Embedded Signup v4 & Channel Health */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Meta Embedded Signup v4 & Coexistence
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Connect a Cloud API virtual number or pair an existing WhatsApp Business App
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                workspace.whatsappStatus === 'disconnected'
                  ? 'text-slate-500'
                  : 'text-emerald-700'
              }`}
            >
              {workspace.whatsappStatus === 'coexistence'
                ? 'Active · App Coexistence'
                : workspace.whatsappStatus === 'connected'
                  ? 'Active · Cloud API'
                  : 'Disconnected'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                WhatsApp Business Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (415) 555-0194"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Verified Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Meta Phone Number ID
              </label>
              <input
                type="text"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                WhatsApp Business Account (WABA) ID
              </label>
              <input
                type="text"
                value={wabaId}
                onChange={(e) => setWabaId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Onboarding Mode
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConnectionMode('coexistence')}
                className={`flex-1 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  connectionMode === 'coexistence'
                    ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <div className="font-semibold">WhatsApp Business App Coexistence</div>
                <div className="mt-0.5 text-[11px] opacity-80">
                  Keep using the mobile Business App alongside automated Cloud API AI
                </div>
              </button>
              <button
                type="button"
                onClick={() => setConnectionMode('connected')}
                className={`flex-1 rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  connectionMode === 'connected'
                    ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <div className="font-semibold">Dedicated Cloud API Number</div>
                <div className="mt-0.5 text-[11px] opacity-80">
                  Pure high-throughput Cloud API routing with 10K–100K/day tier scaling
                </div>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              disabled={savingConn}
              onClick={() => handleSaveConnection(connectionMode)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              {savingConn ? 'Connecting...' : 'Connect WhatsApp Business'}
            </button>
            {workspace.whatsappStatus !== 'disconnected' && (
              <button
                type="button"
                disabled={savingConn}
                onClick={() => handleSaveConnection('disconnected')}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>

        {/* Webhook Endpoint & Live Health Monitor */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-5">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Webhook Callback & Meta Health
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              HMAC-SHA256 verified (`X-Hub-Signature-256`) with sub-1s HTTP 200 ACK
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Tenant Webhook Callback URL
            </label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={webhookUrl}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700"
              />
              <button
                type="button"
                onClick={handleCopyWebhook}
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Webhook Verify Token
            </label>
            <input
              type="text"
              readOnly
              value={workspace.webhookVerifyToken}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700"
            />
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-3 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Meta Quality Rating</span>
              <span className="font-semibold text-emerald-700">
                {workspace.metaQualityRating === 'green'
                  ? 'Green — High'
                  : workspace.metaQualityRating}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Messaging Tier Limit</span>
              <span className="font-mono text-slate-900 tabular-nums">
                {workspace.messagingTier}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Webhook Verification</span>
              <span className="font-medium text-slate-900">
                {workspace.webhookVerified ? 'Verified' : 'Pending Handshake'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* WhatsApp Template Message Manager (FR-4.7) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleCreateTemplate}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-5"
        >
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-base font-semibold text-slate-900">
              Create Meta Template Message
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Required to message contacts outside the 24-hour customer service window
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Template Name (snake_case)
            </label>
            <input
              type="text"
              required
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder="e.g. delivery_slot_confirmation"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Category</label>
              <select
                value={tplCategory}
                onChange={(e) =>
                  setTplCategory(
                    e.target.value as 'utility' | 'authentication' | 'marketing',
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                <option value="utility">Utility</option>
                <option value="authentication">Authentication</option>
                <option value="marketing">Marketing</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Language</label>
              <input
                type="text"
                value={tplLanguage}
                onChange={(e) => setTplLanguage(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Body Text (use &#123;&#123;1&#125;&#125;, &#123;&#123;2&#125;&#125; variables)
            </label>
            <textarea
              rows={4}
              required
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={creatingTpl}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {creatingTpl ? 'Submitting...' : 'Submit Template to Meta'}
          </button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7 overflow-hidden">
          <div className="border-b border-slate-200 px-6 py-4">
            <h3 className="text-base font-semibold text-slate-900">
              Registered WhatsApp Templates
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Approved templates are directly selectable in Live Inbox when 24h windows expire
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {templates.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No templates submitted yet.
              </div>
            ) : (
              templates.map((tpl) => (
                <div key={tpl.id} className="flex items-start justify-between gap-4 px-6 py-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">
                        {tpl.name}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="capitalize text-slate-600">{tpl.category}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono text-slate-500">{tpl.language}</span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-semibold capitalize ${
                          tpl.metaStatus === 'approved'
                            ? 'text-emerald-700'
                            : tpl.metaStatus === 'pending'
                              ? 'text-amber-700'
                              : 'text-red-700'
                        }`}
                      >
                        {tpl.metaStatus}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                      {tpl.bodyText}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(tpl.id)}
                    className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
