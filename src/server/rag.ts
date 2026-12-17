import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { kbChunks, kbSources } from '../db/schema.ts';
import { generateEmbedding, type RetrievedChunk } from './gemini.ts';

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'your',
  'have',
  'what',
  'when',
  'where',
  'which',
  'about',
  'into',
  'they',
  'them',
  'been',
  'will',
  'would',
  'could',
  'should',
  'there',
  'their',
  'are',
  'was',
  'were',
  'can',
  'you',
  'our',
  'all',
  'not',
  'but',
  'how',
]);

export function extractKeywords(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  return Array.from(new Set(words)).slice(0, 40);
}

export function chunkText(rawText: string, maxChunkChars = 520): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];

  const paragraphs = cleaned
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';

  for (const para of paragraphs) {
    if ((buffer + '\n\n' + para).trim().length <= maxChunkChars) {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    } else {
      if (buffer) chunks.push(buffer);
      if (para.length <= maxChunkChars) {
        buffer = para;
      } else {
        // Split long paragraph by sentences
        const sentences = para.split(/(?<=[.!?])\s+/);
        let sentBuf = '';
        for (const s of sentences) {
          if ((sentBuf + ' ' + s).trim().length <= maxChunkChars) {
            sentBuf = sentBuf ? `${sentBuf} ${s}` : s;
          } else {
            if (sentBuf) chunks.push(sentBuf);
            sentBuf = s.slice(0, maxChunkChars);
          }
        }
        buffer = sentBuf;
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks.slice(0, 40);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export function validateCrawlUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid website URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted for crawling.');
  }

  const host = parsed.hostname.toLowerCase();
  const blockedPatterns = [
    /^localhost$/,
    /^127\./,
    /^10\./,
    /^192\.168\./,
    /^169\.254\./,
    /^0\./,
    /^::1$/,
    /^\[::1\]$/,
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
    /\.internal$/,
    /\.local$/,
  ];

  if (blockedPatterns.some((re) => re.test(host))) {
    throw new Error('Private, loopback, or internal hosts cannot be crawled.');
  }

  return parsed;
}

export async function crawlPublicWebsite(rawUrl: string): Promise<string> {
  const safeUrl = validateCrawlUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    let currentUrl = safeUrl.toString();
    let response: globalThis.Response | null = null;
    for (let hops = 0; hops < 4; hops++) {
      response = await fetch(currentUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'KovaLine-KnowledgeCrawler/1.0',
          Accept: 'text/html,text/plain;q=0.9',
        },
        redirect: 'manual',
      });
      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc) break;
        const nextUrl = new URL(loc, currentUrl).toString();
        validateCrawlUrl(nextUrl);
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      throw new Error(`Website returned HTTP ${response?.status ?? 'error'}`);
    }

    const html = await response.text();
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();

    if (text.length < 30) {
      throw new Error('Crawled page contained too little readable text.');
    }

    return text.slice(0, 18000);
  } finally {
    clearTimeout(timeout);
  }
}

export async function ingestKnowledgeSource(params: {
  tenantId: number;
  title: string;
  sourceType: string;
  sourceUrl?: string;
  rawContent: string;
  skipEmbeddings?: boolean;
}) {
  const chunks = chunkText(params.rawContent);
  if (chunks.length === 0) {
    throw new Error('Knowledge source content cannot be empty.');
  }

  const [source] = await db
    .insert(kbSources)
    .values({
      tenantId: params.tenantId,
      title: params.title.trim(),
      sourceType: params.sourceType,
      sourceUrl: params.sourceUrl || '',
      rawContent: params.rawContent,
      chunkCount: chunks.length,
      status: 'indexed',
      lastSyncedAt: new Date(),
    })
    .returning();

  const chunkValues = await Promise.all(
    chunks.map(async (chunkBody, index) => {
      const keywords = extractKeywords(chunkBody).join(' ');
      const embedding = params.skipEmbeddings
        ? null
        : await generateEmbedding(`${params.title}\n${chunkBody}`);
      return {
        tenantId: params.tenantId,
        sourceId: source.id,
        chunkIndex: index,
        content: chunkBody,
        keywords,
        embeddingJson: embedding ? JSON.stringify(embedding) : '',
      };
    }),
  );

  await db.insert(kbChunks).values(chunkValues);
  return source;
}

