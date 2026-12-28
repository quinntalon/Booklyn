"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { ActionForm } from "@/components/admin/action-form";
import { Field } from "@/components/admin/field";
import { cn } from "@/lib/cn";
import {
  saveReminderSettingsAction,
  sendTestReminderAction,
} from "@/app/app/[tenant]/settings/actions";

export type ReminderProviderChoice = "meta" | "twilio" | "arkesel";

const PROVIDER_OPTIONS: Array<{
  id: ReminderProviderChoice;
  label: string;
  detail: string;
  sms?: boolean;
}> = [
  {
    id: "meta",
    label: "WhatsApp · Meta",
    detail: "Meta Cloud API template messages",
  },
  {
    id: "twilio",
    label: "WhatsApp · Twilio",
    detail: "Twilio WhatsApp sender",
  },
  {
    id: "arkesel",
    label: "SMS · Arkesel",
    detail: "Text messages to any phone",
    sms: true,
  },
];

export function ReminderSettings({
  slug,
  initialProvider,
  initialSenderId,
  initialSandbox,
  maskedKey,
  envArkeselReady,
  simulated,
}: {
  slug: string;
  initialProvider: ReminderProviderChoice;
  initialSenderId: string;
  initialSandbox: boolean;
  maskedKey: string | null;
  envArkeselReady: boolean;
  simulated: boolean;
}) {
  const [provider, setProvider] = useState<ReminderProviderChoice>(initialProvider);
  const [senderId, setSenderId] = useState(initialSenderId);
  const [sandbox, setSandbox] = useState(initialSandbox);
  const isArkesel = provider === "arkesel";
  const senderTooLong = senderId.trim().length > 11;

  return (
    <div className="flex flex-col gap-4">
      <ActionForm action={saveReminderSettingsAction} submitLabel="Save reminder settings" showSuccess>
        <input type="hidden" name="slug" value={slug} />
        <input type="hidden" name="provider" value={provider} />
        <input type="hidden" name="arkeselSandbox" value={sandbox ? "true" : "false"} />

        <div role="radiogroup" aria-label="Reminder delivery" className="flex flex-col gap-2">
          {PROVIDER_OPTIONS.map((option) => {
            const active = provider === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setProvider(option.id)}
                className={cn(
                  "flex items-center gap-3 rounded-[16px] border px-3.5 py-3 text-left transition-colors",
                  active
                    ? "border-active bg-panel"
                    : "border-line bg-panel/60 hover:bg-panel",
                )}
              >
                <span
                  className={cn(
                    "grid size-9 flex-none place-items-center rounded-full",
                    active ? "bg-active text-active-ink" : "bg-surface text-muted",
                  )}
                >
                  {option.sms ? (
                    <MessageSquare className="size-[17px]" strokeWidth={2} />
                  ) : (
                    <WhatsAppIcon className="size-[17px]" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold tracking-[-0.01em]">
                    {option.label}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-muted">
                    {option.detail}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-5 flex-none place-items-center rounded-full border-2",
                    active ? "border-active" : "border-line-strong",
                  )}
                >
                  {active ? <span className="size-2.5 rounded-full bg-active" /> : null}
                </span>
              </button>
            );
          })}
        </div>

        {isArkesel ? (
          <div className="mt-3 flex flex-col gap-3 rounded-[16px] bg-panel p-3.5">
            <Field
              label="Arkesel API key"
              hint={
                maskedKey
                  ? `Saved key ${maskedKey}. Leave blank to keep it.`
                  : "From your Arkesel dashboard under API keys."
              }
            >
              <input
                name="arkeselApiKey"
                type="password"
                autoComplete="off"
                maxLength={200}
                placeholder={maskedKey ?? "Paste your Arkesel API key"}
              />
            </Field>
            <Field
              label="Sender ID"
              hint="The name recipients see, max 11 characters. Register it in Arkesel first."
            >
              <input
                name="arkeselSenderId"
                value={senderId}
                onChange={(event) => setSenderId(event.target.value)}
                maxLength={11}
                placeholder="e.g. AsterStudio"
                autoComplete="off"
              />
            </Field>
            {senderTooLong ? (
              <p role="alert" className="text-[12px] leading-snug text-danger">
                Sender IDs are 11 characters or fewer.
              </p>
            ) : null}
            <button
              type="button"
              role="switch"
              aria-checked={sandbox}
              onClick={() => setSandbox((value) => !value)}
              className="flex items-center justify-between gap-3 rounded-[14px] bg-surface px-3.5 py-3 text-left"
            >
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold tracking-[-0.01em]">
                  Sandbox mode
                </span>
                <span className="mt-0.5 block text-[12px] leading-snug text-muted">
                  Arkesel accepts the message but does not deliver or bill it.
                </span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "relative h-[26px] w-11 flex-none rounded-full transition-colors duration-200",
                  sandbox ? "bg-accent" : "bg-line-strong",
                )}
              >
                <span
                  className={cn(
                    "absolute top-[3px] left-[3px] size-5 rounded-full bg-white shadow-sm transition-transform duration-200",
                    sandbox && "translate-x-[18px]",
                  )}
                />
              </span>
            </button>
            {!maskedKey && !envArkeselReady ? (
              <p className="text-[12px] leading-relaxed text-muted">
                {simulated
                  ? "No API key yet — sends are simulated in this environment until you add one."
                  : "Add an API key and sender ID before going live, or deliveries will fail and retry."}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 rounded-[16px] bg-panel px-3.5 py-3 text-[12.5px] leading-relaxed text-muted">
            WhatsApp credentials are managed on the server
            {provider === "meta"
              ? " (Meta Cloud API token and phone number ID)."
              : " (Twilio account SID, auth token and WhatsApp sender)."}{" "}
            Customers still opt in per booking, and reminders go out 24 hours and 2
            hours before each appointment.
          </p>
        )}
      </ActionForm>

      <div className="rounded-[16px] bg-panel p-3.5">
        <p className="text-[12.5px] font-semibold">Send a test reminder</p>
        <p className="mt-0.5 text-[12px] leading-snug text-muted">
          Delivers one sample reminder through the saved settings above.
        </p>
        <ActionForm
          action={sendTestReminderAction}
          submitLabel="Send test"
          pendingLabel="Sending…"
          showSuccess
          submitClassName="btn btn-primary mt-3 h-11 min-h-0 w-full text-[13.5px]"
        >
          <input type="hidden" name="slug" value={slug} />
          <div className="mt-2.5">
            <Field label="Phone number">
              <input
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="+233 24 123 4567"
                maxLength={30}
                required
              />
            </Field>
          </div>
        </ActionForm>
      </div>
    </div>
  );
}