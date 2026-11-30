import { useEffect, useRef } from "react";
import { FOOTER_FPS_UPDATE_MS } from "@/constants/hud";

/** Browser rAF FPS, written straight into the DOM so the Footer does not re-render. */
export default function FpsReadout() {
  const text = useRef<HTMLSpanElement>(null);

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
