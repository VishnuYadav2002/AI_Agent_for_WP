import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Users authenticated via Firebase Auth
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').default(''),
  isSuperAdmin: boolean('is_super_admin').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Multi-tenant Workspaces (CR-05 strict tenant_id isolation root)
export const tenants = pgTable('tenants', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  businessHoursStart: text('business_hours_start').notNull().default('09:00'),
  businessHoursEnd: text('business_hours_end').notNull().default('19:00'),
  defaultLanguage: text('default_language').notNull().default('English'),
  planTier: text('plan_tier').notNull().default('growth'), // starter | growth | enterprise
  monthlyCreditLimit: integer('monthly_credit_limit').notNull().default(10000),
  creditsUsed: integer('credits_used').notNull().default(0),
  freeMetaMessagesUsed: integer('free_meta_messages_used').notNull().default(0),
  paidMetaMessagesUsed: integer('paid_meta_messages_used').notNull().default(0),
  status: text('status').notNull().default('active'), // active | suspended
  whatsappPhoneNumber: text('whatsapp_phone_number').notNull().default(''),
  whatsappDisplayName: text('whatsapp_display_name').notNull().default(''),
  whatsappPhoneNumberId: text('whatsapp_phone_number_id').notNull().default(''),
  whatsappWabaId: text('whatsapp_waba_id').notNull().default(''),
  whatsappStatus: text('whatsapp_status').notNull().default('disconnected'), // disconnected | connected | coexistence
  metaQualityRating: text('meta_quality_rating').notNull().default('green'), // green | yellow | red
  messagingTier: text('messaging_tier').notNull().default('10K/day'),
  webhookVerified: boolean('webhook_verified').notNull().default(false),
  webhookVerifyToken: text('webhook_verify_token').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// RBAC Membership (Owner, Admin, Agent)
export const tenantMembers = pgTable('tenant_members', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull().default('owner'), // owner | admin | agent
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// AI Agent Configuration & Guardrails (Module 3 & CR-01/CR-02)
export const agentConfigs = pgTable('agent_configs', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  agentName: text('agent_name').notNull().default('Maya'),
  tone: text('tone').notNull().default('friendly'), // formal | friendly | concise
  businessDomain: text('business_domain').notNull().default('Retail & Customer Support'),
  systemInstructions: text('system_instructions')
    .notNull()
    .default(
      'You are a dedicated customer support and sales assistant for this business. Answer only questions related to our products, pricing, orders, bookings, and policies.',
    ),
  multilingualAutoDetect: boolean('multilingual_auto_detect').notNull().default(true),
  antiHallucinationStrict: boolean('anti_hallucination_strict').notNull().default(true),
  confidenceFallbackMode: text('confidence_fallback_mode').notNull().default('escalate'), // clarify | escalate
  operatingMode: text('operating_mode').notNull().default('24_7'), // 24_7 | after_hours | tier1_triage
  debounceSeconds: integer('debounce_seconds').notNull().default(4),
  spamMaxPerMin: integer('spam_max_per_min').notNull().default(15),
  escalationKeywords: text('escalation_keywords')
    .notNull()
    .default('human,agent,manager,refund,complaint,angry,cancel order,speak to someone'),
  businessOnlyCompliance: boolean('business_only_compliance').notNull().default(true),
  zeroRetentionMode: boolean('zero_retention_mode').notNull().default(true),
  primaryModel: text('primary_model').notNull().default('gemini-4-hydrogen'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Structured Tool Definitions (FR-3.5)
export const agentTools = pgTable('agent_tools', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  toolType: text('tool_type').notNull(), // lead_capture | appointment_booking | order_lookup | human_escalation | custom_webhook
  description: text('description').notNull(),
  endpointUrl: text('endpoint_url').default(''),
  schemaJson: text('schema_json').notNull().default('{}'),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Knowledge Base Sources (Module 2)
export const kbSources = pgTable('kb_sources', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  sourceType: text('source_type').notNull(), // pdf | docx | csv | txt | website | faq | catalog
  sourceUrl: text('source_url').default(''),
  rawContent: text('raw_content').notNull(),
  chunkCount: integer('chunk_count').notNull().default(0),
  status: text('status').notNull().default('indexed'), // indexed | processing | failed
  lastSyncedAt: timestamp('last_synced_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Knowledge Base Chunks with Tenant-Isolated Embeddings (FR-2.4 & CR-05)
export const kbChunks = pgTable('kb_chunks', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  sourceId: integer('source_id')
    .references(() => kbSources.id, { onDelete: 'cascade' })
    .notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  keywords: text('keywords').notNull().default(''),
  embeddingJson: text('embedding_json').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// End-user WhatsApp Contacts & Consent Tracking (CR-03, FR-6.1)
export const contacts = pgTable('contacts', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  phone: text('phone').notNull(),
  name: text('name').notNull().default('WhatsApp User'),
  email: text('email').default(''),
  language: text('language').notNull().default('English'),
  optInStatus: text('opt_in_status').notNull().default('opted_in'), // opted_in | opted_out | unknown
  dnd: boolean('dnd').notNull().default(false),
  tags: text('tags').notNull().default(''),
  attributesJson: text('attributes_json').notNull().default('{}'),
  lastInboundAt: timestamp('last_inbound_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Conversations with 24h Meta Service Window & Escalation State (FR-4.6, Module 5)
export const conversations = pgTable('conversations', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  contactId: integer('contact_id')
    .references(() => contacts.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull().default('ai_handling'), // ai_handling | needs_human | assigned | resolved
  assignedUserId: integer('assigned_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  escalationReason: text('escalation_reason').default(''),
  consecutiveFailures: integer('consecutive_failures').notNull().default(0),
  lastMessagePreview: text('last_message_preview').notNull().default(''),
  lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
  windowExpiresAt: timestamp('window_expires_at'),
  sessionSummary: text('session_summary').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Messages with Reply Citations & Tool Call Audit (FR-6.3)
export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  conversationId: integer('conversation_id')
    .references(() => conversations.id, { onDelete: 'cascade' })
    .notNull(),
  senderType: text('sender_type').notNull(), // customer | ai | human_agent | internal_note | system
  contentType: text('content_type').notNull().default('text'), // text | voice_note | image | template
  body: text('body').notNull(),
  transcript: text('transcript').default(''),
  citationsJson: text('citations_json').notNull().default('[]'),
  toolCallsJson: text('tool_calls_json').notNull().default('[]'),
  latencyMs: integer('latency_ms').notNull().default(0),
  tokensUsed: integer('tokens_used').notNull().default(0),
  deliveryStatus: text('delivery_status').notNull().default('delivered'), // sent | delivered | read | failed
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// WhatsApp Template Messages (FR-4.7)
export const templates = pgTable('templates', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull().default('utility'), // utility | authentication | marketing
  language: text('language').notNull().default('en_US'),
  bodyText: text('body_text').notNull(),
  variablesJson: text('variables_json').notNull().default('[]'),
  metaStatus: text('meta_status').notNull().default('approved'), // approved | pending | rejected
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Leads captured via AI Tool Calling (FR-3.5, FR-6.1)
export const leads = pgTable('leads', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  contactId: integer('contact_id').references(() => contacts.id, {
    onDelete: 'set null',
  }),
  conversationId: integer('conversation_id').references(() => conversations.id, {
    onDelete: 'set null',
  }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').default(''),
  intent: text('intent').notNull().default('General Inquiry'),
  notes: text('notes').default(''),
  status: text('status').notNull().default('new'), // new | qualified | booked | won
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Appointments booked via AI Tool Calling (FR-3.5)
export const appointments = pgTable('appointments', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  contactId: integer('contact_id').references(() => contacts.id, {
    onDelete: 'set null',
  }),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  serviceType: text('service_type').notNull(),
  scheduledFor: text('scheduled_for').notNull(),
  status: text('status').notNull().default('confirmed'), // confirmed | rescheduled | cancelled
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Tenant Orders for Deterministic Order Lookup Tool (FR-3.5)
export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id')
    .references(() => tenants.id, { onDelete: 'cascade' })
    .notNull(),
  orderNumber: text('order_number').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerName: text('customer_name').notNull(),
  itemsSummary: text('items_summary').notNull(),
  totalAmount: text('total_amount').notNull(),
  currency: text('currency').notNull().default('USD'),
  status: text('status').notNull().default('processing'), // processing | shipped | delivered | cancelled
  trackingCode: text('tracking_code').default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Immutable Audit Logs (NFR-7, FR-8.1)
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  tenantId: integer('tenant_id').references(() => tenants.id, {
    onDelete: 'cascade',
  }),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: text('resource_id').default(''),
  detailsJson: text('details_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(tenantMembers),
}));

export const tenantsRelations = relations(tenants, ({ one, many }) => ({
  members: many(tenantMembers),
  agentConfig: one(agentConfigs, {
    fields: [tenants.id],
    references: [agentConfigs.tenantId],
  }),
  tools: many(agentTools),
  kbSources: many(kbSources),
  contacts: many(contacts),
  conversations: many(conversations),
  templates: many(templates),
  leads: many(leads),
  appointments: many(appointments),
  orders: many(orders),
}));

export const tenantMembersRelations = relations(tenantMembers, ({ one }) => ({
  tenant: one(tenants, {
    fields: [tenantMembers.tenantId],
    references: [tenants.id],
  }),
  user: one(users, {
    fields: [tenantMembers.userId],
    references: [users.id],
  }),
}));

export const conversationsRelations = relations(conversations, ({ one, many }) => ({
  tenant: one(tenants, {
    fields: [conversations.tenantId],
    references: [tenants.id],
  }),
  contact: one(contacts, {
    fields: [conversations.contactId],
    references: [contacts.id],
  }),
  messages: many(messages),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
}));
