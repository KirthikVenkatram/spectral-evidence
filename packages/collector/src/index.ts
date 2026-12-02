// Public API barrel for @spectral/collector. Modules are exported here as they are added.
export { REDACTION_RULES_VERSION, redact, redactJsonStrings } from "./redact.js";
export type { RedactResult } from "./redact.js";
export {
  ClusterUnreachableError,
  ContextNotFoundError,
  KubeApiError,
  createKubeClient,
  isPodNotFound,
} from "./kubeClient.js";
export { EventContentError, buildBundle } from "./assemble.js";
export type { AssembleInput, AssembleOutput } from "./assemble.js";
export { BundleWriteError, writeBundleFile } from "./write.js";
export { runCollection } from "./collect.js";
export type { CollectionResult } from "./collect.js";
export type { CliOptions } from "./options.js";
export { CliUsageError, defaultOutputPath, main, parseCliArgs } from "./cli.js";
export type { MainDeps } from "./cli.js";
export { selectTrigger, timingFor } from "./trigger.js";
export type { TriggerInput } from "./trigger.js";
export type { CaptureResult } from "./capture/types.js";
export { captureContainerStatuses } from "./capture/containerStatus.js";
export { captureLogs } from "./capture/logs.js";
export { captureEvents } from "./capture/events.js";
export { capturePodSpec } from "./capture/podSpec.js";
export { captureRollout } from "./capture/rollout.js";
export { captureNodeCondition } from "./capture/nodeCondition.js";
export { captureNeighborPods } from "./capture/neighborPods.js";
export type {
  CoreV1Event,
  KubeClient,
  PodNotFound,
  V1Deployment,
  V1Node,
  V1Pod,
  V1ReplicaSet,
} from "./kubeClient.js";
