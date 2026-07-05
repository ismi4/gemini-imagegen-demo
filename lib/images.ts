/**
 * Image-store dispatcher. STORE=supabase -> Supabase Storage; else local /public.
 */
import * as local from "./images.local";
import * as remote from "./images.supabase";

const impl = process.env.STORE === "supabase" ? remote : local;

export const saveBuffer = impl.saveBuffer;
export const saveBase64 = impl.saveBase64;
export const readAsBase64 = impl.readAsBase64;
