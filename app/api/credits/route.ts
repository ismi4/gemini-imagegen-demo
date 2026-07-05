import { NextResponse } from "next/server";
import { getCredits } from "@/lib/store";

// Never prerender/cache: the balance changes at runtime.
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ balance: await getCredits() });
}
