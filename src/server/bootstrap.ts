import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agentConfigs,
  agentTools,
  appointments,
  auditLogs,
  contacts,
  conversations,
  leads,
  messages,
  orders,
  templates,
  tenantMembers,
  tenants,
  users,
} from '../db/schema.ts';
import { ingestKnowledgeSource } from './rag.ts';

const SUPER_ADMIN_EMAILS = new Set(['vishnu29390@gmail.com']);

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
}) {
  try {
    const existingUsers = await db.select({ id: users.id }).from(users).limit(1);
    const shouldBeSuperAdmin =
      SUPER_ADMIN_EMAILS.has(params.email.toLowerCase()) ||
      existingUsers.length === 0;

    const [user] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName || params.email.split('@')[0] || 'Admin',
        photoUrl: params.photoUrl || '',
        isSuperAdmin: shouldBeSuperAdmin,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName || params.email.split('@')[0] || 'Admin',
          photoUrl: params.photoUrl || '',
        },
      })
      .returning();

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to sync user account.', { cause: error });
  }
}

export async function logAudit(params: {
  tenantId?: number | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      tenantId: params.tenantId ?? null,
      actorEmail: params.actorEmail,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId || '',
      detailsJson: JSON.stringify(params.details || {}),
    });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}

function makeSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
  const suffix = crypto.randomBytes(2).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

