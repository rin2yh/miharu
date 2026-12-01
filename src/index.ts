import { withCollectionDiagnostics } from "./shared/collection-diagnostics";
import { createKvIncidentAlertStateStore } from "./cron/unknown-incident-alerts";
import { collectAtScheduledTime } from "./cron/collect-status";
import { createDiscordAlertSender } from "./cron/collection-alerts";
import { createKvCollectionAlertStateStore } from "./shared/collection-alert-state";
import { createStatusRoutes } from "./web/routes/api/status";

interface Env {
  DB: D1Database;
  COLLECTION_ALERT_STATE: KVNamespace;
  FRESHNESS_WARNING_SECONDS: string;
  DISCORD_WEBHOOK_URL?: string;
  ENVIRONMENT?: string;
  COLLECTION_DIAGNOSTICS?: string;
}

const app = createStatusRoutes();

export default {
  fetch: app.fetch,
  scheduled(controller: ScheduledController, env: Env, context: ExecutionContext) {
    const sender = createDiscordAlertSender({
      webhookUrl: env.DISCORD_WEBHOOK_URL,
    });
    const collect = () =>
      collectAtScheduledTime(env.DB, controller.scheduledTime, {
        alertState: createKvCollectionAlertStateStore(env.COLLECTION_ALERT_STATE),
        incidentAlertState: createKvIncidentAlertStateStore(env.COLLECTION_ALERT_STATE),
        sender,
        environment: env.ENVIRONMENT ?? "local",
      });
    context.waitUntil(
      env.COLLECTION_DIAGNOSTICS === "1"
        ? withCollectionDiagnostics(crypto.randomUUID(), collect)
        : collect(),
    );
  },
} satisfies ExportedHandler<Env>;
