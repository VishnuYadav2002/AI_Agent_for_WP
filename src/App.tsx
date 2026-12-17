import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CreditCard,
  Inbox,
  LogOut,
  MessageSquareText,
  PhoneCall,
  Plus,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { AgentConfigView } from './components/AgentConfigView.tsx';
import { BillingView, SuperAdminView } from './components/BillingAdminView.tsx';
import { CrmView } from './components/CrmView.tsx';
import { KnowledgeBaseView } from './components/KnowledgeBaseView.tsx';
import { LiveInboxView } from './components/LiveInboxView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { SimulatorView } from './components/SimulatorView.tsx';
import { WhatsAppTemplatesView } from './components/WhatsAppTemplatesView.tsx';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type { NavSection, OverviewData, UserProfile, Workspace } from './types.ts';

const SECTION_META: Record<NavSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Workspace Overview',
    subtitle: 'Automation KPIs, Meta quality health, and usage metering',
  },
  inbox: {
    title: 'Shared Live Inbox',
    subtitle: 'Real-time human takeover, reply citations, and 24-hour service windows',
  },
  simulator: {
    title: 'WhatsApp AI Simulator',
    subtitle: 'Live test text, voice notes (STT), images, RAG citations, and tool calling',
  },
  knowledge: {
    title: 'Knowledge Base & Crawler',
    subtitle: 'Tenant-isolated documents, CSV catalogs, FAQs, and public URL ingestion',
  },
  agent: {
    title: 'AI Agent & Tools',
    subtitle: 'Persona, Meta compliance guardrails, debouncing, and structured webhooks',
  },
  whatsapp: {
    title: 'WhatsApp & Templates',
    subtitle: 'Meta Embedded Signup v4, webhook verification, and approved templates',
  },
  crm: {
    title: 'CRM, Orders & Privacy',
    subtitle: 'Contacts, captured leads, booked appointments, live orders, and audit logs',
  },
  billing: {
    title: 'Billing & Usage',
    subtitle: 'Subscription tiers, AI credit metering, and Razorpay/Stripe top-ups',
  },
  admin: {
    title: 'Super Admin Console',
    subtitle: 'Multi-tenant governance, abuse controls, and global audit trail',
  },
};

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<number | null>(null);
  const [section, setSection] = useState<NavSection>('overview');
  const [overviewData, setOverviewData] = useState<OverviewData | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  // New Workspace Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsDomain, setNewWsDomain] = useState('');
  const [newWsPlan, setNewWsPlan] = useState<'starter' | 'growth' | 'enterprise'>('growth');
  const [creatingWs, setCreatingWs] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadAccount = useCallback(async () => {
    setLoadingWorkspace(true);
    setAuthError('');
    try {
      const res = await authFetch('/api/me');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load workspaces');
      setProfile(data.user);
      const list = (data.workspaces || []) as Workspace[];
      setWorkspaces(list);
      setActiveTenantId((prev) => {
        if (prev && list.some((w) => w.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to reach platform backend.',
      );
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  useEffect(() => {
    if (firebaseUser) {
      loadAccount();
    } else {
      setProfile(null);
      setWorkspaces([]);
      setActiveTenantId(null);
      setOverviewData(null);
    }
  }, [firebaseUser, loadAccount]);

  const loadOverview = useCallback(async (tenantId: number) => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/overview`);
      const data = await res.json();
      if (res.ok) {
        setOverviewData(data);
        if (data.tenant) {
          setWorkspaces((prev) =>
            prev.map((w) => (w.id === data.tenant.id ? { ...w, ...data.tenant } : w)),
          );
        }
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    if (activeTenantId && firebaseUser) {
      loadOverview(activeTenantId);
    }
  }, [activeTenantId, firebaseUser, loadOverview]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled.',
      );
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    setCreatingWs(true);
    try {
      const res = await authFetch('/api/tenants', {
        method: 'POST',
        body: JSON.stringify({
          name: newWsName.trim(),
          businessDomain: newWsDomain.trim() || 'Customer Support & Sales',
          planTier: newWsPlan,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create workspace');
      setWorkspaces((prev) => [...prev, data.workspace]);
      setActiveTenantId(data.workspace.id);
      setShowCreateModal(false);
      setNewWsName('');
      setNewWsDomain('');
      setSection('overview');
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Workspace creation failed');
    } finally {
      setCreatingWs(false);
    }
  };

  const activeWorkspace =
    workspaces.find((w) => w.id === activeTenantId) || null;

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-sm text-slate-500">Loading KovaLine...</div>
      </div>
    );
  }

  // Unauthenticated Sign-In Landing Screen (Clean Architectural SaaS Aesthetic)
  if (!firebaseUser) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50">
        <header className="flex items-center justify-between gap-8 border-b border-slate-200 bg-white px-8 py-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            KovaLine
          </span>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex">
            <a href="#architecture" className="hover:text-slate-900 whitespace-nowrap">
              Platform
            </a>
            <a href="#compliance" className="hover:text-slate-900 whitespace-nowrap">
              Meta Policy
            </a>
            <a href="#capabilities" className="hover:text-slate-900 whitespace-nowrap">
              Capabilities
            </a>
          </nav>
          <button
            type="button"
            onClick={handleSignIn}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
          >
            Sign in with Google
          </button>
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-16">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7 space-y-6">
              <div className="text-xs font-medium text-emerald-700">
                Multi-Tenant WhatsApp Cloud API · Isolated PostgreSQL RAG · Live Inbox
              </div>
              <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl leading-[1.12]">
                Deploy business-specific WhatsApp AI agents in minutes.
              </h1>
              <p className="max-w-xl text-base leading-relaxed text-slate-600">
                Connect your WhatsApp Business number via Embedded Signup v4, index
                product catalogs and policies per tenant, automate order lookups and
                bookings with Gemini tool calling, and hand over complex chats to human
                staff in real time.
              </p>

              {authError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="rounded-lg bg-emerald-700 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-emerald-800"
                >
                  Continue with Google Workspace
                </button>
                <span className="text-xs text-slate-500">
                  Includes pre-seeded demo workspace · Zero-Data-Retention LLM mode
                </span>
              </div>
            </div>

            <div
              id="capabilities"
              className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 lg:col-span-5"
            >
              <h2 className="text-sm font-semibold text-slate-900">
                Core MVP Architecture Included
              </h2>
              <div className="divide-y divide-slate-100 text-xs">
                <div className="py-3 first:pt-0">
                  <div className="font-semibold text-slate-900">
                    01. Strict Multi-Tenant Isolation
                  </div>
                  <p className="mt-0.5 text-slate-600">
                    Every workspace isolates KB chunks, contacts, orders, leads, and
                    WhatsApp webhooks by tenant ID in PostgreSQL.
                  </p>
                </div>
                <div className="py-3">
                  <div className="font-semibold text-slate-900">
                    02. Multimodal Gemini AI + Deterministic Tools
                  </div>
                  <p className="mt-0.5 text-slate-600">
                    Transcribes voice notes, analyzes product photos, replies in English
                    or Hinglish, and executes Order Lookup, Booking, and Lead Capture.
                  </p>
                </div>
                <div className="py-3">
                  <div className="font-semibold text-slate-900">
                    03. Shared Live Inbox & 24h Meta Window
                  </div>
                  <p className="mt-0.5 text-slate-600">
                    Real-time SSE escalation queue with Take Over, Resume AI, Reply
                    Citations, and Approved Template enforcement outside 24 hours.
                  </p>
                </div>
                <div id="compliance" className="pt-3">
                  <div className="font-semibold text-slate-900">
                    04. Compliance & Super Admin Controls
                  </div>
                  <p className="mt-0.5 text-slate-600">
                    Enforces Meta’s business-only mandate, STOP opt-out DND, DPDP/GDPR
                    contact erasure, and usage/credit metering.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof BarChart3;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    {
      id: 'inbox',
      label: 'Live Inbox',
      icon: Inbox,
      badge: overviewData?.kpis.needsHumanCount || undefined,
    },
    { id: 'simulator', label: 'WhatsApp Simulator', icon: MessageSquareText },
    { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
    { id: 'agent', label: 'AI Agent & Tools', icon: Bot },
    { id: 'whatsapp', label: 'WhatsApp & Templates', icon: PhoneCall },
    { id: 'crm', label: 'CRM & Orders', icon: Users },
    { id: 'billing', label: 'Billing & Usage', icon: CreditCard },
  ];

  if (profile?.isSuperAdmin) {
    navItems.push({ id: 'admin', label: 'Super Admin', icon: Shield });
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Fixed 256px SaaS Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            KovaLine
          </span>
        </div>

        {/* Multi-Tenant Workspace Switcher */}
        <div className="border-b border-slate-200 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-500">Workspace</span>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-0.5 text-[11px] font-medium text-emerald-700 hover:underline"
            >
              <Plus className="h-3 w-3" />
              New
            </button>
          </div>
          <div className="relative">
            <Building2 className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <select
              value={activeTenantId ?? ''}
              onChange={(e) => setActiveTenantId(Number(e.target.value))}
              aria-label="Active tenant workspace"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:bg-white focus:outline-none"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name} ({ws.planTier})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Primary Navigation */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-50 text-emerald-900'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${
                      active ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="font-mono text-[11px] font-semibold text-amber-700 tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Signed-in Account Footer */}
        <div className="border-t border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900">
                {profile?.displayName || firebaseUser.displayName || 'Account'}
              </div>
              <div className="truncate text-[11px] text-slate-500">
                {profile?.email || firebaseUser.email}
              </div>
            </div>
            <button
              type="button"
              onClick={() => logOut()}
              title="Sign out"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Contextual Top Bar */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-7">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="truncate font-medium text-slate-700">
                {activeWorkspace?.name || 'Loading workspace'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-900 font-semibold">
                {SECTION_META[section].title}
              </span>
            </div>
            <p className="truncate text-xs text-slate-500">
              {SECTION_META[section].subtitle}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                setSection(section === 'simulator' ? 'inbox' : 'simulator')
              }
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
            >
              {section === 'simulator' ? 'Open Live Inbox' : 'Test AI Agent'}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-7">
          {authError && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              {authError}
            </div>
          )}

          {loadingWorkspace || !activeWorkspace ? (
            <div className="h-72 rounded-xl border border-slate-200 bg-white animate-pulse" />
          ) : (
            <div className="mx-auto max-w-7xl">
              {section === 'overview' && (
                <OverviewView
                  data={overviewData}
                  loading={!overviewData}
                  onNavigate={setSection}
                />
              )}
              {section === 'inbox' && <LiveInboxView tenantId={activeWorkspace.id} />}
              {section === 'simulator' && (
                <SimulatorView
                  workspace={activeWorkspace}
                  onActivity={() => loadOverview(activeWorkspace.id)}
                />
              )}
              {section === 'knowledge' && (
                <KnowledgeBaseView tenantId={activeWorkspace.id} />
              )}
              {section === 'agent' && (
                <AgentConfigView tenantId={activeWorkspace.id} />
              )}
              {section === 'whatsapp' && (
                <WhatsAppTemplatesView
                  workspace={activeWorkspace}
                  onWorkspaceUpdated={(updated) => {
                    setWorkspaces((prev) =>
                      prev.map((w) => (w.id === updated.id ? { ...w, ...updated } : w)),
                    );
                    loadOverview(updated.id);
                  }}
                />
              )}
              {section === 'crm' && <CrmView tenantId={activeWorkspace.id} />}
              {section === 'billing' && (
                <BillingView
                  workspace={activeWorkspace}
                  onWorkspaceUpdated={(updated) => {
                    setWorkspaces((prev) =>
                      prev.map((w) => (w.id === updated.id ? { ...w, ...updated } : w)),
                    );
                    loadOverview(updated.id);
                  }}
                />
              )}
              {section === 'admin' && profile?.isSuperAdmin && <SuperAdminView />}
            </div>
          )}
        </main>
      </div>

      {/* Create Isolated Multi-Tenant Workspace Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-slate-900">
                Create New Tenant Workspace
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWorkspace} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Business / Tenant Name
                </label>
                <input
                  type="text"
                  required
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="e.g. Apex Dental Clinics"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Industry / Domain
                </label>
                <input
                  type="text"
                  value={newWsDomain}
                  onChange={(e) => setNewWsDomain(e.target.value)}
                  placeholder="e.g. Healthcare Appointments & Support"
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Subscription Tier
                </label>
                <select
                  value={newWsPlan}
                  onChange={(e) =>
                    setNewWsPlan(
                      e.target.value as 'starter' | 'growth' | 'enterprise',
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="starter">Starter (2,500 credits/mo)</option>
                  <option value="growth">Growth (10,000 credits/mo)</option>
                  <option value="enterprise">Enterprise (50,000 credits/mo)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingWs}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {creatingWs ? 'Provisioning...' : 'Create Workspace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
