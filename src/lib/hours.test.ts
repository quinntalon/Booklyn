import { describe, expect, it } from "vitest";
import {
  buildWeeklyHoursRows,
  describeClosedDays,
  firstOpenDate,
  formatCompactTime,
  formatHoursRange,
  isOpenOnDate,
  openStatusFromLocal,
  parseTimeToMinutes,
  weeklyHoursFromEntries,
} from "./hours";

// Sunday 0 … Saturday 6; Mon closed, Tue–Fri 9–19, Sat 9–18, Sun 10–16.
const ENTRIES = [
  { dayOfWeek: 2, startTime: "09:00:00", endTime: "19:00:00" },
  { dayOfWeek: 3, startTime: "09:00", endTime: "19:00" },
  { dayOfWeek: 4, startTime: "09:00", endTime: "19:00" },
  { dayOfWeek: 5, startTime: "09:00", endTime: "19:00" },
  { dayOfWeek: 6, startTime: "09:00", endTime: "18:00" },
  { dayOfWeek: 0, startTime: "10:00", endTime: "16:00" },
];

describe("weekly hours", () => {
  const hours = weeklyHoursFromEntries(ENTRIES);

  it("parses db time strings", () => {
    expect(parseTimeToMinutes("09:00:00")).toBe(540);
    expect(parseTimeToMinutes("19:30")).toBe(1170);
  });

  it("takes the widest envelope across overlapping shifts", () => {
    const merged = weeklyHoursFromEntries([
      { dayOfWeek: 1, startTime: "10:00", endTime: "14:00" },
      { dayOfWeek: 1, startTime: "12:00", endTime: "18:00" },
      { dayOfWeek: 2, startTime: "14:00", endTime: "10:00" },
    ]);
    expect(merged[1]).toEqual({ open: 600, close: 1080 });
    expect(merged[2]).toBeNull();
    expect(merged[0]).toBeNull();
  });

  it("formats compact times and ranges", () => {
    expect(formatCompactTime(9 * 60)).toBe("9 AM");
    expect(formatCompactTime(19 * 60)).toBe("7 PM");
    expect(formatCompactTime(9 * 60 + 30)).toBe("9:30 AM");
    expect(formatCompactTime(12 * 60)).toBe("12 PM");
    expect(formatCompactTime(0)).toBe("12 AM");
    expect(formatHoursRange(null)).toBe("Closed");
    expect(formatHoursRange({ open: 540, close: 1140 })).toBe("9 AM – 7 PM");
  });

  it("groups identical consecutive days Monday first", () => {
    expect(buildWeeklyHoursRows(hours)).toEqual([
      { label: "Monday", hours: "Closed", closed: true },
      { label: "Tue – Fri", hours: "9 AM – 7 PM", closed: false },
      { label: "Saturday", hours: "9 AM – 6 PM", closed: false },
      { label: "Sunday", hours: "10 AM – 4 PM", closed: false },
    ]);
  });

  it("describes closed days", () => {
    expect(describeClosedDays(hours)).toBe("Closed Mondays");
    expect(
      describeClosedDays(weeklyHoursFromEntries([{ dayOfWeek: 1, startTime: "09:00", endTime: "17:00" }])),
    ).toBe("Closed Tue, Wed, Thu, Fri, Sat, Sun");
    expect(describeClosedDays([])).toBe("Closed every day");
    expect(describeClosedDays(weeklyHoursFromEntries(ENTRIES))).not.toBeNull();
  });

  it("picks days against the tenant calendar", () => {
    // 2026-12-14 is a Monday, 2026-12-15 a Tuesday.
    expect(isOpenOnDate(hours, "2026-12-14")).toBe(false);
    expect(isOpenOnDate(hours, "2026-12-15")).toBe(true);
    expect(firstOpenDate(hours, "2026-12-14")).toBe("2026-12-15");
    expect(firstOpenDate(hours, "2026-12-16")).toBe("2026-12-16");
  });

  it("derives the open status for a local moment", () => {
    // Wednesday 08:00 — before opening
    expect(openStatusFromLocal(hours, 3, 8 * 60)).toEqual({
      open: false,
      label: "Opens today at 9 AM",
    });
    // Wednesday 14:00 — open
    expect(openStatusFromLocal(hours, 3, 14 * 60)).toEqual({
      open: true,
      label: "Open today · until 7 PM",
    });
    // Wednesday 21:00 — closed, reopens Thursday (tomorrow)
    expect(openStatusFromLocal(hours, 3, 21 * 60)).toEqual({
      open: false,
      label: "Closed now · opens tomorrow",
    });
    // Monday — closed, reopens tomorrow
    expect(openStatusFromLocal(hours, 1, 11 * 60)).toEqual({
      open: false,
      label: "Closed today · opens tomorrow",
    });
    // Sunday 17:00 — closed, next open is Tuesday
    expect(openStatusFromLocal(hours, 0, 17 * 60)).toEqual({
      open: false,
      label: "Closed now · opens Tuesday",
    });
    expect(openStatusFromLocal([], 3, 12 * 60)).toEqual({
      open: false,
      label: "Closed today",
    });
  });
});
