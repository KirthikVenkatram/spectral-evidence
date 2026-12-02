import { describe, expect, it } from "vitest";
import {
  DEFAULT_BASE_URL,
  DEFAULT_MAX_COMPLETION_TOKENS,
  DEFAULT_MAX_PROMPT_TOKENS,
  DEFAULT_MODEL,
  loadLlmConfig,
  loadMaxCompletionTokens,
  loadMaxPromptTokens,
} from "./config.js";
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
        reasoningEffort: "low",
      });
      expect(Object.keys(cfg).sort()).toEqual(["apiKey", "baseUrl", "model", "reasoningEffort"]);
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

describe("loadMaxPromptTokens (Requirement 18.2, 18.3)", () => {
  it("defaults to 4500", () => {
    expect(DEFAULT_MAX_PROMPT_TOKENS).toBe(4500);
    expect(loadMaxPromptTokens({}, none)).toBe(4500);
    expect(loadMaxPromptTokens({ LLM_MAX_PROMPT_TOKENS: "  " }, none)).toBe(4500);
  });

  it("reads the environment and lets it win over .env", () => {
    expect(loadMaxPromptTokens({ LLM_MAX_PROMPT_TOKENS: "3000" }, none)).toBe(3000);
    expect(loadMaxPromptTokens({}, () => "LLM_MAX_PROMPT_TOKENS=2000\n")).toBe(2000);
    expect(loadMaxPromptTokens({ LLM_MAX_PROMPT_TOKENS: "3000" }, () => "LLM_MAX_PROMPT_TOKENS=2000")).toBe(3000);
  });

  it.each(["abc", "0", "-3", "1.5", "1e3"])("rejects %j and names the variable", (value) => {
    expect(() => loadMaxPromptTokens({ LLM_MAX_PROMPT_TOKENS: value }, none)).toThrow(/LLM_MAX_PROMPT_TOKENS/);
  });

  it("does not change LlmConfig or let .env set other names", () => {
    const cfg = loadLlmConfig({ LLM_API_KEY: SECRET }, () => "LLM_MAX_PROMPT_TOKENS=2000\nOTHER=1\n");
    expect(Object.keys(cfg).sort()).toEqual(["apiKey", "baseUrl", "model", "reasoningEffort"]);
  });
});

describe("LLM_REASONING_EFFORT (Requirement 2.10, 2.11)", () => {
  const local = { LLM_BASE_URL: "http://localhost:11434/v1" };

  it("defaults to low on Groq and to unset elsewhere", () => {
    expect(loadLlmConfig({ LLM_API_KEY: SECRET }, none).reasoningEffort).toBe("low");
    expect(loadLlmConfig({ LLM_API_KEY: SECRET, LLM_BASE_URL: "https://eu.api.groq.com/v1" }, none).reasoningEffort).toBe("low");
    expect(loadLlmConfig(local, none)).not.toHaveProperty("reasoningEffort");
    expect(loadLlmConfig({ LLM_API_KEY: SECRET, LLM_BASE_URL: "https://notgroq.com/v1" }, none)).not.toHaveProperty(
      "reasoningEffort",
    );
  });

  it("accepts low, medium and high from env, and env wins over .env", () => {
    for (const v of ["low", "medium", "high"]) {
      expect(loadLlmConfig({ ...local, LLM_REASONING_EFFORT: v }, none).reasoningEffort).toBe(v);
    }
    expect(loadLlmConfig({ ...local }, () => "LLM_REASONING_EFFORT=high").reasoningEffort).toBe("high");
    expect(
      loadLlmConfig({ ...local, LLM_REASONING_EFFORT: "medium" }, () => "LLM_REASONING_EFFORT=high").reasoningEffort,
    ).toBe("medium");
  });

  it("treats an empty value as unset", () => {
    expect(loadLlmConfig({ LLM_API_KEY: SECRET, LLM_REASONING_EFFORT: " " }, none).reasoningEffort).toBe("low");
    expect(loadLlmConfig({ ...local, LLM_REASONING_EFFORT: "" }, none)).not.toHaveProperty("reasoningEffort");
  });

  it("rejects any other value, naming the variable", () => {
    expect(() => loadLlmConfig({ ...local, LLM_REASONING_EFFORT: "extreme" }, none)).toThrow(/LLM_REASONING_EFFORT/);
  });
});

describe("loadMaxCompletionTokens", () => {
  it("defaults to 2500", () => {
    expect(DEFAULT_MAX_COMPLETION_TOKENS).toBe(2500);
    expect(loadMaxCompletionTokens({}, none)).toBe(2500);
  });

  it("reads the environment, with .env as fallback", () => {
    expect(loadMaxCompletionTokens({ LLM_MAX_COMPLETION_TOKENS: "800" }, none)).toBe(800);
    expect(loadMaxCompletionTokens({}, () => "LLM_MAX_COMPLETION_TOKENS=900")).toBe(900);
    expect(loadMaxCompletionTokens({ LLM_MAX_COMPLETION_TOKENS: "800" }, () => "LLM_MAX_COMPLETION_TOKENS=900")).toBe(800);
  });

  it.each(["abc", "0", "-3", "1.5"])("rejects %j and names the variable", (value) => {
    expect(() => loadMaxCompletionTokens({ LLM_MAX_COMPLETION_TOKENS: value }, none)).toThrow(/LLM_MAX_COMPLETION_TOKENS/);
  });
});
