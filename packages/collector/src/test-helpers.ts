// Test-only helpers: a mock KubeClient and synthetic Kubernetes object builders.
// Shapes follow fixtures/image-ghost.json, oom-ghost.json and probe-ghost.json.
// All data is synthetic.
import {
  KubeApiError,
  type CoreV1Event,
  type KubeClient,
  type V1Deployment,
  type V1Node,
  type V1Pod,
  type V1ReplicaSet,
} from "./kubeClient.js";

export const NAMESPACE = "haunted";
export const NODE_NAME = "spectral-control-plane";
export const COLLECTED_AT = "2026-10-31T23:12:10Z";

/** A client whose every method succeeds with an empty result, or "not found" for single reads. */
export function mockKubeClient(overrides: Partial<KubeClient> = {}): KubeClient {
  const notFound = (what: string) => (): Promise<never> =>
    Promise.reject(new KubeApiError(`${what} not found`, 404));
  const base: KubeClient = {
    getPod: () => Promise.resolve({ notFound: true }),
    getPodLog: () => Promise.resolve(""),
    listEvents: () => Promise.resolve([]),
    getReplicaSet: notFound("replicaset"),
    getDeployment: notFound("deployment"),
    listReplicaSetsOwnedBy: () => Promise.resolve([]),
    getNode: notFound("node"),
    listPods: () => Promise.resolve([]),
  };
  return { ...base, ...overrides };
}

export type Scenario = "image-ghost" | "oom-ghost" | "probe-ghost";

export interface PodOptions {
  scenario?: Scenario;
  name?: string;
  uid?: string;
  namespace?: string;
  nodeName?: string | null;
  owner?: { kind: string; name: string; uid: string } | null;
}

const IMAGES: Record<Scenario, string> = {
  "image-ghost": "registry.invalid/ghost:never",
  "oom-ghost": "python:3.12-alpine",
  "probe-ghost": "nginx:1.27-alpine",
};

const CONTAINERS: Record<Scenario, string> = {
  "image-ghost": "ghost",
  "oom-ghost": "hog",
  "probe-ghost": "web",
};

export function buildPod(opts: PodOptions = {}): V1Pod {
  const scenario = opts.scenario ?? "oom-ghost";
  const name = opts.name ?? scenario;
  const uid = opts.uid ?? "5a1e0000-0000-4000-8000-000000000001";
  const container = CONTAINERS[scenario];
  const image = IMAGES[scenario];
  const nodeName = opts.nodeName === undefined ? NODE_NAME : opts.nodeName;

  const spec: NonNullable<V1Pod["spec"]> = {
    containers: [
      {
        name: container,
        image,
        resources: scenario === "oom-ghost" ? { limits: { memory: "128Mi" } } : {},
        ...(scenario === "probe-ghost"
          ? { livenessProbe: { httpGet: { path: "/healthz", port: 8080 }, periodSeconds: 5, failureThreshold: 2 } }
          : {}),
      },
    ],
    restartPolicy: "Always",
    ...(nodeName === null ? {} : { nodeName }),
  };

  let containerStatus: NonNullable<NonNullable<V1Pod["status"]>["containerStatuses"]>[number];
  if (scenario === "image-ghost") {
    containerStatus = {
      name: container,
      image,
      imageID: "",
      ready: false,
      restartCount: 0,
      state: {
        waiting: {
          reason: "ImagePullBackOff",
          message: `Back-off pulling image "${image}"`,
        },
      },
    };
  } else {
    containerStatus = {
      name: container,
      image,
      imageID: "",
      ready: false,
      restartCount: 3,
      state: { waiting: { reason: "CrashLoopBackOff", message: `back-off 40s restarting failed container=${container}` } },
      lastState: {
        terminated: {
          exitCode: scenario === "oom-ghost" ? 137 : 1,
          reason: scenario === "oom-ghost" ? "OOMKilled" : "Error",
          startedAt: new Date("2026-10-31T23:11:02Z"),
          finishedAt: new Date("2026-10-31T23:11:03Z"),
        },
      },
    };
  }

  const owner = opts.owner ?? null;
  return {
    metadata: {
      name,
      namespace: opts.namespace ?? NAMESPACE,
      uid,
      labels: { run: name },
      ownerReferences:
        owner === null
          ? []
          : [{ apiVersion: "apps/v1", kind: owner.kind, name: owner.name, uid: owner.uid, controller: true }],
    },
    spec,
    status: {
      phase: scenario === "image-ghost" ? "Pending" : "Running",
      containerStatuses: [containerStatus],
    },
  };
}

