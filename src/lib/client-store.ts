"use client";

import { useSyncExternalStore } from "react";
import {
  loadBookings,
  loadContact,
  type ContactDetails,
  type StoredBooking,
} from "./booking";

const EMPTY_CONTACT: ContactDetails = { name: "", phone: "", email: "" };

const listeners = new Set<() => void>();
let bookingsSnapshot: StoredBooking[] = [];
let bookingsInitialized = false;
let contactSnapshot: ContactDetails = EMPTY_CONTACT;
let contactInitialized = false;

function invalidate() {
  bookingsInitialized = false;
  contactInitialized = false;
}

/** Call after writing to localStorage so mounted screens pick up the change. */
export function notifyStoreChange() {
  invalidate();
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith("aster.")) {
      invalidate();
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getBookingsSnapshot(): StoredBooking[] {
  if (!bookingsInitialized) {
    bookingsSnapshot = loadBookings();
    bookingsInitialized = true;
  }
  return bookingsSnapshot;
}

function getContactSnapshot(): ContactDetails {
  if (!contactInitialized) {
    contactSnapshot = loadContact();
    contactInitialized = true;
  }
  return contactSnapshot;
}

function getServerContactSnapshot(): ContactDetails {
  return EMPTY_CONTACT;
}

/** `null` until hydrated on the client, then the saved bookings (may be empty). */
export function useStoredBookings(): StoredBooking[] | null {
  return useSyncExternalStore(
    subscribe,
    getBookingsSnapshot,
    () => null,
  );
}

export function useStoredContact(): ContactDetails {
  return useSyncExternalStore(
    subscribe,
    getContactSnapshot,
    getServerContactSnapshot,
  );
}

/** `false` during SSR and hydration, `true` once running on the client. */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
