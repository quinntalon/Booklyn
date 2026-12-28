import { randomUUID } from "node:crypto";
import { formatInTimeZone } from "date-fns-tz";

export interface ReminderMessage {
  to: string;
  customerName: string;
  serviceName: string;
  tenantName: string;
  appointmentLabel: string;
  hoursBefore: number;
}

export interface ReminderSendResult {
  ok: boolean;
  providerId?: string;
  simulated?: boolean;
  retryable?: boolean;
  error?: string;
}

export type ReminderChannel = "whatsapp" | "sms";

export type ReminderProviderName = "meta" | "twilio" | "arkesel";

export interface ArkeselConfig {
  apiKey: string;
  senderId: string;
  sandbox: boolean;
}

export interface ReminderProviderConfig {
  provider: ReminderProviderName;
  /** Arkesel credentials; when absent the env values are used. */
  arkesel?: ArkeselConfig | null;
}

const DEFAULT_API_VERSION = "v23.0";
const DEFAULT_TEMPLATE_NAME = "appointment_reminder";
const DEFAULT_TEMPLATE_LANGUAGE = "en";
const TWILIO_API_BASE = "https://api.twilio.com/2010-04-01";
const ARKESEL_API_BASE = "https://sms.arkesel.com";
const ARKESEL_MAX_SENDER_LENGTH = 11;

export function formatAppointmentLabel(startAt: Date | string, timeZone: string): string {
  const date = startAt instanceof Date ? startAt : new Date(startAt);
  try {
    return formatInTimeZone(date, timeZone, "EEE, MMM d 'at' h:mm a");
  } catch {
    return formatInTimeZone(date, "UTC", "EEE, MMM d 'at' h:mm a");
  }
}

function firstName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "there";
  return trimmed.split(/\s+/)[0];
}

function reminderLead(hoursBefore: number): string {
  return hoursBefore === 24
    ? "24 hours"
    : hoursBefore === 2
      ? "2 hours"
      : `${hoursBefore} hours`;
}

/** Positional body parameters for the approved `appointment_reminder` template. */
export function buildTemplateParameters(message: ReminderMessage): string[] {
  return [
    firstName(message.customerName),
    message.serviceName,
    message.tenantName,
    message.appointmentLabel,
    reminderLead(message.hoursBefore),
  ];
}

/** Plain-text reminder used by the Twilio sandbox (inside the 24h window). */
export function buildReminderText(message: ReminderMessage): string {
  const [name, service, tenant, label, lead] = buildTemplateParameters(message);
  return `Hello ${name}, this is a friendly reminder for your ${service} at ${tenant} on ${label}. Your appointment starts in about ${lead}. Reply to us if you need to reschedule.`;
}

/** Short SMS reminder sized for a single 160-character segment. */
export function buildSmsText(message: ReminderMessage): string {
  const [name, service, tenant, label, lead] = buildTemplateParameters(message);
  return `Hi ${name}, reminder: ${service} at ${tenant} on ${label} (in ${lead}). Reply to reschedule.`;
}

function providerName(): ReminderProviderName {
  const value = process.env.REMINDER_PROVIDER?.trim().toLowerCase();
  return value === "twilio" || value === "arkesel" ? value : "meta";
}

function envArkeselConfig(): ArkeselConfig | null {
  const apiKey = process.env.ARKESEL_API_KEY?.trim();
  const senderId = process.env.ARKESEL_SENDER_ID?.trim();
  if (!apiKey || !senderId) return null;
  return {
    apiKey,
    senderId,
    sandbox: process.env.ARKESEL_SANDBOX?.trim() === "true",
  };
}

/** The platform-wide provider configuration from environment variables. */
export function envReminderConfig(): ReminderProviderConfig {
  return { provider: providerName(), arkesel: envArkeselConfig() };
}

/** The delivery channel implied by a provider configuration. */
export function channelForConfig(config: ReminderProviderConfig): ReminderChannel {
  return config.provider === "arkesel" ? "sms" : "whatsapp";
}

