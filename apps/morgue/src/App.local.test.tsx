import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { App } from "./App.js";
import { LOCAL_PROVENANCE_TEXT } from "./components/ProvenanceFooter.js";
import type { DataLoader } from "./data/loader.js";
import { LIMIT_BYTES, MESSAGES } from "./data/localBundle.js";
import { NOT_STORED_NOTICE } from "./data/LocalStore.js";
import { burnName } from "./testing/burn.js";
import { bundleByPod, capturedBundles, publicAnswer, publicAnswerIndex } from "./testing/fixtures.js";
import { clearMatchMedia } from "./testing/motion.js";
import { askButton } from "./testing/renderIncident.js";

const GRIMSTONE = () => bundleByPod("payments-worker-744897fb67-rqszf");

/** The injected loader serves the built-in morgue; a call to `loadAnswer` must never happen for a local bundle. */
function makeLoader() {
  const loadAnswer = vi.fn<DataLoader["loadAnswer"]>(async (file) => ({ ok: true, value: publicAnswer(file) }));
  const loader: DataLoader = {
    loadBundles: async () => ({ bundles: capturedBundles(), rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: publicAnswerIndex() }),
    loadAnswer,
  };
  return { loader, loadAnswer };
}

interface Spies {
  fetch: MockInstance;
  xhr: MockInstance;
  local: MockInstance;
  session: MockInstance;
  cookie: MockInstance;
}
let spies: Spies;

