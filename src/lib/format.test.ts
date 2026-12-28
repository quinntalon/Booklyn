import { describe, expect, it } from "vitest";
import {
  centsToInput,
  formatBytes,
  formatDurationMinutes,
  formatMoney,
  formatTime12,
  parseMoneyInput,
  timeToInput,
} from "./format";
import { formatLocalDateRange, formatLocalDateTime, localInputToUtc, utcToLocalInput } from "./tz";

describe("money", () => {
  it("formats cents with and without fractions", () => {
    expect(formatMoney(4500)).toBe("GH₵45");
    expect(formatMoney(4599)).toBe("GH₵45.99");
    expect(formatMoney(0)).toBe("GH₵0");
    expect(formatMoney(4500, "USD")).toBe("$45");
  });

  it("parses money input strictly", () => {
    expect(parseMoneyInput("45")).toBe(4500);
    expect(parseMoneyInput("45.9")).toBe(4590);
    expect(parseMoneyInput("45.99")).toBe(4599);
    expect(parseMoneyInput(" 0.5 ")).toBe(50);
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("-1")).toBeNull();
    expect(parseMoneyInput("1.999")).toBeNull();
    expect(parseMoneyInput("1,000")).toBeNull();
    expect(parseMoneyInput("1e3")).toBeNull();
    expect(parseMoneyInput("99999999999")).toBeNull();
  });

  it("round-trips through the edit input", () => {
    expect(centsToInput(4500)).toBe("45");
    expect(centsToInput(4599)).toBe("45.99");
    expect(parseMoneyInput(centsToInput(4599))).toBe(4599);
  });
});

describe("duration, time and bytes", () => {
  it("formats durations", () => {
    expect(formatDurationMinutes(45)).toBe("45 min");
    expect(formatDurationMinutes(60)).toBe("1 hr");
    expect(formatDurationMinutes(150)).toBe("2 hr 30 min");
  });

  it("formats 24h db times to 12h", () => {
    expect(formatTime12("09:00:00")).toBe("9:00 AM");
    expect(formatTime12("00:15")).toBe("12:15 AM");
    expect(formatTime12("12:00:00")).toBe("12:00 PM");
    expect(formatTime12("17:45:00")).toBe("5:45 PM");
    expect(timeToInput("09:00:00")).toBe("09:00");
  });

  it("formats byte sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});

describe("timezone helpers", () => {
  it("converts local input in the tenant timezone to UTC", () => {
    // January in New York is UTC-5
    const winter = localInputToUtc("2026-01-15T09:00", "America/New_York");
    expect(winter?.toISOString()).toBe("2026-01-15T14:00:00.000Z");
    // July in New York is UTC-4
    const summer = localInputToUtc("2026-07-15T09:00", "America/New_York");
    expect(summer?.toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });

  it("rejects malformed local inputs", () => {
    expect(localInputToUtc("2026-01-15", "UTC")).toBeNull();
    expect(localInputToUtc("not a date", "UTC")).toBeNull();
  });

  it("formats UTC back into the tenant timezone", () => {
    expect(utcToLocalInput("2026-01-15T14:00:00.000Z", "America/New_York")).toBe("2026-01-15T09:00");
    expect(formatLocalDateTime("2026-01-15T14:00:00.000Z", "America/New_York")).toBe(
      "Thu, Jan 15 · 9:00 AM",
    );
  });

  it("formats same-day and cross-day ranges", () => {
    expect(
      formatLocalDateRange(
        "2026-12-24T14:00:00.000Z",
        "2026-12-24T16:30:00.000Z",
        "America/New_York",
      ),
    ).toBe("Thu, Dec 24 · 9:00 AM – 11:30 AM");
    expect(
      formatLocalDateRange(
        "2026-12-24T23:00:00.000Z",
        "2026-12-26T04:00:00.000Z",
        "America/New_York",
      ),
    ).toBe("Thu, Dec 24, 6:00 PM – Fri, Dec 25, 11:00 PM");
  });
});
