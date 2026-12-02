import { EventContent } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { buildEvent, buildPod, mockKubeClient } from "../test-helpers.js";
import { captureEvents } from "./events.js";

const UID = "5a1e0000-0000-4000-8000-000000000001";

describe("captureEvents", () => {
  it("matches by uid when the pod exists and ignores other pods", async () => {
    const pod = buildPod({ scenario: "oom-ghost" });
    const uid = pod.metadata?.uid ?? UID;
    const client = mockKubeClient({
      listEvents: async () => [
        buildEvent({ name: "mine", podUid: uid }),
        buildEvent({ name: "other", podUid: "different-uid" }),
      ],
    });
    const r = await captureEvents(client, "default", pod, "oom-ghost");
    expect(r.evidence).toHaveLength(1);
    expect(r.evidence[0]?.kind).toBe("event");
    expect(r.missing).toEqual([]);
    expect(EventContent.safeParse(JSON.parse(r.evidence[0]?.content ?? "")).success).toBe(true);
  });

  it("matches by name and kind Pod when the pod is gone", async () => {
    const client = mockKubeClient({
      listEvents: async () => [
        buildEvent({ name: "a", podName: "gone" }),
        buildEvent({ name: "b", podName: "someone-else" }),
      ],
    });
    const r = await captureEvents(client, "default", { notFound: true }, "gone");
    expect(r.evidence).toHaveLength(1);
    expect(r.evidence[0]?.source).toContain("event/a");
  });

  it("falls back to creationTimestamp when all timestamps are null", async () => {
    const client = mockKubeClient({
      listEvents: async () => [
        buildEvent({
          name: "x",
          firstTimestamp: null,
          lastTimestamp: null,
          eventTime: null,
          creationTimestamp: new Date("2026-10-31T23:00:00Z"),
        }),
      ],
    });
    const r = await captureEvents(client, "default", { notFound: true }, "oom-ghost");
    const content = JSON.parse(r.evidence[0]?.content ?? "") as EventContent;
    expect(content.firstTimestamp).toBe("2026-10-31T23:00:00Z");
    expect(content.lastTimestamp).toBeNull();
    expect(content.eventTime).toBeNull();
  });

  it("omits an event with no usable timestamp and records it by name", async () => {
    const event = buildEvent({ name: "stampless", firstTimestamp: null, lastTimestamp: null, eventTime: null });
    delete (event.metadata as { creationTimestamp?: Date }).creationTimestamp;
    const client = mockKubeClient({ listEvents: async () => [event] });
    const r = await captureEvents(client, "default", { notFound: true }, "oom-ghost");
    expect(r.evidence).toEqual([]);
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]?.kind).toBe("event");
    expect(r.missing[0]?.reason).toContain("stampless");
    expect(r.missing[0]?.reason).toContain("no timestamp");
  });

  it("records missing evidence when no events match", async () => {
    const r = await captureEvents(mockKubeClient(), "default", { notFound: true }, "gone");
    expect(r.evidence).toEqual([]);
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]?.kind).toBe("event");
    expect(r.missing[0]?.reason).toContain("no events were found");
  });

  it("orders by earliest timestamp, then by name", async () => {
    const t = (s: string) => new Date(s);
    const client = mockKubeClient({
      listEvents: async () => [
        buildEvent({ name: "late", firstTimestamp: t("2026-10-31T23:20:00Z"), lastTimestamp: null }),
        buildEvent({ name: "b", firstTimestamp: t("2026-10-31T23:10:00Z"), lastTimestamp: null }),
        buildEvent({ name: "a", firstTimestamp: null, lastTimestamp: t("2026-10-31T23:10:00Z") }),
      ],
    });
    const r = await captureEvents(client, "default", { notFound: true }, "oom-ghost");
    expect(r.evidence.map((e) => e.source.split("event/")[1])).toEqual(["a", "b", "late"]);
  });
});
