// Test-only Mock_Provider (Requirement 17.1). Excluded from the build.
// A `typeof fetch` double that returns scripted responses and records requests.
// It never touches the network: no socket is opened and the global `fetch` is never called.

/** One scripted reply. Exactly one of `throws` or `hang` replaces the normal response. */
export type MockStep = {
  /** HTTP status. Default 200. */
  status?: number;
  /** Response headers, for example `{ "Retry-After": "3" }`. */
  headers?: Record<string, string>;
  /** Response body. A string is sent as is; anything else is sent as JSON text. Default: empty string. */
  body?: unknown;
  /** Reject the fetch call with this error, as a network failure would. */
  throws?: unknown;
  /** Never settle until the request's AbortSignal aborts, then reject with an AbortError. Simulates a timeout. */
  hang?: boolean;
};

/** A step, or a function that picks one from the request and its zero-based index. */
export type MockScript = MockStep[] | ((request: RecordedRequest, index: number) => MockStep);

export type RecordedRequest = {
  url: string;
  method: string;
  /** Header names are lower-cased. */
  headers: Record<string, string>;
  /** Raw request body text, or null when there was none. */
  bodyText: string | null;
  /** `bodyText` parsed as JSON, or undefined when absent or not valid JSON. */
  json: unknown;
};

export type MockProvider = {
  fetch: typeof fetch;
  /** Every request received, in order. */
  requests: RecordedRequest[];
};

/** A chat-completions body whose `choices[0].message.content` is `content`. Extra fields go on the message. */
export function chatCompletionBody(content: string, messageExtras: Record<string, unknown> = {}): unknown {
  return { choices: [{ index: 0, message: { role: "assistant", ...messageExtras, content }, finish_reason: "stop" }] };
}

/** A successful step carrying `content` as the Model_Output. */
export function okStep(content: string, messageExtras: Record<string, unknown> = {}): MockStep {
  return { status: 200, headers: { "content-type": "application/json" }, body: chatCompletionBody(content, messageExtras) };
}

/** A 429 step, with an optional `Retry-After` header value. */
export function rateLimitStep(retryAfter?: string): MockStep {
  return {
    status: 429,
    headers: retryAfter === undefined ? {} : { "retry-after": retryAfter },
    body: { error: { message: "rate limited" } },
  };
}

function headersToRecord(init: ConstructorParameters<typeof Headers>[0] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (init === undefined) return out;
  new Headers(init).forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

function abortError(): Error {
  const err = new Error("This operation was aborted");
  err.name = "AbortError";
  return err;
}

/**
 * Build a Mock_Provider. With an array script, the nth call gets the nth step; a call past the
 * end rejects with an error so a test never silently reuses a reply. With a function script,
 * every call is answered by the function.
 */
export function createMockProvider(script: MockScript): MockProvider {
  const requests: RecordedRequest[] = [];

  const mockFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const isRequest = typeof input === "object" && "url" in input;
    const url = isRequest ? input.url : String(input);
    const rawBody = init?.body;
    const bodyText = typeof rawBody === "string" ? rawBody : null;
    let json: unknown;
    if (bodyText !== null) {
      try {
        json = JSON.parse(bodyText);
      } catch {
        json = undefined;
      }
    }
    const request: RecordedRequest = {
      url,
      method: (init?.method ?? (isRequest ? input.method : "GET")).toUpperCase(),
      headers: headersToRecord(init?.headers ?? (isRequest ? input.headers : undefined)),
      bodyText,
      json,
    };
    const index = requests.length;
    requests.push(request);

    const step = typeof script === "function" ? script(request, index) : script[index];
    if (step === undefined) {
      throw new Error(`Mock_Provider script exhausted: no step for request ${index + 1}`);
    }

    const signal = init?.signal ?? undefined;
    if (signal?.aborted) throw abortError();
    if (step.throws !== undefined) throw step.throws;
    if (step.hang === true) {
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener("abort", () => reject(abortError()), { once: true });
      });
    }

    const body = step.body === undefined ? "" : typeof step.body === "string" ? step.body : JSON.stringify(step.body);
    return new Response(body, { status: step.status ?? 200, headers: step.headers ?? {} });
  };

  return { fetch: mockFetch as typeof fetch, requests };
}
