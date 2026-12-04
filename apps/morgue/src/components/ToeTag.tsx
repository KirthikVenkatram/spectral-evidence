import type { CSSProperties, ReactNode } from "react";
import "./ToeTag.css";

export interface ToeTagProps {
  tone: "ember" | "mint" | "plain";
  rotate?: number;
  children: ReactNode;
}

/** Decorative clipped tag shape. Never a Control: wrap a sibling Control if one is needed. */
export function ToeTag({ tone, rotate, children }: ToeTagProps) {
  const style: CSSProperties | undefined =
    rotate === undefined ? undefined : { transform: `rotate(${rotate}deg)` };
  return (
    <span className={`toe-tag toe-tag--${tone}`} data-tone={tone} style={style}>
      {children}
    </span>
  );
}
