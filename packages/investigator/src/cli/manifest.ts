import { z } from "zod";

/**
 * Questions_Manifest: the JSON file `demo/questions.json`.
 * `bundle` is a bundle file path, resolved against the current working directory.
 */
export const QuestionsManifestEntry = z
  .object({
    bundle: z.string().min(1),
    questions: z.array(z.string().min(1)).min(1),
  })
  .strict();
export type QuestionsManifestEntry = z.infer<typeof QuestionsManifestEntry>;

export const QuestionsManifest = z
  .object({
    bundles: z.array(QuestionsManifestEntry).min(1),
  })
  .strict();
export type QuestionsManifest = z.infer<typeof QuestionsManifest>;