/** The delivery channel implied by the configured provider. */
export function reminderChannel(): ReminderChannel {
  return channelForConfig(envReminderConfig());
}

function isSimulationEnabled(): boolean {
  if (process.env.REMINDER_SIMULATE === "true") return true;
  if (process.env.REMINDER_SIMULATE === "false") return false;
  return process.env.NODE_ENV !== "production";
}

/** Whether sends without credentials are simulated in this environment. */
export function remindersSimulated(): boolean {
  return isSimulationEnabled();
}

function truncate(value: string, max = 500): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function simulateSend(
  message: ReminderMessage,
  channel: ReminderChannel,
): ReminderSendResult {
  const providerId = `simulated_${randomUUID()}`;
  console.info(
    `[reminder] simulated ${channel} ${message.hoursBefore}h reminder (${providerId})`,
  );
  return { ok: true, providerId, simulated: true };
}

function errorMessageFromPayload(
  payload: unknown,
  fallback: string,
  field: "error" | "plain",
): string {
  if (!payload || typeof payload !== "object") return fallback;
  if (field === "error") {
    const error = (payload as { error?: unknown }).error;
    if (
      error &&
      typeof error === "object" &&
      typeof (error as { message?: unknown }).message === "string"
    ) {
      return truncate((error as { message: string }).message);
    }
    return fallback;
  }
  const message = (payload as { message?: unknown }).message;
  const code = (payload as { code?: unknown }).code;
  if (typeof message === "string" && message.trim()) return truncate(message);
  if (typeof code === "number") return fallback.replace("$code", String(code));
  return fallback;
}

async function sendViaMeta(
  message: ReminderMessage,
): Promise<ReminderSendResult> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();

  if (!accessToken || !phoneNumberId) {
    if (isSimulationEnabled()) return simulateSend(message, "whatsapp");
    return {
      ok: false,
      retryable: true,
      error: "WhatsApp provider is not configured",
    };
  }

  const apiVersion =
    process.env.WHATSAPP_API_VERSION?.trim() || DEFAULT_API_VERSION;
  const templateName =
    process.env.WHATSAPP_TEMPLATE_NAME?.trim() || DEFAULT_TEMPLATE_NAME;
  const templateLanguage =
    process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() ||
    DEFAULT_TEMPLATE_LANGUAGE;

  const recipient = message.to.replace(/^\+/, "");
  const body = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipient,
    type: "template",
    template: {
      name: templateName,
      language: { code: templateLanguage },
      components: [
        {
          type: "body",
          parameters: buildTemplateParameters(message).map((text) => ({
            type: "text",
            text,
          })),
        },
      ],
    },
  };

  const url = `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/messages`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return {
      ok: false,
      retryable: true,
      error: truncate(
        error instanceof Error ? error.message : "WhatsApp request failed",
      ),
    };
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    return {
      ok: false,
      retryable: response.status === 429 || response.status >= 500,
      error: errorMessageFromPayload(
        payload,
        `WhatsApp API responded with ${response.status}`,
        "error",
      ),
    };
  }

  const providerId =
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as { messages?: unknown }).messages) &&
    (payload as { messages: Array<{ id?: unknown }> }).messages[0]?.id
      ? String(
          (payload as { messages: Array<{ id: unknown }> }).messages[0].id,
        )
      : undefined;

  return { ok: true, providerId };
}

interface TwilioConfig {
  accountSid: string;
  authToken: string;
  from: string;
  contentSid: string | null;
}

function getTwilioConfig(): TwilioConfig | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const rawFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (!accountSid || !authToken || !rawFrom) return null;
  return {
    accountSid,
    authToken,
    from: rawFrom.startsWith("whatsapp:") ? rawFrom : `whatsapp:${rawFrom}`,
    contentSid: process.env.TWILIO_CONTENT_SID?.trim() || null,
  };
}

