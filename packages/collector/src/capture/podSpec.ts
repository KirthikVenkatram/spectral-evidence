import type { V1Pod } from "../kubeClient.js";
import type { CaptureResult } from "./types.js";

type ContainerSpecLike = NonNullable<NonNullable<V1Pod["spec"]>["containers"]>[number];
type VolumeLike = NonNullable<NonNullable<V1Pod["spec"]>["volumes"]>[number];

function toIso(value: Date | string | undefined | null): string {
  const d = value instanceof Date ? value : new Date(value ?? NaN);
  if (Number.isNaN(d.getTime())) return "1970-01-01T00:00:00Z";
  return d.toISOString().replace(/\.\d+Z$/, "Z");
}

function describeContainer(c: ContainerSpecLike): Record<string, unknown> {
  return {
    name: c.name,
    image: c.image ?? null,
    resources: {
      requests: c.resources?.requests ?? {},
      limits: c.resources?.limits ?? {},
    },
    // Names only: values and valueFrom references are never copied.
    envNames: (c.env ?? []).map((e) => e.name),
    livenessProbe: c.livenessProbe ?? null,
    readinessProbe: c.readinessProbe ?? null,
    startupProbe: c.startupProbe ?? null,
  };
}

/** Volume name and source type only. Source details (Secret items, names, data) are never copied. */
function describeVolume(v: VolumeLike): Record<string, unknown> {
  const { name, ...sources } = v;
  const type = Object.keys(sources).find((k) => (sources as Record<string, unknown>)[k] != null);
  return { name, type: type ?? "unknown" };
}

/**
 * Captures one pod_spec item. Timing is "unknown" here; the orchestrator assigns the real value.
 * Never includes env values, valueFrom references or Secret volume contents.
 */
export function capturePodSpec(pod: V1Pod, capturedAt: Date = new Date()): CaptureResult {
  const podName = pod.metadata?.name ?? "unknown";
  const spec = pod.spec;
  const content = {
    restartPolicy: spec?.restartPolicy ?? null,
    nodeName: spec?.nodeName ?? null,
    containers: (spec?.containers ?? []).map(describeContainer),
    initContainers: (spec?.initContainers ?? []).map(describeContainer),
    volumes: (spec?.volumes ?? []).map(describeVolume),
  };
  return {
    evidence: [
      {
        kind: "pod_spec",
        source: `pods/${podName} spec`,
        capturedAt: toIso(capturedAt),
        timing: "unknown",
        content: JSON.stringify(content, null, 2),
      },
    ],
    missing: [],
  };
}
