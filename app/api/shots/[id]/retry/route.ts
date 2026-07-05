import { NextRequest, NextResponse } from "next/server";
import { getShot, getJob } from "@/lib/store";
import { readAsBase64 } from "@/lib/images";
import { runShot } from "@/lib/runShot";

export const maxDuration = 60;

/** Retry a single failed shot only — does not touch the others. */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const shot = await getShot(params.id);
  if (!shot) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const job = await getJob(shot.jobId);
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });

  const ref = await readAsBase64(job.sourceImageUrl);
  await runShot(shot, { base64: ref.base64, mime: ref.mime });

  return NextResponse.json(await getShot(params.id));
}
