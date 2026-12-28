"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { withService } from "@/lib/db";
import { hashPassword, verifyPassword } from "./password";
import { clearSessionCookie, setSessionCookie } from "./session";

export type AuthState = { error?: string } | null;

const emailSchema = z.email();

function safeNext(formData: FormData, fallback: string): string {
  const next = formData.get("next");
  if (typeof next === "string" && next.startsWith("/app") && !next.startsWith("//")) return next;
  return fallback;
}

export async function signUpAction(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const fullName = String(formData.get("fullName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (fullName.length < 2) return { error: "Enter your full name." };
  if (fullName.length > 80) return { error: "That name is too long." };
  if (!emailSchema.safeParse(email).success) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Use a password with at least 8 characters." };

  const passwordHash = await hashPassword(password);
  let userId: string;

  try {
    userId = await withService(async (client) => {
      const existing = await client.query("select 1 from auth.users where email = $1", [email]);
      if (existing.rows.length > 0) throw new Error("EMAIL_TAKEN");
      const inserted = await client.query(
        `insert into auth.users (email, encrypted_password, raw_user_meta_data)
         values ($1, $2, $3) returning id`,
        [email, passwordHash, JSON.stringify({ full_name: fullName })],
      );
      return inserted.rows[0].id as string;
    });
  } catch (error) {
    if (error instanceof Error && error.message === "EMAIL_TAKEN") {
      return { error: "An account with that email already exists. Sign in instead." };
    }
    return { error: "Could not create your account. Try again." };
  }

  await setSessionCookie(userId);
  redirect(safeNext(formData, "/app/new"));
}

export async function signInAction(_previous: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password." };

  const { rows } = await withService((client) =>
    client.query("select id, encrypted_password from auth.users where email = $1", [email]),
  );
  if (rows.length === 0) return { error: "Email or password is incorrect." };

  const valid = await verifyPassword(password, rows[0].encrypted_password);
  if (!valid) return { error: "Email or password is incorrect." };

  await setSessionCookie(rows[0].id);
  redirect(safeNext(formData, "/app"));
}

export async function signOutAction(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}
