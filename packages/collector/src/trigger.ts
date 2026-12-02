import type { Timing, Trigger } from "@spectral/schema";

export interface TriggerInput {
  podExists: boolean;
  /** Any container waiting with ErrImagePull or ImagePullBackOff. */
  hasImagePullWaiting: boolean;
  hasLastStateTerminated: boolean;
  podPhaseFailed: boolean;
}

/** Fixed precedence: pod_deleted, image_pull_failure, container_terminated, pod_failed, else null. */
export function selectTrigger(input: TriggerInput): Trigger | null {
  if (!input.podExists) return "pod_deleted";
  if (input.hasImagePullWaiting) return "image_pull_failure";
  if (input.hasLastStateTerminated) return "container_terminated";
  if (input.podPhaseFailed) return "pod_failed";
  return null;
}

export function timingFor(terminationObserved: boolean): Timing {
  return terminationObserved ? "after_termination" : "unknown";
}
