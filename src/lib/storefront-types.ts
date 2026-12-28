import type { Tenant } from "./data/types";
import type { WeeklyHours } from "./hours";

export interface StorefrontCategory {
  id: string;
  name: string;
}

export interface StorefrontAddon {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
}

export interface StorefrontService {
  id: string;
  categoryId: string | null;
  categoryName: string | null;
  name: string;
  description: string;
  durationMin: number;
  priceCents: number;
  imageUrl: string | null;
  addons: StorefrontAddon[];
}

export interface StorefrontStaff {
  id: string;
  name: string;
  title: string;
  bio: string;
  avatarUrl: string | null;
  serviceIds: string[];
}

export interface StorefrontMedia {
  id: string;
  url: string;
  caption: string;
}

export interface StorefrontOpenStatus {
  open: boolean;
  label: string;
}

export interface Storefront {
  tenant: Tenant;
  categories: StorefrontCategory[];
  services: StorefrontService[];
  staff: StorefrontStaff[];
  gallery: StorefrontMedia[];
  hours: WeeklyHours;
  todayISO: string;
  openStatus: StorefrontOpenStatus;
}

export interface AvailabilitySlot {
  /** Local tenant time, "HH:mm". */
  time24: string;
  /** Local tenant label, "9:00 AM". */
  label: string;
  /** Minutes from local midnight. */
  startMin: number;
  /** UTC start instant. */
  startAt: string;
  /** Staff who can take this start (one entry per eligible staff member). */
  staffIds: string[];
}

export interface AvailabilityDay {
  date: string;
  slots: AvailabilitySlot[];
}

export interface AvailabilityResponse {
  days: AvailabilityDay[];
}

/** Number of days shown in the booking page's day strip. */
export const BOOKING_STRIP_DAYS = 4;
