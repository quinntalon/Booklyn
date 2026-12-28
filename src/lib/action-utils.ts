export type FormState = { error?: string; success?: string } | null;

export function str(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function int(formData: FormData, key: string, fallback = 0): number {
  const value = Number.parseInt(str(formData, key), 10);
  return Number.isFinite(value) ? value : fallback;
}

/** Maps database/RPC errors to short, user-safe messages. */
export function describeDbError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  const firstLine = raw.split("\n")[0]?.trim() ?? "";

  // RPCs raise exceptions shaped like "SLUG_TAKEN: that address is already taken"
  const coded = firstLine.match(/^[A-Z][A-Z_]+:\s*(.+)$/);
  if (coded) return coded[1];

  if (raw.includes("duplicate key value")) return "That already exists.";
  if (raw.includes("row-level security")) return "You don't have access to do that.";
  if (raw.includes("violates check constraint")) return "Some of those values are out of range.";
  if (raw.includes("invalid input syntax for type uuid")) return "That item no longer exists.";
  if (raw.includes("invalid input syntax for type time")) return "Enter a valid time.";
  if (raw.includes("invalid input syntax for type integer")) return "Enter a valid number.";
  if (raw.includes("violates foreign key")) return "That item is no longer available.";
  if (raw.includes("value too long")) return "That text is too long.";
  return "Something went wrong. Try again.";
}
