import { apiClient, unwrap } from './client';
import type {
  AdminWhatsAppChannelRow,
  MetaWebhookEventRow,
  WhatsAppBusinessProfile,
  SuccessEnvelope,
  WebhookFixResult,
  WhatsAppAdminStatus,
  WhatsAppChannel,
  WhatsAppConnectResult,
  WhatsAppMetaPayer,
  AdminMetaCallError,
} from './types';
import type { BusinessProfilePatch } from './whatsapp';

/** PN: a number onboarded at the partner (Pinnacle) — what the partner panel shows. */
export interface ManagedNumberInput {
  label: string;
  wabaId: string;
  phoneNumberId: string;
  apiKey: string;
  creditLine: ManagedCreditLine;
}

export type ManagedCreditLine = 'partner_pending' | 'partner_active';

export interface ManualConnectInput {
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
}

/*
 * JS: Pinnacle Joint Solution credit line (docs/plans/JOINT_SOLUTION_PLAN.md, backend repo).
 * TODO(JS): hand-typed from the plan's API contract — switch to schema.gen types after
 * `npm run gen:api` once the backend ships these routes in its OpenAPI.
 */
export const JOINT_CURRENCIES = ['AUD', 'EUR', 'GBP', 'IDR', 'INR', 'USD'] as const;
export type JointCurrency = (typeof JOINT_CURRENCIES)[number];

/** `GET/PUT /admin/whatsapp/joint-solution` answer (the key itself is never returned). */
export interface JointSolutionSettings {
  enabled: boolean;
  keyLast4: string | null;
  solutionId: string | null;
  currency: JointCurrency;
  shareDelayMinutes: number;
  usageEveryHours: number;
}

/** `PUT /admin/whatsapp/joint-solution` body: `apiKey` trimmed, no spaces, 8..512; `null` clears it. */
export interface JointSolutionUpdate {
  enabled?: boolean;
  apiKey?: string | null;
  currency?: JointCurrency;
  shareDelayMinutes?: number;
  usageEveryHours?: number;
}

export type CreditLineVia = 'platform_meta' | 'pinnacle_joint' | null;

/** JS fields the admin channel row gains (ISO strings / null). */
export interface JointCreditLineFields {
  creditLineVia: CreditLineVia;
  creditLineRelayedAt: string | null;
  creditLineSharedAt: string | null;
  creditLineSuspendedAt: string | null;
  creditLineSuspendReason: string | null;
  creditLineError: string | null;
}

/** An admin channel row; the JS fields are optional until the backend sends them everywhere. */
export type AdminJointChannelRow = AdminWhatsAppChannelRow & Partial<JointCreditLineFields>;

export interface JointUsageQuery {
  accountId?: string;
  /** YYYY-MM-DD (≤ 92 days with `to`). */
  from?: string;
  to?: string;
}

export interface JointUsageRow {
  accountId: string;
  accountName: string | null;
  wabaId: string;
  day: string;
  category: string;
  metaVolume: number;
  metaCostMicros: number;
  capturedMicros: number;
  recoveredMicros: number;
}

export interface JointUsageReport {
  rows: JointUsageRow[];
  totals: { metaCostMicros: number; capturedMicros: number; recoveredMicros: number };
}

