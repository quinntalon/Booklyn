import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { requireTenant } from "@/lib/auth/guards";
import { getServicesData, getTeamData } from "@/lib/data/admin";
import { formatTime12, WEEKDAYS } from "@/lib/format";
import { formatLocalDateRange } from "@/lib/tz";
import { AdminHeader } from "@/components/admin/admin-header";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Panel } from "@/components/admin/field";
import {
  addAvailabilityAction,
  addTimeOffAction,
  deleteAvailabilityAction,
  deleteStaffAction,
  deleteTimeOffAction,
  removeStaffAvatarAction,
  saveStaffAction,
  setStaffServicesAction,
  uploadStaffAvatarAction,
} from "../actions";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Team member",
};

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export default async function StaffEditorPage({
  params,
}: {
  params: Promise<{ tenant: string; staffId: string }>;
}) {
  const { tenant: slug, staffId } = await params;
  const { user, tenant } = await requireTenant(slug);
  const team = await getTeamData(user.id, tenant.id);
  const staff = staffId === "new" ? null : team.find((member) => member.id === staffId);
  if (staffId !== "new" && !staff) notFound();

  const { services } = await getServicesData(user.id, tenant.id);
  const base = `/app/${tenant.slug}/team`;
  const timezone = tenant.timezone;

  return (
    <main className="min-h-dvh pb-32">
      <AdminHeader
        eyebrow={tenant.name}
        title={staff ? staff.displayName : "New team member"}
        backHref={base}
        backLabel="Back to team"
      />

      <div className="flex flex-col gap-4 px-5 pt-4">
        <Panel
          title="Profile"
          description="Shown to customers when they pick who they want to see."
        >
          <ActionForm
            action={saveStaffAction}
            submitLabel={staff ? "Save profile" : "Create team member"}
          >
            <input type="hidden" name="slug" value={tenant.slug} />
            {staff ? <input type="hidden" name="staffId" value={staff.id} /> : null}
            <div className="flex flex-col gap-3">
              <Field label="Display name">
                <input
                  name="displayName"
                  defaultValue={staff?.displayName ?? ""}
                  placeholder="e.g. Nora Chen"
                  required
                  maxLength={80}
                />
              </Field>
              <Field label="Title">
                <input
                  name="title"
                  defaultValue={staff?.title ?? ""}
                  placeholder="Senior stylist"
                  maxLength={80}
                />
              </Field>
              <Field label="Short bio">
                <textarea
                  name="bio"
                  rows={3}
                  defaultValue={staff?.bio ?? ""}
                  placeholder="Specialties, experience, anything customers should know."
                  maxLength={600}
                />
              </Field>
              <label className="flex items-center gap-2.5 px-1 text-[13.5px]">
                <input
                  type="checkbox"
                  name="isActive"
                  defaultChecked={staff ? staff.isActive : true}
                  className="size-4"
                  style={{ accentColor: "var(--active)" }}
                />
                Takes bookings (active)
              </label>
            </div>
          </ActionForm>
        </Panel>

        {staff ? (
          <>
            <Panel title="Photo" description="JPG, PNG or WebP up to 5 MB.">
              <div className="flex items-center gap-4">
                <span className="relative block size-[72px] flex-none overflow-hidden rounded-full bg-panel">
                  {staff.avatarUrl ? (
                    <Image
                      src={staff.avatarUrl}
                      alt=""
                      fill
                      sizes="72px"
                      className="object-cover"
                    />
                  ) : (
                    <span
                      className="grid size-full place-items-center text-[24px] font-semibold text-[#f6f4ef]"
                      style={{ background: "var(--accent)" }}
                    >
                      {staff.displayName.trim().charAt(0).toUpperCase()}
                    </span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <ActionForm
                    action={uploadStaffAvatarAction}
                    submitLabel={staff.avatarUrl ? "Replace photo" : "Upload photo"}
                    pendingLabel="Uploading…"
                    submitClassName="btn btn-secondary h-10 min-h-0 w-full text-[13px]"
                    showSuccess
                  >
                    <input type="hidden" name="slug" value={tenant.slug} />
                    <input type="hidden" name="staffId" value={staff.id} />
                    <input
                      type="file"
                      name="file"
                      accept="image/jpeg,image/png,image/webp"
                      required
                      className="mb-2.5 block w-full text-[12px] file:mr-3 file:rounded-full file:border-0 file:bg-active file:px-3.5 file:py-1.5 file:text-[12px] file:font-semibold file:text-active-ink"
                    />
                  </ActionForm>
                  {staff.avatarUrl ? (
                    <ActionForm
                      action={removeStaffAvatarAction}
                      submitLabel="Remove photo"
                      pendingLabel="Removing…"
                      submitClassName="mt-2 text-[12.5px] font-medium text-danger disabled:opacity-50"
                    >
                      <input type="hidden" name="slug" value={tenant.slug} />
                      <input type="hidden" name="staffId" value={staff.id} />
                    </ActionForm>
                  ) : null}
                </div>
              </div>
            </Panel>

            <Panel
              title="Services"
              description="Only assigned services can be booked with this person."
            >
              {services.length === 0 ? (
                <p className="text-[13px] leading-relaxed text-muted">
                  You haven&apos;t added services yet.{" "}
                  <Link
                    href={`/app/${tenant.slug}/services?add=service`}
                    className="font-semibold text-ink underline underline-offset-2"
                  >
                    Add a service
                  </Link>{" "}
                  first.
                </p>
              ) : (
                <ActionForm
                  action={setStaffServicesAction}
                  submitLabel="Save services"
                  showSuccess
                >
                  <input type="hidden" name="slug" value={tenant.slug} />
                  <input type="hidden" name="staffId" value={staff.id} />
                  <div className="flex flex-col gap-1.5">
                    {services.map((service) => (
                      <label
                        key={service.id}
                        className="flex items-center gap-3 rounded-[14px] bg-panel px-3.5 py-2.5"
                      >
                        <input
                          type="checkbox"
                          name="serviceIds"
                          value={service.id}
                          defaultChecked={staff.serviceIds.includes(service.id)}
                          className="size-4 flex-none"
                          style={{ accentColor: "var(--active)" }}
                        />
                        <span className="min-w-0 flex-1">
                          <span
                            className={cn(
                              "block truncate text-[13.5px] font-medium",
                              !service.isActive && "text-muted",
                            )}
                          >
                            {service.name}
                            {!service.isActive ? " (hidden)" : ""}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                </ActionForm>
              )}
            </Panel>

            <Panel
              title="Weekly hours"
              description={`Recurring blocks in ${timezone}. Slots are generated inside these hours.`}
            >
              <ul className="flex flex-col gap-1">
                {DAY_ORDER.map((day) => {
                  const blocks = staff.availability.filter((block) => block.dayOfWeek === day);
                  return (
                    <li key={day} className="flex items-start gap-3 px-1 py-1.5">
                      <span className="w-[74px] flex-none pt-0.5 text-[13px] font-medium text-muted">
                        {WEEKDAYS[day]}
                      </span>
                      <div className="min-w-0 flex-1">
                        {blocks.length === 0 ? (
                          <span className="text-[13px] text-muted">Closed</span>
                        ) : (
                          <div className="flex flex-col gap-1.5">
                            {blocks.map((block) => (
                              <span
                                key={block.id}
                                className="flex items-center gap-2 rounded-[12px] bg-panel px-3 py-1.5"
                              >
                                <span className="flex-1 text-[13px] tabular">
                                  {formatTime12(block.startTime)} – {formatTime12(block.endTime)}
                                </span>
                                <ActionForm
                                  action={deleteAvailabilityAction}
                                  submitLabel="×"
                                  pendingLabel="…"
                                  submitClassName="grid size-6 place-items-center rounded-full text-[15px] leading-none text-muted active:bg-surface disabled:opacity-50"
                                >
                                  <input type="hidden" name="slug" value={tenant.slug} />
                                  <input type="hidden" name="availabilityId" value={block.id} />
                                </ActionForm>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="mt-4 rounded-[16px] bg-panel p-3.5">
                <p className="text-[12.5px] font-semibold">Add a weekly block</p>
                <ActionForm
                  action={addAvailabilityAction}
                  submitLabel="Add hours"
                  submitClassName="btn btn-primary mt-3 h-11 min-h-0 w-full text-[13.5px]"
                >
                  <input type="hidden" name="slug" value={tenant.slug} />
                  <input type="hidden" name="staffId" value={staff.id} />
                  <div className="mt-2.5 flex flex-col gap-2.5">
                    <Field label="Day">
                      <select name="dayOfWeek" defaultValue="1">
                        {DAY_ORDER.map((day) => (
                          <option key={day} value={String(day)}>
                            {WEEKDAYS[day]}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <div className="grid grid-cols-2 gap-2.5">
                      <Field label="From">
                        <input type="time" name="startTime" defaultValue="09:00" required />
                      </Field>
                      <Field label="To">
                        <input type="time" name="endTime" defaultValue="17:00" required />
                      </Field>
                    </div>
                  </div>
                </ActionForm>
              </div>
            </Panel>

            <Panel
              title="Time off"
              description={`One-off unavailable periods in ${timezone}.`}
            >
              {staff.timeOff.length === 0 ? (
                <p className="text-[13px] text-muted">No time off scheduled.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {staff.timeOff.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center gap-3 rounded-[14px] bg-panel px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium leading-snug">
                          {formatLocalDateRange(entry.startAt, entry.endAt, timezone)}
                        </p>
                        {entry.reason ? (
                          <p className="mt-0.5 truncate text-[12px] text-muted">{entry.reason}</p>
                        ) : null}
                      </div>
                      <ActionForm
                        action={deleteTimeOffAction}
                        submitLabel="Remove"
                        pendingLabel="…"
                        submitClassName="flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-danger active:bg-surface disabled:opacity-50"
                      >
                        <input type="hidden" name="slug" value={tenant.slug} />
                        <input type="hidden" name="timeOffId" value={entry.id} />
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4 rounded-[16px] bg-panel p-3.5">
                <p className="text-[12.5px] font-semibold">Add time off</p>
                <ActionForm
                  action={addTimeOffAction}
                  submitLabel="Add time off"
                  submitClassName="btn btn-primary mt-3 h-11 min-h-0 w-full text-[13.5px]"
                >
                  <input type="hidden" name="slug" value={tenant.slug} />
                  <input type="hidden" name="staffId" value={staff.id} />
                  <div className="mt-2.5 flex flex-col gap-2.5">
                    <Field label="Starts">
                      <input type="datetime-local" name="startLocal" required />
                    </Field>
                    <Field label="Ends">
                      <input type="datetime-local" name="endLocal" required />
                    </Field>
                    <Field label="Note (optional)">
                      <input name="reason" placeholder="Vacation, appointment…" maxLength={160} />
                    </Field>
                  </div>
                </ActionForm>
              </div>
            </Panel>

            <Panel title="Remove" description="Deleting removes their assignments, hours and time off.">
              <ActionForm
                action={deleteStaffAction}
                submitLabel="Delete team member"
                pendingLabel="Deleting…"
                submitClassName="btn btn-secondary w-full text-danger"
              >
                <input type="hidden" name="slug" value={tenant.slug} />
                <input type="hidden" name="staffId" value={staff.id} />
              </ActionForm>
              <p className="mt-2 flex items-center gap-1.5 text-[12px] text-muted">
                <Trash2 className="size-3.5" strokeWidth={1.9} />
                Prefer hiding instead? Turn off &ldquo;Takes bookings&rdquo; in Profile.
              </p>
            </Panel>
          </>
        ) : (
          <p className="px-1.5 text-[12.5px] leading-relaxed text-muted">
            After creating this person you can upload a photo, assign services and set their
            weekly hours.
          </p>
        )}
      </div>
    </main>
  );
}
