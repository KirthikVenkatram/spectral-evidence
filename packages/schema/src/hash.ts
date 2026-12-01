import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

const encoder = new TextEncoder();

/**
 * Lowercase SHA-256 hex digest of the UTF-8 bytes of `content`.
 * Works in Node and in the browser. Lone surrogates encode as U+FFFD, as with any UTF-8 encoder.
 */
export function hashContent(content: string): string {
  return bytesToHex(sha256(encoder.encode(content)));
}