/** Superadmin WhatsApp tools (`/api/v1/admin/whatsapp/*`, account billing / manual connect). */
export const adminWhatsappApi = {
  metaCallErrors: (params: { accountId?: string; channelId?: string; limit?: number } = {}) =>
    unwrap(
      apiClient.get<SuccessEnvelope<AdminMetaCallError[]>>('/admin/whatsapp/meta-call-errors', {
        params,
      }),
    ),
  status: () =>
    unwrap(apiClient.get<SuccessEnvelope<WhatsAppAdminStatus>>('/admin/whatsapp/status')),
  events: (status?: MetaWebhookEventRow['status']) =>
    unwrap(
      apiClient.get<SuccessEnvelope<MetaWebhookEventRow[]>>('/admin/whatsapp/events', {
        params: status ? { status } : {},
      }),
    ),
  replay: (eventId: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<{ id: string; status: 'received' }>>(
        `/admin/whatsapp/events/${eventId}/replay`,
      ),
    ),
  disconnect: (channelId: string, reason: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WhatsAppChannel>>(
        `/admin/whatsapp/channels/${channelId}/disconnect`,
        { reason },
      ),
    ),
  /** Superadmin: the name in this app of any account's number. */
  renameChannel: (channelId: string, label: string) =>
    unwrap(
      apiClient.patch<SuccessEnvelope<WhatsAppChannel>>(`/admin/whatsapp/channels/${channelId}`, {
        label,
      }),
    ),
  /** Superadmin: delete any number (an active one is disconnected first); history stays. */
  deleteChannel: (channelId: string) =>
    unwrap(
      apiClient.delete<SuccessEnvelope<{ id: string; deleted: true; disconnected: boolean }>>(
        `/admin/whatsapp/channels/${channelId}`,
      ),
    ),
  profile: (channelId: string) =>
    unwrap(
      apiClient.get<SuccessEnvelope<WhatsAppBusinessProfile>>(
        `/admin/whatsapp/channels/${channelId}/profile`,
      ),
    ),
  updateProfile: (channelId: string, patch: BusinessProfilePatch) =>
    unwrap(
      apiClient.patch<SuccessEnvelope<WhatsAppBusinessProfile>>(
        `/admin/whatsapp/channels/${channelId}/profile`,
        patch,
      ),
    ),
  setBilling: (accountId: string, metaPayer: WhatsAppMetaPayer) =>
    unwrap(
      apiClient.patch<SuccessEnvelope<{ metaPayer: WhatsAppMetaPayer }>>(
        `/admin/accounts/${accountId}/whatsapp-billing`,
        { metaPayer },
      ),
    ),
  setSolutionId: (solutionId: string | null) =>
    unwrap(
      apiClient.patch<SuccessEnvelope<{ solutionIdConfigured: boolean }>>(
        '/admin/whatsapp/solution-id',
        { solutionId },
      ),
    ),
  manualConnect: (accountId: string, body: ManualConnectInput) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WhatsAppConnectResult>>(
        `/admin/accounts/${accountId}/whatsapp/manual-connect`,
        body,
      ),
    ),
  // PN: managed numbers over the Pinnacle partner API
  addManagedNumber: (accountId: string, body: ManagedNumberInput) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WhatsAppConnectResult>>(
        `/admin/accounts/${accountId}/whatsapp/managed-numbers`,
        body,
      ),
    ),
  replaceManagedKey: (channelId: string, apiKey: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WhatsAppChannel>>(
        `/admin/whatsapp/channels/${channelId}/managed/api-key`,
        { apiKey },
      ),
    ),
  /** SAC-T4: Webhook check / Fix of any account's Meta number. */
  fixChannelWebhook: (channelId: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WebhookFixResult>>(
        `/admin/whatsapp/channels/${channelId}/webhook/fix`,
      ),
    ),
  resetManagedWebhook: (channelId: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WhatsAppChannel>>(
        `/admin/whatsapp/channels/${channelId}/managed/webhook`,
      ),
    ),
  setManagedCreditLine: (channelId: string, status: ManagedCreditLine) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WhatsAppChannel>>(
        `/admin/whatsapp/channels/${channelId}/managed/credit-line`,
        { status },
      ),
    ),
  confirmCreditLine: (channelId: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<WhatsAppChannel>>(
        `/admin/whatsapp/channels/${channelId}/credit-line/confirm`,
        { confirmed: true },
      ),
    ),
  // JS: Pinnacle Joint Solution credit line
  getJointSolution: () =>
    unwrap(apiClient.get<SuccessEnvelope<JointSolutionSettings>>('/admin/whatsapp/joint-solution')),
  updateJointSolution: (body: JointSolutionUpdate) =>
    unwrap(
      apiClient.put<SuccessEnvelope<JointSolutionSettings>>('/admin/whatsapp/joint-solution', body),
    ),
  shareJointCreditLine: (channelId: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<AdminJointChannelRow>>(
        `/admin/whatsapp/channels/${channelId}/joint-credit-line/share`,
      ),
    ),
  disableJointCreditLine: (channelId: string, reason: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<AdminJointChannelRow>>(
        `/admin/whatsapp/channels/${channelId}/joint-credit-line/disable`,
        { reason },
      ),
    ),
  enableJointCreditLine: (channelId: string) =>
    unwrap(
      apiClient.post<SuccessEnvelope<AdminJointChannelRow>>(
        `/admin/whatsapp/channels/${channelId}/joint-credit-line/enable`,
      ),
    ),
  jointUsage: (query: JointUsageQuery = {}) =>
    unwrap(
      apiClient.get<SuccessEnvelope<JointUsageReport>>('/admin/whatsapp/joint-usage', {
        params: query,
      }),
    ),
};
