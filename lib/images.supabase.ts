import { supabase, BUCKET } from "./supabase";

/**
 * Supabase Storage image store. Uploads to the public `photogen` bucket and
 * returns the public URL (so <img src> works directly and it survives on
 * Vercel). Same signatures as images.local.ts.
 */

function uniqueName(ext: string): string {
  return `${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
}

function contentType(ext: string): string {
  return ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : ext === "svg" ? "image/svg+xml" : "image/jpeg";
}

export async function saveBuffer(buf: Buffer, ext: string): Promise<string> {
  const name = uniqueName(ext);
  const { error } = await supabase()
    .storage.from(BUCKET)
    .upload(name, buf, { contentType: contentType(ext), upsert: false });
  if (error) throw error;
  const { data } = supabase().storage.from(BUCKET).getPublicUrl(name);
  return data.publicUrl;
}

export async function saveBase64(dataB64: string, ext: string): Promise<string> {
  return saveBuffer(Buffer.from(dataB64, "base64"), ext);
}

/** Reads a stored image back into base64 to re-use as a generation reference. */
export async function readAsBase64(publicUrl: string): Promise<{ base64: string; mime: string }> {
  // Path is everything after ".../photogen/"
  const marker = `/${BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  const objectPath = idx >= 0 ? publicUrl.slice(idx + marker.length) : publicUrl;
  const { data, error } = await supabase().storage.from(BUCKET).download(objectPath);
  if (error || !data) throw error ?? new Error("download failed");
  const buf = Buffer.from(await data.arrayBuffer());
  const ext = (objectPath.split(".").pop() || "jpg").toLowerCase();
  return { base64: buf.toString("base64"), mime: contentType(ext) };
}
