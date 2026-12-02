import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, renderHook, waitFor } from "@testing-library/react";
import { AnswerIndex, PrecomputedAnswer, parseBundle, type EvidenceBundle } from "@spectral/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DataLoader } from "../data/loader.js";
import { useIncidentState } from "./useIncidentState.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const CAPTURED = join(ROOT, "fixtures/captured");
const DATA = join(ROOT, "apps/morgue/public/data");

const bundles: EvidenceBundle[] = readdirSync(CAPTURED)
  .filter((f) => f.endsWith(".json"))
  .map((f) => {
    const r = parseBundle(JSON.parse(readFileSync(join(CAPTURED, f), "utf8")));
    if (!r.success) throw new Error(`fixture ${f} invalid`);
    return r.data;
  });
const index = AnswerIndex.parse(JSON.parse(readFileSync(join(DATA, "index.json"), "utf8")));

// Loader backed by the real precomputed files on disk.
const loadAnswer = vi.fn(async (file: string) => {
  try {
    const value = PrecomputedAnswer.parse(JSON.parse(readFileSync(join(DATA, file), "utf8")));
    return { ok: true as const, value };
  } catch {
    return { ok: false as const, file, issues: ["unreadable"] };
  }
});
const loader: DataLoader = {
  loadBundles: async () => ({ bundles, rejected: [] }),
  loadAnswerIndex: async () => ({ ok: true, value: index }),
  loadAnswer,
};

// A bundle with a full variant and a single-burn variant that changes the verdict.
const entry = index.find(
  (e) =>
    e.removedEvidenceId !== null &&
    e.verdict === "UNKNOWN" &&
    index.some((f) => f.bundleId === e.bundleId && f.question === e.question && f.removedEvidenceId === null),
)!;
const bundle = bundles.find((b) => b.bundleId === entry.bundleId)!;
const removed = entry.removedEvidenceId!;

afterEach(() => loadAnswer.mockClear());

describe("useIncidentState", () => {
  it("shows nothing until asked, then the full precomputed answer", async () => {
    const { result } = renderHook(() => useIncidentState(bundle, index, loader));
    expect(result.current.displayed).toBeNull();
    expect(result.current.hasBurned).toBe(false);
    act(() => result.current.ask());
    expect(result.current.askCount).toBe(1);
    await waitFor(() => expect(result.current.displayed).not.toBeNull());
    expect(result.current.displayed?.rulesOnly).toBe(false);
  });

  it("loads the single-burn variant and summarises the change", async () => {
    const { result } = renderHook(() => useIncidentState(bundle, index, loader));
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.displayed).not.toBeNull());
    const fullVerdict = result.current.displayed!.verdict;
    act(() => result.current.burn(removed));
    await waitFor(() => expect(result.current.changeLines).not.toBeNull());
    expect(result.current.displayed?.rulesOnly).toBe(false);
    expect(result.current.displayed?.verdict).toBe(entry.verdict);
    expect(result.current.hasBurned).toBe(true);
    if (fullVerdict !== entry.verdict) {
      expect(result.current.changeLines!.some((l) => l.text === `verdict: ${fullVerdict} -> ${entry.verdict}`)).toBe(true);
    }
  });

  it("falls back to rules-only after two burns, keeps burns on question change, and restores", async () => {
    const { result } = renderHook(() => useIncidentState(bundle, index, loader));
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.displayed).not.toBeNull());
    const second = bundle.evidence.find((e) => e.id !== removed)!.id;
    act(() => result.current.burn(removed));
    act(() => result.current.burn(second));
    await waitFor(() => expect(result.current.displayed?.rulesOnly).toBe(true));
    expect(result.current.burnedIds).toEqual([removed, second]);
    act(() => result.current.setQuestion("some other question"));
    expect(result.current.burnedIds).toEqual([removed, second]);
    act(() => result.current.restoreAll());
    expect(result.current.hasBurned).toBe(false);
    expect(result.current.changeLines).toBeNull();
  });

  it("records an unknown id as lastIssue without changing the burned set", () => {
    const { result } = renderHook(() => useIncidentState(bundle, index, loader));
    act(() => result.current.burn("NOPE"));
    expect(result.current.burnedIds).toEqual([]);
    expect(result.current.lastIssue).toBeTruthy();
    expect(result.current.changeLines).toBeNull();
  });

  it("toggles the selected claim and clears it when the claim disappears after a burn", async () => {
    const { result } = renderHook(() => useIncidentState(bundle, index, loader));
    act(() => result.current.ask());
    await waitFor(() => expect(result.current.displayed).not.toBeNull());
    const claim = result.current.displayed!.claims[0];
    if (!claim) return;
    act(() => result.current.toggle(claim.id));
    expect(result.current.selectedClaimId).toBe(claim.id);
    act(() => result.current.toggle(claim.id));
    expect(result.current.selectedClaimId).toBeNull();
    act(() => result.current.toggle(claim.id));
    act(() => result.current.burn(removed));
    await waitFor(() => expect(result.current.changeLines).not.toBeNull());
    const still = result.current.displayed!.claims.some((c) => c.id === claim.id);
    await waitFor(() => expect(result.current.selectedClaimId).toBe(still ? claim.id : null));
  });

  it("resets when the bundle changes", async () => {
    const other = bundles.find((b) => b.bundleId !== bundle.bundleId)!;
    const { result, rerender } = renderHook(({ b }) => useIncidentState(b, index, loader), {
      initialProps: { b: bundle },
    });
    act(() => result.current.burn(removed));
    expect(result.current.hasBurned).toBe(true);
    rerender({ b: other });
    expect(result.current.hasBurned).toBe(false);
    expect(result.current.askCount).toBe(0);
    expect(result.current.state.challenge.bundle).toBe(other);
  });

  it("writes nothing to web storage", async () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    const { result } = renderHook(() => useIncidentState(bundle, index, loader));
    act(() => result.current.ask());
    act(() => result.current.burn(removed));
    await waitFor(() => expect(result.current.displayed).not.toBeNull());
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });
});