async function sendViaTwilio(
  message: ReminderMessage,
): Promise<ReminderSendResult> {
  const config = getTwilioConfig();
  if (!config) {
    if (isSimulationEnabled()) return simulateSend(message, "whatsapp");
    return {
      ok: false,
      retryable: true,
      error: "Twilio WhatsApp provider is not configured",
    };
  }

  if (
    !config.contentSid &&
    process.env.NODE_ENV === "production"
  ) {
    return {
      ok: false,
      retryable: true,
      error: "Twilio template Content SID is not configured",
    };
  }

  const form = new URLSearchParams();
  form.set("From", config.from);
  form.set("To", `whatsapp:${message.to}`);

  if (config.contentSid) {
    const variables: Record<string, string> = {};
    buildTemplateParameters(message).forEach((value, index) => {
      variables[String(index + 1)] = value;
    });
    form.set("ContentSid", config.contentSid);
    form.set("ContentVariables", JSON.stringify(variables));
  } else {
    form.set("Body", buildReminderText(message));
  }

  const url = `${TWILIO_API_BASE}/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return {
      ok: false,
      retryable: true,
      error: truncate(
        error instanceof Error ? error.message : "Twilio request failed",
      ),
    };
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    return {
      ok: false,
      retryable: response.status === 429 || response.status >= 500,
      error: errorMessageFromPayload(
        payload,
        `Twilio API responded with ${response.status} ($code)`,
        "plain",
      ),
    };
  }

  const providerId =
    payload &&
    typeof payload === "object" &&
    typeof (payload as { sid?: unknown }).sid === "string"
      ? (payload as { sid: string }).sid
      : undefined;

  return { ok: true, providerId };
}

async function sendViaArkesel(
  message: ReminderMessage,
  config: ArkeselConfig | null,
): Promise<ReminderSendResult> {
  const credentials = config ?? envArkeselConfig();
  const apiKey = credentials?.apiKey;
  const sender = credentials?.senderId;

  if (!apiKey || !sender) {
    if (isSimulationEnabled()) return simulateSend(message, "sms");
    return {
      ok: false,
      retryable: true,
      error: "Arkesel SMS provider is not configured",
    };
  }

  if (sender.length > ARKESEL_MAX_SENDER_LENGTH) {
    return {
      ok: false,
      retryable: false,
      error: `Arkesel sender ID must be ${ARKESEL_MAX_SENDER_LENGTH} characters or fewer`,
    };
  }

  const body: Record<string, unknown> = {
    sender,
    message: buildSmsText(message),
    recipients: [message.to.replace(/^\+/, "")],
  };
  if (credentials?.sandbox) {
    body.sandbox = true;
  }

  let response: Response;
  try {
    response = await fetch(`${ARKESEL_API_BASE}/api/v2/sms/send`, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return {
      ok: false,
      retryable: true,
      error: truncate(
        error instanceof Error ? error.message : "Arkesel request failed",
      ),
    };
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    return {
      ok: false,
      retryable: response.status === 429 || response.status >= 500,
      error: errorMessageFromPayload(
        payload,
        `Arkesel API responded with ${response.status}`,
        "plain",
      ),
    };
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    (payload as { status?: unknown }).status !== "success"
  ) {
    return {
      ok: false,
      retryable: false,
      error: errorMessageFromPayload(
        payload,
        "Arkesel API rejected the message",
        "plain",
      ),
    };
  }

  const data = (payload as { data?: unknown }).data;
  const providerId =
    Array.isArray(data) &&
    data[0] &&
    typeof data[0] === "object" &&
    typeof (data[0] as { id?: unknown }).id === "string"
      ? (data[0] as { id: string }).id
      : undefined;

  return { ok: true, providerId };
}

/**
 * Sends an appointment reminder through the given provider configuration
 * (defaults to the platform env: `REMINDER_PROVIDER=meta`, or `twilio` /
 * `arkesel`). Without credentials, dev/preview environments simulate success
 * and record a provider id; production environments fail with a retryable
 * config error.
 */
export async function sendReminder(
  message: ReminderMessage,
  config: ReminderProviderConfig = envReminderConfig(),
): Promise<ReminderSendResult> {
  if (config.provider === "twilio") return sendViaTwilio(message);
  if (config.provider === "arkesel") return sendViaArkesel(message, config.arkesel ?? null);
  return sendViaMeta(message);
}