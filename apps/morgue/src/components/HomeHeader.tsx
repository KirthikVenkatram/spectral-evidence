export const GITHUB_URL = "https://github.com/KirthikVenkatram/spectral-evidence";

export interface HomeHeaderProps {
  onScrollToHow: () => void;
  onScrollToCases: () => void;
}

/** Logo, name and navigation of the home screen (Req 11.1). The two scroll controls are buttons, so `location.hash` stays unchanged (11.4). */
export function HomeHeader({ onScrollToHow, onScrollToCases }: HomeHeaderProps) {
  return (
    <header className="home-header">
      <div className="home-header__brand">
        <span className="home-header__logo" aria-hidden="true" />
        Spectral Evidence
      </div>
      <nav className="home-header__nav" aria-label="Site">
        <button type="button" className="home-header__link hit" onClick={onScrollToHow}>
          How it works
        </button>
        <button type="button" className="home-header__link hit" onClick={onScrollToCases}>
          Cases
        </button>
        <a className="home-header__github hit" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          GitHub
        </a>
      </nav>
    </header>
  );
}
