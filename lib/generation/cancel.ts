/** Thrown when a queued/processing video is cancelled by the user. */
export class JobCancelledError extends Error {
  constructor(message = "Job cancelled by user.") {
    super(message);
    this.name = "JobCancelledError";
  }
}

export function isJobCancelled(error: unknown): boolean {
  return (
    error instanceof JobCancelledError ||
    (error instanceof Error && error.name === "JobCancelledError")
  );
}
