import { GoogleGenAI } from '@google/genai';

// Shared Gemini client for Interactions API & Embeddings (server-only)
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Audio Transcription (gemini-3.5-transcribe)
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface RetrievedChunk {
  chunkId: number;
  sourceId: number;
  sourceTitle: string;
  sourceType: string;
  content: string;
  score: number;
}

export interface ToolCallAudit {
  name: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface AgentRunInput {
  model: string;
  tenantName: string;
  agentName: string;
  tone: string;
  businessDomain: string;
  systemInstructions: string;
  multilingualAutoDetect: boolean;
  antiHallucinationStrict: boolean;
  confidenceFallbackMode: string;
  businessOnlyCompliance: boolean;
  businessHoursSummary: string;
  contactName: string;
  contactPhone: string;
  history: Array<{ senderType: string; body: string }>;
  userMessage: string;
  imageBase64?: string;
  imageMimeType?: string;
  retrievedChunks: RetrievedChunk[];
  enabledToolTypes: string[];
  customTools: Array<{
    name: string;
    description: string;
    schemaJson: string;
    endpointUrl: string;
  }>;
  executeTool: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>;
}

export interface AgentRunOutput {
  replyText: string;
  toolCalls: ToolCallAudit[];
  escalated: boolean;
  escalationReason?: string;
  lowConfidence: boolean;
  latencyMs: number;
  estimatedTokens: number;
}

export async function generateEmbedding(text: string): Promise<number[] | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  try {
    const result = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [text.slice(0, 2000)],
    });
    const values = result.embeddings?.[0]?.values;
    if (Array.isArray(values) && values.length > 0) {
      return values;
    }
    return null;
  } catch (error) {
    console.warn('Embedding generation fell back to lexical scoring:', error);
    return null;
  }
}

export async function transcribeVoiceNote(
  base64Audio: string,
  mimeType: string,
): Promise<string> {
  const cleanMime = mimeType || 'audio/webm';
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Audio,
        mime_type: cleanMime,
      },
      {
        type: 'text',
        text: 'Transcribe this customer WhatsApp voice message accurately. Preserve the original spoken language (English, Hindi, Hinglish, or any regional language) verbatim without adding commentary.',
      },
    ],
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Could not transcribe voice note audio.');
  }
  return text;
}

function buildToolDeclarations(
  enabledToolTypes: string[],
  customTools: AgentRunInput['customTools'],
) {
  const tools: Array<{
    type: 'function';
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }> = [];

  if (enabledToolTypes.includes('lead_capture')) {
    tools.push({
      type: 'function',
      name: 'capture_lead',
      description:
        'Save a qualified sales lead or customer inquiry to the workspace CRM when the user shares interest in buying, quotes, demos, or contact info.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Customer full name' },
          email: { type: 'string', description: 'Customer email address if provided' },
          intent: {
            type: 'string',
            description: 'Short summary of what the customer wants to purchase or inquire about',
          },
          notes: { type: 'string', description: 'Key qualification details or budget/timeline' },
        },
        required: ['intent'],
      },
    });
  }

  if (enabledToolTypes.includes('appointment_booking')) {
    tools.push({
      type: 'function',
      name: 'book_appointment',
      description:
        'Book a confirmed appointment, consultation, or showroom/service slot for the customer.',
      parameters: {
        type: 'object',
        properties: {
          customerName: { type: 'string', description: 'Customer name' },
          serviceType: {
            type: 'string',
            description: 'Type of appointment, demo, or consultation requested',
          },
          scheduledFor: {
            type: 'string',
            description: 'Requested date and time (e.g. 2026-12-20 15:00)',
          },
        },
        required: ['serviceType', 'scheduledFor'],
      },
    });
  }

  if (enabledToolTypes.includes('order_lookup')) {
    tools.push({
      type: 'function',
      name: 'lookup_order',
      description:
        'Look up live order status, shipment tracking code, items, and amount using an order number (e.g. ORD-8421) or the customer phone number.',
      parameters: {
        type: 'object',
        properties: {
          orderNumber: {
            type: 'string',
            description: 'Order ID or reference number like ORD-8421',
          },
        },
        required: ['orderNumber'],
      },
    });
  }

  if (enabledToolTypes.includes('human_escalation')) {
    tools.push({
      type: 'function',
      name: 'escalate_to_human',
      description:
        'Hand over this conversation immediately to a human support specialist when the customer requests a human, expresses frustration, needs an exception/refund approval, or when the knowledge base lacks verified facts to answer safely.',
      parameters: {
        type: 'object',
        properties: {
          reason: {
            type: 'string',
            description: 'Clear summary of why human intervention is required',
          },
        },
        required: ['reason'],
      },
    });
  }

  for (const custom of customTools) {
    let parsedParams: Record<string, unknown> = {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Payload input for webhook tool' },
      },
    };
    try {
      const candidate = JSON.parse(custom.schemaJson);
      if (
        candidate &&
        typeof candidate === 'object' &&
        candidate.type === 'object' &&
        candidate.properties &&
        Object.keys(candidate.properties).length > 0
      ) {
        parsedParams = candidate;
      }
    } catch {
      // Keep default safe schema
    }
    const safeName = custom.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 48);
    if (safeName) {
      tools.push({
        type: 'function',
        name: safeName,
        description: custom.description || `Custom webhook tool ${safeName}`,
        parameters: parsedParams,
      });
    }
  }

  return tools;
}

