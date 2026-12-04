import { useCallback, useEffect, useRef, useState } from "react";
import { DataContext, type MorgueData } from "./data/DataContext.js";
import { createDataLoader, type DataLoader, type RejectedFile } from "./data/loader.js";
import { HomeScreen } from "./components/HomeScreen.js";
import "./App.css";
import { IncidentPage } from "./components/IncidentPage.js";
import { LocalIncident } from "./components/LocalIncident.js";
import { LocalStoreProvider, NOT_STORED_NOTICE, useLocalStore } from "./data/LocalStore.js";
import { useHashRoute } from "./hooks/useHashRoute.js";
import { useDocumentHidden } from "./hooks/useDocumentHidden.js";
import { formatRoute } from "./domain/route.js";

export interface AppProps {
  /** Defaults to a loader over `fetch` and `import.meta.env.BASE_URL`. Tests inject their own. */
  loader?: DataLoader;
}

type LoadState =
  | { status: "loading" }
  | { status: "failed"; failures: { file: string; issues: string[] }[] }
  | { status: "ready"; data: Omit<MorgueData, "loader"> };

function defaultLoader(): DataLoader {
  return createDataLoader((url) => fetch(url), import.meta.env.BASE_URL);
}

async function loadAll(loader: DataLoader): Promise<LoadState> {
  const [loadedBundles, index] = await Promise.all([loader.loadBundles(), loader.loadAnswerIndex()]);

  const failures: { file: string; issues: string[] }[] = loadedBundles.rejected
    .filter((r) => r.kind === "fetch")
    .map((r) => ({ file: r.file, issues: r.issues }));
  if (!index.ok) failures.push({ file: index.file, issues: index.issues });
  if (!index.ok || failures.length > 0) return { status: "failed", failures };

  return {
    status: "ready",
    data: {
      bundles: loadedBundles.bundles,
      rejected: loadedBundles.rejected.filter((r): r is RejectedFile => r.kind === "validation"),
      answerIndex: index.value,
    },
  };
}

export function App({ loader }: AppProps = {}) {
  const [activeLoader] = useState<DataLoader>(() => loader ?? defaultLoader());
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const route = useHashRoute();
  const mainRef = useRef<HTMLElement>(null);
  const hidden = useDocumentHidden();

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    loadAll(activeLoader).then(
      (next) => {
        if (!cancelled) setState(next);
      },
      (error: unknown) => {
        if (!cancelled) {
          setState({
            status: "failed",
            failures: [{ file: "data", issues: [error instanceof Error ? error.message : "unexpected error"] }],
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [activeLoader, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Move focus to the main heading when the route changes (4.5). The first
  // screen is not focused, so the page does not steal focus on load.
  const routeKey = route.kind === "home" ? "home" : `${route.kind}:${route.bundleId}`;
  const previousKey = useRef(routeKey);
  const ready = state.status === "ready";
  useEffect(() => {
    if (previousKey.current === routeKey) return;
    previousKey.current = routeKey;
    if (!ready) return;
    const heading = mainRef.current?.querySelector<HTMLElement>("h1");
    if (heading) {
      if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
      heading.focus();
    }
  }, [routeKey, ready]);

  return (
    <LocalStoreProvider>
    <div className="app-root" data-page-hidden={hidden ? "true" : "false"}>
      <main ref={mainRef} className="app-main">
        {state.status === "loading" && (
          <p role="status" className="app-status">
            Loading the morgue…
          </p>
        )}

        {state.status === "failed" && (
          <section aria-labelledby="load-failed-heading" className="app-card panel">
            <h1 id="load-failed-heading" tabIndex={-1}>
              The morgue could not be opened
            </h1>
            <ul>
              {state.failures.map((f) => (
                <li key={f.file}>
                  Could not load <code>{f.file}</code>: {f.issues.join("; ")}
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn--primary app-button" onClick={retry}>
              Try again
            </button>
          </section>
        )}

        {state.status === "ready" && (
          <DataContext.Provider value={{ ...state.data, loader: activeLoader }}>
            {state.data.rejected.length > 0 && (
              <div role="status" className="app-notice">
                {state.data.rejected.map((r) => (
                  <p key={r.file}>
                    One bundle was rejected: <code>{r.file}</code> ({r.issues.join("; ")})
                  </p>
                ))}
              </div>
            )}
            <Routed bundles={state.data.bundles} />
          </DataContext.Provider>
        )}
      </main>
    </div>
    </LocalStoreProvider>
  );
}

function Routed({ bundles }: { bundles: MorgueData["bundles"] }) {
  const route = useHashRoute();
  const store = useLocalStore();
  const local = route.kind === "local" ? store.get(route.bundleId) : undefined;
  const missingLocal = route.kind === "local" && !local;
  // A refresh empties the in-memory store: go home and say why (never stored).
  useEffect(() => {
    if (!missingLocal) return;
    store.setNotice(NOT_STORED_NOTICE);
    window.location.replace(formatRoute({ kind: "home" }));
  }, [missingLocal, store]);
  if (route.kind === "home" || missingLocal) return <HomeScreen />;
  if (route.kind === "local") return local ? <LocalIncident bundle={local} /> : <HomeScreen />;
  const bundle = bundles.find((b) => b.bundleId === route.bundleId);
  if (!bundle) {
    return (
      <section className="app-card panel">
        <h1 tabIndex={-1}>No such incident</h1>
        <a className="hit" href={formatRoute({ kind: "home" })}>Back to the morgue</a>
      </section>
    );
  }
  return <IncidentPage bundle={bundle} />;
}
