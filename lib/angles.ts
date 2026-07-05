import type { SceneDescription } from "./types";

/**
 * The 9 camera angles for the "people / characters" category.
 *
 * NOTE ON SCOPE: In the real product these polished angle prompts are
 * PROVIDED BY THE CLIENT. These are placeholders that demonstrate the
 * mechanic. They live in a config array (keyed by category) precisely so
 * that adding future categories (products, scenes) is a data change, not a
 * code change.
 */
export interface AngleTemplate {
  id: string;
  label: string;
  /** Camera/shot instruction appended to the scene description. */
  instruction: string;
}

export const PEOPLE_ANGLES: AngleTemplate[] = [
  { id: "front", label: "Front, eye level", instruction: "front-facing shot at eye level, symmetrical framing" },
  { id: "three-quarter-left", label: "3/4 left", instruction: "three-quarter view from the left side" },
  { id: "three-quarter-right", label: "3/4 right", instruction: "three-quarter view from the right side" },
  { id: "profile-left", label: "Left profile", instruction: "full left profile side view" },
  { id: "low-angle", label: "Low angle", instruction: "dramatic low camera angle looking up at the subject" },
  { id: "high-angle", label: "High angle", instruction: "high camera angle looking down at the subject" },
  { id: "close-up", label: "Close-up", instruction: "tight close-up on the face, shallow depth of field" },
  { id: "full-body", label: "Full body", instruction: "full-body wide shot showing the whole figure" },
  { id: "over-shoulder", label: "Over-the-shoulder", instruction: "over-the-shoulder shot from behind the subject" },
];

/** Categories map so new ones (products, scenes) drop in without code changes. */
export const ANGLES_BY_CATEGORY: Record<string, AngleTemplate[]> = {
  people: PEOPLE_ANGLES,
};

/**
 * Build the per-shot generation prompt.
 * Consistency is held by the REFERENCE IMAGE passed into every generation —
 * this text only makes the angle fit the specific scene.
 */
export function buildAnglePrompt(scene: SceneDescription | null, angle: AngleTemplate): string {
  const desc = scene
    ? `Subject: ${scene.character}. Wearing: ${scene.outfit}. Setting: ${scene.setting}. Lighting: ${scene.lighting}. Style: ${scene.style}.`
    : "Preserve the exact subject, outfit, setting, and style from the reference image.";

  return [
    "Generate a new photo of the SAME character as the reference image.",
    "Preserve identity exactly: face, hairstyle, outfit, colors, and setting must match the reference.",
    desc,
    `Camera: ${angle.instruction}.`,
    "Photorealistic, high resolution (~2K), consistent lighting and style.",
  ].join(" ");
}
