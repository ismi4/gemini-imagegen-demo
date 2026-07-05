"use client";
import { useEffect, useState } from "react";

/** Stand-in for the platform's real credit system. Polls the balance so the
 * one-click-one-charge behaviour is visible. */
export default function CreditBadge() {
  const [balance, setBalance] = useState<number | null>(null);

  async function refresh() {
    try {
      const r = await fetch("/api/credits", { cache: "no-store" });
      const j = await r.json();
      setBalance(j.balance);
    } catch {}
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="rounded-full border border-neutral-700 bg-neutral-900 px-3 py-1 text-sm">
      <span className="text-neutral-400">Credits</span>{" "}
      <span className="font-semibold tabular-nums">{balance ?? "…"}</span>
    </div>
  );
}