beforeEach(() => {
  clearMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
  if (typeof globalThis.fetch !== "function") globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
  spies = {
    fetch: vi.spyOn(globalThis, "fetch"),
    xhr: vi.spyOn(XMLHttpRequest.prototype, "open"),
    local: vi.spyOn(window.localStorage.__proto__, "setItem"),
    session: vi.spyOn(window.sessionStorage.__proto__, "setItem"),
    cookie: vi.spyOn(Document.prototype, "cookie", "set"),
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.location.hash = "";
});

function expectNoNetworkNoStorage() {
  expect(spies.fetch).not.toHaveBeenCalled();
  expect(spies.xhr).not.toHaveBeenCalled();
  // localStorage and sessionStorage share Storage.prototype in jsdom, so one spy covers both.
  expect(spies.local).not.toHaveBeenCalled();
  expect(spies.session).not.toHaveBeenCalled();
  expect(spies.cookie).not.toHaveBeenCalled();
  expect(window.localStorage.length).toBe(0);
  expect(window.sessionStorage.length).toBe(0);
}

async function renderHome() {
  const made = makeLoader();
  render(<App loader={made.loader} />);
  await screen.findByRole("heading", { name: "Open your own bundle" });
  // The built-in home loads its own preview answers when it opens. Counting starts at the first drop.
  await waitFor(() => expect(made.loadAnswer).toHaveBeenCalled());
  await act(async () => {});
  made.loadAnswer.mockClear();
  return made;
}

const zone = () => screen.getByRole("group", { name: "Drop a bundle here" });
const dropFiles = (...files: File[]) => fireEvent.drop(zone(), { dataTransfer: { types: ["Files"], files } });
const jsonFile = (text: string, name = "bundle.json") => new File([text], name, { type: "application/json" });
const verdictTile = () => screen.findByTestId("verdict-tile");
const word = (tile: HTMLElement) => within(tile).getByText(/^[A-Z_]+$/);
const statusText = () => document.querySelector(".local__status")?.textContent ?? "";

describe("the spies work", () => {
  it("see a storage write, a cookie write, an XHR open and a fetch", () => {
    window.localStorage.setItem("probe", "1");
    window.sessionStorage.setItem("probe", "1");
    document.cookie = "probe=1";
    void new XMLHttpRequest().open("GET", "http://localhost/");
    void globalThis.fetch("http://localhost/").catch(() => {});
    expect(spies.local).toHaveBeenCalledTimes(2);
    expect(spies.cookie).toHaveBeenCalled();
    expect(spies.xhr).toHaveBeenCalled();
    expect(spies.fetch).toHaveBeenCalled();
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.cookie = "probe=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });
});

describe("opening a captured bundle", () => {
  it("shows verdict OOM, then ROLLOUT after burning E001, with the Rules only footer", async () => {
    const { loadAnswer } = await renderHome();
    dropFiles(jsonFile(JSON.stringify(GRIMSTONE())));

    const tile = await verdictTile();
    expect(window.location.hash).toBe(`#/local/${encodeURIComponent(GRIMSTONE().bundleId)}`);
    expect(word(tile)).toHaveTextContent("OOM");
    expect(screen.getByText("local bundle")).toBeInTheDocument();
    expect(screen.getByText(LOCAL_PROVENANCE_TEXT)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: burnName("E001") }));
    await waitFor(() => expect(word(screen.getByTestId("verdict-tile"))).toHaveTextContent("ROLLOUT"));
    expect(await screen.findByRole("heading", { name: "What changed" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Timeline" })).toBeInTheDocument();

    await userEvent.click(askButton());
    await screen.findByRole("region", { name: /spirits answer/i });
    expect(screen.getByText("Rules only")).toBeInTheDocument();
    expect(screen.getByText(LOCAL_PROVENANCE_TEXT)).toBeInTheDocument();
    expect(screen.getByText(/the spirits (can't see|cannot see)/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { pressed: true, name: /answer/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /^Restore all/ }));
    await waitFor(() => expect(word(screen.getByTestId("verdict-tile"))).toHaveTextContent("OOM"));

    expect(loadAnswer).not.toHaveBeenCalled();
    expectNoNetworkNoStorage();
  });

  it("opens through the Choose file input too", async () => {
    await renderHome();
    const user = userEvent.setup();
    await user.upload(screen.getByTestId("local-file-input"), jsonFile(JSON.stringify(GRIMSTONE())));
    expect(await verdictTile()).toBeInTheDocument();
    expectNoNetworkNoStorage();
  });

  it("keeps a local and a built-in case with the same id apart", async () => {
    await renderHome();
    dropFiles(jsonFile(JSON.stringify(GRIMSTONE())));
    await verdictTile();
    expect(screen.queryByText(/^CASE \d+/)).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Your bundle, back to the morgue" }));
    await screen.findByRole("heading", { name: "Open your own bundle" });
    expect(screen.getByRole("heading", { name: "The morgue" })).toBeInTheDocument();
  });
});

describe("files that are refused", () => {
  const tampered = () => {
    const b = GRIMSTONE();
    const first = b.evidence[0]!;
    return { ...b, evidence: [{ ...first, content: `${first.content} edited` }, ...b.evidence.slice(1)] };
  };
  const noEvidence = () => {
    const { evidence: _evidence, ...rest } = GRIMSTONE();
    return rest;
  };

  const cases: Array<[string, () => File, (text: string) => void]> = [
    ["invalid JSON", () => jsonFile("{ not json"), (t) => expect(t).toBe(MESSAGES.invalidJson)],
    [
      "schema failure",
      () => jsonFile(JSON.stringify(noEvidence())),
      (t) => expect(t).toMatch(/^That is not a Spectral Evidence bundle\. First problem: evidence: /),
    ],
    [
      "manifest mismatch",
      () => jsonFile(JSON.stringify(tampered())),
      (t) => expect(t).toMatch(/^This bundle's manifest does not match its evidence\. The evidence was edited after capture\. First mismatch: E001 \(hash_mismatch\)\.$/),
    ],
    [
      "over 5 MB",
      () => new File([new Uint8Array(LIMIT_BYTES + 1)], "big.json", { type: "application/json" }),
      (t) => expect(t).toBe(MESSAGES.tooLarge),
    ],
    ["not a .json file", () => new File(["{}"], "bundle.txt"), (t) => expect(t).toBe(MESSAGES.notJson)],
  ];

  it.each(cases)("%s shows its own message and stays on home", async (_name, makeFile, check) => {
    const { loadAnswer } = await renderHome();
    dropFiles(makeFile());
    await waitFor(() => expect(statusText()).not.toBe(""));
    check(statusText());
    expect(window.location.hash).not.toMatch(/local/);
    expect(screen.queryByTestId("verdict-tile")).toBeNull();
    expect(screen.getByRole("heading", { name: "Open your own bundle" })).toBeInTheDocument();
    expect(loadAnswer).not.toHaveBeenCalled();
    expectNoNetworkNoStorage();
  });

  it("each refusal has a different message", () => {
    expect(new Set([MESSAGES.invalidJson, MESSAGES.tooLarge, MESSAGES.notJson, MESSAGES.severalFiles]).size).toBe(4);
  });

  it("a later valid drop clears the old message", async () => {
    await renderHome();
    dropFiles(jsonFile("nope"));
    await waitFor(() => expect(statusText()).toBe(MESSAGES.invalidJson));
    dropFiles(jsonFile(JSON.stringify(GRIMSTONE())));
    await verdictTile();
    expectNoNetworkNoStorage();
  });
});

describe("refresh on a local route", () => {
  it("redirects home with the message when nothing is in memory", async () => {
    window.location.hash = "#/local/00000000-0000-4000-8000-0000000000ff";
    render(<App loader={makeLoader().loader} />);
    await screen.findByRole("heading", { name: "Open your own bundle" });
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    await waitFor(() => expect(statusText()).toBe(NOT_STORED_NOTICE));
    expect(screen.queryByText("No such incident")).toBeNull();
    expectNoNetworkNoStorage();
  });

  it("announces the message in a polite live region that was already on the page", async () => {
    window.location.hash = "#/local/unknown";
    render(<App loader={makeLoader().loader} />);
    const region = await screen.findByText(NOT_STORED_NOTICE);
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveAttribute("role", "status");
  });
});
