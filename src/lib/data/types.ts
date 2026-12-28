export type TenantStatus = "draft" | "published" | "suspended";
export type ThemeChoice = "system" | "light" | "dark";
export type PaymentMode = "none" | "deposit" | "full";
export type MemberRole = "owner" | "admin";

export interface Tenant {
  id: string;
  slug: string;
  name: string;
  businessType: string;
  description: string;
  phone: string;
  email: string;
  addressLine: string;
  city: string;
  country: string;
  timezone: string;
  currency: string;
  logoUrl: string | null;
  coverUrl: string | null;
  accentColor: string;
  defaultTheme: ThemeChoice;
  adaptiveNav: boolean;
  status: TenantStatus;
  slotIntervalMin: number;
  minNoticeMin: number;
  maxAdvanceDays: number;
  cancelCutoffHours: number;
  rescheduleCutoffHours: number;
  allowStaffSelection: boolean;
  requireEmail: boolean;
  paymentMode: PaymentMode;
  depositType: "fixed" | "percent";
  depositValue: number;
  taxRateBps: number;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface TenantWithRole extends Tenant {
  role: MemberRole;
}

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface Addon {
  id: string;
  serviceId: string;
  name: string;
  durationMin: number;
  priceCents: number;
  sortOrder: number;
  isActive: boolean;
}

export interface ServiceRow {
  id: string;
  categoryId: string | null;
  name: string;
  description: string;
  durationMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  priceCents: number;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  addons: Addon[];
}

export interface AvailabilityRow {
  id: string;
  staffId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface TimeOffRow {
  id: string;
  staffId: string;
  startAt: string;
  endAt: string;
  reason: string | null;
}

export interface StaffRow {
  id: string;
  displayName: string;
  title: string;
  bio: string;
  avatarUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  serviceIds: string[];
  availability: AvailabilityRow[];
  timeOff: TimeOffRow[];
}

export interface ClosureRow {
  id: string;
  startAt: string;
  endAt: string;
  reason: string | null;
}

export interface MediaRow {
  id: string;
  url: string;
  caption: string;
  sortOrder: number;
}

export interface ChecklistItem {
  item: string;
  ok: boolean;
  hint: string;
}

export const BUSINESS_TYPES = [
  { id: "barber", label: "Barber shop" },
  { id: "salon", label: "Hair salon" },
  { id: "spa", label: "Spa" },
  { id: "dental", label: "Dental clinic" },
  { id: "nails", label: "Nail studio" },
  { id: "massage", label: "Massage therapy" },
  { id: "tattoo", label: "Tattoo studio" },
  { id: "clinic", label: "Clinic" },
  { id: "other", label: "Other" },
] as const;

export const CURRENCIES = ["GHS", "USD", "EUR", "GBP", "CAD", "AUD", "NGN", "KES", "ZAR", "INR"] as const;

export function getBusinessTypeLabel(id: string): string {
  return BUSINESS_TYPES.find((type) => type.id === id)?.label ?? "Business";
}

export const TIMEZONES = [
  { id: "America/New_York", label: "New York (Eastern)" },
  { id: "America/Chicago", label: "Chicago (Central)" },
  { id: "America/Denver", label: "Denver (Mountain)" },
  { id: "America/Los_Angeles", label: "Los Angeles (Pacific)" },
  { id: "America/Toronto", label: "Toronto" },
  { id: "America/Vancouver", label: "Vancouver" },
  { id: "America/Mexico_City", label: "Mexico City" },
  { id: "America/Sao_Paulo", label: "São Paulo" },
  { id: "Europe/London", label: "London" },
  { id: "Europe/Paris", label: "Paris" },
  { id: "Europe/Berlin", label: "Berlin" },
  { id: "Europe/Madrid", label: "Madrid" },
  { id: "Europe/Amsterdam", label: "Amsterdam" },
  { id: "Africa/Lagos", label: "Lagos" },
  { id: "Africa/Accra", label: "Accra" },
  { id: "Africa/Nairobi", label: "Nairobi" },
  { id: "Africa/Johannesburg", label: "Johannesburg" },
  { id: "Asia/Dubai", label: "Dubai" },
  { id: "Asia/Kolkata", label: "Kolkata" },
  { id: "Asia/Singapore", label: "Singapore" },
  { id: "Asia/Tokyo", label: "Tokyo" },
  { id: "Australia/Sydney", label: "Sydney" },
  { id: "Pacific/Auckland", label: "Auckland" },
] as const;
