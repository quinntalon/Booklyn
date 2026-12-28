export interface ReminderEntry {
  hoursBefore: number;
  scheduledFor: string;
  status: string;
  sentAt: string | null;
}

export interface ReminderState {
  granted: boolean;
  whatsappNumber: string | null;
  grantedAt: string | null;
  reminders: ReminderEntry[];
}

export function parseReminderState(data: unknown): ReminderState | null {
  if (!data || typeof data !== "object") return null;
  const raw = data as Record<string, unknown>;
  const reminders: ReminderEntry[] = [];
  if (Array.isArray(raw.reminders)) {
    for (const item of raw.reminders) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      if (
        typeof entry.hoursBefore !== "number" ||
        typeof entry.scheduledFor !== "string" ||
        typeof entry.status !== "string"
      ) {
        continue;
      }
      reminders.push({
        hoursBefore: entry.hoursBefore,
        scheduledFor: entry.scheduledFor,
        status: entry.status,
        sentAt: typeof entry.sentAt === "string" ? entry.sentAt : null,
      });
    }
  }
  return {
    granted: raw.granted === true,
    whatsappNumber:
      typeof raw.whatsappNumber === "string" ? raw.whatsappNumber : null,
    grantedAt: typeof raw.grantedAt === "string" ? raw.grantedAt : null,
    reminders,
  };
}
