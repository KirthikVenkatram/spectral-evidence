import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseAllDocuments } from "yaml";
import { describe, expect, it } from "vitest";

const manifestPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../demo/rbac/collector-readonly.yaml",
);

interface PolicyRule {
  apiGroups?: string[];
  resources?: string[];
  verbs?: string[];
}

interface Doc {
  kind?: string;
  rules?: PolicyRule[];
}

const docs = parseAllDocuments(readFileSync(manifestPath, "utf8")).map(
  (d) => d.toJS() as Doc,
);
const clusterRoles = docs.filter((d) => d?.kind === "ClusterRole");
const rules = clusterRoles.flatMap((r) => r.rules ?? []);

const EXPECTED_RESOURCES = [
  "pods",
  "pods/log",
  "events",
  "replicasets",
  "deployments",
  "nodes",
];

describe("collector read-only RBAC manifest", () => {
  it("defines exactly one ClusterRole with rules", () => {
    expect(clusterRoles).toHaveLength(1);
    expect(rules.length).toBeGreaterThan(0);
  });

  it("grants only get and list in every rule", () => {
    for (const rule of rules) {
      expect([...(rule.verbs ?? [])].sort()).toEqual(["get", "list"]);
    }
  });

  it("covers exactly the six named resources", () => {
    const resources = rules.flatMap((r) => r.resources ?? []);
    expect([...resources].sort()).toEqual([...EXPECTED_RESOURCES].sort());
  });

  it("never references secrets or wildcards", () => {
    for (const rule of rules) {
      for (const value of [...(rule.resources ?? []), ...(rule.verbs ?? [])]) {
        expect(value).not.toMatch(/secrets/i);
        expect(value).not.toBe("*");
      }
    }
  });
});