export async function createTenantWorkspace(params: {
  ownerUser: { id: number; email: string; displayName: string };
  name: string;
  businessDomain?: string;
  timezone?: string;
  defaultLanguage?: string;
  planTier?: string;
  seedDemoData?: boolean;
}) {
  const slug = makeSlug(params.name);
  const verifyToken = `kv_${crypto.randomBytes(12).toString('hex')}`;
  const planTier = params.planTier || 'growth';
  const monthlyCreditLimit =
    planTier === 'enterprise' ? 50000 : planTier === 'starter' ? 2500 : 10000;

  const [tenant] = await db
    .insert(tenants)
    .values({
      name: params.name.trim(),
      slug,
      timezone: params.timezone || 'Asia/Kolkata',
      businessHoursStart: '09:00',
      businessHoursEnd: '19:00',
      defaultLanguage: params.defaultLanguage || 'English',
      planTier,
      monthlyCreditLimit,
      creditsUsed: params.seedDemoData ? 1420 : 0,
      freeMetaMessagesUsed: params.seedDemoData ? 618 : 0,
      paidMetaMessagesUsed: 0,
      status: 'active',
      whatsappPhoneNumber: params.seedDemoData ? '+1 (415) 555-0194' : '',
      whatsappDisplayName: params.seedDemoData ? params.name.trim() : '',
      whatsappPhoneNumberId: params.seedDemoData ? '109482716450129' : '',
      whatsappWabaId: params.seedDemoData ? '448102938471625' : '',
      whatsappStatus: params.seedDemoData ? 'coexistence' : 'disconnected',
      metaQualityRating: 'green',
      messagingTier: '10K/day',
      webhookVerified: Boolean(params.seedDemoData),
      webhookVerifyToken: verifyToken,
    })
    .returning();

  await db.insert(tenantMembers).values({
    tenantId: tenant.id,
    userId: params.ownerUser.id,
    role: 'owner',
  });

  await db.insert(agentConfigs).values({
    tenantId: tenant.id,
    agentName: params.seedDemoData ? 'Maya' : 'Aria',
    tone: 'friendly',
    businessDomain: params.businessDomain || 'Modern Home & Furniture Retail',
    systemInstructions: params.seedDemoData
      ? 'Assist shoppers with product pricing, dimensions, delivery timelines, showroom appointments, and live order tracking. Offer Hinglish or Hindi replies automatically when shoppers write in Hindi/Hinglish. Always confirm order numbers before looking up shipments.'
      : `Represent ${params.name.trim()} professionally on WhatsApp. Answer product, pricing, appointment, and order inquiries grounded strictly in the workspace knowledge base.`,
    multilingualAutoDetect: true,
    antiHallucinationStrict: true,
    confidenceFallbackMode: 'escalate',
    operatingMode: '24_7',
    debounceSeconds: 4,
    spamMaxPerMin: 15,
    escalationKeywords:
      'human,agent,manager,refund,damaged,complaint,angry,cancel order,speak to someone',
    businessOnlyCompliance: true,
    zeroRetentionMode: true,
    primaryModel: 'gemini-4-hydrogen',
  });

  // Default structured tools (FR-3.5)
  await db.insert(agentTools).values([
    {
      tenantId: tenant.id,
      name: 'capture_lead',
      toolType: 'lead_capture',
      description: 'Capture qualified sales inquiries and push to workspace CRM.',
      enabled: true,
    },
    {
      tenantId: tenant.id,
      name: 'book_appointment',
      toolType: 'appointment_booking',
      description: 'Schedule consultations, demos, or showroom visits.',
      enabled: true,
    },
    {
      tenantId: tenant.id,
      name: 'lookup_order',
      toolType: 'order_lookup',
      description: 'Fetch deterministic real-time order status and tracking codes.',
      enabled: true,
    },
    {
      tenantId: tenant.id,
      name: 'escalate_to_human',
      toolType: 'human_escalation',
      description: 'Pause AI and transfer complex or frustrated customers to Live Inbox.',
      enabled: true,
    },
  ]);

  if (params.seedDemoData) {
    // Seed Knowledge Base (skip external embeddings during bootstrap for instant first-load speed)
    await ingestKnowledgeSource({
      tenantId: tenant.id,
      title: 'Product Catalog & Pricing (Q4 2026)',
      sourceType: 'catalog',
      rawContent: `SKU: AH-SOFA-301 | Solis Modular 3-Seater Linen Sofa | Price: $1,490 (INR 1,24,000) | Colors: Oat Linen, Slate Ash, Forest Moss | In Stock: 14 units | Dimensions: 220cm x 94cm x 82cm | Warranty: 5-year frame warranty.

SKU: AH-TBL-108 | Kanso Solid White Oak Dining Table (6-Seater) | Price: $1,120 (INR 93,500) | Finish: Matte Natural Oak | In Stock: 8 units | Lead Time: Ships in 48 hours.

SKU: AH-CHR-204 | Verve Ergonomic Accent Lounge Chair | Price: $460 (INR 38,500) | Materials: Boucle Cream + Smoked Ash legs | In Stock: 22 units.

SKU: AH-LMP-092 | Halo Brushed Brass Floor Lamp | Price: $245 (INR 20,400) | Warm 2700K LED included | In Stock: 35 units.

Bulk / Interior Designer Discount: Orders above $3,500 receive 12% trade discount plus complimentary white-glove assembly.`,
      skipEmbeddings: true,
    });

    await ingestKnowledgeSource({
      tenantId: tenant.id,
      title: 'Returns, Warranty & Delivery SLA Policy',
      sourceType: 'pdf',
      rawContent: `Delivery Timelines: Metro cities (Bengaluru, Mumbai, Delhi NCR, San Francisco, New York) receive white-glove delivery within 3-5 business days. Non-metro regions take 6-9 business days. Free shipping on orders over $500; flat $45 fee below $500.

30-Day Return Policy: Unused items in original packaging can be returned within 30 days of delivery for a full refund or free exchange. Custom upholstery orders are non-returnable unless damaged on arrival.

Damage Claims: If an item arrives damaged, customers should send a photo on WhatsApp within 48 hours. Our support specialists prioritize damaged delivery claims and process free replacements within 72 hours.

Showroom Hours: Open Monday to Saturday, 10:00 AM - 7:30 PM. Private design consultations can be booked directly on WhatsApp.`,
      skipEmbeddings: true,
    });

    await ingestKnowledgeSource({
      tenantId: tenant.id,
      title: 'Frequently Asked Questions (FAQs)',
      sourceType: 'faq',
      rawContent: `Q: Do you offer EMI or installment payments?
A: Yes, 0% No-Cost EMI is available for 3, 6, and 9 months via Razorpay (INR/UPI/Cards) and Stripe Affirm (USD) on purchases above $300.

Q: Can I get fabric swatches before ordering a sofa?
A: Yes! We ship a complimentary swatch box with 6 linen and boucle fabrics within 2 business days.

Q: Does assembly cost extra?
A: White-glove delivery and in-room assembly are included free on all furniture orders over $500.`,
      skipEmbeddings: true,
    });

    // Seed sample deterministic orders for lookup_order tool
    await db.insert(orders).values([
      {
        tenantId: tenant.id,
        orderNumber: 'ORD-8421',
        customerPhone: '+91 98201 44512',
        customerName: 'Rohan Mehta',
        itemsSummary: '1x Solis Modular 3-Seater Linen Sofa (Oat Linen)',
        totalAmount: '1,490.00',
        currency: 'USD',
        status: 'shipped',
        trackingCode: 'BLUEDART-99284110',
      },
      {
        tenantId: tenant.id,
        orderNumber: 'ORD-8499',
        customerPhone: '+1 415 890 2231',
        customerName: 'Clara Chen',
        itemsSummary: '1x Kanso Solid White Oak Dining Table + 2x Halo Floor Lamp',
        totalAmount: '1,610.00',
        currency: 'USD',
        status: 'processing',
        trackingCode: 'PENDING-DISPATCH',
      },
      {
        tenantId: tenant.id,
        orderNumber: 'ORD-8510',
        customerPhone: '+91 98112 77093',
        customerName: 'Ananya Verma',
        itemsSummary: '2x Verve Ergonomic Accent Lounge Chair (Boucle Cream)',
        totalAmount: '920.00',
        currency: 'USD',
        status: 'delivered',
        trackingCode: 'DELHIVERY-44019283',
      },
    ]);

    // Seed Meta Templates (FR-4.7)
    await db.insert(templates).values([
      {
        tenantId: tenant.id,
        name: 'order_shipment_update',
        category: 'utility',
        language: 'en_US',
        bodyText:
          'Hi {{1}}, your order {{2}} has shipped via {{3}}. Track live delivery here or reply to this chat anytime.',
        variablesJson: JSON.stringify(['customer_name', 'order_number', 'carrier']),
        metaStatus: 'approved',
      },
      {
        tenantId: tenant.id,
        name: 'consultation_reminder_24h',
        category: 'utility',
        language: 'en_US',
        bodyText:
          'Hello {{1}}, reminder for your {{2}} consultation scheduled for {{3}}. Reply RESCHEDULE if you need a new slot.',
        variablesJson: JSON.stringify(['customer_name', 'service_type', 'date_time']),
        metaStatus: 'approved',
      },
      {
        tenantId: tenant.id,
        name: 'swatch_box_followup',
        category: 'marketing',
        language: 'en_US',
        bodyText:
          'Hi {{1}}, hope your complimentary fabric swatch box arrived safely! Let us know which shade caught your eye.',
        variablesJson: JSON.stringify(['customer_name']),
        metaStatus: 'pending',
      },
    ]);

    // Seed Contacts & Live Inbox conversations
    const now = new Date();
    const activeWindow = new Date(now.getTime() + 22 * 60 * 60 * 1000);
    const expiredWindow = new Date(now.getTime() - 4 * 60 * 60 * 1000);

    const [contact1, contact2, contact3] = await db
      .insert(contacts)
      .values([
        {
          tenantId: tenant.id,
          phone: '+91 98201 44512',
          name: 'Rohan Mehta',
          email: 'rohan.mehta@example.com',
          language: 'Hinglish',
          optInStatus: 'opted_in',
          dnd: false,
          tags: 'VIP,Sofa Buyer',
          lastInboundAt: new Date(now.getTime() - 12 * 60 * 1000),
        },
        {
          tenantId: tenant.id,
          phone: '+1 415 890 2231',
          name: 'Clara Chen',
          email: 'clara.chen@studioarc.io',
          language: 'English',
          optInStatus: 'opted_in',
          dnd: false,
          tags: 'Interior Designer,Trade Account',
          lastInboundAt: new Date(now.getTime() - 6 * 60 * 1000),
        },
        {
          tenantId: tenant.id,
          phone: '+91 98112 77093',
          name: 'Ananya Verma',
          email: 'ananya.v@example.com',
          language: 'English',
          optInStatus: 'opted_in',
          dnd: false,
          tags: 'Delivered',
          lastInboundAt: new Date(now.getTime() - 28 * 60 * 60 * 1000),
        },
      ])
      .returning();

    const [conv1, conv2, conv3] = await db
      .insert(conversations)
      .values([
        {
          tenantId: tenant.id,
          contactId: contact2.id,
          status: 'needs_human',
          escalationReason: 'Customer requested damaged corner claim review & trade invoice',
          lastMessagePreview:
            'One dining table corner arrived scratched — can a manager approve a replacement today?',
          lastMessageAt: new Date(now.getTime() - 6 * 60 * 1000),
          windowExpiresAt: activeWindow,
        },
        {
          tenantId: tenant.id,
          contactId: contact1.id,
          status: 'ai_handling',
          lastMessagePreview:
            'Your order ORD-8421 is shipped via BlueDart (Tracking: BLUEDART-99284110).',
          lastMessageAt: new Date(now.getTime() - 11 * 60 * 1000),
          windowExpiresAt: activeWindow,
        },
        {
          tenantId: tenant.id,
          contactId: contact3.id,
          status: 'resolved',
          lastMessagePreview:
            'Confirmed! Your Showroom Design Consultation is booked for Saturday at 3:00 PM.',
          lastMessageAt: new Date(now.getTime() - 28 * 60 * 60 * 1000),
          windowExpiresAt: expiredWindow,
        },
      ])
      .returning();

    await db.insert(messages).values([
      {
        tenantId: tenant.id,
        conversationId: conv1.id,
        senderType: 'customer',
        contentType: 'text',
        body: 'Hi! We ordered ORD-8499 for a client project. One dining table corner arrived scratched — can a manager approve a replacement today?',
        createdAt: new Date(now.getTime() - 7 * 60 * 1000),
      },
      {
        tenantId: tenant.id,
        conversationId: conv1.id,
        senderType: 'ai',
        contentType: 'text',
        body: 'I am very sorry to hear about the scratch on your Kanso Dining Table from order ORD-8499. Since damaged delivery claims are prioritized for 72-hour free replacement, I have escalated this chat to our support manager right away so they can review photos and fast-track your replacement.',
        citationsJson: JSON.stringify([
          {
            sourceTitle: 'Returns, Warranty & Delivery SLA Policy',
            snippet: 'Damage Claims: Our support specialists prioritize damaged delivery claims and process free replacements within 72 hours.',
            score: 0.91,
          },
        ]),
        toolCallsJson: JSON.stringify([
          {
            name: 'escalate_to_human',
            arguments: { reason: 'Damaged item replacement request for ORD-8499' },
            result: { status: 'escalated' },
          },
        ]),
        latencyMs: 1840,
        tokensUsed: 420,
        createdAt: new Date(now.getTime() - 6 * 60 * 1000),
      },
      {
        tenantId: tenant.id,
        conversationId: conv2.id,
        senderType: 'customer',
        contentType: 'text',
        body: 'Hi, mera order ORD-8421 kab tak aayega? Status bata do please.',
        createdAt: new Date(now.getTime() - 12 * 60 * 1000),
      },
      {
        tenantId: tenant.id,
        conversationId: conv2.id,
        senderType: 'ai',
        contentType: 'text',
        body: 'Hi Rohan! Aapka order ORD-8421 (Solis Modular 3-Seater Linen Sofa) ship ho chuka hai. BlueDart tracking code hai BLUEDART-99284110. Metro delivery 3-5 business days mein white-glove assembly ke saath ho jayegi.',
        citationsJson: JSON.stringify([
          {
            sourceTitle: 'Returns, Warranty & Delivery SLA Policy',
            snippet: 'Metro cities receive white-glove delivery within 3-5 business days.',
            score: 0.87,
          },
        ]),
        toolCallsJson: JSON.stringify([
          {
            name: 'lookup_order',
            arguments: { orderNumber: 'ORD-8421' },
            result: { status: 'shipped', trackingCode: 'BLUEDART-99284110' },
          },
        ]),
        latencyMs: 1620,
        tokensUsed: 390,
        createdAt: new Date(now.getTime() - 11 * 60 * 1000),
      },
      {
        tenantId: tenant.id,
        conversationId: conv3.id,
        senderType: 'customer',
        contentType: 'text',
        body: 'Can I book a showroom consultation this Saturday at 3 PM?',
        createdAt: new Date(now.getTime() - 28 * 60 * 60 * 1000),
      },
      {
        tenantId: tenant.id,
        conversationId: conv3.id,
        senderType: 'ai',
        contentType: 'text',
        body: 'Confirmed! Your Showroom Design Consultation is booked for Saturday at 3:00 PM. We look forward to welcoming you.',
        toolCallsJson: JSON.stringify([
          {
            name: 'book_appointment',
            arguments: {
              customerName: 'Ananya Verma',
              serviceType: 'Showroom Design Consultation',
              scheduledFor: 'Saturday 15:00',
            },
            result: { status: 'confirmed' },
          },
        ]),
        latencyMs: 1490,
        tokensUsed: 310,
        createdAt: new Date(now.getTime() - 28 * 60 * 60 * 1000),
      },
    ]);

    await db.insert(leads).values([
      {
        tenantId: tenant.id,
        contactId: contact2.id,
        conversationId: conv1.id,
        name: 'Clara Chen',
        phone: '+1 415 890 2231',
        email: 'clara.chen@studioarc.io',
        intent: 'Trade bulk furniture order (12% designer discount)',
        notes: 'Interior design studio furnishing 4 luxury apartments in Q1.',
        status: 'qualified',
      },
      {
        tenantId: tenant.id,
        contactId: contact1.id,
        conversationId: conv2.id,
        name: 'Rohan Mehta',
        phone: '+91 98201 44512',
        email: 'rohan.mehta@example.com',
        intent: 'Complimentary fabric swatch box + matching lounge chair',
        notes: 'Existing Solis Sofa customer exploring accent seating.',
        status: 'new',
      },
    ]);

    await db.insert(appointments).values([
      {
        tenantId: tenant.id,
        contactId: contact3.id,
        customerName: 'Ananya Verma',
        customerPhone: '+91 98112 77093',
        serviceType: 'Showroom Design Consultation',
        scheduledFor: '2026-12-19 15:00',
        status: 'confirmed',
      },
    ]);
  }

  await logAudit({
    tenantId: tenant.id,
    actorEmail: params.ownerUser.email,
    action: 'tenant.created',
    resourceType: 'tenant',
    resourceId: String(tenant.id),
    details: { name: tenant.name, planTier: tenant.planTier },
  });

  return tenant;
}

export async function ensureUserHasWorkspace(user: {
  id: number;
  email: string;
  displayName: string;
}) {
  const memberships = await db
    .select({
      tenantId: tenantMembers.tenantId,
      role: tenantMembers.role,
    })
    .from(tenantMembers)
    .where(eq(tenantMembers.userId, user.id));

  if (memberships.length > 0) {
    return memberships;
  }

  const created = await createTenantWorkspace({
    ownerUser: user,
    name: 'Aurelia Home & Living',
    businessDomain: 'Modern Furniture & Interior Design Retail',
    timezone: 'Asia/Kolkata',
    defaultLanguage: 'English',
    planTier: 'growth',
    seedDemoData: true,
  });

  return [{ tenantId: created.id, role: 'owner' }];
}
