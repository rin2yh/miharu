import { describe, expect, it, vi } from "vitest";
import {
  createCollectionCheckpoint,
  COLLECTION_DIAGNOSTIC_LOG_LIMIT,
} from "./collection-diagnostics";

describe("collection checkpoints", () => {
  it("caps logs per invocation independently of the number of calls", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const checkpoint = createCollectionCheckpoint("run");
    for (let i = 0; i < 10000; i++) checkpoint("service", "provider");
    expect(log).toHaveBeenCalledTimes(COLLECTION_DIAGNOSTIC_LOG_LIMIT);
    expect(log).toHaveBeenCalledWith({
      event: "collection_checkpoint",
      runId: "run",
      serviceId: "service",
      stage: "provider",
    });
  });

  it("keeps the budgets and identifiers of overlapping runs separate", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const first = createCollectionCheckpoint("a");
    const second = createCollectionCheckpoint("b");
    await Promise.all([
      Promise.resolve().then(() => {
        for (let i = 0; i < 40; i++) first("slack", "provider");
      }),
      Promise.resolve().then(() => second("notion", "complete")),
    ]);
    expect(log.mock.calls.filter(([entry]) => entry.runId === "a")).toHaveLength(32);
    expect(log.mock.calls.filter(([entry]) => entry.runId === "b")).toEqual([
      [{ event: "collection_checkpoint", runId: "b", serviceId: "notion", stage: "complete" }],
    ]);
  });

  it("does not propagate diagnostic output failure into collection", () => {
    vi.spyOn(console, "log").mockImplementation(() => {
      throw new Error("logging failed");
    });
    expect(() => createCollectionCheckpoint("run")("slack", "provider")).not.toThrow();
  });
});
