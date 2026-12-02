// Example tests for the rollout rule (Requirements 8.1-8.15).
import type { EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { ROLLOUT_WINDOW_SECONDS, rolloutRule } from "./rollout.js";

type Item = EvidenceBundle["evidence"][number];

const RELEASE_AT = "2026-10-31T10:00:00Z";
const T0 = Date.parse(RELEASE_AT);

/** ISO timestamp `seconds` after the base release time. */
function at(seconds: number): string {
  return new Date(T0 + seconds * 1000).toISOString().replace(".000Z", "Z");
}

function item(id: string, kind: Item["kind"], content: string): Item {
  return { id, kind, source: "src", capturedAt: "2026-10-31T23:12:10Z", timing: "unknown", content };
}

type Rs = { name: string; revision: number; changeCause: string | null; creationTimestamp: string };

function rs(name: string, revision: number, changeCause: string | null, creationTimestamp = RELEASE_AT): Rs {
  return { name, revision, changeCause, creationTimestamp };
}

function rollout(id: string, replicaSets: Rs[]): Item {
  return item(id, "rollout", JSON.stringify({ deployment: "app", replicaSets }, null, 2));
}

function warning(id: string, firstTimestamp: string | null): Item {
  return item(
    id,
    "event",
    JSON.stringify({ type: "Warning", reason: "BackOff", message: "Back-off restarting", firstTimestamp }),
  );
}

function crashed(id: string, finishedAt: string): Item {
  return item(
    id,
    "container_status",
    JSON.stringify(
      { name: "app", lastState: { terminated: { exitCode: 1, reason: "Error", finishedAt } }, restartCount: 2 },
      null,
      2,
    ),
  );
}

type BundleOpts = {
  /** Names of ReplicaSet ownerReferences on the pod. Defaults to the single owner `app-1`. */
  owners?: string[];
  podName?: string;
  trigger?: EvidenceBundle["trigger"];
};

function bundle(evidence: Item[], opts: BundleOpts = {}): EvidenceBundle {
  const owners = opts.owners ?? ["app-1"];
  return {
    schemaVersion: "1.0.0",
    bundleId: "test-bundle",
    collectedAt: "2026-10-31T23:12:15Z",
    cluster: "kind-spectral",
    namespace: "haunted",
    pod: {
      name: opts.podName ?? "app-1-x7k2p",
      uid: "u",
      node: "n",
      labels: { run: "p" },
      ownerReferences: owners.map((name) => ({ apiVersion: "apps/v1", kind: "ReplicaSet", name, uid: `uid-${name}` })),
    },
    trigger: opts.trigger ?? "container_terminated",
    evidence,
    missingEvidence: [],
    manifest: { algorithm: "sha256", entries: [] },
    redaction: { rulesVersion: "0.0.0", redactedCount: 0 },
  } as unknown as EvidenceBundle;
}

/** Challenge removal: same bundle without the given item. */
function without(b: EvidenceBundle, id: string): EvidenceBundle {
  return { ...b, evidence: b.evidence.filter((e) => e.id !== id) };
}

describe("rolloutRule", () => {
  it("uses a 600 second window", () => {
    expect(ROLLOUT_WINDOW_SECONDS).toBe(600);
  });

  describe("window boundary, inclusive at both ends (8.1, 8.6)", () => {
    const cases: Array<[string, number, boolean]> = [
      ["120s after", 120, true],
      ["exactly 600s after", 600, true],
      ["601s after", 601, false],
      ["1s after", 1, true],
      ["at the release time", 0, true],
      ["1s before", -1, false],
      ["far before", -3600, false],
      ["far after", 3600, false],
    ];

    for (const [label, offset, supported] of cases) {
      it(`event failure ${label} ${supported ? "supports" : "does not support"} the release`, () => {
        const { result } = rolloutRule(bundle([rollout("r1", [rs("app-1", 1, "deploy v1")]), warning("e1", at(offset))]));
        expect(result !== undefined).toBe(supported);
      });
    }

    it("applies the same window to container_status finishedAt", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy v1")]);
      expect(rolloutRule(bundle([r, crashed("c1", at(600))])).result).toBeDefined();
      expect(rolloutRule(bundle([r, crashed("c1", at(601))])).result).toBeUndefined();
      expect(rolloutRule(bundle([r, crashed("c1", at(0))])).result).toBeDefined();
      expect(rolloutRule(bundle([r, crashed("c1", at(-1))])).result).toBeUndefined();
    });

    it("ignores non-Warning events and exit code 0 terminations", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy v1")]);
      const normal = item(
        "e1",
        "event",
        JSON.stringify({ type: "Normal", reason: "Pulled", message: "ok", firstTimestamp: at(10) }),
      );
      const clean = item(
        "c1",
        "container_status",
        JSON.stringify({
          name: "app",
          lastState: { terminated: { exitCode: 0, finishedAt: at(10) } },
        }),
      );
      expect(rolloutRule(bundle([r, normal, clean])).result).toBeUndefined();
    });
  });

  describe("claim shape (8.1, 8.3, 8.4, 8.5)", () => {
    it("produces a probable rollout claim with the required wording and citations", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy v1")]);
      const { result } = rolloutRule(bundle([r, warning("e1", at(90)), crashed("c1", at(120))]));
      expect(result).toBeDefined();
      expect(result?.id).toBe("rollout");
      expect(result?.level).toBe("probable");
      expect(result?.level).not.toBe("confirmed");
      expect(result?.text).toBe("failures followed deploy v1 within 90 seconds");
      expect(result?.text).not.toMatch(/caus/i);

      const citations = result?.citations ?? [];
      expect(citations.map((c) => c.evidenceId)).toEqual(["r1", "r1", "c1", "e1"]);
      expect(citations[0]?.quote).toBe("app-1");
      for (const c of citations) {
        const source = [r, warning("e1", at(90)), crashed("c1", at(120))].find((i) => i.id === c.evidenceId);
        expect(source?.content).toContain(c.quote);
      }
      expect(citations[1]?.quote).toBe("deploy v1");
      expect(citations.find((c) => c.evidenceId === "e1")?.quote).toBe(at(90));
      expect(citations.find((c) => c.evidenceId === "c1")?.quote).toBe(at(120));
    });

    it("quotes a changeCause containing JSON-escaped characters verbatim from the raw content", () => {
      const cause = 'kubectl set image app=app:v2 --record "quoted"';
      const r = rollout("r1", [rs("app-1", 1, cause)]);
      const { result } = rolloutRule(bundle([r, warning("e1", at(5))]));
      const quote = result?.citations[1]?.quote;
      expect(quote).toBeDefined();
      expect(r.content).toContain(quote as string);
      expect(result?.text).toContain(cause);
    });
  });

  describe("no Release_Pair (8.7, 8.10)", () => {
    it("returns no result when there is no rollout item", () => {
      const out = rolloutRule(bundle([warning("e1", at(10))]));
      expect(out.result).toBeUndefined();
      expect(out.noChangeCause).toBe(false);
    });

    it("returns no result when there is no failure item", () => {
      const out = rolloutRule(bundle([rollout("r1", [rs("app-1", 1, "deploy v1")])]));
      expect(out.result).toBeUndefined();
      expect(out.noChangeCause).toBe(false);
    });

    it("returns no result for an empty bundle", () => {
      expect(rolloutRule(bundle([]))).toEqual({ noChangeCause: false, ownershipUnestablished: false });
    });

    it("returns no result for a rollout item with no ReplicaSets", () => {
      const out = rolloutRule(bundle([rollout("r1", []), warning("e1", at(10))]));
      expect(out.result).toBeUndefined();
      expect(out.noChangeCause).toBe(false);
    });

    it("ignores malformed rollout, event and container_status content", () => {
      const out = rolloutRule(
        bundle([
          item("r1", "rollout", "not json"),
          item("e1", "event", "{"),
          item("c1", "container_status", "[]"),
        ]),
      );
      expect(out).toEqual({ noChangeCause: false, ownershipUnestablished: false });
    });
  });

  describe("all-null changeCause (8.11)", () => {
    it("flags noChangeCause and yields no claim even with a failure in the window", () => {
      const out = rolloutRule(
        bundle([rollout("r1", [rs("app-1", 1, null), rs("app-2", 2, null)]), warning("e1", at(30))]),
      );
      expect(out.noChangeCause).toBe(true);
      expect(out.result).toBeUndefined();
    });

    it("flags noChangeCause without any failure", () => {
      expect(rolloutRule(bundle([rollout("r1", [rs("app-1", 1, null)])])).noChangeCause).toBe(true);
    });

    it("does not flag when at least one changeCause is present", () => {
      const out = rolloutRule(bundle([rollout("r1", [rs("app-1", 1, null), rs("app-2", 2, "deploy v2")])]));
      expect(out.noChangeCause).toBe(false);
    });

    it("is independent of result: a claim can exist while noChangeCause is true across another item", () => {
      // One rollout item has a cause (pair exists); the flag only reflects the whole bundle's ReplicaSets.
      const out = rolloutRule(
        bundle([rollout("r1", [rs("app-1", 1, "deploy v1")]), rollout("r2", [rs("app-0", 0, null)]), warning("e1", at(5))]),
      );
      expect(out.result).toBeDefined();
      expect(out.noChangeCause).toBe(false);
    });
  });

  describe("multiple Release_Pairs and selection (8.2)", () => {
    it("selects the highest revision, regardless of order or creation time", () => {
      const r = rollout("r1", [
        rs("app-2", 2, "deploy v2", at(-60)),
        rs("app-3", 3, "deploy v3", at(-30)),
        rs("app-1", 1, "deploy v1", at(-120)),
      ]);
      const { result } = rolloutRule(bundle([r, warning("e1", at(60))], { owners: ["app-1", "app-2", "app-3"] }));
      expect(result?.text).toBe("failures followed deploy v3 within 90 seconds");
    });

    it("does not select a higher revision that has no supporting failure", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy v1", at(0)), rs("app-2", 2, "deploy v2", at(1000))]);
      const { result } = rolloutRule(bundle([r, warning("e1", at(30))], { owners: ["app-1", "app-2"] }));
      expect(result?.text).toBe("failures followed deploy v1 within 30 seconds");
    });

    it("breaks revision ties by ascending name in code-unit order", () => {
      const r = rollout("r1", [rs("app-b", 5, "cause b"), rs("app-a", 5, "cause a"), rs("App-z", 5, "cause Z")]);
      const { result } = rolloutRule(bundle([r, warning("e1", at(10))], { owners: ["app-b", "app-a", "App-z"] }));
      // Uppercase "A" sorts before lowercase "a" in code-unit order.
      expect(result?.text).toBe("failures followed cause Z within 10 seconds");
    });

    it("breaks ties by name across different rollout items", () => {
      const r1 = rollout("r1", [rs("app-b", 4, "cause b")]);
      const r2 = rollout("r2", [rs("app-a", 4, "cause a")]);
      const { result } = rolloutRule(bundle([r1, r2, warning("e1", at(10))], { owners: ["app-a", "app-b"] }));
      expect(result?.text).toBe("failures followed cause a within 10 seconds");
      expect(result?.citations.map((c) => c.evidenceId)).toContain("r2");
      expect(result?.citations.map((c) => c.evidenceId)).not.toContain("r1");
    });

    it("cites only the selected pair's supporting failures", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy v1", at(0)), rs("app-2", 2, "deploy v2", at(1000))]);
      // e1 supports only v1; e2 supports only v2.
      const { result } = rolloutRule(
        bundle([r, warning("e1", at(30)), warning("e2", at(1100))], { owners: ["app-1", "app-2"] }),
      );
      expect(result?.text).toBe("failures followed deploy v2 within 100 seconds");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["r1", "r1", "e2"]);
    });
  });

  describe("Challenge_Removal (8.8, 8.9, 8.10)", () => {
    const r = rollout("r1", [rs("app-1", 1, "deploy v1")]);
    const base = bundle([
      r,
      warning("e1", at(60)),
      crashed("c1", at(200)),
      warning("e-unrelated", at(5000)),
      item("n1", "node_condition", JSON.stringify({ conditions: [{ type: "Ready", status: "True" }] })),
    ]);

    it("baseline cites both supporting failures with Pair_Seconds from the earliest", () => {
      const { result } = rolloutRule(base);
      expect(result?.text).toBe("failures followed deploy v1 within 60 seconds");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["r1", "r1", "c1", "e1"]);
    });

    it("recomputes Pair_Seconds when the earliest Supporting_Failure is removed", () => {
      const { result } = rolloutRule(without(base, "e1"));
      expect(result?.level).toBe("probable");
      expect(result?.text).toBe("failures followed deploy v1 within 200 seconds");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["r1", "r1", "c1"]);
    });

    it("keeps Pair_Seconds when a later Supporting_Failure is removed, dropping its citation", () => {
      const { result } = rolloutRule(without(base, "c1"));
      expect(result?.level).toBe("probable");
      expect(result?.text).toBe("failures followed deploy v1 within 60 seconds");
      expect(result?.citations.map((c) => c.evidenceId)).toEqual(["r1", "r1", "e1"]);
    });

    it("omits the claim when the last Supporting_Failure is removed", () => {
      const out = rolloutRule(without(without(base, "e1"), "c1"));
      expect(out.result).toBeUndefined();
    });

    it("keeps the claim at probable when an unrelated item is removed", () => {
      for (const id of ["e-unrelated", "n1"]) {
        const before = rolloutRule(base).result;
        const after = rolloutRule(without(base, id)).result;
        expect(after?.level).toBe("probable");
        expect(after).toEqual(before);
      }
    });

    it("omits the claim when the rollout item is removed", () => {
      const out = rolloutRule(without(base, "r1"));
      expect(out.result).toBeUndefined();
      expect(out.noChangeCause).toBe(false);
    });

    it("falls back to another release when the selected release's rollout item is removed", () => {
      const r2 = rollout("r2", [rs("app-0", 0, "deploy v0")]);
      const b = bundle([r, r2, warning("e1", at(60))], { owners: ["app-1", "app-0"] });
      expect(rolloutRule(b).result?.text).toContain("deploy v1");
      const after = rolloutRule(without(b, "r1")).result;
      expect(after?.text).toBe("failures followed deploy v0 within 60 seconds");
      expect(after?.level).toBe("probable");
    });

    it("does not mutate the input bundle", () => {
      const snapshot = JSON.stringify(base);
      rolloutRule(base);
      expect(JSON.stringify(base)).toBe(snapshot);
    });
  });

  describe("ownership via ownerReferences (8.13)", () => {
    const OWNER_AT = 100;
    const owner = rs("app-1", 1, "deploy owner", at(OWNER_AT));
    const decoyEarlier = rs("app-9", 9, "deploy decoy", at(-500));
    const decoyLater = rs("zzz-7", 7, "deploy later decoy", at(OWNER_AT + 50));
    const r = rollout("r1", [decoyEarlier, owner, decoyLater]);

    it("attributes only to the owning ReplicaSet and quotes its name first", () => {
      const { result } = rolloutRule(bundle([r, warning("e1", at(OWNER_AT + 10))]));
      expect(result?.text).toBe("failures followed deploy owner within 10 seconds");
      expect(result?.citations[0]).toEqual({ evidenceId: "r1", quote: "app-1" });
      expect(result?.citations[1]).toEqual({ evidenceId: "r1", quote: "deploy owner" });
      const quotes = (result?.citations ?? []).map((c) => c.quote);
      for (const decoy of ["app-9", "zzz-7", "deploy decoy", "deploy later decoy"]) {
        expect(quotes).not.toContain(decoy);
      }
    });

    it("never uses a decoy with an earlier creation and higher revision, even when only it has a supporting failure", () => {
      // at(-400) is inside the earlier decoy's window but before the owner's creation.
      const out = rolloutRule(bundle([r, warning("e1", at(-400))]));
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(false);
    });

    it("ignores a failure that only a decoy's window holds", () => {
      const out = rolloutRule(bundle([r, warning("e1", at(OWNER_AT + 700))]));
      expect(out.result).toBeUndefined();
    });

    it("ignores ownerReferences that are not ReplicaSets", () => {
      const b = bundle([r, warning("e1", at(OWNER_AT + 10))], { owners: [] });
      (b.pod as { ownerReferences: unknown[] }).ownerReferences = [
        { apiVersion: "apps/v1", kind: "StatefulSet", name: "app-1", uid: "u" },
      ];
      const out = rolloutRule(b);
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(true);
    });
  });

  describe("ownership via pod-name prefix for pod_deleted (8.13)", () => {
    const opts: BundleOpts = { owners: [], trigger: "pod_deleted", podName: "app-1-x7k2p" };

    it("attributes to the ReplicaSet whose name is the pod-name prefix", () => {
      const r = rollout("r1", [rs("app-9", 9, "deploy decoy", at(-500)), rs("app-1", 1, "deploy owner")]);
      const { result } = rolloutRule(bundle([r, warning("e1", at(0))], opts));
      expect(result?.text).toBe("failures followed deploy owner within 0 seconds");
      expect(result?.citations[0]).toEqual({ evidenceId: "r1", quote: "app-1" });
    });

    it("does not treat a shorter prefix as owner when the remainder contains a dash", () => {
      // "app-" is a prefix of the pod name, but the remainder "1-x7k2p" contains "-".
      const r = rollout("r1", [rs("app", 99, "deploy app", at(-10))]);
      const out = rolloutRule(bundle([r, warning("e1", at(5))], opts));
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(true);
    });

    it("does not use the pod-name prefix when the trigger is not pod_deleted", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy owner")]);
      const out = rolloutRule(bundle([r, warning("e1", at(5))], { ...opts, trigger: "container_terminated" }));
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(true);
    });

    it("does not use the pod-name prefix when a ReplicaSet ownerReference exists", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy prefix match")]);
      const out = rolloutRule(bundle([r, warning("e1", at(5))], { ...opts, owners: ["other-rs"] }));
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(true);
    });
  });

  describe("ownership unestablished (8.14)", () => {
    it("flags it and yields no claim when no listed ReplicaSet owns the pod", () => {
      const r = rollout("r1", [rs("other-1", 5, "deploy other", at(-10)), rs("other-2", 6, "deploy other 2", at(-20))]);
      const out = rolloutRule(bundle([r, warning("e1", at(5))]));
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(true);
      expect(out.noChangeCause).toBe(false);
    });

    it("is not flagged when no rollout item lists ReplicaSets", () => {
      expect(rolloutRule(bundle([warning("e1", at(5))])).ownershipUnestablished).toBe(false);
      expect(rolloutRule(bundle([rollout("r1", [])])).ownershipUnestablished).toBe(false);
    });

    it("is not flagged when the owner is listed", () => {
      const out = rolloutRule(bundle([rollout("r1", [rs("app-1", 1, "deploy v1")])]));
      expect(out.ownershipUnestablished).toBe(false);
    });

    it("is cleared when the rollout item is removed by a challenge", () => {
      const b = bundle([rollout("r1", [rs("other-1", 1, "deploy other")]), warning("e1", at(5))]);
      expect(rolloutRule(b).ownershipUnestablished).toBe(true);
      expect(rolloutRule(without(b, "r1")).ownershipUnestablished).toBe(false);
    });
  });

  describe("owner with null changeCause or bad timestamp (8.11, 8.15)", () => {
    it("yields no claim and never falls back to a decoy with a changeCause", () => {
      const r = rollout("r1", [rs("app-1", 1, null), rs("app-9", 9, "deploy decoy")]);
      const out = rolloutRule(bundle([r, warning("e1", at(10))]));
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(false);
      // The decoy has a changeCause, so not every changeCause is null.
      expect(out.noChangeCause).toBe(false);
    });

    it("flags noChangeCause when the owner is the only ReplicaSet and its cause is null", () => {
      const out = rolloutRule(bundle([rollout("r1", [rs("app-1", 1, null)]), warning("e1", at(10))]));
      expect(out).toEqual({ noChangeCause: true, ownershipUnestablished: false });
    });

    it("yields no claim when the owner's creationTimestamp is unparseable", () => {
      const r = rollout("r1", [rs("app-1", 1, "deploy v1", "not-a-time")]);
      const out = rolloutRule(bundle([r, warning("e1", at(10))]));
      expect(out.result).toBeUndefined();
      expect(out.ownershipUnestablished).toBe(false);
    });
  });

  describe("window relative to the owner's creation (8.6)", () => {
    const OWNER_AT = 1000;
    const r = rollout("r1", [rs("app-1", 1, "deploy v1", at(OWNER_AT)), rs("app-9", 9, "deploy decoy", at(0))]);
    const cases: Array<[string, number, boolean]> = [
      ["creation - 1", OWNER_AT - 1, false],
      ["creation", OWNER_AT, true],
      ["creation + 600", OWNER_AT + 600, true],
      ["creation + 601", OWNER_AT + 601, false],
    ];
    for (const [label, offset, supported] of cases) {
      it(`failure at ${label} ${supported ? "supports" : "does not support"} the owner`, () => {
        const { result } = rolloutRule(bundle([r, warning("e1", at(offset))]));
        expect(result !== undefined).toBe(supported);
        if (result) {
          expect(result.text).toBe(`failures followed deploy v1 within ${offset - OWNER_AT} seconds`);
          expect(result.citations.map((c) => c.quote)).not.toContain("app-9");
        }
      });
    }

    it("treats a container_status failure exactly at creation as 0 seconds", () => {
      const { result } = rolloutRule(bundle([r, crashed("c1", at(OWNER_AT))]));
      expect(result?.text).toBe("failures followed deploy v1 within 0 seconds");
    });
  });

  describe("result shape (8.14)", () => {
    it("always carries noChangeCause and ownershipUnestablished booleans", () => {
      const b = bundle([rollout("r1", [rs("app-1", 1, "deploy v1")]), warning("e1", at(5))]);
      const out = rolloutRule(b);
      expect(Object.keys(out).sort()).toEqual(["noChangeCause", "ownershipUnestablished", "result"]);
      expect(out.noChangeCause).toBe(false);
      expect(out.ownershipUnestablished).toBe(false);
      expect(Object.keys(rolloutRule(bundle([]))).sort()).toEqual(["noChangeCause", "ownershipUnestablished"]);
    });
  });
});
