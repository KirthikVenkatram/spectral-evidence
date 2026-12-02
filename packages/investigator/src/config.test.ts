import { describe, expect, it } from "vitest";
import { DEFAULT_BASE_URL, DEFAULT_MODEL, loadLlmConfig } from "./config.js";
import { fakeApiKey } from "./testing/fake-secrets.js";

const SECRET = fakeApiKey("cfg");
const none = () => undefined;

describe("loadLlmConfig", () => {
  describe("defaults (Req 2.2, 2.3)", () => {
    it("substitutes the default base URL and model when unset", () => {
      // Default base URL is remote, so a key is required.
      const cfg = loadLlmConfig({ LLM_API_KEY: SECRET }, none);
      expect(cfg.baseUrl).toBe(DEFAULT_BASE_URL);
      expect(cfg.model).toBe(DEFAULT_MODEL);
      expect(cfg.apiKey).toBe(SECRET);
    });

    it("treats empty and whitespace-only values as unset", () => {
      const cfg = loadLlmConfig(
        { LLM_BASE_URL: "  ", LLM_MODEL: "", LLM_API_KEY: SECRET },
        none,
      );
      expect(cfg.baseUrl).toBe(DEFAULT_BASE_URL);
      expect(cfg.model).toBe(DEFAULT_MODEL);
    });

    it("trims a trailing slash from the base URL", () => {
      const cfg = loadLlmConfig(
        { LLM_BASE_URL: "https://example.test/v1/", LLM_API_KEY: SECRET },
        none,
      );
      expect(cfg.baseUrl).toBe("https://example.test/v1");
    });
  });

  describe("precedence (Req 2.1, 2.4)", () => {
    it("reads values from the injected .env text", () => {
      const text = [
        "# comment",
        "",
        "LLM_BASE_URL=https://file.test/v1",
        "export LLM_MODEL=\"file-model\"",
        `LLM_API_KEY='${SECRET}'`,
      ].join("\n");
      const cfg = loadLlmConfig({}, () => text);
      expect(cfg).toEqual({
        baseUrl: "https://file.test/v1",
        model: "file-model",
        apiKey: SECRET,
      });
    });

    it("lets process.env override .env per variable", () => {
      const text = "LLM_MODEL=file-model\nLLM_API_KEY=file-key\nLLM_BASE_URL=https://file.test/v1";
      const cfg = loadLlmConfig(
        { LLM_MODEL: "env-model", LLM_API_KEY: "env-key" },
        () => text,
      );
      expect(cfg.model).toBe("env-model");
      expect(cfg.apiKey).toBe("env-key");
      expect(cfg.baseUrl).toBe("https://file.test/v1");
    });

    it("works when the reader finds no file", () => {
      const cfg = loadLlmConfig({ LLM_API_KEY: SECRET }, none);
      expect(cfg.apiKey).toBe(SECRET);
    });
  });

  describe("unknown keys (Req 2.5)", () => {
    it("ignores non-LLM names in .env and process.env", () => {
      const text = "AWS_SECRET_ACCESS_KEY=abc\nOTHER=1\nLLM_MODEL=m1";
      const cfg = loadLlmConfig(
        { LLM_API_KEY: SECRET, PATH: "/bin", LLM_EXTRA: "x" },
        () => text,
      );
      expect(cfg).toEqual({
        baseUrl: DEFAULT_BASE_URL,
        model: "m1",
        apiKey: SECRET,
      });
      expect(Object.keys(cfg).sort()).toEqual(["apiKey", "baseUrl", "model"]);
    });
  });

  describe("API key requirement (Req 2.6, 2.7)", () => {
    it("fails when the key is missing on a remote host", () => {
      expect(() => loadLlmConfig({}, none)).toThrow(/LLM_API_KEY/);
      expect(() =>
        loadLlmConfig({ LLM_BASE_URL: "https://remote.test/v1", LLM_API_KEY: "  " }, none),
      ).toThrow(/LLM_API_KEY/);
    });

    it.each([
      "http://localhost:11434/v1",
      "http://127.0.0.1:11434/v1",
      "http://[::1]:11434/v1",
    ])("allows an empty key for local host %s", (baseUrl) => {
      const cfg = loadLlmConfig({ LLM_BASE_URL: baseUrl, LLM_MODEL: "llama3" }, none);
      expect(cfg.apiKey).toBe("");
      expect(cfg.baseUrl).toBe(baseUrl);
    });

    it("does not treat look-alike hosts as local", () => {
      expect(() =>
        loadLlmConfig({ LLM_BASE_URL: "http://localhost.evil.test/v1" }, none),
      ).toThrow(/LLM_API_KEY/);
    });
  });

  describe("URL validation (Req 2.8)", () => {
    it("rejects an unparseable URL", () => {
      expect(() =>
        loadLlmConfig({ LLM_BASE_URL: "not a url", LLM_API_KEY: SECRET }, none),
      ).toThrow(/LLM_BASE_URL/);
    });

    it.each(["ftp://example.test/v1", "file:///etc/passwd", "ws://example.test"])(
      "rejects non-http scheme %s",
      (baseUrl) => {
        expect(() =>
          loadLlmConfig({ LLM_BASE_URL: baseUrl, LLM_API_KEY: SECRET }, none),
        ).toThrow(/LLM_BASE_URL/);
      },
    );
  });

  describe("error messages never contain a key value", () => {
    const messageOf = (fn: () => unknown): string => {
      try {
        fn();
      } catch (e) {
        return (e as Error).message;
      }
      throw new Error("expected throw");
    };

    it("omits the key on invalid URL, bad scheme and from .env", () => {
      const invalid = messageOf(() =>
        loadLlmConfig({ LLM_BASE_URL: "nope", LLM_API_KEY: SECRET }, none),
      );
      const scheme = messageOf(() =>
        loadLlmConfig({ LLM_BASE_URL: "ftp://x.test", LLM_API_KEY: SECRET }, none),
      );
      const fromFile = messageOf(() =>
        loadLlmConfig({}, () => `LLM_BASE_URL=ftp://x.test\nLLM_API_KEY=${SECRET}`),
      );
      for (const m of [invalid, scheme, fromFile]) {
        expect(m).not.toContain(SECRET);
      }
    });

    it("does not echo a credential embedded in the URL", () => {
      const m = messageOf(() =>
        loadLlmConfig({ LLM_BASE_URL: `ftp://user:${SECRET}@x.test` }, none),
      );
      expect(m).not.toContain(SECRET);
    });
  });
});
