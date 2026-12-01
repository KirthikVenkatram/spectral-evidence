import { EvidenceBundle } from "./bundle.js";

export type ParseIssue = { path: string; message: string };

export type ParseResult =
  | { success: true; data: EvidenceBundle }
  | { success: false; issues: ParseIssue[] };

/** Validate unknown input as an evidence bundle. Never throws. */
export function parseBundle(input: unknown): ParseResult {
  try {
    const result = EvidenceBundle.safeParse(input);
    if (result.success) return { success: true, data: result.data };
    return {
      success: false,
      issues: result.error.issues.map((issue) => ({
        path: issue.path.map(String).join("."),
        message: issue.message,
      })),
    };
  } catch {
    // Hostile input (throwing getters, revoked proxies) can make the validator itself throw.
    return { success: false, issues: [{ path: "", message: "Input could not be read as an evidence bundle" }] };
  }
}
