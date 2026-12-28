import type { Metadata } from "next";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { requireTenant } from "@/lib/auth/guards";
import { getClosures } from "@/lib/data/admin";
import { BUSINESS_TYPES, CURRENCIES, TIMEZONES } from "@/lib/data/types";
import { formatLocalDateRange } from "@/lib/tz";
import { envReminderConfig, remindersSimulated } from "@/lib/reminder-provider";
import { getReminderSettingsForAdmin, maskApiKey } from "@/lib/reminder-settings";
import { AdminHeader } from "@/components/admin/admin-header";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Panel } from "@/components/admin/field";
import { ReminderSettings } from "@/components/admin/reminder-settings";
import { ShareCard } from "@/components/admin/share-card";
import {
  addClosureAction,
  deleteClosureAction,
  saveBookingRulesAction,
  saveBusinessAction,
} from "./actions";

export const metadata: Metadata = {
  title: "Settings",
};

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant: slug } = await params;
  const { user, tenant } = await requireTenant(slug);
  const closures = await getClosures(user.id, tenant.id);
  const reminderSettings = await getReminderSettingsForAdmin(user.id, tenant.id);
  const envConfig = envReminderConfig();
  const timezone = tenant.timezone;
  const published = tenant.status === "published";

  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host") ?? "localhost:3000";
  const proto =
    headerList.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const publicUrl = `${proto}://${host}/${tenant.slug}`;
  const [qrSvg, qrPng] = await Promise.all([
    QRCode.toString(publicUrl, { type: "svg", margin: 0, width: 240 }),
    QRCode.toDataURL(publicUrl, { margin: 2, width: 640 }),
  ]);

  const paymentSummary = [
    { label: "Payment mode", value: "Pay later — nothing collected online" },
    { label: "Deposit", value: `${tenant.depositType} · ${tenant.depositValue}` },
    { label: "Tax rate", value: `${tenant.taxRateBps / 100}%` },
  ];

  return (
    <main className="min-h-dvh pb-32">
      <AdminHeader eyebrow={tenant.name} title="Settings" />

      <div className="flex flex-col gap-4 px-5 pt-4">
        <Panel title="Business details" description="Shown on your public page and booking confirmations.">
          <ActionForm action={saveBusinessAction} submitLabel="Save details" showSuccess>
            <input type="hidden" name="slug" value={tenant.slug} />
            <div className="flex flex-col gap-3">
              <Field label="Business name">
                <input name="name" defaultValue={tenant.name} required maxLength={80} />
              </Field>
              <Field label="Business type">
                <select name="businessType" defaultValue={tenant.businessType}>
                  {BUSINESS_TYPES.map((type) => (
                    <option key={type.id} value={type.id}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Description" hint="Required before publishing.">
                <textarea
                  name="description"
                  rows={3}
                  defaultValue={tenant.description}
                  maxLength={600}
                  placeholder="What makes your studio worth a visit?"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Phone">
                  <input name="phone" defaultValue={tenant.phone} inputMode="tel" />
                </Field>
                <Field label="Email">
                  <input name="email" defaultValue={tenant.email} inputMode="email" />
                </Field>
              </div>
              <Field label="Street address">
                <input name="addressLine" defaultValue={tenant.addressLine} autoComplete="street-address" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="City">
                  <input name="city" defaultValue={tenant.city} />
                </Field>
                <Field label="Country">
                  <input name="country" defaultValue={tenant.country} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Timezone">
                  <select name="timezone" defaultValue={timezone}>
                    {TIMEZONES.map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Currency">
                  <select name="currency" defaultValue={tenant.currency}>
                    {CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="px-1 text-[12px] leading-relaxed text-muted">
                Public address: <span className="font-mono text-ink">/{tenant.slug}</span> — contact
                support to change it after launch.
              </p>
            </div>
          </ActionForm>
        </Panel>

        <Panel
          title="Booking rules"
          description="These settings are saved now and enforced by the booking engine when it ships."
        >
          <ActionForm action={saveBookingRulesAction} submitLabel="Save rules" showSuccess>
            <input type="hidden" name="slug" value={tenant.slug} />
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Slot interval (min)" hint="Start times every N minutes.">
                  <input
                    name="slotIntervalMin"
                    inputMode="numeric"
                    defaultValue={tenant.slotIntervalMin}
                    required
                  />
                </Field>
                <Field label="Minimum notice (min)" hint="How soon before a slot it can be booked.">
                  <input
                    name="minNoticeMin"
                    inputMode="numeric"
                    defaultValue={tenant.minNoticeMin}
                    required
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Book up to (days ahead)">
                  <input
                    name="maxAdvanceDays"
                    inputMode="numeric"
                    defaultValue={tenant.maxAdvanceDays}
                    required
                  />
                </Field>
                <Field label="Cancel cutoff (hours)" hint="Free cancellation window.">
                  <input
                    name="cancelCutoffHours"
                    inputMode="numeric"
                    defaultValue={tenant.cancelCutoffHours}
                    required
                  />
                </Field>
              </div>
              <Field label="Reschedule cutoff (hours)">
                <input
                  name="rescheduleCutoffHours"
                  inputMode="numeric"
                  defaultValue={tenant.rescheduleCutoffHours}
                  required
                />
              </Field>
              <label className="flex items-start gap-2.5 px-1 text-[13.5px]">
                <input
                  type="checkbox"
                  name="allowStaffSelection"
                  defaultChecked={tenant.allowStaffSelection}
                  className="mt-0.5 size-4 flex-none"
                  style={{ accentColor: "var(--active)" }}
                />
                <span>
                  Let customers choose their team member
                  <span className="mt-0.5 block text-[12px] text-muted">
                    When off, bookings are assigned automatically.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2.5 px-1 text-[13.5px]">
                <input
                  type="checkbox"
                  name="requireEmail"
                  defaultChecked={tenant.requireEmail}
                  className="mt-0.5 size-4 flex-none"
                  style={{ accentColor: "var(--active)" }}
                />
                <span>
                  Require an email address to book
                  <span className="mt-0.5 block text-[12px] text-muted">
                    Guests can opt in to reminders later.
                  </span>
                </span>
              </label>
            </div>
          </ActionForm>
        </Panel>

        <Panel
          title="Reminders"
          description="How customers are reminded 24 hours and 2 hours before their appointment. They always opt in per booking."
        >
          <ReminderSettings
            slug={tenant.slug}
            initialProvider={reminderSettings?.provider ?? envConfig.provider}
            initialSenderId={reminderSettings?.arkeselSenderId ?? ""}
            initialSandbox={reminderSettings?.arkeselSandbox ?? false}
            maskedKey={maskApiKey(reminderSettings?.arkeselApiKey ?? null)}
            envArkeselReady={envConfig.arkesel != null}
            simulated={remindersSimulated()}
          />
        </Panel>

        <Panel
          title="Payments"
          description="Pay later is active in this version — customers pay at the studio. These stored fields stay hidden from customers until online payments launch."
        >
          <ul className="divide-y divide-line overflow-hidden rounded-[16px] bg-panel">
            {paymentSummary.map((row) => (
              <li key={row.label} className="flex items-center justify-between gap-4 px-3.5 py-3">
                <span className="text-[12.5px] text-muted">{row.label}</span>
                <span className="text-right text-[12.5px] font-medium capitalize">{row.value}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2.5 px-1 text-[12px] leading-relaxed text-muted">
            No card details are collected and no charges are made in Phase 1.
          </p>
        </Panel>

        <Panel
          title="Closures"
          description={`Whole-business closed dates in ${timezone}. Bookings cannot be made inside a closure.`}
        >
          {closures.length === 0 ? (
            <p className="text-[13px] text-muted">No closures scheduled.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {closures.map((closure) => (
                <li
                  key={closure.id}
                  className="flex items-center gap-3 rounded-[14px] bg-panel px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium leading-snug">
                      {formatLocalDateRange(closure.startAt, closure.endAt, timezone)}
                    </p>
                    {closure.reason ? (
                      <p className="mt-0.5 truncate text-[12px] text-muted">{closure.reason}</p>
                    ) : null}
                  </div>
                  <ActionForm
                    action={deleteClosureAction}
                    submitLabel="Remove"
                    pendingLabel="…"
                    submitClassName="rounded-full px-2.5 py-1 text-[12px] font-medium text-danger active:bg-surface disabled:opacity-50"
                  >
                    <input type="hidden" name="slug" value={tenant.slug} />
                    <input type="hidden" name="closureId" value={closure.id} />
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 rounded-[16px] bg-panel p-3.5">
            <p className="text-[12.5px] font-semibold">Add a closure</p>
            <ActionForm
              action={addClosureAction}
              submitLabel="Add closure"
              submitClassName="btn btn-primary mt-3 h-11 min-h-0 w-full text-[13.5px]"
            >
              <input type="hidden" name="slug" value={tenant.slug} />
              <div className="mt-2.5 flex flex-col gap-2.5">
                <Field label="Starts">
                  <input type="datetime-local" name="startLocal" required />
                </Field>
                <Field label="Ends">
                  <input type="datetime-local" name="endLocal" required />
                </Field>
                <Field label="Reason (optional)">
                  <input name="reason" placeholder="Holiday closure" maxLength={160} />
                </Field>
              </div>
            </ActionForm>
          </div>
        </Panel>

        <Panel
          title="Share & QR"
          description="Put this on your door, receipts and social profiles. Scanning opens your booking page."
        >
          <ShareCard
            url={publicUrl}
            slug={tenant.slug}
            qrSvg={qrSvg}
            qrPng={qrPng}
            published={published}
          />
        </Panel>
      </div>
    </main>
  );
}
