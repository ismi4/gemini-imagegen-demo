import { NextRequest, NextResponse } from "next/server";
import { getJob } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Reload-safe read: the whole grid state comes from here, so refreshing the
 * page mid-generation shows the exact same in-progress result. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const job = await getJob(params.id);
  if (!job) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(job);
}
