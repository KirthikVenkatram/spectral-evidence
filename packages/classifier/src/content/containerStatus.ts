import { z } from "zod";

export const TerminatedBlock = z.looseObject({
  exitCode: z.number().nullish(),
  reason: z.string().nullish(),
  startedAt: z.string().nullish(),
  finishedAt: z.string().nullish(),
});
export type TerminatedBlock = z.infer<typeof TerminatedBlock>;

export const WaitingBlock = z.looseObject({
  reason: z.string().nullish(),
  message: z.string().nullish(),
});
export type WaitingBlock = z.infer<typeof WaitingBlock>;

const StateBlock = z.looseObject({
  terminated: TerminatedBlock.nullish(),
  waiting: WaitingBlock.nullish(),
});

export const ContainerStatusContent = z.looseObject({
  name: z.string(),
  state: StateBlock.nullish(),
  lastState: StateBlock.nullish(),
  restartCount: z.number().nullish(),
});
export type ContainerStatusContent = z.infer<typeof ContainerStatusContent>;

export function safeParseContainerStatus(content: string): ContainerStatusContent | undefined {
  try {
    const result = ContainerStatusContent.safeParse(JSON.parse(content));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
