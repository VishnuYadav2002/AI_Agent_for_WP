import type { Response } from 'express';
import { and, asc, desc, eq, ilike } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agentConfigs,
  agentTools,
  appointments,
  contacts,
  conversations,
  leads,
  messages,
  orders,
  tenants,
} from '../db/schema.ts';
import { logAudit } from './bootstrap.ts';
import { runWhatsAppAgentTurn, transcribeVoiceNote } from './gemini.ts';
import { retrieveTenantChunks } from './rag.ts';

// Tenant-scoped SSE hub for real-time Shared Live Inbox updates (FR-5.2)
const sseClients = new Map<number, Set<Response>>();

export const sseHub = {
  subscribe(tenantId: number, res: Response) {
    if (!sseClients.has(tenantId)) {
      sseClients.set(tenantId, new Set());
    }
    sseClients.get(tenantId)!.add(res);
  },
  unsubscribe(tenantId: number, res: Response) {
    const set = sseClients.get(tenantId);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) sseClients.delete(tenantId);
  },
  broadcast(tenantId: number, eventType: string, payload: Record<string, unknown>) {
    const set = sseClients.get(tenantId);
    if (!set) return;
    const data = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of set) {
      try {
        res.write(data);
      } catch {
        set.delete(res);
      }
    }
  },
};

// Sliding-window spam & loop protection (FR-4.5)
const rateLimitBuckets = new Map<string, number[]>();

function checkSpamRateLimit(tenantId: number, phone: string, maxPerMin: number): boolean {
  const key = `${tenantId}:${phone}`;
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (rateLimitBuckets.get(key) || []).filter((t) => t > windowStart);
  timestamps.push(now);
  rateLimitBuckets.set(key, timestamps);
  return timestamps.length > Math.max(3, maxPerMin);
}

// Message Debouncing Queue (FR-4.2): buffers rapid bursts into one unified prompt
interface DebounceEntry {
  timer: ReturnType<typeof setTimeout>;
  messages: string[];
  contactName?: string;
}
const debounceBuffers = new Map<string, DebounceEntry>();

export function enqueueDebouncedWebhookMessage(params: {
  tenantId: number;
  phone: string;
  contactName?: string;
  body: string;
  debounceSeconds: number;
}) {
  const key = `${params.tenantId}:${params.phone}`;
  const existing = debounceBuffers.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    existing.messages.push(params.body);
  }
  const collected = existing ? existing.messages : [params.body];
  const delayMs = Math.min(8000, Math.max(1000, params.debounceSeconds * 1000));

  const timer = setTimeout(() => {
    const entry = debounceBuffers.get(key);
    debounceBuffers.delete(key);
    if (!entry) return;
    const combinedText = entry.messages.join('\n');
    processInboundWhatsAppMessage({
      tenantId: params.tenantId,
      phone: params.phone,
      contactName: entry.contactName,
      body: combinedText,
      contentType: 'text',
      actorEmail: 'webhook@meta.whatsapp',
    }).catch((err) => console.error('Debounced webhook processing failed:', err));
  }, delayMs);

  debounceBuffers.set(key, {
    timer,
    messages: collected,
    contactName: params.contactName || existing?.contactName,
  });
}

export interface InboundMessageParams {
  tenantId: number;
  phone: string;
  contactName?: string;
  body: string;
  contentType: 'text' | 'voice_note' | 'image';
  mediaBase64?: string;
  mediaMimeType?: string;
  actorEmail?: string;
}

