import { z } from "zod";

export const ReplicaSetEntry = z.looseObject({
  name: z.string(),
  revision: z.number(),
  changeCause: z.string().nullable(),
  creationTimestamp: z.string(),
});
export type ReplicaSetEntry = z.infer<typeof ReplicaSetEntry>;

export const RolloutContent = z.looseObject({
  deployment: z.string().nullish(),
  replicaSets: z.array(ReplicaSetEntry),
});
export type RolloutContent = z.infer<typeof RolloutContent>;

export function safeParseRollout(content: string): RolloutContent | undefined {
  try {
    const result = RolloutContent.safeParse(JSON.parse(content));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
