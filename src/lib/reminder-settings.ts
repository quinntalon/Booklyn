import { withRole, withService } from "@/lib/db";
import {
  channelForConfig,
  envReminderConfig,
  reminderChannel,
  type ArkeselConfig,
  type ReminderChannel,
  type ReminderProviderConfig,
  type ReminderProviderName,
} from "@/lib/reminder-provider";

export interface TenantReminderSettings {
  provider: ReminderProviderName;
  arkeselApiKey: string | null;
  arkeselSenderId: string | null;
  arkeselSandbox: boolean;
}

interface SettingsRow {
  provider: ReminderProviderName;
  arkesel_api_key: string | null;
  arkesel_sender_id: string | null;
  arkesel_sandbox: boolean;
}

function toSettings(row: SettingsRow): TenantReminderSettings {
  return {
    provider: row.provider,
    arkeselApiKey: row.arkesel_api_key,
    arkeselSenderId: row.arkesel_sender_id,
    arkeselSandbox: row.arkesel_sandbox,
  };
}

/** Combines a tenant's stored settings with the platform env fallback. */
export function mergeReminderConfig(
  settings: TenantReminderSettings | null,
  env: ReminderProviderConfig = envReminderConfig(),
): ReminderProviderConfig {
  if (!settings) return env;
  if (settings.provider !== "arkesel") return { provider: settings.provider };

  const apiKey = settings.arkeselApiKey?.trim() || env.arkesel?.apiKey || "";
  const senderId = settings.arkeselSenderId?.trim() || env.arkesel?.senderId || "";
  const sandbox = settings.arkeselSandbox;
  const arkesel: ArkeselConfig | null =
    apiKey && senderId ? { apiKey, senderId, sandbox } : null;
  return { provider: "arkesel", arkesel };
}

/** Resolves the effective reminder provider for a tenant (service read). */
export async function getTenantReminderConfig(
  tenantId: string,
): Promise<ReminderProviderConfig> {
  const row = await withService(async (client) => {
    const result = await client.query<SettingsRow>(
      `select provider, arkesel_api_key, arkesel_sender_id, arkesel_sandbox
       from public.tenant_reminder_settings
       where tenant_id = $1`,
      [tenantId],
    );
    return result.rows[0] ?? null;
  });
  return mergeReminderConfig(row ? toSettings(row) : null);
}

/** Reads a tenant's stored settings as an authenticated member (RLS). */
export async function getReminderSettingsForAdmin(
  userId: string,
  tenantId: string,
): Promise<TenantReminderSettings | null> {
  const row = await withRole("authenticated", userId, async (client) => {
    const result = await client.query<SettingsRow>(
      `select provider, arkesel_api_key, arkesel_sender_id, arkesel_sandbox
       from public.tenant_reminder_settings
       where tenant_id = $1`,
      [tenantId],
    );
    return result.rows[0] ?? null;
  });
  return row ? toSettings(row) : null;
}

/** The delivery channel for the booking behind a manage token. */
export async function getReminderChannelByToken(
  token: string,
): Promise<ReminderChannel> {
  const tenantId = await withService(async (client) => {
    const result = await client.query<{ tenant_id: string }>(
      `select tenant_id from public.bookings where manage_token = $1`,
      [token],
    );
    return result.rows[0]?.tenant_id ?? null;
  });
  if (!tenantId) return reminderChannel();
  return channelForConfig(await getTenantReminderConfig(tenantId));
}

/** Shows only the tail of a stored API key in the admin UI. */
export function maskApiKey(key: string | null): string | null {
  if (!key) return null;
  const tail = key.slice(-4);
  return `••••••••${tail}`;
}