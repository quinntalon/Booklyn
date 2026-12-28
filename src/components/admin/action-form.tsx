"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/action-utils";
import { cn } from "@/lib/cn";

export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving…",
  submitClassName = "btn btn-primary mt-3 w-full",
  className,
  showSuccess = false,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  children?: React.ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  submitClassName?: string;
  className?: string;
  showSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);

  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error ? (
        <p
          role="alert"
          className="mt-3 rounded-[14px] border border-danger/25 bg-danger/8 px-3.5 py-2.5 text-[13px] leading-snug text-danger"
        >
          {state.error}
        </p>
      ) : null}
      {showSuccess && state?.success ? (
        <p
          role="status"
          className="mt-3 rounded-[14px] border border-success/25 bg-success/8 px-3.5 py-2.5 text-[13px] leading-snug text-success"
        >
          {state.success}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={cn(submitClassName)}>
        {pending ? <span className="spinner" /> : null}
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
