"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { signInAction, signUpAction, type AuthState } from "@/lib/auth/actions";
import { LogoMark } from "@/components/logo-mark";
import { cn } from "@/lib/cn";

type Mode = "signin" | "signup";

export function LoginForm({ next }: { next: string }) {
  const [mode, setMode] = useState<Mode>("signin");
  const [signInState, signInDispatch, signInPending] = useActionState<AuthState, FormData>(
    signInAction,
    null,
  );
  const [signUpState, signUpDispatch, signUpPending] = useActionState<AuthState, FormData>(
    signUpAction,
    null,
  );

  const pending = mode === "signin" ? signInPending : signUpPending;
  const error = mode === "signin" ? signInState?.error : signUpState?.error;

  return (
    <main className="flex min-h-dvh flex-col px-6 pb-10 pt-[calc(46px+env(safe-area-inset-top))]">
      <div className="flex items-center gap-3">
        <LogoMark className="size-11 rounded-[15px]" />
        <div>
          <p className="eyebrow">Aster Booking</p>
          <p className="text-[14px] font-medium leading-tight">For studio owners</p>
        </div>
      </div>

      <div className="mt-10 animate-screen">
        <h1 className="text-[34px] font-semibold leading-[1.02] tracking-[-0.045em]">
          {mode === "signin" ? "Welcome back." : "Set up your studio."}
        </h1>
        <p className="mt-3 max-w-[300px] text-[15px] leading-relaxed text-muted">
          {mode === "signin"
            ? "Sign in to manage your services, team and booking page."
            : "Create an owner account, then configure your business and share your link."}
        </p>
      </div>

      <div className="mt-7 flex rounded-full bg-panel p-1" role="tablist" aria-label="Account">
        {(
          [
            { id: "signin", label: "Sign in" },
            { id: "signup", label: "Create account" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mode === tab.id}
            onClick={() => setMode(tab.id)}
            className={cn(
              "h-10 flex-1 rounded-full text-[13.5px] font-semibold tracking-[-0.01em] transition-colors duration-200",
              mode === tab.id ? "bg-surface text-ink shadow-[var(--shadow-chip)]" : "text-muted",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-[16px] border border-danger/25 bg-danger/8 px-4 py-3 text-[13.5px] leading-snug text-danger"
        >
          <TriangleAlert className="mt-0.5 size-4 flex-none" strokeWidth={2} />
          <span>{error}</span>
        </div>
      ) : null}

      {mode === "signin" ? (
        <form action={signInDispatch} className="mt-6 flex flex-col gap-3" key="signin">
          <input type="hidden" name="next" value={next} />
          <label className="field-shell">
            <span className="field-label">Email</span>
            <input
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              placeholder="you@studio.com"
            />
          </label>
          <label className="field-shell">
            <span className="field-label">Password</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="••••••••"
            />
          </label>
          <button type="submit" disabled={pending} className="btn btn-primary mt-3 w-full">
            {pending ? <span className="spinner" /> : null}
            {pending ? "Signing in…" : "Sign in"}
            {!pending ? <ArrowRight className="size-[18px]" /> : null}
          </button>
          <div className="mt-4 rounded-[18px] bg-panel px-4 py-3.5 text-[13px] leading-relaxed text-muted">
            <p className="eyebrow">Demo owner</p>
            <p className="mt-1.5">
              <span className="font-medium text-ink">owner@asterstudio.co</span>
              <span className="mx-1.5 text-faint">/</span>
              <span className="font-medium text-ink">aster-demo</span>
            </p>
          </div>
        </form>
      ) : (
        <form action={signUpDispatch} className="mt-6 flex flex-col gap-3" key="signup">
          <input type="hidden" name="next" value={next} />
          <label className="field-shell">
            <span className="field-label">Full name</span>
            <input
              name="fullName"
              type="text"
              autoComplete="name"
              required
              placeholder="Elias Ward"
            />
          </label>
          <label className="field-shell">
            <span className="field-label">Email</span>
            <input
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              placeholder="you@studio.com"
            />
          </label>
          <label className="field-shell">
            <span className="field-label">Password</span>
            <input
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="At least 8 characters"
            />
          </label>
          <button type="submit" disabled={pending} className="btn btn-primary mt-3 w-full">
            {pending ? <span className="spinner" /> : null}
            {pending ? "Creating account…" : "Create owner account"}
            {!pending ? <ArrowRight className="size-[18px]" /> : null}
          </button>
        </form>
      )}

      <p className="mt-auto pt-8 text-center text-[12.5px] text-muted">
        Just booking an appointment?{" "}
        <Link href="/aster-studio" className="font-medium text-ink underline underline-offset-2">
          Visit the demo studio
        </Link>
      </p>
    </main>
  );
}
