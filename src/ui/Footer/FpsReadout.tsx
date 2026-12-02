import { useEffect, useRef } from "react";
import { FOOTER_FPS_UPDATE_MS } from "@/constants/hud";

/** Browser rAF FPS, written straight into the DOM so the Footer does not re-render. */
export default function FpsReadout() {
  const text = useRef<HTMLSpanElement>(null);
  const color = useRef("");

  useEffect(() => {
    let frame = 0;
    let frames = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      frames += 1;
      const elapsed = now - last;
      if (elapsed < FOOTER_FPS_UPDATE_MS || !text.current) return;
      const fps = Math.round((frames * 1000) / elapsed);
      const value = String(fps);
      if (text.current.textContent !== value) text.current.textContent = value;
      // 60 이상: 정상, 30 이상: 주의, 그 미만: 심각한 프레임 드롭.
      const nextColor = fps >= 60 ? "var(--color-safe)" : fps >= 30 ? "var(--color-warning)" : "var(--color-fault)";
      if (color.current !== nextColor) {
        color.current = nextColor;
        text.current.style.color = nextColor;
      }
      frames = 0;
      last = now;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <span ref={text} className="inline-block min-w-6 text-right font-mono text-text-primary">
      —
    </span>
  );
}
