export type JobStatus = "analyzing" | "generating" | "done";
export type ShotStatus = "pending" | "generating" | "done" | "error";

export interface SceneDescription {
  character: string;
  outfit: string;
  setting: string;
  lighting: string;
  style: string;
}

export interface Shot {
  id: string;
  jobId: string;
  angleId: string;
  angleLabel: string;
  anglePrompt: string;
  status: ShotStatus;
  imageUrl: string | null;
  error: string | null;
}

export interface Job {
  id: string;
  status: JobStatus;
  sourceImageUrl: string;
  scene: SceneDescription | null;
  idempotencyKey: string;
  createdAt: number;
}

export interface JobWithShots extends Job {
  shots: Shot[];
}
