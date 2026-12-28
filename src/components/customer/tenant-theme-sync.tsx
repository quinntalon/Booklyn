"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";
import type { ThemeChoice } from "@/lib/data/types";

/**
 * Applies the business's default theme until the guest picks one themselves.
 * next-themes only writes its storage key once setTheme is called, so a
 * missing key means "no explicit choice yet".
 */
export function TenantThemeSync({ defaultTheme }: { defaultTheme: ThemeChoice }) {
  const { setTheme } = useTheme();

  useEffect(() => {
    try {
      if (!window.localStorage.getItem("theme")) setTheme(defaultTheme);
    } catch {
      setTheme(defaultTheme);
    }
  }, [defaultTheme, setTheme]);

  return null;
}
