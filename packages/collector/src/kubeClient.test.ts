import { ApiException, KubeConfig } from "@kubernetes/client-node";
import { describe, expect, it } from "vitest";
import {
  ClusterUnreachableError,
  ContextNotFoundError,
  KubeApiError,
  createKubeClient,
  isPodNotFound,
  mapKubeError,
} from "./kubeClient.js";

const KUBECONFIG = JSON.stringify({
  apiVersion: "v1",
  kind: "Config",
  clusters: [{ name: "c1", cluster: { server: "https://127.0.0.1:1" } }],
  users: [{ name: "u1", user: { token: "synthetic-token" } }],
  contexts: [{ name: "kind-demo", context: { cluster: "c1", user: "u1" } }],
  "current-context": "kind-demo",
});

function inMemoryConfig(): KubeConfig {
  const kc = new KubeConfig();
  kc.loadFromString(KUBECONFIG);
  return kc;
}

describe("createKubeClient", () => {
  it("throws ContextNotFoundError naming the missing context", () => {
    expect(() => createKubeClient("nope", inMemoryConfig())).toThrow(ContextNotFoundError);
    expect(() => createKubeClient("nope", inMemoryConfig())).toThrow(/"nope"/);
  });

  it("returns a client when the context exists", () => {
    const client = createKubeClient("kind-demo", inMemoryConfig());
    expect(typeof client.getPod).toBe("function");
    expect(typeof client.listReplicaSetsOwnedBy).toBe("function");
  });
});

describe("mapKubeError", () => {
  it("carries the server message as reason for API errors", () => {
    const err = new ApiException(400, "Bad", JSON.stringify({ message: "container is not valid" }), {});
    const mapped = mapKubeError(err);
    expect(mapped).toBeInstanceOf(KubeApiError);
    expect((mapped as KubeApiError).reason).toBe("container is not valid");
  });

  it("maps 401 to ClusterUnreachableError", () => {
    const mapped = mapKubeError(new ApiException(401, "Unauthorized", undefined, {}));
    expect(mapped).toBeInstanceOf(ClusterUnreachableError);
  });

  it("maps connection failures to ClusterUnreachableError", () => {
    const err = new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } });
    const mapped = mapKubeError(err);
    expect(mapped).toBeInstanceOf(ClusterUnreachableError);
    expect((mapped as ClusterUnreachableError).reason).toContain("ECONNREFUSED");
  });
});

describe("getPod against an unreachable server", () => {
  it("rejects with ClusterUnreachableError and never returns PodNotFound", async () => {
    const client = createKubeClient("kind-demo", inMemoryConfig());
    const result = await client.getPod("default", "p").catch((e: unknown) => e);
    expect(isPodNotFound(result)).toBe(false);
    expect(result).toBeInstanceOf(ClusterUnreachableError);
  });
});
