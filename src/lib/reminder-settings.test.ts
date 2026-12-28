import { describe, expect, it } from "vitest";
import {
  maskApiKey,
  mergeReminderConfig,
  type TenantReminderSettings,
} from "./reminder-settings";
import type { ReminderProviderConfig } from "./reminder-provider";

const env: ReminderProviderConfig = {
  provider: "meta",
  arkesel: { apiKey: "env-key", senderId: "EnvSender", sandbox: false },
};

function settings(
  overrides: Partial<TenantReminderSettings> = {},
): TenantReminderSettings {
  return {
    provider: "arkesel",
    arkeselApiKey: null,
    arkeselSenderId: null,
    arkeselSandbox: false,
    ...overrides,
  };
}

describe("mergeReminderConfig", () => {
  it("returns the env config when the tenant has no row", () => {
    expect(mergeReminderConfig(null, env)).toEqual(env);
  });

  it("lets a tenant switch providers without Arkesel credentials", () => {
    expect(mergeReminderConfig(settings({ provider: "twilio" }), env)).toEqual({
      provider: "twilio",
    });
    expect(mergeReminderConfig(settings({ provider: "meta" }), env)).toEqual({
      provider: "meta",
    });
  });

  it("uses tenant Arkesel credentials over the env fallback", () => {
    const merged = mergeReminderConfig(
      settings({
        arkeselApiKey: "tenant-key",
        arkeselSenderId: "Booklyn",
        arkeselSandbox: true,
      }),
      env,
    );
    expect(merged).toEqual({
      provider: "arkesel",
      arkesel: { apiKey: "tenant-key", senderId: "Booklyn", sandbox: true },
    });
  });

  it("falls back to env credentials when the tenant row is incomplete", () => {
    const merged = mergeReminderConfig(settings({ arkeselSenderId: "Booklyn" }), env);
    expect(merged.arkesel).toEqual({
      apiKey: "env-key",
      senderId: "Booklyn",
      sandbox: false,
    });
  });

  it("yields no credentials when neither source has them", () => {
    const merged = mergeReminderConfig(settings(), { provider: "meta", arkesel: null });
    expect(merged).toEqual({ provider: "arkesel", arkesel: null });
  });
});

describe("maskApiKey", () => {
  it("shows only the last four characters", () => {
    expect(maskApiKey("abcd1234efgh5678")).toBe("••••••••5678");
  });

  it("returns null without a key", () => {
    expect(maskApiKey(null)).toBeNull();
  });
});