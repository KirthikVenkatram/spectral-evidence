import { z } from "zod";

export const NodeConditionEntry = z.looseObject({
  type: z.string(),
  status: z.string(),
  reason: z.string().nullish(),
  message: z.string().nullish(),
  lastTransitionTime: z.string().nullish(),
});
export type NodeConditionEntry = z.infer<typeof NodeConditionEntry>;

export const NodeConditionContent = z.looseObject({
  node: z.string().nullish(),
  conditions: z.array(NodeConditionEntry),
});
export type NodeConditionContent = z.infer<typeof NodeConditionContent>;

export function safeParseNodeCondition(content: string): NodeConditionContent | undefined {
  try {
    const result = NodeConditionContent.safeParse(JSON.parse(content));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
