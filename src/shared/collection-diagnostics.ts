import { AsyncLocalStorage } from "node:async_hooks";

interface DiagnosticContext {
  runId: string;
  serviceId: string;
  sequence: number;
}
const context = new AsyncLocalStorage<DiagnosticContext>();

// Breadcrumbs identify progress, never CPU time. Do not add payloads or URLs here.
export function withCollectionDiagnostics<T>(runId: string, operation: () => T): T {
  return context.run({ runId, serviceId: "cron", sequence: 0 }, operation);
}

export function withServiceDiagnostics<T>(serviceId: string, operation: () => T): T {
  const parent = context.getStore();
  return parent ? context.run({ ...parent, serviceId, sequence: 0 }, operation) : operation();
}

export function diagnosticStage<T>(stage: string, kind: "sync" | "io", operation: () => T): T {
  const current = context.getStore();
  if (!current) return operation();
  const sequence = ++current.sequence;
  const emit = (phase: string) =>
    console.log(
      JSON.stringify({
        event: "collection_stage",
        runId: current.runId,
        serviceId: current.serviceId,
        sequence,
        stage,
        kind,
        phase,
      }),
    );
  emit("start");
  try {
    const result = operation();
    if (result instanceof Promise) {
      return result.then(
        (value) => {
          emit("end");
          return value;
        },
        (error) => {
          emit("error");
          throw error;
        },
      ) as T;
    }
    emit("end");
    return result;
  } catch (error) {
    emit("error");
    throw error;
  }
}
