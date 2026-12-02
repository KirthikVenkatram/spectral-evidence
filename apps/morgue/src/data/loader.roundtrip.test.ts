import { validBundleArb } from "@spectral/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createDataLoader, type FetchLike } from "./loader";

const BASE = "/spectral-evidence/";

function fakeFetch(files: Record<string, string>): FetchLike {
  return async (url) => {
    const path = url.slice(BASE.length);
    const body = files[path];
    if (body === undefined) return new Response("not found", { status: 404 });
    return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
  };
}

describe("Data Loader bundle round-trip", () => {
  // Feature: morgue-ui, Property 14: Loaded bundles round-trip through JSON
  // **Validates: Requirements 2.9**
  it("loads a serialized valid bundle as a deeply equal bundle", async () => {
    await fc.assert(
      fc.asyncProperty(validBundleArb(), async (bundle) => {
        const loader = createDataLoader(
          fakeFetch({
            "data/bundles/index.json": JSON.stringify(["b.json"]),
            "data/bundles/b.json": JSON.stringify(bundle),
          }),
          BASE,
        );
        const { bundles, rejected } = await loader.loadBundles();
        expect(rejected).toEqual([]);
        expect(bundles).toHaveLength(1);
        expect(bundles[0]).toEqual(bundle);
      }),
      { numRuns: 100 },
    );
  });
});
