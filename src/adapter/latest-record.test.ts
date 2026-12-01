import { describe, expect, it } from "vitest";
import { latestRecord } from "./latest-record";

describe("latestRecord", () => {
  it.each([
    [],
    [null, 1, "text"],
    [{ at: "bad" }, { at: "also bad" }],
    [{ at: "2026-01-01" }, { at: "2026-01-01" }],
    [{ at: "1960-01-01" }, { at: "bad" }],
    [{ at: "2026-03-01" }, { at: "2026-02-01" }, { at: "2026-04-01" }],
  ])("matches stable sorting for %j", (...values) => {
    const records = values.filter(
      (value): value is { at: string } =>
        typeof value === "object" && value !== null && "at" in value,
    );
    const before = [...values];
    const expected = records.toSorted(
      (a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0),
    )[0];
    expect(latestRecord(values, (row) => row.at)).toBe(expected);
    expect(values).toEqual(before);
  });
});
