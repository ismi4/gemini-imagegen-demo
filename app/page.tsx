"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export default function UploadPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One idempotency key per chosen file. Reused on repeated submits so a
  // double-click can never create two jobs / two charges.
  const idemKey = useRef<string>("");

  function onPick(f: File | null) {
    setFile(f);
    setError(null);
    setPreview(f ? URL.createObjectURL(f) : null);
    idemKey.current = f ? crypto.randomUUID() : "";
  }

  async function submit() {
    if (!file || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("idempotencyKey", idemKey.current);
      const r = await fetch("/api/jobs", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Upload failed");
      router.push(`/jobs/${j.jobId}`);
    } catch (e: any) {
      setError(e.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-semibold">Character storyboard</h1>
      <p className="mt-2 text-neutral-400">
        Upload one photo of a person. You&apos;ll get 9 shots of the same character from different
        camera angles, generated <span className="text-neutral-200">in parallel</span>. Identity is
        held by the reference image passed into every generation.
      </p>

      <label className="mt-8 block cursor-pointer rounded-xl border-2 border-dashed border-neutral-700 bg-neutral-900/50 p-8 text-center hover:border-indigo-500">
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        />
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="preview" className="mx-auto max-h-64 rounded-lg" />
        ) : (
          <span className="text-neutral-400">Click to choose a photo</span>
        )}
      </label>

      {error && <p className="mt-4 text-sm text-red-400">{error}</p>}

      <button
        onClick={submit}
        disabled={!file || submitting}
        className="mt-6 w-full rounded-lg bg-indigo-600 px-4 py-3 font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {submitting ? "Analyzing scene…" : "Generate 9 shots — 1 credit"}
      </button>
    </div>
  );
}
