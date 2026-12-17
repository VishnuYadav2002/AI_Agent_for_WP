import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  Mic,
  Search,
  Send,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type {
  ChatMessage,
  CitationItem,
  ConversationItem,
  TemplateItem,
  ToolCallItem,
} from '../types.ts';

interface LiveInboxViewProps {
  tenantId: number;
}

type StatusFilter = 'all' | 'needs_human' | 'ai_handling' | 'assigned' | 'resolved';

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'needs_human':
      return 'Needs Human';
    case 'ai_handling':
      return 'AI Handling';
    case 'assigned':
      return 'Human Assigned';
    case 'resolved':
      return 'Resolved';
    default:
      return status;
  }
}

export function LiveInboxView({ tenantId }: LiveInboxViewProps) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [expandedCitations, setExpandedCitations] = useState<Record<number, boolean>>({});
  const [loadingList, setLoadingList] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const loadConversations = useCallback(async () => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/conversations`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load inbox');
      const list = (data.conversations || []) as ConversationItem[];
      setConversations(list);
      setSelectedId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load inbox');
    } finally {
      setLoadingList(false);
    }
  }, [tenantId]);

  const loadMessages = useCallback(
    async (convId: number) => {
      try {
        const res = await authFetch(
          `/api/tenants/${tenantId}/conversations/${convId}/messages`,
        );
        const data = await res.json();
        if (res.ok) {
          setMessages(data.messages || []);
        }
      } catch (err) {
        console.error('Failed to load messages:', err);
      }
    },
    [tenantId],
  );

  useEffect(() => {
    setLoadingList(true);
    setSelectedId(null);
    setMessages([]);
    loadConversations();
    authFetch(`/api/tenants/${tenantId}/templates`)
      .then((r) => r.json())
      .then((d) => setTemplates(d.templates || []))
      .catch(() => {});
  }, [tenantId, loadConversations]);

  useEffect(() => {
    if (selectedId) {
      loadMessages(selectedId);
    }
  }, [selectedId, loadMessages]);

  // Real-time SSE stream subscription via single-use ticket (FR-5.2)
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let active = true;

    async function connectSse() {
      try {
        const ticketRes = await authFetch(`/api/tenants/${tenantId}/events/ticket`, {
          method: 'POST',
        });
        if (!ticketRes.ok || !active) return;
        const { ticket } = await ticketRes.json();
        if (!ticket || !active) return;

        eventSource = new EventSource(
          `/api/tenants/${tenantId}/events?ticket=${encodeURIComponent(ticket)}`,
        );
        eventSource.addEventListener('inbox_update', (evt) => {
          loadConversations();
          try {
            const parsed = JSON.parse((evt as MessageEvent).data);
            if (parsed.conversationId) {
              setSelectedId((curr) => {
                if (curr !== null && curr === parsed.conversationId) {
                  loadMessages(curr);
                }
                return curr;
              });
            }
          } catch {
            // Ignore malformed payload
          }
        });
      } catch {
        // Silent fallback if stream cannot attach
      }
    }

    connectSse();
    return () => {
      active = false;
      if (eventSource) eventSource.close();
    };
  }, [tenantId, loadConversations, loadMessages]);

  const filteredConversations = conversations.filter((c) => {
    if (filter !== 'all' && c.status !== filter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        c.contact.name.toLowerCase().includes(q) ||
        c.contact.phone.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const selectedConv =
    conversations.find((c) => c.id === selectedId) || null;
  const approvedTemplates = templates.filter((t) => t.metaStatus === 'approved');

  const handleStatusChange = async (
    nextStatus: 'assigned' | 'ai_handling' | 'resolved' | 'needs_human',
  ) => {
    if (!selectedConv) return;
    setError('');
    try {
      const res = await authFetch(
        `/api/tenants/${tenantId}/conversations/${selectedConv.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status update failed');
      await loadConversations();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConv) return;
    if (!replyText.trim() && !selectedTemplateId) return;

    setSending(true);
    setError('');
    try {
      const res = await authFetch(
        `/api/tenants/${tenantId}/conversations/${selectedConv.id}/reply`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: replyText.trim(),
            isInternalNote,
            templateId: selectedTemplateId ? Number(selectedTemplateId) : undefined,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send reply');
      setReplyText('');
      setSelectedTemplateId('');
      await Promise.all([loadMessages(selectedConv.id), loadConversations()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send reply');
    } finally {
      setSending(false);
    }
  };

  const needsHumanCount = conversations.filter(
    (c) => c.status === 'needs_human',
  ).length;

  return (
    <div className="flex h-[calc(100vh-148px)] min-h-[620px] overflow-hidden rounded-xl border border-slate-200 bg-white">
      {/* Left Queue List */}
      <div className="flex w-80 shrink-0 flex-col border-r border-slate-200 bg-slate-50/50 lg:w-96">
        <div className="border-b border-slate-200 bg-white p-4 space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search phone, contact, or text..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['all', 'All'],
                ['needs_human', `Human (${needsHumanCount})`],
                ['ai_handling', 'AI'],
                ['assigned', 'Assigned'],
                ['resolved', 'Done'],
              ] as Array<[StatusFilter, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  filter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-200/70">
          {loadingList ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-lg bg-slate-200/60 animate-pulse" />
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No conversations match this filter yet. Try sending a test chat in the
              WhatsApp Simulator.
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = conv.id === selectedId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`w-full px-4 py-3.5 text-left transition-colors ${
                    isSelected ? 'bg-emerald-50/70' : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {conv.contact.name}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
                      {new Date(conv.lastMessageAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="font-mono tabular-nums">{conv.contact.phone}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-medium ${
                        conv.status === 'needs_human'
                          ? 'text-amber-700'
                          : conv.status === 'ai_handling'
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {formatStatusLabel(conv.status)}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">
                    {conv.lastMessagePreview || 'No messages yet'}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Active Thread */}
      <div className="flex flex-1 flex-col bg-white">
        {!selectedConv ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Bot className="h-8 w-8 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">
              Select a WhatsApp thread
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Monitor live AI responses, inspect RAG citations and tool executions, or take
              over escalated conversations.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header with Takeover / Resume AI / Resolve Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-sm font-semibold text-slate-900">
                    {selectedConv.contact.name}
                  </h3>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {selectedConv.contact.phone}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">
                    {formatStatusLabel(selectedConv.status)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {selectedConv.windowOpen
                      ? '24h Service Window Open'
                      : '24h Window Expired (Template Required)'}
                  </span>
                  {selectedConv.contact.dnd && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-red-700">DND Opted-Out</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {selectedConv.status !== 'assigned' && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange('assigned')}
                    className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Take Over
                  </button>
                )}
                {selectedConv.status !== 'ai_handling' && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange('ai_handling')}
                    className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                  >
                    <Bot className="h-3.5 w-3.5" />
                    Resume AI
                  </button>
                )}
                {selectedConv.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => handleStatusChange('resolved')}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Resolved
                  </button>
                )}
              </div>
            </div>

            {selectedConv.escalationReason && (
              <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  <strong className="font-semibold">Escalation Trigger:</strong>{' '}
                  {selectedConv.escalationReason}
                </span>
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 overflow-y-auto bg-slate-50/60 px-5 py-4 space-y-4">
              {messages.map((msg) => {
                const isCustomer = msg.senderType === 'customer';
                const isNote = msg.senderType === 'internal_note';
                const isSystem = msg.senderType === 'system';
                const citations = safeParseJson<CitationItem[]>(msg.citationsJson, []);
                const toolCalls = safeParseJson<ToolCallItem[]>(msg.toolCallsJson, []);
                const hasAuditData = citations.length > 0 || toolCalls.length > 0;
                const isExpanded = Boolean(expandedCitations[msg.id]);

                if (isSystem) {
                  return (
                    <div key={msg.id} className="text-center text-xs text-slate-500">
                      {msg.body}
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${
                      isCustomer ? 'items-start' : 'items-end'
                    }`}
                  >
                    <div
                      className={`max-w-[78%] rounded-xl border px-4 py-3 text-sm leading-relaxed ${
                        isNote
                          ? 'border-amber-200 bg-amber-50 text-amber-950'
                          : isCustomer
                            ? 'border-slate-200 bg-white text-slate-900'
                            : msg.senderType === 'human_agent'
                              ? 'border-slate-800 bg-slate-900 text-white'
                              : 'border-emerald-200 bg-emerald-50/70 text-slate-900'
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-[11px] opacity-75">
                        <span className="font-medium">
                          {isCustomer
                            ? selectedConv.contact.name
                            : isNote
                              ? 'Internal Staff Note'
                              : msg.senderType === 'human_agent'
                                ? 'Human Agent'
                                : 'AI Agent'}
                        </span>
                        {msg.contentType === 'voice_note' && (
                          <span className="flex items-center gap-1">
                            <Mic className="h-3 w-3" /> Voice Note STT
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {msg.latencyMs > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {(msg.latencyMs / 1000).toFixed(2)}s
                            </span>
                          </>
                        )}
                      </div>

                      <div className="whitespace-pre-wrap">{msg.body}</div>

                      {/* FR-6.3 Reply Citations & Tool Execution Inspector */}
                      {hasAuditData && (
                        <div className="mt-2.5 border-t border-emerald-200/70 pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedCitations((prev) => ({
                                ...prev,
                                [msg.id]: !prev[msg.id],
                              }))
                            }
                            className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-800 hover:underline"
                          >
                            <Wrench className="h-3 w-3" />
                            <span>
                              Inspect Citations ({citations.length}) & Tools (
                              {toolCalls.length})
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-2 text-xs text-slate-700">
                              {citations.map((c, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-lg border border-slate-200 bg-white p-2.5"
                                >
                                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-900">
                                    <span>{c.sourceTitle}</span>
                                    {typeof c.score === 'number' && (
                                      <span className="font-mono text-slate-500 tabular-nums">
                                        score {c.score}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-1 text-[11px] text-slate-600">
                                    {c.snippet}
                                  </p>
                                </div>
                              ))}

                              {toolCalls.map((tc, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px]"
                                >
                                  <div className="font-semibold text-emerald-800">
                                    Tool: {tc.name}
                                  </div>
                                  <div className="mt-1 text-slate-600">
                                    args: {JSON.stringify(tc.arguments)}
                                  </div>
                                  <div className="mt-0.5 text-slate-800">
                                    result: {JSON.stringify(tc.result)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Reply / Internal Note / 24h Template Composer */}
            <form
              onSubmit={handleSendReply}
              className="border-t border-slate-200 bg-white p-4 space-y-3"
            >
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(false)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      !isInternalNote
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    WhatsApp Reply
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInternalNote(true)}
                    className={`flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                      isInternalNote
                        ? 'bg-amber-100 text-amber-950 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Lock className="h-3 w-3" />
                    Internal Note
                  </button>
                </div>

                {!selectedConv.windowOpen && !isInternalNote && (
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => {
                      setSelectedTemplateId(e.target.value);
                      const found = approvedTemplates.find(
                        (t) => String(t.id) === e.target.value,
                      );
                      if (found) setReplyText(found.bodyText);
                    }}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-950 focus:outline-none"
                  >
                    <option value="">Select Approved Meta Template (Required)...</option>
                    {approvedTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.category})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    isInternalNote
                      ? 'Add an internal staff note (not visible to customer)...'
                      : selectedConv.windowOpen
                        ? 'Type a human agent reply (pauses AI automatically)...'
                        : '24h window expired — choose an approved template above to send...'
                  }
                  className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || (!replyText.trim() && !selectedTemplateId)}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  {sending ? 'Sending...' : isInternalNote ? 'Save Note' : 'Send'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
