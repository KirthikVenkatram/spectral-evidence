// Lint-style checks that enforce the KubeClient boundary (Requirements 2.1, 2.2, 17.3).
// Files are discovered at test time, so modules added later are covered automatically.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const LIBRARY = "@kubernetes/client-node";
const BOUNDARY_FILE = "kubeClient.ts";

/** Non-test sources only: `*.test.ts` files are excluded from the scan. */
function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) out.push(full);
  }
  return out;
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/** Any module specifier loaded from the Kubernetes client library. */
export function importsLibrary(code: string): boolean {
  const spec = `["']${LIBRARY.replace(/[/@.-]/g, (c) => `\\${c}`)}(?:/[^"']*)?["']`;
  const patterns = [
    new RegExp(`\\bfrom\\s*${spec}`),
    new RegExp(`\\bimport\\s*${spec}`),
    new RegExp(`\\bimport\\s*\\(\\s*${spec}`),
    new RegExp(`\\brequire\\s*\\(\\s*${spec}`),
  ];
  return patterns.some((p) => p.test(code));
}

/** Kubernetes API verbs that mutate the cluster or open streams to it. */
const MUTATING_CALL =
  /\b(?:create|patch|replace|delete|connect)(?:Namespaced\w*|Collection\w*|Namespace|Node\w*|Connect\w*|Get\w+|Post\w+|Put\w+|Head\w+|Options\w+|Patch\w+|Pod\w*|Deployment\w*|ReplicaSet\w*|Secret\w*|ConfigMap\w*|Service\w*|Event\w*)\s*\(/;

export function callsMutatingApi(code: string): boolean {
  return MUTATING_CALL.test(code);
}

const K8S_TYPE_NAME =
  /\b(?:V1[A-Z]\w*|V1beta1[A-Z]\w*|CoreV1Event|CoreV1Api|AppsV1Api|KubeConfig)\b/;

/** Does the code have an import (value or type) from "./kubeClient" (or "../kubeClient" in subfolders)? */
export function importsFromKubeClient(code: string): boolean {
  return /\bfrom\s*["']\.{1,2}\/kubeClient(?:\.js)?["']/.test(code);
}

const sources = listSourceFiles(SRC_DIR).map((file) => ({
  name: file.slice(SRC_DIR.length + 1),
  code: stripComments(readFileSync(file, "utf8")),
}));

describe("KubeClient boundary: rule detectors", () => {
  it("detects value, type, side-effect, dynamic and require imports of the library", () => {
    expect(importsLibrary(`import { KubeConfig } from "@kubernetes/client-node";`)).toBe(true);
    expect(importsLibrary(`import type { V1Pod } from '@kubernetes/client-node'`)).toBe(true);
    expect(importsLibrary(`import "@kubernetes/client-node";`)).toBe(true);
    expect(importsLibrary(`const k = await import("@kubernetes/client-node");`)).toBe(true);
    expect(importsLibrary(`export type { V1Pod } from "@kubernetes/client-node";`)).toBe(true);
    expect(importsLibrary(`import { x } from "./kubeClient.js";`)).toBe(false);
  });

  it("flags Kubernetes mutating API calls but not Map.delete or local helpers", () => {
    expect(callsMutatingApi(`api.createNamespacedPod({ namespace })`)).toBe(true);
    expect(callsMutatingApi(`api.patchNamespacedPod(x)`)).toBe(true);
    expect(callsMutatingApi(`api.replaceNamespacedDeployment(x)`)).toBe(true);
    expect(callsMutatingApi(`api.deleteNamespacedPod(x)`)).toBe(true);
    expect(callsMutatingApi(`api.connectGetNamespacedPodExec(x)`)).toBe(true);
    expect(callsMutatingApi(`api.deleteNode(x)`)).toBe(true);
    expect(callsMutatingApi(`map.delete(key)`)).toBe(false);
    expect(callsMutatingApi(`set.delete(key); createKubeClient(ctx)`)).toBe(false);
    expect(callsMutatingApi(`api.readNamespacedPod(x); api.listNamespacedEvent(x)`)).toBe(false);
    expect(callsMutatingApi(`createBundle(x); replaceAll("a", "b")`)).toBe(false);
  });
});

describe("KubeClient boundary: source scan", () => {
  it("finds the boundary module and scans only non-test sources", () => {
    const names = sources.map((s) => s.name);
    expect(names).toContain(BOUNDARY_FILE);
    expect(names.some((n) => n.endsWith(".test.ts"))).toBe(false);
  });

  it("imports @kubernetes/client-node only in kubeClient.ts (including import type)", () => {
    const offenders = sources
      .filter((s) => s.name !== BOUNDARY_FILE && importsLibrary(s.code))
      .map((s) => s.name);
    expect(offenders).toEqual([]);
    const boundary = sources.find((s) => s.name === BOUNDARY_FILE);
    expect(boundary && importsLibrary(boundary.code)).toBe(true);
  });

  it("imports Kubernetes types from ./kubeClient in every other module that uses them", () => {
    const offenders = sources
      .filter((s) => s.name !== BOUNDARY_FILE)
      .filter((s) => K8S_TYPE_NAME.test(s.code) && !importsFromKubeClient(s.code))
      .map((s) => s.name);
    expect(offenders).toEqual([]);
  });

  it("never calls create/patch/replace/delete/connect Kubernetes API methods", () => {
    const offenders = sources.filter((s) => callsMutatingApi(s.code)).map((s) => s.name);
    expect(offenders).toEqual([]);
  });
});
