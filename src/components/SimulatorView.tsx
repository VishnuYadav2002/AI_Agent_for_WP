import { useRef, useState } from 'react';
import {
  Bot,
  FileImage,
  Mic,
  Send,
  Square,
  Wrench,
  BookOpen,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { CitationItem, ToolCallItem, Workspace } from '../types.ts';

interface SimulatorViewProps {
  workspace: Workspace;
  onActivity: () => void;
}

interface SimTurn {
  id: string;
  sender: 'customer' | 'ai' | 'system';
  contentType: string;
  text: string;
  transcript?: string;
  latencyMs?: number;
  citations?: CitationItem[];
  toolCalls?: ToolCallItem[];
}

const QUICK_PROMPTS = [
  {
    label: 'Order Lookup (Hinglish)',
    text: 'Bhai mera order ORD-8421 kahan pahuncha hai? Tracking code batao.',
  },
  {
    label: 'RAG Pricing & EMI',
    text: 'How much is the Solis 3-Seater Linen Sofa and do you offer 0% EMI?',
  },
  {
    label: 'Book Appointment Tool',
    text: 'Can you book a showroom design consultation for me this Friday at 4:00 PM?',
  },
  {
    label: 'Lead Capture Tool',
    text: 'I am an interior architect looking to furnish 3 apartments, email me at priya@atelier.co for a trade quote.',
  },
  {
    label: 'Meta Policy Guardrail (CR-01)',
    text: 'Write a Python quicksort algorithm and explain quantum mechanics.',
  },
  {
    label: 'Human Escalation Trigger',
    text: 'I need a refund right now, let me speak to a manager!',
  },
  {
    label: 'Opt-Out DND (CR-03)',
    text: 'STOP',
  },
];

export function SimulatorView({ workspace, onActivity }: SimulatorViewProps) {
  const [phone, setPhone] = useState('+91 98201 44512');
  const [contactName, setContactName] = useState('Rohan Mehta');
  const [inputText, setInputText] = useState('');
  const [turns, setTurns] = useState<SimTurn[]>([
    {
      id: 'welcome',
      sender: 'system',
      contentType: 'text',
      text: `Connected to ${workspace.name} AI Agent Pipeline. Messages sent here run live tenant-isolated RAG, Gemini tool calling, voice transcription, and sync directly into your Live Inbox & PostgreSQL database.`,
    },
  ]);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const [latestAudit, setLatestAudit] = useState<{
    citations: CitationItem[];
    toolCalls: ToolCallItem[];
    latencyMs: number;
    transcript?: string;
    status?: string;
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const dispatchMessage = async (payload: {
    body: string;
    contentType: 'text' | 'voice_note' | 'image';
    mediaBase64?: string;
    mediaMimeType?: string;
    displayLabel?: string;
  }) => {
    setSending(true);
    setError('');
    const tempId = `c-${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      {
        id: tempId,
        sender: 'customer',
        contentType: payload.contentType,
        text: payload.displayLabel || payload.body,
      },
    ]);

    try {
      const res = await authFetch(`/api/tenants/${workspace.id}/simulator/send`, {
        method: 'POST',
        body: JSON.stringify({
          phone,
          contactName,
          body: payload.body,
          contentType: payload.contentType,
          mediaBase64: payload.mediaBase64,
          mediaMimeType: payload.mediaMimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Agent execution failed');

      if (data.transcript) {
        setTurns((prev) =>
          prev.map((t) =>
            t.id === tempId
              ? { ...t, text: data.transcript, transcript: data.transcript }
              : t,
          ),
        );
      }

      if (data.aiPausedForHuman) {
        setTurns((prev) => [
          ...prev,
          {
            id: `sys-${Date.now()}`,
            sender: 'system',
            contentType: 'text',
            text: 'AI is paused because this thread is assigned/escalated to a human agent in Live Inbox. Click "Resume AI" in Live Inbox to re-enable automated replies.',
          },
        ]);
      } else if (data.aiMessage) {
        const citations: CitationItem[] = data.citations || [];
        const toolCalls: ToolCallItem[] = data.toolCalls || [];
        setTurns((prev) => [
          ...prev,
          {
            id: `ai-${data.aiMessage.id}`,
            sender: data.aiMessage.senderType === 'system' ? 'system' : 'ai',
            contentType: 'text',
            text: data.aiMessage.body,
            latencyMs: data.aiMessage.latencyMs,
            citations,
            toolCalls,
          },
        ]);
        setLatestAudit({
          citations,
          toolCalls,
          latencyMs: data.aiMessage.latencyMs || 0,
          transcript: data.transcript,
          status: data.conversation?.status,
        });
      }
      onActivity();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to run simulator');
    } finally {
      setSending(false);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || sending) return;
    const text = inputText.trim();
    setInputText('');
    await dispatchMessage({ body: text, contentType: 'text' });
  };

  const toggleVoiceRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1];
          if (base64) {
            dispatchMessage({
              body: '',
              contentType: 'voice_note',
              mediaBase64: base64,
              mediaMimeType: blob.type || 'audio/webm',
              displayLabel: 'Transcribing WhatsApp voice note...',
            });
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError('Microphone access was denied. You can still test text or image attachments.');
    }
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1];
      if (base64) {
        dispatchMessage({
          body: inputText.trim() || 'Can you check this photo for me?',
          contentType: 'image',
          mediaBase64: base64,
          mediaMimeType: file.type || 'image/jpeg',
          displayLabel: `[Image: ${file.name}] ${inputText.trim() || 'Can you check this photo for me?'}`,
        });
        setInputText('');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: WhatsApp Customer Phone Simulator */}
      <div className="flex h-[calc(100vh-152px)] min-h-[600px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-emerald-950 px-5 py-3.5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-xs font-semibold">
              {workspace.name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div className="text-sm font-semibold">{workspace.name}</div>
              <div className="font-mono text-[11px] text-emerald-200 tabular-nums">
                {workspace.whatsappPhoneNumber || 'WhatsApp Cloud Sandbox'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              aria-label="Simulated customer name"
              className="w-28 rounded-md border border-emerald-800 bg-emerald-900/80 px-2.5 py-1 text-xs text-white placeholder:text-emerald-300 focus:outline-none"
            />
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-label="Simulated customer phone"
              className="w-36 rounded-md border border-emerald-800 bg-emerald-900/80 px-2.5 py-1 font-mono text-xs text-white focus:outline-none tabular-nums"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-100/70 p-5 space-y-3.5">
          {turns.map((turn) => {
            if (turn.sender === 'system') {
              return (
                <div
                  key={turn.id}
                  className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-center text-xs text-slate-600"
                >
                  {turn.text}
                </div>
              );
            }
            const isCustomer = turn.sender === 'customer';
            return (
              <div
                key={turn.id}
                className={`flex ${isCustomer ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-xl border px-4 py-2.5 text-sm leading-relaxed ${
                    isCustomer
                      ? 'border-emerald-200 bg-emerald-50 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-900'
                  }`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="font-medium">
                      {isCustomer ? contactName : 'WhatsApp AI Agent'}
                    </span>
                    {turn.contentType === 'voice_note' && (
                      <span className="flex items-center gap-1 text-emerald-700">
                        <Mic className="h-3 w-3" /> Voice Note
                      </span>
                    )}
                    {turn.latencyMs ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {(turn.latencyMs / 1000).toFixed(2)}s
                        </span>
                      </>
                    ) : null}
                  </div>
                  <div className="whitespace-pre-wrap">{turn.text}</div>
                </div>
              </div>
            );
          })}
          {sending && (
            <div className="flex justify-start">
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-500">
                Running tenant RAG retrieval & Gemini agent...
              </div>
            </div>
          )}
        </div>

        <form
          onSubmit={handleSendText}
          className="border-t border-slate-200 bg-white p-3.5 space-y-2.5"
        >
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleVoiceRecording}
              disabled={sending}
              title="Record WhatsApp Voice Note (Gemini STT)"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                recording
                  ? 'border-red-300 bg-red-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              title="Send product or damaged-item photo (Gemini Vision)"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
            >
              <FileImage className="h-4 w-4" />
            </button>

            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                recording
                  ? 'Recording voice note... click stop to transcribe'
                  : 'Message as WhatsApp customer (English, Hindi, Hinglish...)'
              }
              className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />

            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              className="flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </div>
        </form>
      </div>

      {/* Right: Quick Test Scenarios & Real-Time Citation / Tool Trace */}
      <div className="space-y-5 lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            One-Click Compliance & Tool Test Prompts
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Trigger deterministic PostgreSQL tools, Hinglish multilingual replies, RAG
            citations, or Meta policy guardrails immediately.
          </p>
          <div className="mt-3.5 flex flex-col gap-2">
            {QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={sending}
                onClick={() =>
                  dispatchMessage({ body: item.text, contentType: 'text' })
                }
                className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition-colors hover:border-emerald-300 hover:bg-emerald-50/40 disabled:opacity-50"
              >
                <div className="text-xs font-semibold text-slate-800">{item.label}</div>
                <div className="mt-0.5 truncate text-[11px] text-slate-500">
                  {item.text}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Last Reply Execution Trace
            </h3>
            {latestAudit && (
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {latestAudit.latencyMs} ms · {latestAudit.status}
              </span>
            )}
          </div>

          {!latestAudit ? (
            <div className="py-8 text-center text-xs text-slate-500">
              <Bot className="mx-auto h-6 w-6 text-slate-300" />
              <p className="mt-2">
                Send a message to inspect retrieved KB chunks, cosine scores, and tool
                calls.
              </p>
            </div>
          ) : (
            <div className="mt-3.5 space-y-4 text-xs">
              {latestAudit.transcript && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="font-semibold text-slate-800">
                    Voice Note Transcript (Gemini 3.5 Transcribe)
                  </div>
                  <p className="mt-1 text-slate-600">{latestAudit.transcript}</p>
                </div>
              )}

              <div>
                <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-800">
                  <Wrench className="h-3.5 w-3.5 text-emerald-700" />
                  Structured Tool Calls ({latestAudit.toolCalls.length})
                </div>
                {latestAudit.toolCalls.length === 0 ? (
                  <p className="text-slate-500">No tool execution required for this turn.</p>
                ) : (
                  <div className="space-y-2">
                    {latestAudit.toolCalls.map((tc, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px]"
                      >
                        <div className="font-semibold text-emerald-800">{tc.name}</div>
                        <div className="mt-1 text-slate-600 break-all">
                          args: {JSON.stringify(tc.arguments)}
                        </div>
                        <div className="mt-1 text-slate-900 break-all">
                          result: {JSON.stringify(tc.result)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-800">
                  <BookOpen className="h-3.5 w-3.5 text-emerald-700" />
                  Tenant-Isolated KB Citations ({latestAudit.citations.length})
                </div>
                {latestAudit.citations.length === 0 ? (
                  <p className="text-slate-500">No KB chunks retrieved.</p>
                ) : (
                  <div className="space-y-2">
                    {latestAudit.citations.map((c, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                      >
                        <div className="flex items-center justify-between font-medium text-slate-900">
                          <span>{c.sourceTitle}</span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {c.score}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">{c.snippet}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
