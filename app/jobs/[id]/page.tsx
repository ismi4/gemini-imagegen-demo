"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { JobWithShots, Shot } from "@/lib/types";

export default function JobPage({ params }: { params: { id: string } }) {
  const [job, setJob] = useState<JobWithShots | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notFound, setNotFound] = useState(false);
  const genTriggered = useRef(false);

  const fetchJob = useCallback(async () => {
    const r = await fetch(`/api/jobs/${params.id}`, { cache: "no-store" });
    if (r.status === 404) {
      setNotFound(true);
      return null;
    }
    const j: JobWithShots = await r.json();
    setJob(j);
    return j;
  }, [params.id]);

  // Kick off the parallel generation exactly once, then poll for progress.
  useEffect(() => {
    let alive = true;

    async function tick() {
      const j = await fetchJob();
      if (!j || !alive) return;

      const hasPending = j.shots.some((s) => s.status === "pending" || s.status === "generating");
      if (!genTriggered.current && j.shots.some((s) => s.status === "pending")) {
        genTriggered.current = true;
        // Fire-and-forget: server runs the 9 in parallel; we poll GET for fill-in.
        fetch(`/api/jobs/${params.id}/generate`, { method: "POST" }).catch(() => {});
      }
      if (alive && hasPending) setTimeout(tick, 1500);
    }
    tick();
    return () => {
      alive = false;
    };
  }, [fetchJob, params.id]);

  async function retry(shotId: string) {
    // Optimistic: flip to generating locally so the spinner shows immediately.
    setJob((j) =>
      j ? { ...j, shots: j.shots.map((s) => (s.id === shotId ? { ...s, status: "generating" } : s)) } : j
    );
    await fetch(`/api/shots/${shotId}/retry`, { method: "POST" });
    await fetchJob();
  }

  function toggle(shot: Shot) {
    if (shot.status !== "done") return;
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(shot.id) ? next.delete(shot.id) : next.add(shot.id);
      return next;
    });
  }

  async function downloadSelected() {
    if (!job) return;
    const chosen = job.shots.filter((s) => selected.has(s.id) && s.imageUrl);
    if (!chosen.length) return;
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    await Promise.all(
      chosen.map(async (s) => {
        const blob = await (await fetch(s.imageUrl!)).blob();
        const ext = s.imageUrl!.split(".").pop();
        zip.file(`${s.angleId}.${ext}`, blob);
      })
    );
    const content = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(content);
    const a = document.createElement("a");
    a.href = url;
    a.download = "shots.zip";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (notFound) return <p className="text-neutral-400">Job not found.</p>;
  if (!job) return <p className="text-neutral-400">Loading…</p>;

  const done = job.shots.filter((s) => s.status === "done").length;
  const failed = job.shots.filter((s) => s.status === "error").length;
  const total = job.shots.length;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Your 9 shots</h1>
          <p className="mt-1 text-sm text-neutral-400">
            {done}/{total} ready{failed ? ` · ${failed} failed` : ""} ·{" "}
            {selected.size} selected
          </p>
        </div>
        <button
          onClick={downloadSelected}
          disabled={selected.size === 0}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 disabled:opacity-40"
        >
          Download selected ({selected.size})
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {job.shots.map((shot) => (
          <ShotCell
            key={shot.id}
            shot={shot}
            selected={selected.has(shot.id)}
            onToggle={() => toggle(shot)}
            onRetry={() => retry(shot.id)}
          />
        ))}
      </div>

      {job.scene && (
        <details className="mt-8 rounded-lg border border-neutral-800 bg-neutral-900/40 p-4 text-sm">
          <summary className="cursor-pointer text-neutral-300">Scene analysis (vision step)</summary>
          <ul className="mt-3 space-y-1 text-neutral-400">
            <li><b className="text-neutral-300">Character:</b> {job.scene.character}</li>
            <li><b className="text-neutral-300">Outfit:</b> {job.scene.outfit}</li>
            <li><b className="text-neutral-300">Setting:</b> {job.scene.setting}</li>
            <li><b className="text-neutral-300">Lighting:</b> {job.scene.lighting}</li>
            <li><b className="text-neutral-300">Style:</b> {job.scene.style}</li>
          </ul>
        </details>
      )}
    </div>
  );
}

function ShotCell({
  shot,
  selected,
  onToggle,
  onRetry,
}: {
  shot: Shot;
  selected: boolean;
  onToggle: () => void;
  onRetry: () => void;
}) {
  const base =
    "relative aspect-square overflow-hidden rounded-lg border bg-neutral-900 flex items-center justify-center text-center";

  if (shot.status === "done" && shot.imageUrl) {
    return (
      <button
        onClick={onToggle}
        className={`${base} ${selected ? "border-indigo-500 ring-2 ring-indigo-500" : "border-neutral-800"}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shot.imageUrl} alt={shot.angleLabel} className="h-full w-full object-cover" />
        <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[11px]">
          {shot.angleLabel}
        </span>
        {selected && (
          <span className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500 text-xs">
            ✓
          </span>
        )}
      </button>
    );
  }

  if (shot.status === "error") {
    return (
      <div className={`${base} border-red-900/70`}>
        <div className="p-3">
          <p className="text-xs text-red-400">Failed</p>
          <button
            onClick={onRetry}
            className="mt-2 rounded bg-neutral-800 px-3 py-1 text-xs hover:bg-neutral-700"
          >
            Retry
          </button>
          <p className="mt-2 text-[10px] text-neutral-500">{shot.angleLabel}</p>
        </div>
      </div>
    );
  }

  // pending / generating
  return (
    <div className={`${base} border-neutral-800`}>
      <div className="text-neutral-500">
        <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-neutral-700 border-t-indigo-400" />
        <p className="mt-2 text-[11px]">{shot.status === "generating" ? "Generating" : "Queued"}</p>
        <p className="text-[10px] text-neutral-600">{shot.angleLabel}</p>
      </div>
    </div>
  );
}
