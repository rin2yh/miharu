import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import type { NormalizedIncident, ProviderSnapshot } from "../domain";
import { INCIDENT_HISTORY_DISPLAY_LIMIT, SERVICES } from "./config/services";
import { createD1Store, parseComponents } from "./store";

const service = SERVICES.find(({ id }) => id === "github");
const slackService = SERVICES.find(({ id }) => id === "slack");

if (!service || !slackService) throw new Error("Test service configuration is missing");

const testEnv = env as typeof env & { TEST_MIGRATIONS: D1Migration[] };

beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, testEnv.TEST_MIGRATIONS);
});

describe("parseComponents", () => {
  it.each([
    { input: '["api",4,null,"web"]', expected: ["api", "web"] },
    { input: "{}", expected: [] },
    { input: "invalid JSON", expected: [] },
  ])("parses component JSON safely: $input", ({ input, expected }) => {
    expect(parseComponents(input)).toEqual(expected);
  });
});

describe("createD1Store with local D1", () => {
  it("persists a successful status, components, incident, and opened event", async () => {
    const store = createD1Store(env.DB);

    await store.saveSuccess(service, snapshot(), "2026-10-01T05:00:00.000Z");

    const statuses = await selectRows(
      `SELECT service_id, status, source_status, summary, last_checked_at,
        last_success_at, last_error_at, error_code FROM service_status`,
    );
    expect(statuses).toEqual([
      {
        service_id: "github",
        status: "partial_outage",
        source_status: "major_outage",
        summary: "Partial disruption",
        last_checked_at: "2026-10-01T05:00:00.000Z",
        last_success_at: "2026-10-01T05:00:00.000Z",
        last_error_at: null,
        error_code: null,
      },
    ]);

    const components = await selectRows(
      `SELECT id, name, status FROM service_components ORDER BY id`,
    );
    expect(components).toEqual([
      { id: "api", name: "API", status: "partial_outage" },
      { id: "web", name: "Web", status: "operational" },
    ]);

    const incidents = await selectRows(
      `SELECT id, title, lifecycle, revision, component_ids_json, components_json
        FROM incidents`,
    );
    expect(incidents).toEqual([
      {
        id: "incident-1",
        title: "API requests are failing",
        lifecycle: "active",
        revision: 1,
        component_ids_json: '["api"]',
        components_json: '["API"]',
      },
    ]);

    const events = await selectRows(
      `SELECT id, event_kind, incident_id, detected_at FROM incident_events`,
    );
    expect(events).toEqual([
      {
        id: '["github","incident-1",1]',
        event_kind: "opened",
        incident_id: "incident-1",
        detected_at: "2026-10-01T05:00:00.000Z",
      },
    ]);
    await expect(store.getDashboardRows()).resolves.toMatchObject({
      statusRows: [
        {
          serviceId: "github",
          status: "partial_outage",
          lastSuccessAt: "2026-10-01T05:00:00.000Z",
        },
      ],
      componentRows: [{ id: "api" }, { id: "web" }],
      incidentRows: [{ id: "incident-1", revision: 1, lifecycle: "active" }],
      eventRows: [{ id: '["github","incident-1",1]', eventKind: "opened" }],
    });
    await expect(store.getUnresolvedIncidents("github")).resolves.toMatchObject([
      { id: "incident-1", revision: 1, componentIds: ["api"], components: ["API"] },
    ]);
  });

  it("increments revision on change and does not add an event for a repeat snapshot", async () => {
    const store = createD1Store(env.DB);
    const original = snapshot();
    const updated = snapshot({
      incidents: [
        incident({
          title: "API requests are recovering",
          body: "The error rate is decreasing.",
          state: "monitoring",
          sourceStatus: "monitoring",
        }),
      ],
    });

    await store.saveSuccess(service, original, "2026-10-01T05:00:00.000Z");
    await store.saveSuccess(service, updated, "2026-10-01T05:01:00.000Z");

    let persisted = await selectRows(
      `SELECT title, revision, last_observed_at FROM incidents WHERE id = 'incident-1'`,
    );
    expect(persisted).toEqual([
      {
        title: "API requests are recovering",
        revision: 2,
        last_observed_at: "2026-10-01T05:01:00.000Z",
      },
    ]);
    await expect(
      selectRows(`SELECT event_kind, id FROM incident_events ORDER BY detected_at`),
    ).resolves.toEqual([
      { event_kind: "opened", id: '["github","incident-1",1]' },
      { event_kind: "updated", id: '["github","incident-1",2]' },
    ]);

    await store.saveSuccess(service, updated, "2026-10-01T05:02:00.000Z");

    persisted = await selectRows(
      `SELECT title, revision, last_observed_at FROM incidents WHERE id = 'incident-1'`,
    );
    expect(persisted).toEqual([
      {
        title: "API requests are recovering",
        revision: 2,
        last_observed_at: "2026-10-01T05:01:00.000Z",
      },
    ]);
    expect(await selectRows(`SELECT id FROM incident_events`)).toHaveLength(2);
  });

  it("preserves the last successful status after a fetch failure", async () => {
    const store = createD1Store(env.DB);

    await store.saveSuccess(service, snapshot(), "2026-10-01T05:00:00.000Z");
    await store.saveFailure(service, "2026-10-01T05:01:00.000Z", "timeout");

    const statuses = await selectRows(
      `SELECT status, source_status, summary, last_checked_at, last_success_at,
        last_error_at, error_code FROM service_status WHERE service_id = 'github'`,
    );
    expect(statuses).toEqual([
      {
        status: "partial_outage",
        source_status: "major_outage",
        summary: "Partial disruption",
        last_checked_at: "2026-10-01T05:01:00.000Z",
        last_success_at: "2026-10-01T05:00:00.000Z",
        last_error_at: "2026-10-01T05:01:00.000Z",
        error_code: "timeout",
      },
    ]);
    expect(await selectRows(`SELECT id FROM service_components`)).toHaveLength(2);
    expect(await selectRows(`SELECT id FROM incidents`)).toHaveLength(1);
  });

  it("does not overwrite a saved success with a failure at the same timestamp", async () => {
    const store = createD1Store(env.DB);

    await store.saveSuccess(service, snapshot(), "2026-10-01T05:00:00.000Z");
    await store.saveFailure(service, "2026-10-01T05:00:00.000Z", "timeout");

    expect(
      await selectRows(
        `SELECT last_error_at, error_code FROM service_status WHERE service_id = 'github'`,
      ),
    ).toEqual([{ last_error_at: null, error_code: null }]);
  });

  it("removes stale components and prunes expired resolved incidents and events", async () => {
    const store = createD1Store(env.DB);

    await store.saveSuccess(service, snapshot(), "2026-10-01T05:00:00.000Z");
    await store.saveSuccess(
      service,
      snapshot({ components: [], incidents: [] }),
      "2026-10-03T05:00:00.000Z",
    );

    expect(await selectRows(`SELECT id FROM service_components`)).toEqual([]);
    expect(
      await selectRows(
        `SELECT lifecycle, state, source_status, closure_reason, resolved_detected_at FROM incidents`,
      ),
    ).toEqual([
      {
        lifecycle: "resolved",
        state: "investigating",
        source_status: "investigating",
        closure_reason: "no_longer_listed",
        resolved_detected_at: "2026-10-03T05:00:00.000Z",
      },
    ]);
    expect(
      await selectRows(
        `SELECT event_kind, closure_reason FROM incident_events ORDER BY detected_at`,
      ),
    ).toEqual([
      { event_kind: "opened", closure_reason: null },
      { event_kind: "closed", closure_reason: "no_longer_listed" },
    ]);

    await store.pruneHistory(new Date("2026-10-12T05:00:00.000Z"));

    expect(await selectRows(`SELECT id FROM incidents`)).toEqual([]);
    expect(await selectRows(`SELECT id FROM incident_events`)).toEqual([]);
  });

  it("persists both opened and resolved events for an incident first seen already resolved", async () => {
    const store = createD1Store(env.DB);
    const resolved = incident({
      state: "resolved",
      sourceStatus: "resolved",
      officialUpdatedAt: "2026-10-01T04:58:00.000Z",
    });

    await store.saveSuccess(
      service,
      snapshot({ incidents: [resolved] }),
      "2026-10-01T05:00:00.000Z",
    );

    expect(
      await selectRows(
        `SELECT id, event_kind, official_event_at, closure_reason
          FROM incident_events ORDER BY id`,
      ),
    ).toEqual([
      {
        id: '["github","incident-1",1]',
        event_kind: "opened",
        official_event_at: "2026-10-01T04:55:00.000Z",
        closure_reason: null,
      },
      {
        id: '["github","incident-1",2]',
        event_kind: "resolved",
        official_event_at: "2026-10-01T04:58:00.000Z",
        closure_reason: "official_resolved",
      },
    ]);
    expect(await selectRows(`SELECT revision, lifecycle FROM incidents`)).toEqual([
      { revision: 2, lifecycle: "resolved" },
    ]);
  });

  it("persists incidents and events across D1 batch limits", async () => {
    const store = createD1Store(env.DB);
    const incidents = Array.from({ length: 51 }, (_, index) =>
      incident({ id: `incident-${index}`, title: `Incident ${index}` }),
    );

    await store.saveSuccess(service, snapshot({ incidents }), "2026-10-01T05:00:00.000Z");

    expect(await selectRows(`SELECT id FROM incidents`)).toHaveLength(51);
    expect(await selectRows(`SELECT id FROM incident_events`)).toHaveLength(51);
  });

  it("preserves closed reappearances and revisions with more IDs than the D1 bind limit", async () => {
    const store = createD1Store(env.DB);
    const incoming = Array.from({ length: 120 }, (_, index) => incident({ id: `bulk-${index}` }));
    await store.saveSuccess(service, snapshot({ incidents: incoming }), "2026-10-01T05:00:00.000Z");
    await store.saveSuccess(service, snapshot({ incidents: [] }), "2026-10-01T05:01:00.000Z");
    expect(await store.getUnresolvedIncidents(service.id)).toEqual([]);
    await store.saveSuccess(service, snapshot({ incidents: incoming }), "2026-10-01T05:02:00.000Z");
    await store.saveSuccess(service, snapshot({ incidents: incoming }), "2026-10-01T05:03:00.000Z");
    const rows = await selectRows(`SELECT revision, lifecycle, first_seen_at FROM incidents`);
    expect(rows).toHaveLength(120);
    for (const row of rows) {
      expect(row).toEqual({
        revision: 3,
        lifecycle: "active",
        first_seen_at: "2026-10-01T05:00:00.000Z",
      });
    }
    expect(await selectRows(`SELECT id FROM incident_events`)).toHaveLength(360);
  });

  it("filters every dashboard table before limiting recent events", async () => {
    const store = createD1Store(env.DB);
    const eventCount = INCIDENT_HISTORY_DISPLAY_LIMIT + 3;

    for (let index = 0; index < eventCount; index += 1) {
      await store.saveSuccess(
        slackService,
        snapshot({ incidents: [incident({ title: `Slack update ${index}` })] }),
        new Date(Date.parse("2026-10-01T05:00:00.000Z") + index * 60_000).toISOString(),
      );
    }
    await store.saveSuccess(
      service,
      snapshot({ incidents: [incident({ title: "GitHub update" })] }),
      "2026-10-01T04:00:00.000Z",
    );

    const rows = await store.getDashboardRows([service.id]);

    expect(rows.statusRows.map(({ serviceId }) => serviceId)).toEqual([service.id]);
    expect(rows.componentRows.map(({ serviceId }) => serviceId)).toEqual([service.id, service.id]);
    expect(rows.incidentRows.map(({ serviceId }) => serviceId)).toEqual([service.id]);
    expect(rows.eventRows.map(({ serviceId }) => serviceId)).toEqual([service.id]);
    expect(rows.eventRows[0]?.title).toBe("GitHub update");
  });
});

