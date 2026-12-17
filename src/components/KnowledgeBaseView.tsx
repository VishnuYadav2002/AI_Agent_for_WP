import { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Globe,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { KbSource } from '../types.ts';

interface KnowledgeBaseViewProps {
  tenantId: number;
}

export function KnowledgeBaseView({ tenantId }: KnowledgeBaseViewProps) {
  const [sources, setSources] = useState<KbSource[]>([]);
  const [loading, setLoading] = useState(true);
  const [sourceType, setSourceType] = useState<
    'faq' | 'pdf' | 'csv' | 'website' | 'catalog' | 'txt'
  >('faq');
  const [title, setTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [rawContent, setRawContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadSources = useCallback(async () => {
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/kb`);
      const data = await res.json();
      if (res.ok) setSources(data.sources || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    setLoading(true);
    loadSources();
  }, [tenantId, loadSources]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'csv') setSourceType('csv');
    else if (ext === 'pdf') setSourceType('pdf');
    else setSourceType('txt');
    if (!title) setTitle(file.name);

    const reader = new FileReader();
    reader.onload = () => {
      setRawContent(String(reader.result || '').slice(0, 25000));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const res = await authFetch(`/api/tenants/${tenantId}/kb`, {
        method: 'POST',
        body: JSON.stringify({
          title,
          sourceType,
          sourceUrl,
          rawContent,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to index source');
      setTitle('');
      setSourceUrl('');
      setRawContent('');
      setSuccess(`Indexed "${data.source.title}" into ${data.source.chunkCount} isolated RAG chunks.`);
      await loadSources();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Ingestion failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSync = async (sourceId: number) => {
    setSyncingId(sourceId);
    setError('');
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/kb/${sourceId}/sync`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Re-sync failed');
      await loadSources();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Re-sync failed');
    } finally {
      setSyncingId(null);
    }
  };

  const handleDelete = async (sourceId: number) => {
    setError('');
    try {
      const res = await authFetch(`/api/tenants/${tenantId}/kb/${sourceId}`, {
        method: 'DELETE',
      });
      if (res.ok) await loadSources();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Ingestion Form */}
      <form
        onSubmit={handleIngest}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 lg:col-span-5"
      >
        <div className="border-b border-slate-100 pb-3">
          <h2 className="text-base font-semibold text-slate-900">
            Ingest Knowledge Source
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Semantic chunking & embeddings strictly tagged with Tenant #{tenantId}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {success}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700">Source Type</label>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1">
            {(
              [
                ['faq', 'Manual FAQ'],
                ['website', 'Website URL'],
                ['catalog', 'Product Catalog'],
                ['csv', 'CSV File'],
                ['pdf', 'Document'],
                ['txt', 'Plain Text'],
              ] as const
            ).map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceType(val)}
                className={`rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  sourceType === val
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700">Source Title</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Holiday Return Policy or Pricing Sheet"
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        {sourceType === 'website' && (
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Public Website URL to Crawl
            </label>
            <div className="relative mt-1">
              <Globe className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://example.com/pricing"
                className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Leave content empty below to auto-crawl the public page text.
            </p>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between">
            <label className="block text-xs font-medium text-slate-700">
              Document / FAQ / Catalog Content
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-xs font-medium text-emerald-700 hover:underline">
              <Upload className="h-3.5 w-3.5" />
              Load .txt / .csv / .md
              <input
                type="file"
                accept=".txt,.csv,.md,.json"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
          <textarea
            rows={7}
            value={rawContent}
            onChange={(e) => setRawContent(e.target.value)}
            placeholder={
              sourceType === 'website'
                ? 'Optional override text, or leave blank to crawl the URL above...'
                : 'Paste product SKUs, pricing tiers, FAQs, or policy paragraphs here...'
            }
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {submitting ? 'Chunking & Indexing...' : 'Index Knowledge Source'}
        </button>
      </form>

      {/* Indexed Sources Table */}
      <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7 overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Indexed Knowledge Base
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {sources.length} sources ·{' '}
              {sources.reduce((s, r) => s + r.chunkCount, 0)} semantic chunks available to
              AI
            </p>
          </div>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : sources.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            <FileText className="mx-auto h-7 w-7 text-slate-300" />
            <p className="mt-2 font-medium text-slate-700">No training data indexed yet</p>
            <p className="mt-1">
              Add a product catalog, FAQ, or website URL on the left to ground your
              WhatsApp AI agent.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-5 py-3">Source</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3 text-right">Chunks</th>
                  <th className="px-4 py-3">Synced</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sources.map((src) => (
                  <tr key={src.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900">{src.title}</div>
                      <div className="mt-0.5 max-w-xs truncate text-xs text-slate-500">
                        {src.sourceUrl || src.rawContent.slice(0, 90)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs uppercase text-slate-600">
                      {src.sourceType}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs text-slate-800 tabular-nums">
                      {src.chunkCount}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500 tabular-nums">
                      {new Date(src.lastSyncedAt).toLocaleDateString()} ·{' '}
                      <span className="font-medium text-emerald-700">{src.status}</span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleSync(src.id)}
                          disabled={syncingId === src.id}
                          title="Re-sync & re-embed"
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${
                              syncingId === src.id ? 'animate-spin' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(src.id)}
                          title="Delete source"
                          className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
