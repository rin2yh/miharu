import { describe, expect, it, vi } from "vitest";
import worker from "./index";
import { collectAtScheduledTime } from "./cron/collect-status";

vi.mock("./cron/collect-status", () => ({
  collectAtScheduledTime: vi.fn<typeof collectAtScheduledTime>(),
}));

describe("scheduled worker entry", () => {
  it.each([
    { environment: undefined, diagnostics: undefined, expectedCheckpoint: undefined },
    { environment: "production", diagnostics: "1", expectedCheckpoint: expect.any(Function) },
    { environment: "production", diagnostics: "0", expectedCheckpoint: undefined },
  ])(
    "keeps collection alive with environment $environment and diagnostics $diagnostics",
    ({ environment, diagnostics, expectedCheckpoint }) => {
      const completion = Promise.resolve();
      vi.mocked(collectAtScheduledTime).mockReturnValue(completion);
      const waitUntil = vi.fn<ExecutionContext["waitUntil"]>();
      const database = {} as D1Database;
      worker.scheduled(
        { scheduledTime: 1_793_401_200_000 } as ScheduledController,
        {
          DB: database,
          COLLECTION_ALERT_STATE: {} as KVNamespace,
          FRESHNESS_WARNING_SECONDS: "180",
          DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/123/test-token",
          ENVIRONMENT: environment,
          COLLECTION_DIAGNOSTICS: diagnostics,
        },
        { waitUntil } as unknown as ExecutionContext,
      );
      expect(collectAtScheduledTime).toHaveBeenCalledExactlyOnceWith(
        database,
        1_793_401_200_000,
        expect.objectContaining({
          environment: environment ?? "local",
          checkpoint: expectedCheckpoint,
          sender: expect.objectContaining({ enabled: true }),
          alertState: expect.objectContaining({
            get: expect.any(Function),
            put: expect.any(Function),
            delete: expect.any(Function),
          }),
          incidentAlertState: expect.objectContaining({
            get: expect.any(Function),
            put: expect.any(Function),
          }),
        }),
      );
      expect(waitUntil).toHaveBeenCalledExactlyOnceWith(completion);
    },
  );
});
