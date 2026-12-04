export const GITHUB_URL = "https://github.com/KirthikVenkatram/spectral-evidence";

export interface HomeHeaderProps {
  onScrollToHow: () => void;
  onScrollToCases: () => void;
  /** When given, a "Your bundle" control scrolls to the local bundle section. */
  onScrollToLocal?: () => void;
}

/** Logo, name and navigation of the home screen (Req 11.1). The two scroll controls are buttons, so `location.hash` stays unchanged (11.4). */
export function HomeHeader({ onScrollToHow, onScrollToCases, onScrollToLocal }: HomeHeaderProps) {
  return (
    <header className="home-header">
      <div className="home-header__brand">
        <svg className="home-header__logo" aria-hidden="true" width="26" height="30" viewBox="0 0 56 64" focusable="false">
          <path
            d="M28 3 C45 14 54 30 52 44 C50 56 40 61 28 61 C16 61 6 56 4 44 C2 30 11 14 28 3 Z"
            fill="#3A2716"
            stroke="var(--amber)"
            strokeWidth="3"
          />
          <circle cx="28" cy="31" r="10" fill="var(--bg)" stroke="var(--mint)" strokeWidth="3" />
        </svg>
        Spectral Evidence
      </div>
      <nav className="home-header__nav" aria-label="Site">
        <button type="button" className="home-header__link hit" onClick={onScrollToHow}>
          How it works
        </button>
        <button type="button" className="home-header__link hit" onClick={onScrollToCases}>
          Cases
        </button>
        {onScrollToLocal ? (
          <button type="button" className="home-header__link hit" onClick={onScrollToLocal}>
            Your bundle
          </button>
        ) : null}
        <a className="home-header__github hit" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          <svg
            aria-hidden="true"
            focusable="false"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
          </svg>
          GitHub
        </a>
      </nav>
    </header>
  );
}
