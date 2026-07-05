import type { Job, JobWithShots, Shot, SceneDescription } from "./types";
import type { AngleTemplate } from "./angles";
import { buildAnglePrompt, PEOPLE_ANGLES } from "./angles";
import { supabase } from "./supabase";

/**
 * Supabase-backed store. Same exported surface as store.local.ts, so the
 * dispatcher (store.ts) can pick either one with zero changes elsewhere.
 *
 * Single-charge guard: the job id IS the idempotency key and the primary key.
 * A duplicate submit fails the insert with unique_violation (23505) → we
 * return the existing job and charge nothing. Postgres enforces it, not JS.
 */

// ---- row <-> domain mappers (snake_case <-> camelCase) ----

function toJob(r: any): Job {
  return {
    id: r.id,
    status: r.status,
    sourceImageUrl: r.source_image_url,
    scene: r.scene ?? null,
    idempotencyKey: r.id,
    createdAt: r.created_at ? new Date(r.created_at).getTime() : 0,
  };
}

function toShot(r: any): Shot {
  return {
    id: r.id,
    jobId: r.job_id,
    angleId: r.angle_id,
    angleLabel: r.angle_label,
    anglePrompt: r.angle_prompt,
    status: r.status,
    imageUrl: r.image_url ?? null,
    error: r.error ?? null,
  };
}

// ---------- Credits ----------

export async function getCredits(): Promise<number> {
  const { data } = await supabase().from("credits").select("balance").eq("id", 1).single();
  return data?.balance ?? 0;
}

async function deductCredit(): Promise<void> {
  // Read-modify-write. The one-charge-per-job guarantee is enforced by the
  // jobs primary key above; this only maintains the displayed balance.
  const balance = await getCredits();
  await supabase().from("credits").update({ balance: Math.max(0, balance - 1) }).eq("id", 1);
}

// ---------- Jobs ----------

export async function createJob(
  idempotencyKey: string,
  sourceImageUrl: string,
  angles: AngleTemplate[]
): Promise<{ job: JobWithShots; created: boolean }> {
  const sb = supabase();

  const { data, error } = await sb
    .from("jobs")
    .insert({ id: idempotencyKey, status: "analyzing", source_image_url: sourceImageUrl })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") {
      // Duplicate key -> existing job, no charge.
      const existing = await getJob(idempotencyKey);
      if (existing) return { job: existing, created: false };
    }
    throw error;
  }

  // First time only: charge one credit, insert the 9 shot rows.
  await deductCredit();

  const rows = angles.map((angle, i) => ({
    id: `${idempotencyKey}-${i}-${angle.id}`,
    job_id: idempotencyKey,
    idx: i,
    angle_id: angle.id,
    angle_label: angle.label,
    angle_prompt: buildAnglePrompt(null, angle),
    status: "pending",
  }));
  await sb.from("shots").insert(rows);

  const job = toJob(data);
  return { job: { ...job, shots: rows.map(toShot) }, created: true };
}

export async function getJob(id: string): Promise<JobWithShots | null> {
  const { data: job } = await supabase().from("jobs").select("*").eq("id", id).single();
  if (!job) return null;
  const shots = await getShotsForJob(id);
  return { ...toJob(job), shots };
}

export async function updateJob(id: string, patch: Partial<Job>): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.scene !== undefined) row.scene = patch.scene;
  if (patch.sourceImageUrl !== undefined) row.source_image_url = patch.sourceImageUrl;
  if (Object.keys(row).length) await supabase().from("jobs").update(row).eq("id", id);
}

export async function setScene(id: string, scene: SceneDescription): Promise<void> {
  await updateJob(id, { scene, status: "generating" });
  const shots = await getShotsForJob(id);
  await Promise.all(
    shots.map((s) => {
      const angle = PEOPLE_ANGLES.find((a) => a.id === s.angleId);
      return angle ? updateShot(s.id, { anglePrompt: buildAnglePrompt(scene, angle) }) : null;
    })
  );
}

// ---------- Shots ----------

export async function getShot(id: string): Promise<Shot | null> {
  const { data } = await supabase().from("shots").select("*").eq("id", id).single();
  return data ? toShot(data) : null;
}

export async function getShotsForJob(jobId: string): Promise<Shot[]> {
  const { data } = await supabase()
    .from("shots")
    .select("*")
    .eq("job_id", jobId)
    .order("idx", { ascending: true });
  return (data ?? []).map(toShot);
}

export async function updateShot(id: string, patch: Partial<Shot>): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.imageUrl !== undefined) row.image_url = patch.imageUrl;
  if (patch.error !== undefined) row.error = patch.error;
  if (patch.anglePrompt !== undefined) row.angle_prompt = patch.anglePrompt;
  if (Object.keys(row).length) await supabase().from("shots").update(row).eq("id", id);
}