export async function processInboundWhatsAppMessage(params: InboundMessageParams) {
  const cleanPhone = params.phone.trim();
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(eq(tenants.id, params.tenantId));

  if (!tenant) {
    throw new Error('Workspace not found.');
  }
  if (tenant.status === 'suspended') {
    throw new Error('Workspace is suspended. Contact platform support.');
  }

  const [config] = await db
    .select()
    .from(agentConfigs)
    .where(eq(agentConfigs.tenantId, params.tenantId));

  if (!config) {
    throw new Error('Agent configuration missing for workspace.');
  }

  // Upsert Contact strictly scoped to tenantId
  let [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.tenantId, params.tenantId), eq(contacts.phone, cleanPhone)));

  const now = new Date();
  if (!contact) {
    [contact] = await db
      .insert(contacts)
      .values({
        tenantId: params.tenantId,
        phone: cleanPhone,
        name: params.contactName?.trim() || `Customer ${cleanPhone.slice(-4)}`,
        optInStatus: 'opted_in',
        dnd: false,
        lastInboundAt: now,
      })
      .returning();
  } else {
    [contact] = await db
      .update(contacts)
      .set({
        name: params.contactName?.trim() || contact.name,
        lastInboundAt: now,
      })
      .where(eq(contacts.id, contact.id))
      .returning();
  }

  // Upsert Active Conversation & refresh 24h Meta Customer Service Window (FR-4.6)
  const windowExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  let [conversation] = await db
    .select()
    .from(conversations)
    .where(
      and(
        eq(conversations.tenantId, params.tenantId),
        eq(conversations.contactId, contact.id),
      ),
    )
    .orderBy(desc(conversations.lastMessageAt))
    .limit(1);

  if (!conversation) {
    [conversation] = await db
      .insert(conversations)
      .values({
        tenantId: params.tenantId,
        contactId: contact.id,
        status: 'ai_handling',
        windowExpiresAt,
        lastMessagePreview: params.body.slice(0, 140),
        lastMessageAt: now,
      })
      .returning();
  } else {
    const nextStatus =
      conversation.status === 'resolved' ? 'ai_handling' : conversation.status;
    [conversation] = await db
      .update(conversations)
      .set({
        status: nextStatus,
        windowExpiresAt,
        lastMessageAt: now,
      })
      .where(eq(conversations.id, conversation.id))
      .returning();
  }

  // Transcribe Voice Note if audio payload supplied (FR-4.3)
  let effectiveText = params.body.trim();
  let transcript = '';
  if (params.contentType === 'voice_note' && params.mediaBase64) {
    transcript = await transcribeVoiceNote(
      params.mediaBase64,
      params.mediaMimeType || 'audio/webm',
    );
    effectiveText = transcript;
  }

  // Persist Inbound Customer Message
  const [inboundMsg] = await db
    .insert(messages)
    .values({
      tenantId: params.tenantId,
      conversationId: conversation.id,
      senderType: 'customer',
      contentType: params.contentType,
      body:
        params.contentType === 'voice_note'
          ? transcript || effectiveText || '[Voice Note]'
          : effectiveText || '[Image Attachment]',
      transcript,
      deliveryStatus: 'read',
    })
    .returning();

  // CR-03 Opt-Out & Opt-In Handling
  const normalizedCommand = effectiveText.trim().toUpperCase();
  if (['STOP', 'UNSUBSCRIBE', 'OPTOUT', 'OPT OUT'].includes(normalizedCommand)) {
    await db
      .update(contacts)
      .set({ dnd: true, optInStatus: 'opted_out' })
      .where(eq(contacts.id, contact.id));

    const optOutText =
      'You have been unsubscribed and marked as Do-Not-Disturb (DND). You will not receive automated messages from us. Reply START anytime to opt back in.';
    const [sysReply] = await db
      .insert(messages)
      .values({
        tenantId: params.tenantId,
        conversationId: conversation.id,
        senderType: 'ai',
        contentType: 'text',
        body: optOutText,
      })
      .returning();

    await db
      .update(conversations)
      .set({ lastMessagePreview: optOutText.slice(0, 140), lastMessageAt: new Date() })
      .where(eq(conversations.id, conversation.id));

    sseHub.broadcast(params.tenantId, 'inbox_update', { conversationId: conversation.id });
    return { conversation, inboundMessage: inboundMsg, aiMessage: sysReply, throttled: false };
  }

  if (['START', 'SUBSCRIBE', 'OPTIN'].includes(normalizedCommand) && contact.dnd) {
    await db
      .update(contacts)
      .set({ dnd: false, optInStatus: 'opted_in' })
      .where(eq(contacts.id, contact.id));
  }

  // FR-4.5 Loop & Spam Protection
  if (checkSpamRateLimit(params.tenantId, cleanPhone, config.spamMaxPerMin)) {
    const throttleText =
      'You are sending messages very quickly. Automated replies are briefly paused to prevent message loops — please wait a moment and try again.';
    const [throttleMsg] = await db
      .insert(messages)
      .values({
        tenantId: params.tenantId,
        conversationId: conversation.id,
        senderType: 'system',
        contentType: 'text',
        body: throttleText,
      })
      .returning();
    sseHub.broadcast(params.tenantId, 'inbox_update', { conversationId: conversation.id });
    return { conversation, inboundMessage: inboundMsg, aiMessage: throttleMsg, throttled: true };
  }

  // Quota check (FR-7.2 / FR-8.2)
  if (tenant.creditsUsed >= tenant.monthlyCreditLimit) {
    const [quotaMsg] = await db
      .insert(messages)
      .values({
        tenantId: params.tenantId,
        conversationId: conversation.id,
        senderType: 'system',
        contentType: 'text',
        body: 'Monthly AI credit quota reached. Conversation routed to human team in Live Inbox.',
      })
      .returning();
    await db
      .update(conversations)
      .set({
        status: 'needs_human',
        escalationReason: 'Workspace monthly AI credit limit reached',
        lastMessagePreview: effectiveText.slice(0, 140),
        lastMessageAt: new Date(),
      })
      .where(eq(conversations.id, conversation.id));
    sseHub.broadcast(params.tenantId, 'inbox_update', { conversationId: conversation.id });
    return { conversation, inboundMessage: inboundMsg, aiMessage: quotaMsg, throttled: false };
  }

  // If Human Agent already owns chat, pause AI and broadcast directly to Live Inbox (FR-5.3)
  if (conversation.status === 'needs_human' || conversation.status === 'assigned') {
    await db
      .update(conversations)
      .set({
        lastMessagePreview: effectiveText.slice(0, 140),
        lastMessageAt: new Date(),
      })
      .where(eq(conversations.id, conversation.id));

    sseHub.broadcast(params.tenantId, 'inbox_update', {
      conversationId: conversation.id,
      status: conversation.status,
    });
    return {
      conversation,
      inboundMessage: inboundMsg,
      aiMessage: null,
      aiPausedForHuman: true,
    };
  }

  // FR-5.1 Keyword Auto-Escalation Trigger
  const escalationKeywords = config.escalationKeywords
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  const lowerMsg = effectiveText.toLowerCase();
  const matchedKeyword = escalationKeywords.find((kw) => lowerMsg.includes(kw));

  if (matchedKeyword) {
    const escalationReply = `I've alerted our human support team at ${tenant.name} regarding your message. A specialist has been assigned and will reply right here in this chat shortly.`;
    const [escMsg] = await db
      .insert(messages)
      .values({
        tenantId: params.tenantId,
        conversationId: conversation.id,
        senderType: 'ai',
        contentType: 'text',
        body: escalationReply,
        toolCallsJson: JSON.stringify([
          {
            name: 'auto_escalation_trigger',
            arguments: { matchedKeyword },
            result: { status: 'needs_human' },
          },
        ]),
      })
      .returning();

    const [updatedConv] = await db
      .update(conversations)
      .set({
        status: 'needs_human',
        escalationReason: `Auto-escalation keyword detected: "${matchedKeyword}"`,
        lastMessagePreview: escalationReply.slice(0, 140),
        lastMessageAt: new Date(),
      })
      .where(eq(conversations.id, conversation.id))
      .returning();

    await logAudit({
      tenantId: params.tenantId,
      actorEmail: params.actorEmail || 'ai-engine@kovaline',
      action: 'conversation.auto_escalated',
      resourceType: 'conversation',
      resourceId: String(conversation.id),
      details: { matchedKeyword },
    });

    sseHub.broadcast(params.tenantId, 'inbox_update', {
      conversationId: conversation.id,
      escalated: true,
    });

    return {
      conversation: updatedConv,
      inboundMessage: inboundMsg,
      aiMessage: escMsg,
    };
  }

  // Retrieve tenant-isolated RAG chunks (FR-2.4 & CR-05)
  const retrievedChunks = await retrieveTenantChunks(
    params.tenantId,
    effectiveText || 'product image inquiry',
    4,
  );

  // Load sliding-window conversation memory (FR-4.4)
  const priorMessages = await db
    .select({
      senderType: messages.senderType,
      body: messages.body,
    })
    .from(messages)
    .where(
      and(
        eq(messages.tenantId, params.tenantId),
        eq(messages.conversationId, conversation.id),
      ),
    )
    .orderBy(asc(messages.createdAt));

  // Exclude the message we just inserted from history
  const historyWindow = priorMessages
    .slice(0, -1)
    .filter((m) => m.senderType !== 'internal_note');

  // Load enabled tenant tools (FR-3.5)
  const tenantTools = await db
    .select()
    .from(agentTools)
    .where(and(eq(agentTools.tenantId, params.tenantId), eq(agentTools.enabled, true)));

  const enabledToolTypes = tenantTools.map((t) => t.toolType);
  const customTools = tenantTools
    .filter((t) => t.toolType === 'custom_webhook')
    .map((t) => ({
      name: t.name,
      description: t.description,
      schemaJson: t.schemaJson,
      endpointUrl: t.endpointUrl || '',
    }));

  // Deterministic server-side tool executor strictly scoped to tenantId
  const executeTool = async (
    name: string,
    args: Record<string, unknown>,
  ): Promise<Record<string, unknown>> => {
    if (name === 'capture_lead') {
      const leadName = String(args.name || contact.name);
      const leadEmail = String(args.email || contact.email || '');
      const intent = String(args.intent || 'WhatsApp Inquiry');
      const notes = String(args.notes || '');

      const [savedLead] = await db
        .insert(leads)
        .values({
          tenantId: params.tenantId,
          contactId: contact.id,
          conversationId: conversation.id,
          name: leadName,
          phone: contact.phone,
          email: leadEmail,
          intent,
          notes,
          status: 'qualified',
        })
        .returning();

      if (leadEmail && !contact.email) {
        await db
          .update(contacts)
          .set({ email: leadEmail, name: leadName })
          .where(eq(contacts.id, contact.id));
      }

      return {
        status: 'saved',
        leadId: savedLead.id,
        name: leadName,
        intent,
      };
    }

    if (name === 'book_appointment') {
      const customerName = String(args.customerName || contact.name);
      const serviceType = String(args.serviceType || 'Consultation');
      const scheduledFor = String(args.scheduledFor || 'Next Available Slot');

      const [booking] = await db
        .insert(appointments)
        .values({
          tenantId: params.tenantId,
          contactId: contact.id,
          customerName,
          customerPhone: contact.phone,
          serviceType,
          scheduledFor,
          status: 'confirmed',
        })
        .returning();

      return {
        status: 'confirmed',
        appointmentId: booking.id,
        serviceType,
        scheduledFor,
      };
    }

    if (name === 'lookup_order') {
      const rawOrderNum = String(args.orderNumber || '').trim();
      const [foundOrder] = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.tenantId, params.tenantId),
            ilike(orders.orderNumber, rawOrderNum),
          ),
        )
        .limit(1);

      if (!foundOrder) {
        return {
          found: false,
          message: `No order found matching "${rawOrderNum}" in ${tenant.name}.`,
        };
      }

      return {
        found: true,
        orderNumber: foundOrder.orderNumber,
        customerName: foundOrder.customerName,
        items: foundOrder.itemsSummary,
        total: `${foundOrder.currency} ${foundOrder.totalAmount}`,
        status: foundOrder.status,
        trackingCode: foundOrder.trackingCode || 'Pending dispatch',
      };
    }

    if (name === 'escalate_to_human') {
      return {
        status: 'escalated',
        assignedQueue: 'Live Inbox',
        reason: String(args.reason || 'Requested specialist handover'),
      };
    }

    return {
      status: 'recorded',
      tool: name,
      received: args,
    };
  };

  const aiResult = await runWhatsAppAgentTurn({
    model: config.primaryModel,
    tenantName: tenant.name,
    agentName: config.agentName,
    tone: config.tone,
    businessDomain: config.businessDomain,
    systemInstructions: config.systemInstructions,
    multilingualAutoDetect: config.multilingualAutoDetect,
    antiHallucinationStrict: config.antiHallucinationStrict,
    confidenceFallbackMode: config.confidenceFallbackMode,
    businessOnlyCompliance: config.businessOnlyCompliance,
    businessHoursSummary: `${tenant.businessHoursStart} - ${tenant.businessHoursEnd} (${tenant.timezone}), Operating mode: ${config.operatingMode}`,
    contactName: contact.name,
    contactPhone: contact.phone,
    history: historyWindow,
    userMessage:
      effectiveText ||
      'The customer sent an image on WhatsApp. Analyze it in context of our business and respond helpfully.',
    imageBase64: params.contentType === 'image' ? params.mediaBase64 : undefined,
    imageMimeType: params.contentType === 'image' ? params.mediaMimeType : undefined,
    retrievedChunks,
    enabledToolTypes,
    customTools,
    executeTool,
  });

  // Track consecutive low-confidence failures for FR-5.1
  const nextFailures = aiResult.lowConfidence
    ? conversation.consecutiveFailures + 1
    : 0;
  const shouldEscalate = aiResult.escalated || nextFailures >= 2;
  const finalEscalationReason =
    aiResult.escalationReason ||
    (nextFailures >= 2
      ? 'AI encountered 2 consecutive low-confidence responses'
      : conversation.escalationReason || '');

  const citationsPayload = retrievedChunks.map((c) => ({
    chunkId: c.chunkId,
    sourceTitle: c.sourceTitle,
    sourceType: c.sourceType,
    snippet: c.content.slice(0, 220),
    score: c.score,
  }));

  const [aiMessage] = await db
    .insert(messages)
    .values({
      tenantId: params.tenantId,
      conversationId: conversation.id,
      senderType: 'ai',
      contentType: 'text',
      body: aiResult.replyText,
      citationsJson: JSON.stringify(citationsPayload),
      toolCallsJson: JSON.stringify(aiResult.toolCalls),
      latencyMs: aiResult.latencyMs,
      tokensUsed: aiResult.estimatedTokens,
      deliveryStatus: 'delivered',
    })
    .returning();

  const [updatedConversation] = await db
    .update(conversations)
    .set({
      status: shouldEscalate ? 'needs_human' : 'ai_handling',
      escalationReason: shouldEscalate ? finalEscalationReason : '',
      consecutiveFailures: nextFailures,
      lastMessagePreview: aiResult.replyText.slice(0, 140),
      lastMessageAt: new Date(),
    })
    .where(eq(conversations.id, conversation.id))
    .returning();

  // Meter usage & Meta 1,000 free monthly service messages (FR-7.2)
  const isFreeMetaSlot = tenant.freeMetaMessagesUsed < 1000;
  await db
    .update(tenants)
    .set({
      creditsUsed: tenant.creditsUsed + 1,
      freeMetaMessagesUsed: isFreeMetaSlot
        ? tenant.freeMetaMessagesUsed + 1
        : tenant.freeMetaMessagesUsed,
      paidMetaMessagesUsed: isFreeMetaSlot
        ? tenant.paidMetaMessagesUsed
        : tenant.paidMetaMessagesUsed + 1,
    })
    .where(eq(tenants.id, params.tenantId));

  sseHub.broadcast(params.tenantId, 'inbox_update', {
    conversationId: conversation.id,
    status: updatedConversation.status,
  });

  return {
    conversation: updatedConversation,
    inboundMessage: inboundMsg,
    aiMessage,
    citations: citationsPayload,
    toolCalls: aiResult.toolCalls,
    transcript,
  };
}
