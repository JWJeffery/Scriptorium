"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Tells the server which time zone this device is in (a cookie), so times follow you when you travel.
// If the zone the page was drawn with differs from the device's, remember the device's and redraw once.
export default function TimezoneSync({ used }: { used: string }) {
  const router = useRouter();
  useEffect(() => {
    let zone: string;
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return; }
    if (!zone || zone === used) return;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `dashboard_tz=${encodeURIComponent(zone)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    router.refresh();
  }, [used, router]);
  return null;
}
