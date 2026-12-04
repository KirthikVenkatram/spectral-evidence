import { checkFile, MESSAGES, validateText, type LocalResult } from "./localBundle.js";

/**
 * Reads a chosen or dropped file with `FileReader` and validates it. Nothing leaves the
 * browser: there is no fetch, no XHR and no storage here.
 */
export function readLocalFile(file: File): Promise<LocalResult> {
  const rejected = checkFile(file);
  if (rejected !== null) return Promise.resolve({ ok: false, message: rejected });

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve({ ok: false, message: MESSAGES.unreadable });
    reader.onload = () => {
      const text = reader.result;
      resolve(typeof text === "string" ? validateText(text) : { ok: false, message: MESSAGES.unreadable });
    };
    try {
      reader.readAsText(file);
    } catch {
      resolve({ ok: false, message: MESSAGES.unreadable });
    }
  });
}