export async function reindexKnowledgeSource(tenantId: number, sourceId: number) {
  const [source] = await db
    .select()
    .from(kbSources)
    .where(and(eq(kbSources.id, sourceId), eq(kbSources.tenantId, tenantId)));

  if (!source) {
    throw new Error('Knowledge source not found.');
  }

  let content = source.rawContent;
  if (source.sourceType === 'website' && source.sourceUrl) {
    content = await crawlPublicWebsite(source.sourceUrl);
  }

  const chunks = chunkText(content);
  await db
    .delete(kbChunks)
    .where(and(eq(kbChunks.sourceId, sourceId), eq(kbChunks.tenantId, tenantId)));

  const chunkValues = await Promise.all(
    chunks.map(async (chunkBody, index) => {
      const keywords = extractKeywords(chunkBody).join(' ');
      const embedding = await generateEmbedding(`${source.title}\n${chunkBody}`);
      return {
        tenantId,
        sourceId,
        chunkIndex: index,
        content: chunkBody,
        keywords,
        embeddingJson: embedding ? JSON.stringify(embedding) : '',
      };
    }),
  );

  if (chunkValues.length > 0) {
    await db.insert(kbChunks).values(chunkValues);
  }

  const [updated] = await db
    .update(kbSources)
    .set({
      rawContent: content,
      chunkCount: chunks.length,
      status: 'indexed',
      lastSyncedAt: new Date(),
    })
    .where(and(eq(kbSources.id, sourceId), eq(kbSources.tenantId, tenantId)))
    .returning();

  return updated;
}

export async function retrieveTenantChunks(
  tenantId: number,
  query: string,
  topK = 4,
): Promise<RetrievedChunk[]> {
  // Strictly isolated by tenantId (CR-05)
  const rows = await db
    .select({
      chunkId: kbChunks.id,
      sourceId: kbChunks.sourceId,
      content: kbChunks.content,
      keywords: kbChunks.keywords,
      embeddingJson: kbChunks.embeddingJson,
      sourceTitle: kbSources.title,
      sourceType: kbSources.sourceType,
    })
    .from(kbChunks)
    .innerJoin(kbSources, eq(kbChunks.sourceId, kbSources.id))
    .where(eq(kbChunks.tenantId, tenantId));

  if (rows.length === 0) return [];

  const queryKeywords = extractKeywords(query);
  const hasAnyEmbeddings = rows.some((r) => Boolean(r.embeddingJson));
  const queryEmbedding = hasAnyEmbeddings ? await generateEmbedding(query) : null;

  const scored = rows.map((row) => {
    let semanticScore = 0;
    if (queryEmbedding && row.embeddingJson) {
      try {
        const vec = JSON.parse(row.embeddingJson) as number[];
        semanticScore = Math.max(0, cosineSimilarity(queryEmbedding, vec));
      } catch {
        semanticScore = 0;
      }
    }

    const rowTerms = new Set(
      `${row.sourceTitle} ${row.keywords} ${row.content}`
        .toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\s-]/g, ' ')
        .split(/\s+/),
    );
    let overlap = 0;
    for (const kw of queryKeywords) {
      if (rowTerms.has(kw)) overlap += 1;
    }
    const lexicalScore =
      queryKeywords.length > 0 ? overlap / Math.sqrt(queryKeywords.length) : 0;

    const combined =
      semanticScore > 0 ? semanticScore * 0.72 + Math.min(1, lexicalScore * 0.45) * 0.28 : lexicalScore;

    return {
      chunkId: row.chunkId,
      sourceId: row.sourceId,
      sourceTitle: row.sourceTitle,
      sourceType: row.sourceType,
      content: row.content,
      score: Number(combined.toFixed(3)),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const relevant = scored.filter((item) => item.score > 0.14).slice(0, topK);
  return relevant.length > 0 ? relevant : scored.slice(0, Math.min(2, scored.length));
}
