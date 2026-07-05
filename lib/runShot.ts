import { generateShot } from "./gemini";
import { saveBase64 } from "./images";
import { updateShot } from "./store";
import type { Shot } from "./types";

/**
 * Runs a single shot end to end and persists its own result independently.
 * Used by both the parallel fan-out and the single-shot retry. It NEVER
 * throws — a failure is written to that one shot's row as status "error", so
 * one bad shot can't reject the whole batch (partial-failure handling).
 */
export async function runShot(shot: Shot, ref: { base64: string; mime: string }): Promise<void> {
  await updateShot(shot.id, { status: "generating", error: null });
  try {
    const { base64, ext } = await generateShot(ref, shot.anglePrompt, shot.angleLabel);
    const imageUrl = await saveBase64(base64, ext);
    await updateShot(shot.id, { status: "done", imageUrl, error: null });
  } catch (e: any) {
    await updateShot(shot.id, { status: "error", error: e?.message ?? "generation failed" });
  }
}
