import { useEffect, useState } from "react";
import logo from "@/assets/images/logo_grapicar.png";
import type { SplashProgress } from "@/lib/appWindow";

/** 진행 바가 100%까지 채워지는 전환 시간 (ms). StartupOverlay 의 완료 전환과 같아야 한다 */
const SPLASH_COMPLETE_TRANSITION_MS = 500;

/** 일렉트론 스플래시 창(?splash=1). 메인 창의 실제 로딩 진행률과 단계 문구를 그대로 보여 준다 */
export default function SplashScreen() {
  const [progress, setProgress] = useState<SplashProgress>({
    percent: 0,
    done: false,
    status: "Loading assets",
  });

  useEffect(() => {
    const api = window.electronApp?.onSplashProgress;
    if (!api) return;

    return api((next) => {
      setProgress((current) => {
        if (current.done || next.done) {
          return {
            percent: 100,
            done: true,
            status: next.status || current.status || "Complete",
            detail: next.detail || current.detail || "Ready",
          };
        }
        return {
          percent: Math.max(current.percent, next.percent),
          done: false,
          status: next.status || current.status || "Loading assets",
          detail: next.detail || current.detail,
        };
      });
    });
  }, []);

  // 로딩이 끝나기 전에는 100%를 보여 주지 않는다
  const percent = progress.done ? 100 : Math.min(99, Math.floor(progress.percent));
  const width = progress.done ? 100 : Math.min(progress.percent, 99);
  const status = progress.done ? progress.status || "Complete" : progress.status || "Loading assets";
  const detail = progress.detail ?? "";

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

      <div className="absolute bottom-[22%] left-8 max-w-xl flex flex-col">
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
        <div className="mb-2 flex items-end justify-between gap-4 text-[11px] tracking-wide">
          <span className="min-w-0 flex-1 truncate text-text-primary/90">{status}</span>
          <span className="shrink-0 tabular-nums tracking-wider text-text-primary/80">{percent}%</span>
        </div>

        <div
          role="progressbar"
          aria-label="공장 데이터 로딩"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={detail ? `${status} · ${detail}` : status}
          className="h-1 w-full bg-text-primary/15"
        >
          <div
            className={`h-full bg-brand-primary shadow-lg shadow-brand-primary/80 ease-out ${progress.done ? "duration-500" : "duration-150"}`}
            style={{
              width: `${width}%`,
              transitionDuration: progress.done ? `${SPLASH_COMPLETE_TRANSITION_MS}ms` : undefined,
            }}
          />
        </div>

        <div className="mt-3 flex min-h-4 justify-between gap-4 text-[11px] text-text-primary/45">
          <span className="min-w-0 flex-1 truncate lowercase">{detail}</span>
          <span className="shrink-0">{progress.done ? "" : ""}</span>
        </div>
      </div>
    </main>
  );
}
