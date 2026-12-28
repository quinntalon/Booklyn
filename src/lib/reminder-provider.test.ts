import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizePhoneNumber } from "./phone";
import {
  buildSmsText,
  buildTemplateParameters,
  channelForConfig,
  envReminderConfig,
  formatAppointmentLabel,
  reminderChannel,
  sendReminder,
  type ReminderMessage,
} from "./reminder-provider";

const ENV_KEYS = [
  "REMINDER_PROVIDER",
  "REMINDER_SIMULATE",
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_API_VERSION",
  "WHATSAPP_TEMPLATE_NAME",
  "WHATSAPP_TEMPLATE_LANGUAGE",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_WHATSAPP_FROM",
  "TWILIO_CONTENT_SID",
  "ARKESEL_API_KEY",
  "ARKESEL_SENDER_ID",
  "ARKESEL_SANDBOX",
] as const;

const savedEnv = new Map<string, string | undefined>();

function setEnv(values: Partial<Record<(typeof ENV_KEYS)[number], string>>) {
  for (const key of ENV_KEYS) {
    if (!savedEnv.has(key)) savedEnv.set(key, process.env[key]);
  }
  for (const key of ENV_KEYS) {
    const value = values[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

afterEach(() => {
  for (const [key, value] of savedEnv) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnv.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const message: ReminderMessage = {
  to: "+233241234567",
  customerName: "Ama Mensah",
  serviceName: "Signature Cut",
  tenantName: "Aster Studio",
  appointmentLabel: "Thu, Dec 24 at 3:30 PM",
  hoursBefore: 24,
};

describe("normalizePhoneNumber", () => {
  it("accepts spaced country-code numbers", () => {
    expect(normalizePhoneNumber("+233 24 123 4567")).toBe("+233241234567");
    expect(normalizePhoneNumber(" +233 (24) 123-4567 ")).toBe(
      "+233241234567",
    );
  });

  it("converts 00 prefixes to +", () => {
    expect(normalizePhoneNumber("00233241234567")).toBe("+233241234567");
  });

  it("rejects local numbers without a country code", () => {
    expect(normalizePhoneNumber("0241234567")).toBeNull();
    expect(normalizePhoneNumber("+0123456789")).toBeNull();
    expect(normalizePhoneNumber("+233")).toBeNull();
  });

  it("enforces E.164 length bounds", () => {
    expect(normalizePhoneNumber("+233241234567890")).toBe(
      "+233241234567890",
    );
    expect(normalizePhoneNumber("+2332412345678901")).toBeNull();
  });
});

describe("reminder message templates", () => {
  it("formats appointment times in the venue timezone", () => {
    expect(
      formatAppointmentLabel("2026-12-24T15:30:00Z", "Africa/Accra"),
    ).toBe("Thu, Dec 24 at 3:30 PM");
    expect(
      formatAppointmentLabel("2026-12-24T15:30:00Z", "America/New_York"),
    ).toBe("Thu, Dec 24 at 10:30 AM");
  });

  it("builds positional body parameters", () => {
    expect(buildTemplateParameters(message)).toEqual([
      "Ama",
      "Signature Cut",
      "Aster Studio",
      "Thu, Dec 24 at 3:30 PM",
      "24 hours",
    ]);
  });

  it("falls back to a friendly name when the customer name is empty", () => {
    const params = buildTemplateParameters({
      ...message,
      customerName: "   ",
      serviceName: "Fade",
      hoursBefore: 2,
    });
    expect(params[0]).toBe("there");
    expect(params[4]).toBe("2 hours");
  });

  it("keeps the SMS reminder within one 160-character segment", () => {
    const text = buildSmsText(message);
    expect(text).toBe(
      "Hi Ama, reminder: Signature Cut at Aster Studio on Thu, Dec 24 at 3:30 PM (in 24 hours). Reply to reschedule.",
    );
    expect(text.length).toBeLessThanOrEqual(160);
  });
});

describe("reminderChannel", () => {
  it("defaults to whatsapp and maps arkesel to sms", () => {
    setEnv({});
    expect(reminderChannel()).toBe("whatsapp");
    setEnv({ REMINDER_PROVIDER: "twilio" });
    expect(reminderChannel()).toBe("whatsapp");
    setEnv({ REMINDER_PROVIDER: "arkesel" });
    expect(reminderChannel()).toBe("sms");
  });
});

describe("sendReminder simulation", () => {
  it("simulates sends when credentials are absent outside production", async () => {
    setEnv({});
    const result = await sendReminder(message);
    expect(result.ok).toBe(true);
    expect(result.simulated).toBe(true);
    expect(result.providerId).toMatch(/^simulated_/);
  });

  it("fails as retryable when credentials are absent and simulation is off", async () => {
    setEnv({ REMINDER_SIMULATE: "false" });
    const result = await sendReminder(message);
    expect(result.ok).toBe(false);
    expect(result.retryable).toBe(true);
    expect(result.error).toContain("not configured");
  });
});

describe("sendReminder Cloud API", () => {
  it("posts the approved template with positional parameters", async () => {
    setEnv({
      WHATSAPP_ACCESS_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "123456",
      WHATSAPP_API_VERSION: "v23.0",
      WHATSAPP_TEMPLATE_NAME: "appointment_reminder",
      WHATSAPP_TEMPLATE_LANGUAGE: "en",
    });
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ messages: [{ id: "wamid.123" }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendReminder(message);
    expect(result).toEqual({ ok: true, providerId: "wamid.123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://graph.facebook.com/v23.0/123456/messages");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-token",
    );
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "233241234567",
      type: "template",
      template: {
        name: "appointment_reminder",
        language: { code: "en" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Ama" },
              { type: "text", text: "Signature Cut" },
              { type: "text", text: "Aster Studio" },
              { type: "text", text: "Thu, Dec 24 at 3:30 PM" },
              { type: "text", text: "24 hours" },
            ],
          },
        ],
      },
    });
  });

  it("marks 429 and 5xx responses as retryable", async () => {
    setEnv({
      WHATSAPP_ACCESS_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "123456",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({ error: { message: "Service unavailable" } }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const result = await sendReminder(message);
    expect(result).toEqual({
      ok: false,
      retryable: true,
      error: "Service unavailable",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 429 })),
    );
    const throttled = await sendReminder(message);
    expect(throttled.ok).toBe(false);
    expect(throttled.retryable).toBe(true);
  });

  it("does not retry rejected template or recipient errors", async () => {
    setEnv({
      WHATSAPP_ACCESS_TOKEN: "test-token",
      WHATSAPP_PHONE_NUMBER_ID: "123456",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({ error: { message: "Template not found" } }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const result = await sendReminder(message);
    expect(result).toEqual({
      ok: false,
      retryable: false,
      error: "Template not found",
    });
  });
});

describe("sendReminder Twilio", () => {
  const twilioEnv = {
    REMINDER_PROVIDER: "twilio",
    TWILIO_ACCOUNT_SID: "AC123",
    TWILIO_AUTH_TOKEN: "secret",
    TWILIO_WHATSAPP_FROM: "+14155238886",
  };

  it("sends free-form reminder text from the sandbox number", async () => {
    setEnv(twilioEnv);
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ sid: "SM123", status: "queued" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendReminder(message);
    expect(result).toEqual({ ok: true, providerId: "SM123" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json",
    );
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from("AC123:secret").toString("base64")}`,
    );
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    const form = new URLSearchParams(String(init.body));
    expect(form.get("From")).toBe("whatsapp:+14155238886");
    expect(form.get("To")).toBe("whatsapp:+233241234567");
    expect(form.get("Body")).toBe(
      "Hello Ama, this is a friendly reminder for your Signature Cut at Aster Studio on Thu, Dec 24 at 3:30 PM. Your appointment starts in about 24 hours. Reply to us if you need to reschedule.",
    );
    expect(form.get("ContentSid")).toBeNull();
  });

  it("sends an approved Content template with numbered variables", async () => {
    setEnv({
      ...twilioEnv,
      TWILIO_WHATSAPP_FROM: "whatsapp:+14155238886",
      TWILIO_CONTENT_SID: "HX123",
    });
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ sid: "SM456", status: "queued" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendReminder(message);
    expect(result).toEqual({ ok: true, providerId: "SM456" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const form = new URLSearchParams(String(init.body));
    expect(form.get("From")).toBe("whatsapp:+14155238886");
    expect(form.get("ContentSid")).toBe("HX123");
    expect(JSON.parse(form.get("ContentVariables") ?? "{}")).toEqual({
      "1": "Ama",
      "2": "Signature Cut",
      "3": "Aster Studio",
      "4": "Thu, Dec 24 at 3:30 PM",
      "5": "24 hours",
    });
    expect(form.get("Body")).toBeNull();
  });

  it("maps Twilio errors to retryable and permanent failures", async () => {
    setEnv(twilioEnv);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            code: 21211,
            message: "Invalid 'To' Phone Number",
          }),
          { status: 400, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const rejected = await sendReminder(message);
    expect(rejected).toEqual({
      ok: false,
      retryable: false,
      error: "Invalid 'To' Phone Number",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 503 })),
    );
    const unavailable = await sendReminder(message);
    expect(unavailable.ok).toBe(false);
    expect(unavailable.retryable).toBe(true);
    expect(unavailable.error).toContain("503");
  });

  it("fails as retryable without credentials when simulation is off", async () => {
    setEnv({ REMINDER_PROVIDER: "twilio", REMINDER_SIMULATE: "false" });
    const result = await sendReminder(message);
    expect(result.ok).toBe(false);
    expect(result.retryable).toBe(true);
    expect(result.error).toContain("Twilio WhatsApp provider is not configured");
  });

  it("requires a Content SID in production", async () => {
    setEnv(twilioEnv);
    vi.stubEnv("NODE_ENV", "production");
    const result = await sendReminder(message);
    expect(result.ok).toBe(false);
    expect(result.retryable).toBe(true);
    expect(result.error).toContain("Content SID");
  });
});

describe("sendReminder Arkesel", () => {
  const arkeselEnv = {
    REMINDER_PROVIDER: "arkesel",
    ARKESEL_API_KEY: "test-api-key",
    ARKESEL_SENDER_ID: "AsterStudio",
  };

  it("posts a single-segment SMS with the api-key header and bare recipients", async () => {
    setEnv(arkeselEnv);
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          status: "success",
          data: [{ recipient: "233241234567", id: "sms-uuid-1" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendReminder(message);
    expect(result).toEqual({ ok: true, providerId: "sms-uuid-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://sms.arkesel.com/api/v2/sms/send");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["api-key"]).toBe(
      "test-api-key",
    );
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe(
      "application/json",
    );
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({
      sender: "AsterStudio",
      message: buildSmsText(message),
      recipients: ["233241234567"],
    });
    expect(body.message.length).toBeLessThanOrEqual(160);
  });

  it("adds the sandbox flag when ARKESEL_SANDBOX is true", async () => {
    setEnv({ ...arkeselEnv, ARKESEL_SANDBOX: "true" });
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ status: "success", data: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendReminder(message);
    expect(result.ok).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body)).sandbox).toBe(true);
  });

  it("does not retry balance or validation errors", async () => {
    setEnv(arkeselEnv);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({ status: "error", message: "Insufficient balance" }),
          { status: 402, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const result = await sendReminder(message);
    expect(result).toEqual({
      ok: false,
      retryable: false,
      error: "Insufficient balance",
    });
  });

  it("retries gateway errors", async () => {
    setEnv(arkeselEnv);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 500 })),
    );
    const result = await sendReminder(message);
    expect(result.ok).toBe(false);
    expect(result.retryable).toBe(true);
    expect(result.error).toContain("500");
  });

  it("treats a 200 error status as a permanent failure", async () => {
    setEnv(arkeselEnv);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({ status: "error", message: "Invalid sender ID" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );
    const result = await sendReminder(message);
    expect(result).toEqual({
      ok: false,
      retryable: false,
      error: "Invalid sender ID",
    });
  });

  it("rejects sender IDs longer than 11 characters", async () => {
    setEnv({ ...arkeselEnv, ARKESEL_SENDER_ID: "AsterStudioBooking" });
    const result = await sendReminder(message);
    expect(result.ok).toBe(false);
    expect(result.retryable).toBe(false);
    expect(result.error).toContain("11 characters");
  });

  it("fails as retryable without credentials when simulation is off", async () => {
    setEnv({ REMINDER_PROVIDER: "arkesel", REMINDER_SIMULATE: "false" });
    const result = await sendReminder(message);
    expect(result.ok).toBe(false);
    expect(result.retryable).toBe(true);
    expect(result.error).toContain("Arkesel SMS provider is not configured");
  });
});

describe("sendReminder with an explicit tenant config", () => {
  it("routes to Arkesel even when the platform env defaults to Meta", async () => {
    setEnv({ REMINDER_PROVIDER: "meta", REMINDER_SIMULATE: "false" });
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({ status: "success", data: [{ id: "sms-tenant-1" }] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendReminder(message, {
      provider: "arkesel",
      arkesel: { apiKey: "tenant-key", senderId: "Booklyn", sandbox: true },
    });
    expect(result).toEqual({ ok: true, providerId: "sms-tenant-1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://sms.arkesel.com/api/v2/sms/send");
    expect((init.headers as Record<string, string>)["api-key"]).toBe("tenant-key");
    const body = JSON.parse(String(init.body));
    expect(body.sender).toBe("Booklyn");
    expect(body.sandbox).toBe(true);
    expect(body.recipients).toEqual(["233241234567"]);
  });

  it("falls back to env Arkesel credentials when the config has none", async () => {
    setEnv({
      REMINDER_PROVIDER: "meta",
      ARKESEL_API_KEY: "env-key",
      ARKESEL_SENDER_ID: "EnvSender",
    });
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ status: "success", data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendReminder(message, { provider: "arkesel" });
    expect(result.ok).toBe(true);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["api-key"]).toBe("env-key");
    expect(JSON.parse(String(init.body)).sender).toBe("EnvSender");
  });

  it("simulates an SMS when neither tenant nor env credentials exist", async () => {
    setEnv({ REMINDER_PROVIDER: "meta" });
    const result = await sendReminder(message, { provider: "arkesel", arkesel: null });
    expect(result.ok).toBe(true);
    expect(result.simulated).toBe(true);
  });

  it("maps providers to channels and reads the env config", () => {
    setEnv({ REMINDER_PROVIDER: "arkesel", ARKESEL_API_KEY: "k", ARKESEL_SENDER_ID: "s" });
    const config = envReminderConfig();
    expect(config.provider).toBe("arkesel");
    expect(config.arkesel).toEqual({ apiKey: "k", senderId: "s", sandbox: false });
    expect(channelForConfig(config)).toBe("sms");
    expect(channelForConfig({ provider: "meta" })).toBe("whatsapp");
    expect(channelForConfig({ provider: "twilio" })).toBe("whatsapp");
  });
});