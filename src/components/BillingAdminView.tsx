import { useCallback, useEffect, useState } from 'react';
import { CreditCard, ShieldAlert } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { AuditLogItem, Workspace } from '../types.ts';

interface BillingViewProps {
  workspace: Workspace;
  onWorkspaceUpdated: (updated: Workspace) => void;
}

const PLANS = [
  {
    id: 'starter',
    audience: 'For early-stage storefronts',
    name: 'Starter',
    priceUsd: '$49 / mo',
    priceInr: '₹3,999 / mo',
    credits: '2,500 AI credits / mo',
    limits: ['1 WhatsApp Business Number', '25 MB Knowledge Base', '2 Team Seats'],
  },
  {
    id: 'growth',
    audience: 'For scaling support & sales teams',
    name: 'Growth',
    priceUsd: '$149 / mo',
    priceInr: '₹11,999 / mo',
    credits: '10,000 AI credits / mo',
    limits: ['3 WhatsApp Business Numbers', '250 MB Knowledge Base', '10 Team Seats'],
  },
  {
    id: 'enterprise',
    audience: 'For high-volume multi-brand ops',
    name: 'Enterprise',
    priceUsd: '$499 / mo',
    priceInr: '₹39,999 / mo',
    credits: '50,000 AI credits / mo',
    limits: ['Unlimited WhatsApp Numbers', '2 GB Knowledge Base + Custom Webhooks', 'Unlimited Seats'],
  },
] as const;

