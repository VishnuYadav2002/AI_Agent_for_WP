import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { NavSection, OverviewData } from '../types.ts';

interface OverviewViewProps {
  data: OverviewData | null;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
}

export function OverviewView({ data, loading, onNavigate }: OverviewViewProps) {
  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 rounded-xl border border-slate-200 bg-white p-5 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-slate-200 bg-white p-6 animate-pulse" />
      </div>
    );
  }

  const { tenant, kpis, chartData } = data;
  const creditPct = Math.min(
    100,
    Math.round((tenant.creditsUsed / Math.max(1, tenant.monthlyCreditLimit)) * 100),
  );
  const freeMetaPct = Math.min(
    100,
    Math.round((tenant.freeMetaMessagesUsed / 1000) * 100),
  );

  return (
    <div className="space-y-6">
      {/* KPI Metric Strip — Flat Single Elevation with Tabular Numerals */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">AI Resolution Rate</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpis.aiResolutionRate}%
            </span>
            <span className="text-xs font-medium text-emerald-700">Target ≥ 70%</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {kpis.totalConversations} total conversations · {kpis.escalationRate}% escalated
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Avg End-to-End Latency</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {(kpis.avgLatencyMs / 1000).toFixed(2)}s
            </span>
            <span className="text-xs font-medium text-emerald-700">SLA ≤ 6.0s</span>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {kpis.avgLatencyMs} ms mean · RAG + Gemini + Tools
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Live Inbox Escalations</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpis.needsHumanCount}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              Open Inbox →
            </button>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {kpis.totalMessages} messages logged · 24h window tracked
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs font-medium text-slate-500">Captured Leads & Bookings</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {kpis.leadsCount + kpis.appointmentsCount}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('crm')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              View CRM →
            </button>
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {kpis.leadsCount} leads · {kpis.appointmentsCount} appointments
          </div>
        </div>
      </div>

      {/* Main Analytics + Operational Health Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Conversation Automation Volume
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                AI-resolved threads compared with human-escalated conversations over 7 days
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
                AI Resolved
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                Human Escalated
              </span>
            </div>
          </div>

          <div className="mt-5 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barSize={26}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748b', fontSize: 12 }}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 4px 12px rgba(15, 23, 42, 0.06)',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="aiResolved"
                  name="AI Resolved"
                  stackId="a"
                  fill="#059669"
                  radius={[0, 0, 4, 4]}
                />
                <Bar
                  dataKey="escalated"
                  name="Human Escalated"
                  stackId="a"
                  fill="#f59e0b"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Channel & Quota Panel */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
          <div className="space-y-5">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-base font-semibold text-slate-900">
                WhatsApp Channel & Quota
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Meta Cloud API health and monthly metered usage
              </p>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Business Number</span>
                <span className="font-mono text-xs font-medium text-slate-900 tabular-nums">
                  {tenant.whatsappPhoneNumber || 'Not connected'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Connection Mode</span>
                <span className="text-xs font-medium text-slate-900 capitalize">
                  {tenant.whatsappStatus === 'coexistence'
                    ? 'App Coexistence (v4)'
                    : tenant.whatsappStatus}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Meta Quality Rating</span>
                <span
                  className={`text-xs font-semibold ${
                    tenant.metaQualityRating === 'green'
                      ? 'text-emerald-700'
                      : tenant.metaQualityRating === 'yellow'
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {tenant.metaQualityRating === 'green'
                    ? 'Green — High'
                    : tenant.metaQualityRating === 'yellow'
                      ? 'Yellow — Medium'
                      : 'Red — Low'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Messaging Tier</span>
                <span className="font-mono text-xs text-slate-900 tabular-nums">
                  {tenant.messagingTier}
                </span>
              </div>
            </div>

            <div className="space-y-4 border-t border-slate-100 pt-4">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">AI Message Credits</span>
                  <span className="font-mono text-slate-600 tabular-nums">
                    {tenant.creditsUsed.toLocaleString()} /{' '}
                    {tenant.monthlyCreditLimit.toLocaleString()}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${
                      creditPct >= 80 ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${creditPct}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Meta Free Service Window (1,000/mo)
                  </span>
                  <span className="font-mono text-slate-600 tabular-nums">
                    {tenant.freeMetaMessagesUsed} / 1,000
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-slate-700"
                    style={{ width: `${freeMetaPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('whatsapp')}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            Manage Channel & Templates
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Quick Operational Launchpad */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('simulator')}
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">
              Test WhatsApp AI Agent
            </span>
            <MessageSquare className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Simulate text chats, Hinglish queries, voice notes (STT), image attachments,
            and live PostgreSQL tool calling with full citation traces.
          </p>
          <span className="mt-4 text-xs font-medium text-emerald-700 group-hover:underline">
            Launch Live Simulator →
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('knowledge')}
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">
              Knowledge Base & Crawler
            </span>
            <BookOpen className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {kpis.kbSourceCount} sources · {kpis.kbChunkCount} tenant-isolated chunks
            indexed. Upload PDFs, CSV catalogs, FAQs, or crawl your website.
          </p>
          <span className="mt-4 text-xs font-medium text-emerald-700 group-hover:underline">
            Manage Training Data →
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('agent')}
          className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition-colors hover:border-emerald-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">
              Guardrails & Tool Calling
            </span>
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            Enforce Meta 2026 business-only policy, Zero-Data-Retention API mode,
            debounce delays, and custom REST webhook schemas.
          </p>
          <span className="mt-4 text-xs font-medium text-emerald-700 group-hover:underline">
            Configure Agent Rules →
          </span>
        </button>
      </div>

      {/* Compliance & Workspace Summary Footer Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1.5 font-medium text-slate-800">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            Business Hours: {tenant.businessHoursStart}–{tenant.businessHoursEnd}{' '}
            ({tenant.timezone})
          </span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-slate-500" />
            Tenant Isolation ID: <span className="font-mono">#{tenant.id}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-slate-500" />
            Plan: <span className="capitalize font-medium text-slate-800">{tenant.planTier}</span>
          </span>
        </div>
        <span className="text-slate-500">
          Zero-Data-Retention LLM Mode · Meta Business-Specific Policy Active
        </span>
      </div>
    </div>
  );
}
