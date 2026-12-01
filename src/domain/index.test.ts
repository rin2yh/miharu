import { describe, expect, it } from "vitest";
import { normalizeStatus } from "./index";

describe("normalizeStatus", () => {
  it.each([
    ["ok", "operational"],
    ["none", "operational"],
    ["operational", "operational"],
    ["minor", "degraded_performance"],
    ["degraded_performance", "degraded_performance"],
    ["major", "partial_outage"],
    ["partial_outage", "partial_outage"],
    ["critical", "major_outage"],
    ["major_outage", "major_outage"],
    ["under_maintenance", "under_maintenance"],
    ["up", "operational"],
    ["degraded", "degraded_performance"],
    ["partial", "partial_outage"],
    ["down", "major_outage"],
    ["maintenance", "under_maintenance"],
    ["  OK  ", "operational"],
    ["partial-outage", "partial_outage"],
    ["under maintenance", "under_maintenance"],
    ["active", "unknown"],
    [null, "unknown"],
  ] as const)("maps %s into %s", (source, expected) => {
    expect(normalizeStatus(source)).toBe(expected);
  });
});
