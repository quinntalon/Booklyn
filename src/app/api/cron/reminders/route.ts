import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dispatchDueReminders } from "@/lib/reminder-worker";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };

function authorize(request: Request):
  | { ok: true }
  | { ok: false; status: number; error: string } {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV !== "production") return { ok: true };
    return { ok: false, status: 503, error: "CRON_SECRET is not configured" };
  }
  const provided = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  const matches =
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer);
  if (!matches) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}

async function handle(request: Request) {
  const auth = authorize(request);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error },
      { status: auth.status, headers: NO_STORE },
    );
  }

  let limit = 25;
  const url = new URL(request.url);
  const requested = Number(url.searchParams.get("limit"));
  if (Number.isFinite(requested) && requested > 0) {
    limit = Math.min(100, Math.floor(requested));
  }

  try {
    const summary = await dispatchDueReminders(limit);
    return NextResponse.json(summary, { status: 200, headers: NO_STORE });
  } catch (error) {
    console.error(
      "[cron_reminders] INTERNAL",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json(
      { error: "INTERNAL" },
      { status: 500, headers: NO_STORE },
    );
  }
}

export { handle as GET, handle as POST };
