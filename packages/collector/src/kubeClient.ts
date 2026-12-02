// The only module in the collector that imports @kubernetes/client-node.
// Every call below is a get/read/list. Nothing here creates, patches, replaces,
// deletes or connects, and Secrets are never read.
import {
  ApiException,
  AppsV1Api,
  CoreV1Api,
  KubeConfig,
  type CoreV1Event,
  type V1Deployment,
  type V1Node,
  type V1Pod,
  type V1ReplicaSet,
} from "@kubernetes/client-node";

export type { CoreV1Event, V1Deployment, V1Node, V1Pod, V1ReplicaSet };

export type PodNotFound = { notFound: true };

export interface KubeClient {
  getPod(namespace: string, name: string): Promise<V1Pod | PodNotFound>;
  getPodLog(
    namespace: string,
    podName: string,
    container: string,
    opts: { previous: boolean; tailLines: number },
  ): Promise<string>;
  listEvents(namespace: string): Promise<CoreV1Event[]>;
  getReplicaSet(namespace: string, name: string): Promise<V1ReplicaSet>;
  getDeployment(namespace: string, name: string): Promise<V1Deployment>;
  listReplicaSetsOwnedBy(namespace: string, deploymentUid: string): Promise<V1ReplicaSet[]>;
  getNode(name: string): Promise<V1Node>;
  listPods(namespace: string): Promise<V1Pod[]>;
}

/** The requested context is not present in the kubeconfig. */
export class ContextNotFoundError extends Error {
  readonly context: string;
  constructor(context: string) {
    super(`context "${context}" was not found in the kubeconfig`);
    this.name = "ContextNotFoundError";
    this.context = context;
  }
}

/** The Kubernetes API could not be reached, or rejected the credentials (HTTP 401). */
export class ClusterUnreachableError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`Kubernetes API unreachable: ${reason}`);
    this.name = "ClusterUnreachableError";
    this.reason = reason;
  }
}

/** A Kubernetes API error carrying the server-reported `reason` string. */
export class KubeApiError extends Error {
  readonly reason: string;
  readonly code: number | undefined;
  constructor(reason: string, code?: number) {
    super(reason);
    this.name = "KubeApiError";
    this.reason = reason;
    this.code = code;
  }
}

export function isPodNotFound(value: unknown): value is PodNotFound {
  return typeof value === "object" && value !== null && (value as { notFound?: unknown }).notFound === true;
}

function bodyMessage(body: unknown): string | undefined {
  let parsed: unknown = body;
  if (typeof body === "string") {
    try {
      parsed = JSON.parse(body);
    } catch {
      return body.trim() === "" ? undefined : body.trim();
    }
  }
  if (typeof parsed === "object" && parsed !== null) {
    const { message, reason } = parsed as { message?: unknown; reason?: unknown };
    if (typeof message === "string" && message !== "") return message;
    if (typeof reason === "string" && reason !== "") return reason;
  }
  return undefined;
}

/** Maps any thrown value to KubeApiError or ClusterUnreachableError. */
export function mapKubeError(err: unknown): KubeApiError | ClusterUnreachableError {
  if (err instanceof ApiException) {
    const detail = bodyMessage(err.body) ?? err.message;
    if (err.code === 401) return new ClusterUnreachableError(`authentication rejected (HTTP 401): ${detail}`);
    return new KubeApiError(detail, err.code);
  }
  if (err instanceof KubeApiError || err instanceof ClusterUnreachableError) return err;
  // Not an API response: DNS, refused connection, TLS, timeout, credential plugin failure.
  const e = err as { message?: unknown; cause?: { code?: unknown; message?: unknown } } | null;
  const cause = e?.cause;
  const parts = [e?.message, cause?.code, cause?.message].filter(
    (p): p is string => typeof p === "string" && p !== "",
  );
  return new ClusterUnreachableError(parts.length > 0 ? parts.join(": ") : "unknown network error");
}

async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapKubeError(err);
  }
}

/**
 * Builds a read-only client for `context`. `kubeConfig` is for tests; when
 * omitted the default kubeconfig (KUBECONFIG or ~/.kube/config) is loaded.
 */
export function createKubeClient(context: string, kubeConfig?: KubeConfig): KubeClient {
  const kc = kubeConfig ?? new KubeConfig();
  if (kubeConfig === undefined) kc.loadFromDefault();
  if (kc.getContextObject(context) === null) throw new ContextNotFoundError(context);
  kc.setCurrentContext(context);

  const core = kc.makeApiClient(CoreV1Api);
  const apps = kc.makeApiClient(AppsV1Api);

  return {
    async getPod(namespace, name) {
      try {
        return await core.readNamespacedPod({ name, namespace });
      } catch (err) {
        if (err instanceof ApiException && err.code === 404) return { notFound: true };
        throw mapKubeError(err);
      }
    },
    getPodLog(namespace, podName, container, opts) {
      return call(() =>
        core.readNamespacedPodLog({
          name: podName,
          namespace,
          container,
          previous: opts.previous,
          tailLines: opts.tailLines,
        }),
      );
    },
    listEvents(namespace) {
      return call(async () => (await core.listNamespacedEvent({ namespace })).items);
    },
    getReplicaSet(namespace, name) {
      return call(() => apps.readNamespacedReplicaSet({ name, namespace }));
    },
    getDeployment(namespace, name) {
      return call(() => apps.readNamespacedDeployment({ name, namespace }));
    },
    listReplicaSetsOwnedBy(namespace, deploymentUid) {
      return call(async () => {
        const list = await apps.listNamespacedReplicaSet({ namespace });
        return list.items.filter((rs) =>
          (rs.metadata?.ownerReferences ?? []).some((o) => o.uid === deploymentUid),
        );
      });
    },
    getNode(name) {
      return call(() => core.readNode({ name }));
    },
    listPods(namespace) {
      return call(async () => (await core.listNamespacedPod({ namespace })).items);
    },
  };
}
