import { expect, it, vi } from "vitest";
import {
  createKvCollectionAlertStateStore,
  type CollectionAlertState,
} from "./collection-alert-state";

it("keeps alert states independent across services and deletes only the selected service", async () => {
  const values = new Map<string, string>();
  const namespace = {
    get: async (key: string) => JSON.parse(values.get(key) ?? "null"),
    put: async (key: string, value: string) => {
      values.set(key, value);
    },
    delete: async (key: string) => {
      values.delete(key);
    },
  };
  const store = createKvCollectionAlertStateStore(namespace as unknown as KVNamespace);
  const state: CollectionAlertState = {
    consecutiveFailures: 3,
    firstFailedAt: "2026-12-01T00:00:00.000Z",
    lastFailedAt: "2026-12-01T00:02:00.000Z",
    errorCode: "provider_error",
    errorType: "ProviderError",
    notified: true,
  };
  const other = { ...state, consecutiveFailures: 1, notified: false };
  expect(await store.get("github")).toBeNull();
  await store.put("github", state);
  await store.put("slack", other);
  expect(await store.get("github")).toEqual(state);
  expect(await store.get("slack")).toEqual(other);
  await store.delete("github");
  expect(await store.get("github")).toBeNull();
  expect(await store.get("slack")).toEqual(other);
});

it("propagates KV write failures so callers can report a failed state update", async () => {
  const failure = new Error("KV unavailable");
  const namespace = { delete: vi.fn<KVNamespace["delete"]>().mockRejectedValue(failure) };
  const store = createKvCollectionAlertStateStore(namespace as unknown as KVNamespace);
  await expect(store.delete("github")).rejects.toBe(failure);
});
