import { bindings, defineConfig, triggers } from "cf/config";

// D1 migrations are applied with `cf d1 migrations apply --dir db/migrations` (see package.json).
// Preview deployments use their own D1 database and variables.
export default defineConfig((ctx) => {
  if (ctx.isPreview) {
    return {
      worker: {
        name: "miharu",
        compatibilityDate: "2026-10-19",
        entrypoint: "./src/index.ts",
        workersDev: false,
        previewUrls: false,
        observability: {
          enabled: true,
          traces: {
            enabled: true,
          },
          issues: {
            enabled: true,
          },
        },
        assets: {
          notFoundHandling: "single-page-application",
          runWorkerFirst: ["/api/*"],
        },
        triggers: [
          triggers.scheduled({
            schedule: "* * * * *",
          }),
        ],
        env: {
          FRESHNESS_WARNING_SECONDS: bindings.text("2700"),
          ENVIRONMENT: bindings.text("preview"),
          DB: bindings.d1({
            name: "miharu-status-preview",
            id: "fe57c26a-0fac-40f1-b083-7167cd2c19f4",
          }),
          ASSETS: bindings.assets(),
        },
      },
    };
  }
  return {
    worker: {
      name: "miharu",
      compatibilityDate: "2026-10-19",
      entrypoint: "./src/index.ts",
      workersDev: false,
      previewUrls: false,
      observability: {
        enabled: true,
        traces: {
          enabled: true,
        },
        issues: {
          enabled: true,
        },
      },
      assets: {
        notFoundHandling: "single-page-application",
        runWorkerFirst: ["/api/*"],
      },
      triggers: [
        triggers.scheduled({
          schedule: "* * * * *",
        }),
      ],
      env: {
        FRESHNESS_WARNING_SECONDS: bindings.text("180"),
        ENVIRONMENT: bindings.text("production"),
        DB: bindings.d1({
          name: "miharu-status",
          id: "ec29a528-708c-4ce3-8a35-f9416dacf499",
        }),
        COLLECTION_ALERT_STATE: bindings.kv({
          id: "de8cef033ba04d78b15e3761f6d33780",
        }),
        ASSETS: bindings.assets(),
      },
    },
  };
});
