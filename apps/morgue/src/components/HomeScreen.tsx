import { useMorgueData } from "../data/DataContext.js";
import { drawerSort } from "../domain/liveVerdict.js";
import { Drawer } from "./Drawer.js";
import "./HomeScreen.css";

const STEPS = [
  "1. The collector captures what the pod left behind",
  "2. The classifier and investigator answer only from that evidence",
  "3. Burn evidence and ask again to test the answer",
];

/**
 * Home screen (Req 3). Contract: no props, reads `bundles` from `useMorgueData()`,
 * renders exactly one `<h1 tabIndex={-1}>` because `App` focuses it on route change (4.5).
 */
export function HomeScreen() {
  const { bundles } = useMorgueData();
  const sorted = [...bundles].sort(drawerSort);
  return (
    <section className="home">
      <h1 tabIndex={-1}>Spectral Evidence</h1>
      <p className="home-tagline">No spectral evidence. Only what the pod left behind.</p>
      <ol className="home-steps" aria-label="How it works">
        {STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p className="home-instruction">Open a drawer to question the spirits</p>
      <ul className="drawer-list">
        {sorted.map((b) => (
          <Drawer key={b.bundleId} bundle={b} />
        ))}
      </ul>
    </section>
  );
}
