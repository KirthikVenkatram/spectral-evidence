import { describe, expect, it } from "vitest";
import type { V1Pod } from "../kubeClient.js";
import { capturePodSpec } from "./podSpec.js";

const ENV_VALUE = "SEEDED-ENV-VALUE-7f3a";
const REF_SECRET = "seeded-secret-ref-name";
const SECRET_DATA = "SEEDED-SECRET-DATA-9c1d";

function pod(): V1Pod {
  return {
    metadata: { name: "ghost", namespace: "crypt" },
    spec: {
      restartPolicy: "Always",
      nodeName: "node-1",
      containers: [
        {
          name: "app",
          image: "registry.example/app:1.0",
          resources: { requests: { cpu: "100m" }, limits: { memory: "64Mi" } },
          env: [
            { name: "PLAIN", value: ENV_VALUE },
            { name: "FROM_SECRET", valueFrom: { secretKeyRef: { name: REF_SECRET, key: "k" } } },
          ],
          livenessProbe: { httpGet: { path: "/live", port: 8080 }, periodSeconds: 5 },
          readinessProbe: { httpGet: { path: "/ready", port: 8080 } },
          startupProbe: { exec: { command: ["true"] } },
        },
      ],
      volumes: [
        {
          name: "creds",
          secret: { secretName: REF_SECRET, items: [{ key: SECRET_DATA, path: "p" }] },
        },
        { name: "scratch", emptyDir: {} },
      ],
    },
  };
}

describe("capturePodSpec", () => {
  it("captures one pod_spec item with container details, restartPolicy and nodeName", () => {
    const { evidence, missing } = capturePodSpec(pod(), new Date("2026-01-01T00:00:00Z"));
    expect(missing).toEqual([]);
    expect(evidence).toHaveLength(1);
    const item = evidence[0]!;
    expect(item.kind).toBe("pod_spec");
    expect(item.capturedAt).toBe("2026-01-01T00:00:00Z");
    const c = JSON.parse(item.content);
    expect(c.restartPolicy).toBe("Always");
    expect(c.nodeName).toBe("node-1");
    const app = c.containers[0];
    expect(app.name).toBe("app");
    expect(app.image).toBe("registry.example/app:1.0");
    expect(app.resources).toEqual({ requests: { cpu: "100m" }, limits: { memory: "64Mi" } });
    expect(app.livenessProbe.httpGet.path).toBe("/live");
    expect(app.readinessProbe.httpGet.path).toBe("/ready");
    expect(app.startupProbe.exec.command).toEqual(["true"]);
    expect(app.envNames).toEqual(["PLAIN", "FROM_SECRET"]);
  });

  it("omits env values, valueFrom and Secret volume data", () => {
    const text = capturePodSpec(pod()).evidence[0]!.content;
    expect(text).not.toContain(ENV_VALUE);
    expect(text).not.toContain("valueFrom");
    expect(text).not.toContain("secretKeyRef");
    expect(text).not.toContain(REF_SECRET);
    expect(text).not.toContain(SECRET_DATA);
    const c = JSON.parse(text);
    expect(c.volumes).toEqual([
      { name: "creds", type: "secret" },
      { name: "scratch", type: "emptyDir" },
    ]);
  });
});
