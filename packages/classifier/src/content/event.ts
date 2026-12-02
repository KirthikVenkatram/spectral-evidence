import { z } from "zod";

export const EventContent = z.looseObject({
  type: z.string(),
  reason: z.string(),
  message: z.string(),
  firstTimestamp: z.string().nullish(),
  lastTimestamp: z.string().nullish(),
  count: z.number().nullish(),
});
export type EventContent = z.infer<typeof EventContent>;

export function safeParseEvent(content: string): EventContent | undefined {
  try {
    const result = EventContent.safeParse(JSON.parse(content));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
