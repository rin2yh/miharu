export type CollectionStage =
  | "provider"
  | "save_success"
  | "save_failure"
  | "notification"
  | "complete"
  | "prune_history"
  | "prune_complete";

export type CollectionCheckpoint = (serviceId: string, stage: CollectionStage) => void;

// Hard cap per invocation, independent of response size and incident count.
export const COLLECTION_DIAGNOSTIC_LOG_LIMIT = 32;

export function createCollectionCheckpoint(runId: string): CollectionCheckpoint {
  let emitted = 0;
  return (serviceId, stage) => {
    if (emitted >= COLLECTION_DIAGNOSTIC_LOG_LIMIT) return;
    emitted++;
    // Progress only: no payloads, URLs, error details, or CPU duration claims.
    // Pass structured data directly, avoiding application-side serialization.
    try {
      console.log({ event: "collection_checkpoint", runId, serviceId, stage });
    } catch {
      // Diagnostics must not prevent persistence or notification.
    }
  };
}
