import { NextRequest, NextResponse } from "next/server";
import { createJob, setScene } from "@/lib/store";
import { saveBuffer, readAsBase64 } from "@/lib/images";
import { analyzeScene } from "@/lib/gemini";
import { PEOPLE_ANGLES } from "@/lib/angles";

export const maxDuration = 60;

/**
 * Step 1: upload + scene analysis.
 * - Persists the uploaded reference image.
 * - Creates the job (single-charge guarded by idempotencyKey in the store).
 * - Runs the real vision call and stores the scene description.
 */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  const idempotencyKey = String(form.get("idempotencyKey") || "");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
  }
  if (!idempotencyKey) {
    return NextResponse.json({ error: "Missing idempotencyKey" }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const sourceImageUrl = await saveBuffer(buf, ext);

  const { job, created } = await createJob(idempotencyKey, sourceImageUrl, PEOPLE_ANGLES);

  // Duplicate submit (double-click / retry): return existing job, no re-charge.
  if (!created) {
    return NextResponse.json({ jobId: job.id, duplicate: true });
  }

  // Real vision step -> scene description used to fit the 9 angle prompts.
  try {
    const ref = await readAsBase64(sourceImageUrl);
    const scene = await analyzeScene({ base64: ref.base64, mime: ref.mime });
    await setScene(job.id, scene);
  } catch (e: any) {
    // If vision fails, still proceed — reference image alone holds consistency.
    await setScene(job.id, {
      character: "person",
      outfit: "as in reference",
      setting: "as in reference",
      lighting: "as in reference",
      style: "photorealistic",
    });
  }

  return NextResponse.json({ jobId: job.id, duplicate: false });
}
