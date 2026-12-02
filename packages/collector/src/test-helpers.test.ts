import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { redact } from "./redact.js";
import { eventRecordArb, logOutcomeArb, secretSeededTextArb } from "./arbitraries.js";
import {
  buildDeployment,
  buildEvent,
  buildNode,
  buildPod,
  buildReplicaSet,
  mockKubeClient,
} from "./test-helpers.js";

describe("test-helpers builders", () => {
  it("builds pods for each scenario", () => {
    const image = buildPod({ scenario: "image-ghost" });
    expect(image.status?.containerStatuses?.[0]?.state?.waiting?.reason).toBe("ImagePullBackOff");
    const oom = buildPod({ scenario: "oom-ghost" });
    expect(oom.status?.containerStatuses?.[0]?.lastState?.terminated?.exitCode).toBe(137);
    const probe = buildPod({ scenario: "probe-ghost" });
    expect(probe.spec?.containers[0]?.livenessProbe).toBeDefined();
  });

  it("builds events, replica sets, deployments and nodes", () => {
    expect(buildEvent({ podName: "p" }).involvedObject.name).toBe("p");
    const rs = buildReplicaSet({ revision: 2, changeCause: "bump" });
    expect(rs.metadata?.annotations?.["deployment.kubernetes.io/revision"]).toBe("2");
    expect(rs.metadata?.annotations?.["kubernetes.io/change-cause"]).toBe("bump");
    expect(buildDeployment().metadata?.name).toBe("grimstone-web");
    expect(buildNode({ ready: false }).status?.conditions?.[0]?.status).toBe("False");
  });

  it("mockKubeClient applies overrides over defaults", async () => {
    const pod = buildPod();
    const client = mockKubeClient({ getPod: () => Promise.resolve(pod) });
    expect(await client.getPod("haunted", "x")).toBe(pod);
    expect(await client.listEvents("haunted")).toEqual([]);
    expect(await mockKubeClient().getPod("haunted", "x")).toEqual({ notFound: true });
    await expect(mockKubeClient().getNode("n")).rejects.toThrow();
  });
});

describe("arbitraries", () => {
  it("generate well-formed values", () => {
    fc.assert(
      fc.property(eventRecordArb, logOutcomeArb, (event, log) => {
        expect(event.metadata.name).toBeTruthy();
        if (log.kind === "non-empty") expect(log.body.trim()).not.toBe("");
        if (log.kind === "empty") expect(log.body).toBe("");
      }),
      { numRuns: 100 },
    );
  });

  it("secret-seeded text is redacted by the redactor", () => {
    fc.assert(
      fc.property(secretSeededTextArb, ({ text, seeds }) => {
        for (const s of seeds) expect(text).toContain(s.secret);
        const out = redact(text).text;
        for (const s of seeds) expect(out).not.toContain(s.secret);
      }),
      { numRuns: 100 },
    );
  });
});
