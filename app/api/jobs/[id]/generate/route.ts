import { NextRequest, NextResponse } from "next/server";
import pLimit from "p-limit";
import { getJob } from "@/lib/store";
import { readAsBase64 } from "@/lib/images";
import { runShot } from "@/lib/runShot";

export const maxDuration = 60;

// Cap concurrent calls so we run in PARALLEL but stay within provider rate
// limits. NB2 (Gemini 3 Pro Image) is heavy and preview quotas are low, so 3
// keeps us fast without tripping rate limits. Raise once on a paid quota.
const CONCURRENCY = 3;

/**
 * Step 2: fan out the 9 generations in PARALLEL.
 *
 * Each shot resolves independently (runShot never throws). We use
 * Promise.allSettled so 1-2 failures never break the batch. Total wall-clock
 * is the SLOWEST shot (capped by CONCURRENCY), not the sum of all nine.
 *
 * Only "pending" shots are processed, so calling this twice is a no-op the
 * second time — no duplicate work, no duplicate charge.
 */
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const job = await getJob(params.id);
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const ref = await readAsBase64(job.sourceImageUrl);
  const pending = job.shots.filter((s) => s.status === "pending");

  const limit = pLimit(CONCURRENCY);
  await Promise.allSettled(
    pending.map((shot) => limit(() => runShot(shot, { base64: ref.base64, mime: ref.mime })))
  );

  const after = await getJob(params.id);
  return NextResponse.json(after);
}
