import { promises as fs } from "fs";
import path from "path";
import type { Job, JobWithShots, Shot, SceneDescription } from "./types";
import type { AngleTemplate } from "./angles";
import { buildAnglePrompt } from "./angles";

/**
 * Local JSON-file store. One file per job, one file per shot.
 *
 * Why per-file: the 9 shot generations run in PARALLEL and each finishes at a
 * different time. If they all read-modified-wrote a single shared job blob
 * they would clobber each other's updates. One file per shot makes each
 * parallel write independent — no lost updates.
 *
 * DEPLOY NOTE: the local filesystem is NOT persistent on Vercel (serverless,
 * ephemeral). For the deployed demo, swap this module for a Supabase-backed
 * implementation with the same exported functions — the schema in README.md
 * mirrors these files 1:1. Nothing else in the app changes.
 */

const DATA_DIR = path.join(process.cwd(), ".data");
const JOBS_DIR = path.join(DATA_DIR, "jobs");
const SHOTS_DIR = path.join(DATA_DIR, "shots");
const CREDITS_FILE = path.join(DATA_DIR, "credits.json");

const STARTING_CREDITS = 100;

async function ensureDirs() {
  await fs.mkdir(JOBS_DIR, { recursive: true });
  await fs.mkdir(SHOTS_DIR, { recursive: true });
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch (e: any) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}

async function writeJson(file: string, data: unknown) {
  await fs.writeFile(file, JSON.stringify(data, null, 2), "utf8");
}

// ---------- Credits ----------

export async function getCredits(): Promise<number> {
  await ensureDirs();
  const c = await readJson<{ balance: number }>(CREDITS_FILE);
  if (c) return c.balance;
  await writeJson(CREDITS_FILE, { balance: STARTING_CREDITS });
  return STARTING_CREDITS;
}

async function deductCredit(): Promise<void> {
  const balance = await getCredits();
  await writeJson(CREDITS_FILE, { balance: Math.max(0, balance - 1) });
}

// ---------- Jobs ----------

const jobFile = (id: string) => path.join(JOBS_DIR, `${id}.json`);
const shotFile = (id: string) => path.join(SHOTS_DIR, `${id}.json`);

/**
 * Create a job. The idempotencyKey IS the job id, and we create the job file
 * with the "wx" flag (fail if it already exists). This is the single-charge
 * guarantee: a double-clicked / retried POST with the same key hits EEXIST,
 * so we return the existing job and DEDUCT NOTHING. The DB/filesystem enforces
 * "one click = one paid action", not hopeful JavaScript.
 */
export async function createJob(
  idempotencyKey: string,
  sourceImageUrl: string,
  angles: AngleTemplate[]
): Promise<{ job: JobWithShots; created: boolean }> {
  await ensureDirs();

  const job: Job = {
    id: idempotencyKey,
    status: "analyzing",
    sourceImageUrl,
    scene: null,
    idempotencyKey,
    createdAt: Date.now(),
  };

  try {
    await fs.writeFile(jobFile(job.id), JSON.stringify(job, null, 2), { flag: "wx" });
  } catch (e: any) {
    if (e.code === "EEXIST") {
      const existing = await getJob(job.id);
      if (existing) return { job: existing, created: false };
    }
    throw e;
  }

  // First time only: charge exactly one credit and create the 9 shot rows.
  await deductCredit();

  const shots: Shot[] = angles.map((angle, i) => ({
    id: `${job.id}-${i}-${angle.id}`,
    jobId: job.id,
    angleId: angle.id,
    angleLabel: angle.label,
    anglePrompt: buildAnglePrompt(null, angle),
    status: "pending",
    imageUrl: null,
    error: null,
  }));
  await Promise.all(shots.map((s) => writeJson(shotFile(s.id), s)));

  return { job: { ...job, shots }, created: true };
}

export async function getJob(id: string): Promise<JobWithShots | null> {
  const job = await readJson<Job>(jobFile(id));
  if (!job) return null;
  const shots = await getShotsForJob(id);
  return { ...job, shots };
}

export async function updateJob(id: string, patch: Partial<Job>): Promise<void> {
  const job = await readJson<Job>(jobFile(id));
  if (!job) return;
  await writeJson(jobFile(id), { ...job, ...patch });
}

export async function setScene(id: string, scene: SceneDescription): Promise<void> {
  await updateJob(id, { scene, status: "generating" });
  // Re-derive each shot's prompt now that we have the scene.
  const shots = await getShotsForJob(id);
  await Promise.all(
    shots.map(async (s) => {
      const { PEOPLE_ANGLES } = await import("./angles");
      const angle = PEOPLE_ANGLES.find((a) => a.id === s.angleId);
      if (angle) await updateShot(s.id, { anglePrompt: buildAnglePrompt(scene, angle) });
    })
  );
}

// ---------- Shots ----------

export async function getShot(id: string): Promise<Shot | null> {
  return readJson<Shot>(shotFile(id));
}

export async function getShotsForJob(jobId: string): Promise<Shot[]> {
  const files = await fs.readdir(SHOTS_DIR).catch(() => []);
  const shots: Shot[] = [];
  for (const f of files) {
    if (!f.startsWith(`${jobId}-`)) continue;
    const s = await readJson<Shot>(path.join(SHOTS_DIR, f));
    if (s && s.jobId === jobId) shots.push(s);
  }
  // Stable order by the numeric index embedded in the id: `${jobId}-${i}-...`
  shots.sort((a, b) => {
    const ai = parseInt(a.id.slice(jobId.length + 1)) || 0;
    const bi = parseInt(b.id.slice(jobId.length + 1)) || 0;
    return ai - bi;
  });
  return shots;
}

export async function updateShot(id: string, patch: Partial<Shot>): Promise<void> {
  const shot = await readJson<Shot>(shotFile(id));
  if (!shot) return;
  await writeJson(shotFile(id), { ...shot, ...patch });
}