export async function runWhatsAppAgentTurn(
  input: AgentRunInput,
): Promise<AgentRunOutput> {
  const startedAt = Date.now();
  const safeModel =
    input.model === 'gemini-3.5-flash-lite'
      ? 'gemini-3.5-flash-lite'
      : 'gemini-4-hydrogen';

  const kbContext =
    input.retrievedChunks.length > 0
      ? input.retrievedChunks
          .map(
            (c) =>
              `[Source #${c.chunkId}: ${c.sourceTitle} (${c.sourceType})]\n${c.content}`,
          )
          .join('\n\n')
      : 'No matching knowledge base excerpts were found for this query.';

  const systemInstruction = [
    `You are ${input.agentName}, the official WhatsApp Business AI Agent for "${input.tenantName}" (${input.businessDomain}).`,
    `Tone: ${input.tone}. Keep replies crisp, WhatsApp-friendly (short paragraphs, no bloated markdown headers), and directly helpful.`,
    `Business Hours: ${input.businessHoursSummary}.`,
    `Custom Workspace Rules: ${input.systemInstructions}`,
    input.businessOnlyCompliance
      ? `META POLICY MANDATE (CR-01): You are strictly a business-specific assistant for ${input.tenantName}. Politely decline general-purpose open-ended chatbot requests (coding homework, trivia, politics, unrelated essays) and steer back to ${input.tenantName} products, bookings, orders, or support.`
      : '',
    input.multilingualAutoDetect
      ? `MULTILINGUAL SUPPORT: Automatically detect the customer's language (English, Hindi, Hinglish, Tamil, Spanish, Arabic, etc.) and reply naturally in the exact same language or code-mixed style.`
      : `Reply in English.`,
    input.antiHallucinationStrict
      ? `ANTI-HALLUCINATION GUARDRAILS: Ground factual claims (prices, policies, SKUs, delivery timelines) strictly in the Verified Knowledge Base Excerpts below or live tool results. NEVER invent prices, order statuses, or policies. If the required business fact is missing from the excerpts and cannot be resolved by tools, ${
          input.confidenceFallbackMode === 'escalate'
            ? 'call escalate_to_human with a clear reason and let the customer know a specialist is joining.'
            : 'politely ask a brief clarifying question and state what information is missing.'
        }`
      : '',
    `Customer profile: Name="${input.contactName}", Phone="${input.contactPhone}".`,
    `\n=== VERIFIED KNOWLEDGE BASE EXCERPTS (TENANT-ISOLATED) ===\n${kbContext}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const tools = buildToolDeclarations(input.enabledToolTypes, input.customTools);

  // Build stateless multi-turn history (store: false enforces CR-02 Zero-Data-Retention)
  const historyTranscript = input.history
    .slice(-12)
    .map(
      (m) =>
        `${m.senderType === 'customer' ? 'Customer' : m.senderType === 'human_agent' ? 'Human Agent' : input.agentName}: ${m.body}`,
    )
    .join('\n');

  const userPromptText = historyTranscript
    ? `Recent WhatsApp conversation context:\n${historyTranscript}\n\nLatest customer message:\n${input.userMessage}`
    : input.userMessage;

  const currentUserBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (input.imageBase64 && input.imageMimeType) {
    currentUserBlocks.push({
      type: 'image',
      mime_type: input.imageMimeType,
      data: input.imageBase64,
    });
  }
  currentUserBlocks.push({
    type: 'text',
    text: userPromptText,
  });

  const toolCallsAudit: ToolCallAudit[] = [];
  let escalated = false;
  let escalationReason: string | undefined;

  const firstTurn = await ai.interactions.create({
    model: safeModel,
    input: currentUserBlocks,
    system_instruction: systemInstruction,
    tools: tools.length > 0 ? tools : undefined,
    generation_config:
      safeModel === 'gemini-4-hydrogen' ? { thinking_level: 'low' } : undefined,
    store: false,
  });

  const functionCalls = (firstTurn.steps ?? []).filter(
    (step): step is Extract<typeof step, { type: 'function_call' }> =>
      step.type === 'function_call',
  );

  let finalText = firstTurn.output_text?.trim() ?? '';

  if (functionCalls.length > 0) {
    const resultSteps = await Promise.all(
      functionCalls.map(async (call) => {
        const args =
          call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : {};
        const output = await input.executeTool(call.name, args);
        toolCallsAudit.push({
          name: call.name,
          arguments: args,
          result: output,
        });
        if (call.name === 'escalate_to_human') {
          escalated = true;
          escalationReason = String(
            args.reason || 'AI escalated conversation for specialist review',
          );
        }
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(output),
        };
      }),
    );

    // Stateless continuation turn (store: false) preserving full prior turn steps
    const continuationTurn = await ai.interactions.create({
      model: safeModel,
      input: [
        { type: 'user_input', content: currentUserBlocks },
        ...(firstTurn.steps ?? []),
        ...resultSteps,
      ],
      system_instruction: systemInstruction,
      tools: tools.length > 0 ? tools : undefined,
      generation_config:
        safeModel === 'gemini-4-hydrogen' ? { thinking_level: 'low' } : undefined,
      store: false,
    });

    finalText = continuationTurn.output_text?.trim() || finalText;
  }

  if (!finalText) {
    finalText = escalated
      ? `I have connected this chat to a human specialist at ${input.tenantName}. Someone from our team will reply here shortly.`
      : `Thanks for reaching out to ${input.tenantName}. Could you share a bit more detail so I can help you accurately?`;
  }

  const latencyMs = Date.now() - startedAt;
  const lowConfidence =
    input.retrievedChunks.length === 0 &&
    toolCallsAudit.length === 0 &&
    /not sure|don't have that information|cannot confirm|specialist/i.test(
      finalText,
    );

  const estimatedTokens = Math.max(
    120,
    Math.round((systemInstruction.length + userPromptText.length + finalText.length) / 3.8),
  );

  return {
    replyText: finalText,
    toolCalls: toolCallsAudit,
    escalated,
    escalationReason,
    lowConfidence,
    latencyMs,
    estimatedTokens,
  };
}
