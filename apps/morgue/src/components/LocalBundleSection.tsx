import { forwardRef, useCallback, useRef, useState, type DragEvent, type Ref } from "react";
import { MESSAGES } from "../data/localBundle.js";
import { readLocalFile } from "../data/readFile.js";
import { useLocalStore } from "../data/LocalStore.js";
import { formatRoute } from "../domain/route.js";
import "./LocalBundleSection.css";

/** The commands a visitor runs from a fresh clone, one per line. Copy copies all of them. */
export const COLLECT_LINES = [
  "git clone https://github.com/KirthikVenkatram/spectral-evidence && cd spectral-evidence",
  "pnpm install && pnpm -r build",
  "node packages/collector/dist/bin.js collect --context <ctx> --namespace <ns> --pod <pod>",
] as const;
export const COLLECT_COMMAND = COLLECT_LINES.join("\n");
export const COLLECT_NOTE = "Needs Node 22 and pnpm (corepack enable). Read-only: uses your current kubeconfig.";
export const COPY_FAILED_TEXT = "select and copy";
export const PRIVACY_TEXT = "Read-only. Secrets redacted at capture. Your bundle never leaves this browser.";

export interface LocalBundleSectionProps {
  /** The heading receives focus when the "Your bundle" nav control is used. */
  headingRef?: Ref<HTMLHeadingElement>;
}

function hasFiles(e: DragEvent): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes("Files");
}

/**
 * "Open your own bundle": a drop zone and a file button. The file is read with FileReader and
 * validated in this browser. Nothing is sent anywhere and nothing is stored.
 */
export const LocalBundleSection = forwardRef<HTMLElement, LocalBundleSectionProps>(function LocalBundleSection(
  { headingRef },
  ref,
) {
  const store = useLocalStore();
  const [message, setMessage] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [copy, setCopy] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const attempt = useRef(0);

  const open = useCallback(
    async (files: FileList | File[] | null | undefined) => {
      const list = files ? Array.from(files) : [];
      if (list.length === 0) return;
      const mine = ++attempt.current;
      setMessage(null);
      store.setNotice(null);
      if (list.length > 1) {
        setMessage(MESSAGES.severalFiles);
        return;
      }
      const result = await readLocalFile(list[0]!);
      if (mine !== attempt.current) return;
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      store.open(result.bundle);
      window.location.hash = formatRoute({ kind: "local", bundleId: result.bundle.bundleId });
    },
    [store],
  );

  const onDragEnter = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const onDragOver = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
  };
  const onDragLeave = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  };
  const onDrop = (e: DragEvent) => {
    // Always stop the browser from navigating to a dropped file.
    e.preventDefault();
    depth.current = 0;
    setOver(false);
    void open(e.dataTransfer?.files);
  };

  const copyCommand = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(COLLECT_COMMAND);
      setCopy("Copied");
    } catch {
      setCopy(COPY_FAILED_TEXT);
    }
  };

  const status = message ?? store.notice ?? "";

  return (
    <section id="your-bundle" ref={ref} className="local" aria-labelledby="local-heading">
      <div className="local__head">
        <h2 id="local-heading" ref={headingRef} tabIndex={-1}>
          Open your own bundle
        </h2>
        <span className="local__caption">runs in this browser · no upload</span>
      </div>

      <div className="local__grid">
        <div
          role="group"
          aria-label="Drop a bundle here"
          className="local-drop"
          data-over={over ? "true" : "false"}
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <p className="local-drop__title" aria-hidden="true">
            {over ? "Release to open" : "Drop a bundle here"}
          </p>
          <p className="local-drop__hint">A .json file written by the collector, up to 5 MB.</p>
          <button type="button" className="btn btn--primary local-drop__button" onClick={() => inputRef.current?.click()}>
            Choose file
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".json"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            data-testid="local-file-input"
            onChange={(e) => {
              const files = e.currentTarget.files;
              void open(files).finally(() => {
                if (inputRef.current) inputRef.current.value = "";
              });
            }}
          />
        </div>

        <ol className="local-steps" aria-label="Steps to open your own bundle">
          <li className="local-step">
            <span className="local-step__num" aria-hidden="true">
              1
            </span>
            <div className="local-step__body">
              <p>Run this on your machine (read-only, uses your kubeconfig):</p>
              <div className="local-cmd">
                <code className="local-cmd__text" data-testid="collect-command">
                  {COLLECT_COMMAND}
                </code>
                <button type="button" className="btn btn--ghost local-cmd__copy" onClick={() => void copyCommand()}>
                  Copy
                </button>
              </div>
              <p className="local-cmd__note">{COLLECT_NOTE}</p>
              <p role="status" aria-live="polite" className="local-cmd__result">
                {copy}
              </p>
            </div>
          </li>
          <li className="local-step">
            <span className="local-step__num" aria-hidden="true">
              2
            </span>
            <div className="local-step__body">
              <p>drop the JSON here</p>
            </div>
          </li>
          <li className="local-step">
            <span className="local-step__num" aria-hidden="true">
              3
            </span>
            <div className="local-step__body">
              <p>burn evidence and watch the verdict move</p>
            </div>
          </li>
        </ol>
      </div>

      <p role="status" aria-live="polite" className="local__status">
        {status}
      </p>
      <p className="local__privacy">{PRIVACY_TEXT}</p>
    </section>
  );
});
