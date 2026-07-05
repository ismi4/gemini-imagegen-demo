import { promises as fs } from "fs";
import path from "path";

/**
 * Saves images to /public/uploads so they are servable at /uploads/<name>.
 * DEPLOY NOTE: on Vercel this becomes Supabase Storage; same call signature.
 */
const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

async function ensureUploads() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

export async function saveBuffer(buf: Buffer, ext: string): Promise<string> {
  await ensureUploads();
  const name = `${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
  await fs.writeFile(path.join(UPLOADS_DIR, name), buf);
  return `/uploads/${name}`;
}

export async function saveBase64(dataB64: string, ext: string): Promise<string> {
  return saveBuffer(Buffer.from(dataB64, "base64"), ext);
}

/** Reads a /uploads/<name> URL back into a base64 string for re-use as a reference. */
export async function readAsBase64(publicUrl: string): Promise<{ base64: string; mime: string }> {
  const rel = publicUrl.replace(/^\/uploads\//, "");
  const buf = await fs.readFile(path.join(UPLOADS_DIR, rel));
  const ext = path.extname(rel).slice(1).toLowerCase();
  const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return { base64: buf.toString("base64"), mime };
}
