const E164_RE = /^\+[1-9]\d{7,14}$/;

/** Normalizes user input to E.164 (e.g. "+233 24 123 4567" → "+233241234567"). */
export function normalizePhoneNumber(raw: string): string | null {
  let value = raw.trim().replace(/[\s().-]/g, "");
  if (value.startsWith("00")) value = `+${value.slice(2)}`;
  return E164_RE.test(value) ? value : null;
}