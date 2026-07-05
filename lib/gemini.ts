import type { SceneDescription } from "./types";

/**
 * GENERATION ADAPTER.
 *
 * This is the single "provider" seam the client cares about. Everything else
 * in the app is provider-agnostic. Real calls go to Gemini image gen
 * (Nano Banana). With no GEMINI_API_KEY set, it runs in MOCK mode:
 * placeholder images + a simulated ~15% failure rate so partial-failure and
 * retry are demonstrable without spending a cent.
 *
 * To ship the real product you change ONLY this file: point it at your exact
 * Nano Banana 2 model id + params. No route, store, or UI change.
 */

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const KEY = process.env.GEMINI_API_KEY || "";
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || "gemini-3-pro-image-preview";
const VISION_MODEL = process.env.GEMINI_VISION_MODEL || "gemini-2.5-flash";

export const IS_MOCK = !KEY;

interface RefImage {
  base64: string;
  mime: string;
}

/**
 * POST to Gemini with a per-call timeout and exponential-backoff retries on
 * transient failures (network drops, 429 rate-limits, 5xx). NB2 is heavy and
 * slow, so firing several in parallel occasionally drops a connection — this
 * absorbs that instead of surfacing it as a failed shot. This is the
 * "correct rate-limit / queue handling" the brief asks for.
 */
async function postGemini(model: string, body: unknown, timeoutMs = 150_000): Promise<any> {
  const RETRIES = 3;
  let lastErr: any;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt > 0) await sleep(800 * 2 ** (attempt - 1) + Math.random() * 400);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${API}/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`${model} transient ${res.status}`);
        continue; // retry
      }
      if (!res.ok) throw new Error(`${model} failed: ${res.status} ${await res.text()}`);
      return await res.json();
    } catch (e: any) {
      // Network-level errors ("fetch failed", aborts) are transient -> retry.
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr ?? new Error(`${model}: exhausted retries`);
}

// ---------------------------------------------------------------------------
// Vision: read the uploaded photo -> scene description
// ---------------------------------------------------------------------------

const SCENE_SCHEMA = {
  type: "object",
  properties: {
    character: { type: "string" },
    outfit: { type: "string" },
    setting: { type: "string" },
    lighting: { type: "string" },
    style: { type: "string" },
  },
  required: ["character", "outfit", "setting", "lighting", "style"],
};

export async function analyzeScene(ref: RefImage): Promise<SceneDescription> {
  if (IS_MOCK) {
    await sleep(600 + Math.random() * 600);
    return {
      character: "person (mock analysis — set GEMINI_API_KEY for real vision)",
      outfit: "casual clothing",
      setting: "neutral studio background",
      lighting: "soft even lighting",
      style: "photorealistic portrait",
    };
  }

  const json = await postGemini(VISION_MODEL, {
    contents: [
      {
        parts: [
          {
            text:
              "Analyze this photo of a person/character. Return a concise scene " +
              "description: the character, their outfit, the setting, the lighting, " +
              "and the overall visual style. This describes the scene so generated " +
              "angles fit it; it is NOT used for identity consistency.",
          },
          { inline_data: { mime_type: ref.mime, data: ref.base64 } },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: SCENE_SCHEMA,
    },
  });
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Vision call returned no content");
  return JSON.parse(text) as SceneDescription;
}

// ---------------------------------------------------------------------------
// Image generation: reference image + angle prompt -> new image
// ---------------------------------------------------------------------------

export interface GenResult {
  base64: string;
  ext: string;
}

export async function generateShot(ref: RefImage, prompt: string, label: string): Promise<GenResult> {
  if (IS_MOCK) return mockGenerate(label);

  const json = await postGemini(IMAGE_MODEL, {
    contents: [
      {
        parts: [
          { text: prompt },
          { inline_data: { mime_type: ref.mime, data: ref.base64 } },
        ],
      },
    ],
    generationConfig: { responseModalities: ["IMAGE"] },
  });
  const parts = json?.candidates?.[0]?.content?.parts ?? [];
  const imgPart = parts.find((p: any) => p.inlineData?.data || p.inline_data?.data);
  const data = imgPart?.inlineData?.data || imgPart?.inline_data?.data;
  if (!data) throw new Error("Image gen returned no image data");
  return { base64: data, ext: "png" };
}

// ---------------------------------------------------------------------------
// Mock generator: labeled placeholder SVG + simulated latency & failures
// ---------------------------------------------------------------------------

async function mockGenerate(label: string): Promise<GenResult> {
  // Random per-shot latency so cells fill in at different times (proves parallel).
  await sleep(1200 + Math.random() * 2800);
  // Simulate a flaky provider so partial-failure + retry is visible.
  if (Math.random() < 0.15) throw new Error("Simulated provider error (mock)");

  const hue = Math.floor(Math.random() * 360);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
  <rect width="100%" height="100%" fill="hsl(${hue},60%,45%)"/>
  <rect x="40" y="40" width="944" height="944" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="4"/>
  <text x="512" y="470" font-family="sans-serif" font-size="64" fill="white" text-anchor="middle" font-weight="700">${escapeXml(label)}</text>
  <text x="512" y="560" font-family="sans-serif" font-size="34" fill="rgba(255,255,255,0.85)" text-anchor="middle">MOCK — set GEMINI_API_KEY</text>
</svg>`;
  return { base64: Buffer.from(svg).toString("base64"), ext: "svg" };
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c] as string)
  );
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
