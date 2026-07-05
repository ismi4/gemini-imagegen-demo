/**
 * Store dispatcher. Picks the persistence backend from STORE:
 *   STORE=supabase -> Postgres + Storage (deploy / Vercel)
 *   otherwise      -> local JSON files (dev only, not Vercel-safe)
 *
 * Every route/component imports from here and is backend-agnostic.
 */
import * as local from "./store.local";
import * as remote from "./store.supabase";

const impl = process.env.STORE === "supabase" ? remote : local;

export const getCredits = impl.getCredits;
export const createJob = impl.createJob;
export const getJob = impl.getJob;
export const updateJob = impl.updateJob;
export const setScene = impl.setScene;
export const getShot = impl.getShot;
export const getShotsForJob = impl.getShotsForJob;
export const updateShot = impl.updateShot;
