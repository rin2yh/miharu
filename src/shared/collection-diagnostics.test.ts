import { describe, expect, it, vi } from "vitest";
import {
  diagnosticStage,
  withCollectionDiagnostics,
  withServiceDiagnostics,
} from "./collection-diagnostics";

describe("collection diagnostics", () => {
  it("does not log when disabled", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(diagnosticStage("parse", "sync", () => 42)).toBe(42);
    expect(log).not.toHaveBeenCalled();
  });

  it("keeps concurrent service progress separate without recording errors or payloads", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = new Error("secret payload");
    await withCollectionDiagnostics("run", () =>
      Promise.all([
        withServiceDiagnostics("a", async () => {
          await diagnosticStage("read", "io", async () => {
            await Promise.resolve();
            return "secret body";
          });
          expect(() =>
            diagnosticStage("parse", "sync", () => {
              throw error;
            }),
          ).toThrow(error);
        }),
        withServiceDiagnostics("b", () => diagnosticStage("read", "io", async () => 1)),
      ]),
    );
    const entries = log.mock.calls.map(([line]) => JSON.parse(line));
    expect(entries.filter((e) => e.serviceId === "a").map((e) => [e.sequence, e.phase])).toEqual([
      [1, "start"],
      [1, "end"],
      [2, "start"],
      [2, "error"],
    ]);
    expect(entries.filter((e) => e.serviceId === "b").map((e) => e.phase)).toEqual([
      "start",
      "end",
    ]);
    expect(JSON.stringify(entries)).not.toContain("secret");
  });

  it("preserves asynchronous rejection", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const error = new Error("private");
    await expect(
      withCollectionDiagnostics("run", () =>
        diagnosticStage("write", "io", () => Promise.reject(error)),
      ),
    ).rejects.toBe(error);
  });
});
