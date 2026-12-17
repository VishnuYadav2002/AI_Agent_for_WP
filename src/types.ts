export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  isSuperAdmin: boolean;
}

export interface Workspace {
  id: number;
  name: string;
  slug: string;
  timezone: string;
  businessHoursStart: string;
  businessHoursEnd: string;
  defaultLanguage: string;
  planTier: 'starter' | 'growth' | 'enterprise' | string;
  monthlyCreditLimit: number;
  creditsUsed: number;
  freeMetaMessagesUsed: number;
  paidMetaMessagesUsed: number;
  status: 'active' | 'suspended' | string;
  whatsappPhoneNumber: string;
  whatsappDisplayName: string;
  whatsappPhoneNumberId: string;
  whatsappWabaId: string;
  whatsappStatus: 'disconnected' | 'connected' | 'coexistence' | string;
  metaQualityRating: 'green' | 'yellow' | 'red' | string;
  messagingTier: string;
  webhookVerified: boolean;
  webhookVerifyToken: string;
  role?: string;
  createdAt: string;
}

export interface OverviewData {
  tenant: Workspace;
  kpis: {
    totalConversations: number;
    aiResolutionRate: number;
    escalationRate: number;
    avgLatencyMs: number;
    needsHumanCount: number;
    kbSourceCount: number;
    kbChunkCount: number;
    leadsCount: number;
    appointmentsCount: number;
    totalMessages: number;
  };
  chartData: Array<{
    day: string;
    aiResolved: number;
    escalated: number;
  }>;
}

export interface KbSource {
  id: number;
  tenantId: number;
  title: string;
  sourceType: string;
  sourceUrl: string;
  rawContent: string;
  chunkCount: number;
  status: string;
  lastSyncedAt: string;
  createdAt: string;
}

export interface AgentConfig {
  id: number;
  tenantId: number;
  agentName: string;
  tone: string;
  businessDomain: string;
  systemInstructions: string;
  multilingualAutoDetect: boolean;
  antiHallucinationStrict: boolean;
  confidenceFallbackMode: string;
  operatingMode: string;
  debounceSeconds: number;
  spamMaxPerMin: number;
  escalationKeywords: string;
  businessOnlyCompliance: boolean;
  zeroRetentionMode: boolean;
  primaryModel: string;
  updatedAt: string;
}

export interface AgentTool {
  id: number;
  tenantId: number;
  name: string;
  toolType: string;
  description: string;
  endpointUrl: string;
  schemaJson: string;
  enabled: boolean;
}

export interface Contact {
  id: number;
  tenantId: number;
  phone: string;
  name: string;
  email: string;
  language: string;
  optInStatus: string;
  dnd: boolean;
  tags: string;
  lastInboundAt: string;
}

export interface ConversationItem {
  id: number;
  tenantId: number;
  contactId: number;
  status: 'ai_handling' | 'needs_human' | 'assigned' | 'resolved' | string;
  escalationReason: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  windowExpiresAt: string | null;
  windowOpen: boolean;
  contact: Contact;
}

export interface CitationItem {
  chunkId?: number;
  sourceTitle: string;
  sourceType?: string;
  snippet: string;
  score?: number;
}

export interface ToolCallItem {
  name: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface ChatMessage {
  id: number;
  tenantId: number;
  conversationId: number;
  senderType: 'customer' | 'ai' | 'human_agent' | 'internal_note' | 'system' | string;
  contentType: 'text' | 'voice_note' | 'image' | 'template' | string;
  body: string;
  transcript: string;
  citationsJson: string;
  toolCallsJson: string;
  latencyMs: number;
  tokensUsed: number;
  deliveryStatus: string;
  createdAt: string;
}

export interface TemplateItem {
  id: number;
  tenantId: number;
  name: string;
  category: string;
  language: string;
  bodyText: string;
  variablesJson: string;
  metaStatus: string;
  createdAt: string;
}

export interface LeadItem {
  id: number;
  name: string;
  phone: string;
  email: string;
  intent: string;
  notes: string;
  status: string;
  createdAt: string;
}

export interface AppointmentItem {
  id: number;
  customerName: string;
  customerPhone: string;
  serviceType: string;
  scheduledFor: string;
  status: string;
  createdAt: string;
}

export interface OrderItem {
  id: number;
  orderNumber: string;
  customerPhone: string;
  customerName: string;
  itemsSummary: string;
  totalAmount: string;
  currency: string;
  status: string;
  trackingCode: string;
  updatedAt: string;
}

export interface AuditLogItem {
  id: number;
  tenantId: number | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  detailsJson: string;
  createdAt: string;
}

export type NavSection =
  | 'overview'
  | 'inbox'
  | 'simulator'
  | 'knowledge'
  | 'agent'
  | 'whatsapp'
  | 'crm'
  | 'billing'
  | 'admin';
