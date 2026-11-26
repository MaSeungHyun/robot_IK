import { useEffect, useState } from "react";
import logo from "@/assets/images/logo_grapicar.png";

/** 스플래시 진행률이 목표치까지 차오르는 예상 시간 (ms) */
const SPLASH_FILL_MS = 20_000;

/** 실제 준비 완료 전까지 멈춰 있을 최대 진행률 (%) */
const SPLASH_FILL_MAX = 95;

/** 진행률 갱신 간격 (ms) */
const SPLASH_TICK_MS = 100;

/** ease-out (오버슈트 없음) */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** 일렉트론 스플래시 창(?splash=1). 기존 로딩 화면 디자인을 스플래시 크기에 맞춰 그린다 */
export default function SplashScreen() {
  const [percent, setPercent] = useState(0);

  useEffect(() => {
    const start = performance.now();

    const timer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - start) / SPLASH_FILL_MS);

      setPercent(Math.round(easeOut(t) * SPLASH_FILL_MAX));
    }, SPLASH_TICK_MS);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black text-text-primary select-none">
      <img
        src="/splash.png"
        alt=""
        aria-hidden
        draggable={false}
        fetchPriority="high"
        decoding="sync"
        className="absolute inset-y-0 right-0 h-full w-4/5 object-cover object-center"
      />

      <div className="absolute inset-0 bg-linear-to-r from-black from-20% via-black/80 via-25% to-transparent to-60%" />
      <div className="absolute inset-0 bg-linear-to-t from-black from-10% via-black/75 via-25% to-transparent to-55%" />

      <div className="absolute top-6 left-8 flex items-center gap-3 text-text-primary/80">
        <img src={logo} alt="Grapicar Twin Studio" className="relative -left-2 h-7" />
      </div>

      <div className="absolute bottom-[22%] left-8 max-w-xl">
        <h1 className="text-[34px] leading-none font-semibold tracking-tight">
          Design your factory
          <br />
          <span className="bg-linear-to-b from-text-primary via-40% via-text-primary to-text-primary/60 bg-clip-text font-semibold text-transparent">
            simulate the future.
          </span>
        </h1>

        <p className="mt-3 text-[13px] text-text-primary/60">
          Prepare your factory operations with Grapicar.
        </p>
      </div>

      <div className="absolute inset-x-8 bottom-8">
        <div className="mb-2 flex items-end justify-between text-[11px] tracking-wide">
          <span className="text-text-primary/90">LOADING ASSETS</span>
          <span className="tabular-nums tracking-wider text-text-primary/80">{percent}%</span>
        </div>

        <div
          role="progressbar"
          aria-label="공장 데이터 로딩"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1 w-full bg-text-primary/15"
        >
          <div
            className="h-full bg-brand-primary shadow-lg shadow-brand-primary/80 transition-[width] duration-100 ease-out"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </main>
  );
}
