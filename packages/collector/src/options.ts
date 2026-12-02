/** Parsed `spectral collect` options. Shared by cli.ts and collect.ts. */
export interface CliOptions {
  context: string;
  namespace: string;
  pod: string;
  deployment?: string;
  out?: string;
  logTail: number;
}