export function BillingView({ workspace, onWorkspaceUpdated }: BillingViewProps) {
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');
  const [updating, setUpdating] = useState(false);
  const [message, setMessage] = useState('');

  const creditPct = Math.min(
    100,
    Math.round((workspace.creditsUsed / Math.max(1, workspace.monthlyCreditLimit)) * 100),
  );

  const handlePlanUpdate = async (planTier: string) => {
    setUpdating(true);
    setMessage('');
    try {
      const res = await authFetch(`/api/tenants/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ planTier }),
      });
      const data = await res.json();
      if (res.ok) {
        onWorkspaceUpdated(data.workspace);
        setMessage(`Workspace subscription switched to ${planTier.toUpperCase()} tier.`);
      }
    } finally {
      setUpdating(false);
    }
  };

  const handleTopUp = async (amount: number) => {
    setUpdating(true);
    setMessage('');
    try {
      const res = await authFetch(`/api/tenants/${workspace.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ topUpCredits: amount }),
      });
      const data = await res.json();
      if (res.ok) {
        onWorkspaceUpdated(data.workspace);
        setMessage(
          `Added +${amount.toLocaleString()} AI message credits via ${
            currency === 'INR' ? 'Razorpay UPI/GST' : 'Stripe USD'
          }.`,
        );
      }
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {message}
        </div>
      )}

      {/* Usage & Wallet Metering */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Usage & Meta Messaging Wallet
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Real-time AI credits and Meta’s 1,000 free monthly service messages
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setCurrency('USD')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  currency === 'USD' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Stripe (USD)
              </button>
              <button
                type="button"
                onClick={() => setCurrency('INR')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  currency === 'INR' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Razorpay (INR / GST)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <div className="text-xs text-slate-500">AI Credits Consumed</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {workspace.creditsUsed.toLocaleString()}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                of {workspace.monthlyCreditLimit.toLocaleString()} ({creditPct}%)
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Meta Free Service Pool</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {workspace.freeMetaMessagesUsed} / 1,000
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Free tier per WhatsApp number
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Paid Meta Conversations</div>
              <div className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {workspace.paidMetaMessagesUsed}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Pass-through Meta delivery fees
              </div>
            </div>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full ${
                creditPct >= 80 ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
              style={{ width: `${creditPct}%` }}
            />
          </div>
          {creditPct >= 80 && (
            <div className="text-xs font-medium text-amber-800">
              Quota Alert: Workspace has used {creditPct}% of monthly AI credits. Top up
              below to prevent human-only fallback at 100%.
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <CreditCard className="h-4 w-4 text-emerald-700" />
              Instant Credit Top-Up
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Add rollover AI credits with automated{' '}
              {currency === 'INR' ? 'GST tax invoice' : 'Stripe receipt'}.
            </p>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              disabled={updating}
              onClick={() => handleTopUp(2500)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-800 hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              <span>+2,500 AI Credits</span>
              <span className="font-mono tabular-nums">
                {currency === 'INR' ? '₹1,499' : '$19'}
              </span>
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={() => handleTopUp(10000)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-800 hover:border-emerald-300 hover:bg-emerald-50/40"
            >
              <span>+10,000 AI Credits</span>
              <span className="font-mono tabular-nums">
                {currency === 'INR' ? '₹4,999' : '$65'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Tiered Plans Matrix */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {PLANS.map((plan) => {
          const isCurrent = workspace.planTier === plan.id;
          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-xl border bg-white p-6 ${
                isCurrent ? 'border-emerald-600' : 'border-slate-200'
              }`}
            >
              <div>
                <div className="text-xs text-slate-500">{plan.audience}</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <h3 className="text-lg font-semibold text-slate-900">{plan.name}</h3>
                  <span className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                    {currency === 'INR' ? plan.priceInr : plan.priceUsd}
                  </span>
                </div>
                <div className="mt-2 font-mono text-xs font-medium text-emerald-700 tabular-nums">
                  {plan.credits}
                </div>

                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
                  {plan.limits.map((lim) => (
                    <li key={lim}>{lim}</li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || updating}
                onClick={() => handlePlanUpdate(plan.id)}
                className={`mt-6 w-full rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
                  isCurrent
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-default'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {isCurrent ? 'Current Plan' : `Switch to ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// =============================================================================
// SUPER ADMIN CONSOLE (Module 8)
// =============================================================================
export function SuperAdminView() {
  const [tenants, setTenants] = useState<Workspace[]>([]);
  const [audits, setAudits] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAdmin = useCallback(async () => {
    try {
      const res = await authFetch('/api/admin/tenants');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load platform console');
      setTenants(data.tenants || []);
      setAudits(data.auditLogs || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const handleUpdateTenant = async (
    tenantId: number,
    patch: { status?: string; planTier?: string; monthlyCreditLimit?: number },
  ) => {
    try {
      const res = await authFetch(`/api/admin/tenants/${tenantId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      if (res.ok) await loadAdmin();
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return <div className="h-80 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error}
      </div>
    );
  }

  const totalCredits = tenants.reduce((s, t) => s + t.creditsUsed, 0);
  const activeCount = tenants.filter((t) => t.status === 'active').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">Total Platform Tenants</div>
          <div className="mt-1 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {tenants.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {activeCount} active · {tenants.length - activeCount} suspended
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">Global AI Credits Metered</div>
          <div className="mt-1 font-mono text-3xl font-semibold text-slate-900 tabular-nums">
            {totalCredits.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Primary routing: gemini-4-hydrogen
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">Meta Quality Compliance</div>
          <div className="mt-1 font-mono text-3xl font-semibold text-emerald-700 tabular-nums">
            {tenants.length > 0
              ? `${Math.round(
                  (tenants.filter((t) => t.metaQualityRating === 'green').length /
                    tenants.length) *
                    100,
                )}%`
              : '100%'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Target ≥ 98% Green / High</div>
        </div>
      </div>

      {/* Tenant Governance Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-emerald-700" />
            <h2 className="text-base font-semibold text-slate-900">
              Platform Tenant Governance
            </h2>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">Tenant Workspace</th>
                <th className="px-4 py-3">WhatsApp Number</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3 text-right">Credits Used</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tenants.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-900">{t.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      #{t.id} · {t.slug}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-700 tabular-nums">
                    {t.whatsappPhoneNumber || 'Not connected'}
                  </td>
                  <td className="px-4 py-3.5">
                    <select
                      value={t.planTier}
                      onChange={(e) =>
                        handleUpdateTenant(t.id, { planTier: e.target.value })
                      }
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs capitalize"
                    >
                      <option value="starter">Starter</option>
                      <option value="growth">Growth</option>
                      <option value="enterprise">Enterprise</option>
                    </select>
                  </td>
                  <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-800 tabular-nums">
                    {t.creditsUsed.toLocaleString()} /{' '}
                    {t.monthlyCreditLimit.toLocaleString()}
                  </td>
                  <td className="px-4 py-3.5 text-xs font-semibold capitalize">
                    <span
                      className={
                        t.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                      }
                    >
                      {t.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateTenant(t.id, {
                          status: t.status === 'active' ? 'suspended' : 'active',
                        })
                      }
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                        t.status === 'active'
                          ? 'border-red-200 text-red-700 hover:bg-red-50'
                          : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                      }`}
                    >
                      {t.status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Global Audit Log */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-6 py-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Global Immutable Audit Trail (NFR-7)
          </h3>
        </div>
        <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
          {audits.map((a) => (
            <div
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 px-6 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono font-medium text-slate-900">{a.action}</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">{a.actorEmail}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {new Date(a.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
