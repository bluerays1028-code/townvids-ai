"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export function Tracker() {
  const path = usePathname();
  useEffect(() => {
    const t = setTimeout(() => {
      fetch("/api/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path, referrer: document.referrer }),
        keepalive: true,
      }).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [path]);
  return null;
}