export interface EventOptions {
  name?: string;
  podName?: string;
  podUid?: string;
  type?: "Normal" | "Warning";
  reason?: string;
  message?: string;
  firstTimestamp?: Date | null;
  lastTimestamp?: Date | null;
  eventTime?: Date | null;
  creationTimestamp?: Date;
  namespace?: string;
}

export function buildEvent(opts: EventOptions = {}): CoreV1Event {
  const podName = opts.podName ?? "oom-ghost";
  const namespace = opts.namespace ?? NAMESPACE;
  const date = (v: Date | null | undefined, fallback: Date | null): Date | undefined => {
    const d = v === undefined ? fallback : v;
    return d === null ? undefined : d;
  };
  const first = date(opts.firstTimestamp, new Date("2026-10-31T23:11:05Z"));
  const last = date(opts.lastTimestamp, new Date("2026-10-31T23:12:08Z"));
  const time = date(opts.eventTime, null);
  return {
    apiVersion: "v1",
    kind: "Event",
    metadata: {
      name: opts.name ?? `${podName}.backoff`,
      namespace,
      creationTimestamp: opts.creationTimestamp ?? new Date("2026-10-31T23:11:05Z"),
    },
    type: opts.type ?? "Warning",
    reason: opts.reason ?? "BackOff",
    message: opts.message ?? `Back-off restarting failed container in pod ${podName}`,
    count: 5,
    ...(first === undefined ? {} : { firstTimestamp: first }),
    ...(last === undefined ? {} : { lastTimestamp: last }),
    ...(time === undefined ? {} : { eventTime: time }),
    involvedObject: {
      kind: "Pod",
      namespace,
      name: podName,
      uid: opts.podUid ?? "5a1e0000-0000-4000-8000-000000000001",
      apiVersion: "v1",
    },
  } as CoreV1Event;
}

export interface ReplicaSetOptions {
  name?: string;
  revision?: number | null;
  changeCause?: string | null;
  deploymentUid?: string;
  creationTimestamp?: Date;
  namespace?: string;
}

export function buildReplicaSet(opts: ReplicaSetOptions = {}): V1ReplicaSet {
  const annotations: Record<string, string> = {};
  const revision = opts.revision === undefined ? 1 : opts.revision;
  if (revision !== null) annotations["deployment.kubernetes.io/revision"] = String(revision);
  if (opts.changeCause !== undefined && opts.changeCause !== null) {
    annotations["kubernetes.io/change-cause"] = opts.changeCause;
  }
  return {
    metadata: {
      name: opts.name ?? "grimstone-web-5d4f",
      namespace: opts.namespace ?? NAMESPACE,
      uid: "5a1e0000-0000-4000-8000-0000000000a1",
      annotations,
      creationTimestamp: opts.creationTimestamp ?? new Date("2026-10-31T23:00:00Z"),
      ownerReferences: [
        {
          apiVersion: "apps/v1",
          kind: "Deployment",
          name: "grimstone-web",
          uid: opts.deploymentUid ?? "5a1e0000-0000-4000-8000-0000000000d1",
          controller: true,
        },
      ],
    },
  };
}

export function buildDeployment(opts: { name?: string; uid?: string; namespace?: string } = {}): V1Deployment {
  return {
    metadata: {
      name: opts.name ?? "grimstone-web",
      namespace: opts.namespace ?? NAMESPACE,
      uid: opts.uid ?? "5a1e0000-0000-4000-8000-0000000000d1",
    },
  };
}

export function buildNode(opts: { name?: string; ready?: boolean } = {}): V1Node {
  const ready = opts.ready ?? true;
  return {
    metadata: { name: opts.name ?? NODE_NAME },
    status: {
      conditions: [
        {
          type: "Ready",
          status: ready ? "True" : "False",
          reason: ready ? "KubeletReady" : "KubeletNotReady",
          message: ready ? "kubelet is posting ready status" : "container runtime is down",
          lastTransitionTime: new Date("2026-10-31T22:00:00Z"),
        },
        {
          type: "MemoryPressure",
          status: "False",
          reason: "KubeletHasSufficientMemory",
          message: "kubelet has sufficient memory available",
          lastTransitionTime: new Date("2026-10-31T22:00:00Z"),
        },
      ],
    },
  };
}
