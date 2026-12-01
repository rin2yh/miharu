import { asRecord } from "./shared";

/** Matches a stable descending date sort: invalid dates count as zero, and ties keep the first. */
export function latestRecord(
  values: unknown[],
  timestamp: (record: Record<string, unknown>) => unknown,
): Record<string, unknown> | undefined {
  let latest: Record<string, unknown> | undefined;
  let latestTime = -Infinity;
  for (const value of values) {
    const record = asRecord(value);
    if (!record) continue;
    const time = Date.parse(String(timestamp(record) ?? "")) || 0;
    if (time > latestTime) {
      latest = record;
      latestTime = time;
    }
  }
  return latest;
}
