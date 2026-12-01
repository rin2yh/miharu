import type { CollectionCheckpoint } from "../shared/collection-diagnostics";
import { notifyUnknownIncidents, type IncidentAlertStateStore } from "./unknown-incident-alerts";
import { SERVICES, type ServiceConfig } from "../shared/config/services";
import { createD1Store, type CollectionStore } from "../shared/store";
import type { CollectionAlertStateStore } from "../shared/collection-alert-state";
import { collectAll, type SnapshotFetcher } from "./collector";
import {
  notifyCollectionFailure,
  notifyCollectionRecovery,
  reportCriticalAlert,
  type CollectionAlertSender,
} from "./collection-alerts";
import { getErrorDiagnostics } from "./error-diagnostics";

interface ScheduledCollectionStore extends CollectionStore {
  pruneHistory(now: Date): Promise<void>;
}

export interface ScheduledCollectionOptions {
  checkpoint?: CollectionCheckpoint;
  sender?: CollectionAlertSender;
  alertState?: CollectionAlertStateStore;
  incidentAlertState?: IncidentAlertStateStore;
  environment: string;
  services?: ServiceConfig[];
  fetcher?: SnapshotFetcher;
  storeFactory?: (database: D1Database) => ScheduledCollectionStore;
}

export async function collectAtScheduledTime(
  database: D1Database,
  scheduledTime: number,
  options: ScheduledCollectionOptions = { environment: "local" },
): Promise<void> {
  const observedAt = new Date(scheduledTime).toISOString();

  try {
    const store = (options.storeFactory ?? createD1Store)(database);
    const alertSender = options.sender?.enabled ? options.sender : undefined;
    const alertState = alertSender ? options.alertState : undefined;
    await collectAll(options.services ?? SERVICES, observedAt, store, options.fetcher, {
      checkpoint: options.checkpoint,
      environment: options.environment,
      onCollectionFailure:
        alertSender && alertState
          ? (service, failedAt, errorCode, errorType, errorMessage, errorCause, errorCategory) =>
              notifyCollectionFailure(
                alertState,
                alertSender,
                service,
                failedAt,
                errorCode,
                errorType,
                options.environment,
                errorMessage,
                errorCause,
                errorCategory,
              )
          : undefined,
      onCollectionSuccess: async (service, succeededAt, snapshot) => {
        if (alertSender && options.incidentAlertState) {
          await notifyUnknownIncidents(
            options.incidentAlertState,
            alertSender,
            service,
            snapshot.incidents,
            succeededAt,
            options.environment,
          );
        }
        if (alertSender && alertState) {
          await notifyCollectionRecovery(
            alertState,
            alertSender,
            service,
            succeededAt,
            options.environment,
          );
        }
      },
      onPersistenceFailure: async (service, error) => {
        const diagnostics = getErrorDiagnostics(error);
        const isD1Error = diagnostics.errorCategory === "D1";
        await reportCriticalAlert(options.sender, {
          kind: isD1Error ? "persistence_failure" : "cron_failure",
          serviceId: service.id,
          serviceName: service.name,
          errorCode: isD1Error
            ? "d1_persistence_error"
            : `collection_${diagnostics.errorCategory.toLowerCase()}_error`,
          ...diagnostics,
          occurredAt: observedAt,
          environment: options.environment,
        });
      },
    });

    if (new Date(scheduledTime).getUTCMinutes() % 15 === 0) {
      try {
        options.checkpoint?.("cron", "prune_history");
        await store.pruneHistory(new Date(scheduledTime));
        options.checkpoint?.("cron", "prune_complete");
      } catch (error) {
        await reportCriticalAlert(options.sender, {
          kind: "persistence_failure",
          serviceId: "miharu-d1",
          serviceName: "miharu D1",
          errorCode: "d1_persistence_error",
          ...getErrorDiagnostics(error),
          errorCategory: "D1",
          occurredAt: observedAt,
          environment: options.environment,
        });
      }
    }
  } catch (error) {
    await reportCriticalAlert(options.sender, {
      kind: "cron_failure",
      serviceId: "miharu-cron",
      serviceName: "miharu Cron",
      errorCode: "cron_execution_error",
      ...getErrorDiagnostics(error),
      errorCategory: "cron",
      occurredAt: observedAt,
      environment: options.environment,
    });
  }
}
