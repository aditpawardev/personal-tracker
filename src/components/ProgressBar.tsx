import type { CSSProperties } from "react";
import { barWidth } from "../domain/progress";

/**
 * Rounded activity bar. It approaches full width but never reaches it, and it has no
 * maximum: the number next to it (always shown by the caller) is the real value.
 */
export function ProgressBar(props: { fill: number; hue: number; label: string; thin?: boolean }) {
  const style = { "--h": props.hue } as CSSProperties;
  return (
    <div className={props.thin ? "bar bar--thin" : "bar"} role="img" aria-label={props.label} style={style}>
      <div className="bar__fill" style={{ width: `${(barWidth(props.fill) * 100).toFixed(1)}%` }} />
    </div>
  );
}