async function selectRows<T extends Record<string, unknown>>(query: string): Promise<T[]> {
  const { results } = await env.DB.prepare(query).all<T>();
  return results;
}

function snapshot(overrides: Partial<ProviderSnapshot> = {}): ProviderSnapshot {
  return {
    status: "partial_outage",
    sourceStatus: "major_outage",
    summary: "Partial disruption",
    components: [
      { id: "api", name: "API", status: "partial_outage", sourceStatus: "degraded_performance" },
      { id: "web", name: "Web", status: "operational", sourceStatus: "operational" },
    ],
    incidents: [incident()],
    ...overrides,
  };
}

function incident(overrides: Partial<NormalizedIncident> = {}): NormalizedIncident {
  return {
    id: "incident-1",
    title: "API requests are failing",
    body: "Requests are returning errors.",
    kind: "incident",
    state: "investigating",
    sourceStatus: "investigating",
    sourceType: "incident",
    sourceImpact: "major",
    severityStatus: "partial_outage",
    componentIds: ["api"],
    components: ["API"],
    officialCreatedAt: "2026-10-01T04:55:00.000Z",
    officialUpdatedAt: "2026-10-01T04:55:00.000Z",
    url: "https://www.githubstatus.com/incidents/incident-1",
    ...overrides,
  };
}
