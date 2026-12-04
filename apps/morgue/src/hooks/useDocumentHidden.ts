import { useEffect, useState } from "react";

function readHidden(): boolean {
  return typeof document !== "undefined" && document.hidden;
}

/** True while the page is hidden. Follows `visibilitychange` (Req 17.4). */
export function useDocumentHidden(): boolean {
  const [hidden, setHidden] = useState<boolean>(readHidden);

  useEffect(() => {
    const onChange = () => setHidden(document.hidden);
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  return hidden;
}
