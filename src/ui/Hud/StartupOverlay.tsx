import { useEffect, useState } from "react";
import { useProgress } from "@react-three/drei";
import { useModelsSettled } from "@/stores/useModelStore";
import { useThumbnailStore } from "@/stores/useThumbnailStore";
import { useWarmupStore } from "@/stores/useWarmupStore";
import { ASSET_PREPARE_WATCHDOG_MS, useAssetPrepareStore } from "@/stores/useAssetPrepareStore";
import logo from "@/assets/images/logo_grapicar.png";
import { reportSplashProgress, revealAppWindow } from "@/lib/appWindow";
import { isElectron } from "@/lib/isElectron";
import { useProjectStore } from "@/stores/useProjectStore";
/** Loading stages in order: [from %, to %] of the single bar, label and the task line under it. */
const STAGES = {
  download: {
    range: [0, 55],
    label: "Importing models",
    task: "Downloading models and textures",
  },
  parse: {
    range: [55, 62],
    label: "Building geometry",
    task: "Parsing meshes and materials",
  },
  shaders: {
    range: [62, 78],
    label: "Compiling shaders",
    task: "Equipment materials and pipelines",
  },
  lighting: {
    range: [78, 90],
    label: "Compiling shaders",
    task: "Factory lighting and props",
  },
  post: {
    range: [90, 93],
    label: "Setting up post-processing",
    task: "Outline and effect passes",
  },
  link: {
    range: [93, 96],
    label: "Linking pipelines",
    task: "Linking factory assets and shaders",
  },
  thumbnails: {
    range: [96, 100],
    label: "Baking thumbnails",
    task: "Rendering equipment previews",
  },
} as const;
type Stage = keyof typeof STAGES;

/** 완료 후 진행 바가 100%까지 채워지는 전환 시간 (ms). 아래 duration-500 과 같아야 한다 */
const SPLASH_COMPLETE_TRANSITION_MS = 500;

/** 진행 바가 100%에 도달한 뒤 메인 화면으로 넘어가기 전 유지 시간 (ms). 웹은 이 오버레이가 곧 로딩 화면이라 바를 잠시 보여 준다 */
const SPLASH_COMPLETE_HOLD_MS = 400;

/** 일렉트론은 별도 스플래시 창이 진행률을 보여 주므로 로딩이 끝나면 곧바로 편집기 창을 띄운다 (ms) */
const ELECTRON_REVEAL_DELAY_MS = 100;

/**
 * Full-screen startup screen: blocks the app until models are loaded, shaders are compiled and thumbnails are baked.
 * One monotonic bar weighted across the stages; phases without a measurable % creep toward their end.
 */
export default function StartupOverlay() {
  const browsing = useProjectStore((state) => state.browsing);
  const available = useProjectStore((state) => state.available);
  const progress = useProgress((state) => state.progress);
  const downloading = useProgress((state) => state.active);
  const item = useProgress((state) => state.item);
  const loaded = useProgress((state) => state.loaded);
  const total = useProgress((state) => state.total);
  const settled = useModelsSettled();
  const phase = useWarmupStore((state) => state.phase);
  const warmed = useWarmupStore((state) => state.ready);
  const baked = useThumbnailStore((state) => state.baked);
  // 프로젝트의 서버 에셋을 확인·다운로드하는 동안(편집기 창 시작)은 완료로 넘기지 않고 그 진행을 문구로 보여 준다
  const preparing = useAssetPrepareStore((state) => state.preparing);
  const prepareLabel = useAssetPrepareStore((state) => state.label);
  const prepareDetail = useAssetPrepareStore((state) => state.detail);
  const preparePercent = useAssetPrepareStore((state) => state.percent);
  const done = warmed && baked && !preparing;
  const stage: Stage = warmed
    ? "thumbnails"
    : phase !== "idle"
      ? phase
      : downloading || progress < 100 || !settled
        ? downloading || progress < 100
          ? "download"
          : "parse"
        : "parse";

  const [shown, setShown] = useState(0);
  // After loading completes: fill the bar to 100%, hold it visibly, fade out, then unmount.
  const [closing, setClosing] = useState(false);

  const { label: stageLabel, task: stageTask } = done
    ? { label: "Complete", task: "Ready" }
    : STAGES[stage];
  const label = preparing && prepareLabel ? prepareLabel : stageLabel;
  // While downloading, show the file actually being fetched.
  const file = item ? decodeURIComponent(item.split("?")[0].split("/").pop() ?? "") : "";
  const task =
    preparing && prepareLabel
      ? prepareDetail || "프로젝트 에셋"
      : !done && stage === "download" && file
      ? total > 0
        ? `IMPORTING ${file} (${loaded}/${total})`
        : `IMPORTING ${file}`
      : stageTask;

  useEffect(() => {
    reportSplashProgress(done ? 100 : shown, done, label, task);
  }, [done, shown, label, task]);

  useEffect(() => {
    if (!done) return;
    // 모델 · 셰이더 · 썸네일이 끝나면 메인 창을 띄운다. 웹은 바를 100%까지 채우고 잠시 보여 준 뒤 넘어간다
    const delay = window.electronApp ? ELECTRON_REVEAL_DELAY_MS : SPLASH_COMPLETE_TRANSITION_MS + SPLASH_COMPLETE_HOLD_MS;
    const timer = window.setTimeout(() => {
      revealAppWindow();
      setClosing(true);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [done]);

  // 에셋 준비가 끝나지 않아도 스플래시를 무한정 붙잡지 않는다
  useEffect(() => {
    if (!preparing) return;
    const timer = window.setTimeout(() => useAssetPrepareStore.getState().finish(), ASSET_PREPARE_WATCHDOG_MS);
    return () => window.clearTimeout(timer);
  }, [preparing]);

  useEffect(() => {
    if (done) return;
    const enteredAt = performance.now();
    const id = setInterval(() => {
      const [from, to] = STAGES[stage].range;
      // Download has a real %, the others ease toward 90% of their span (time constant 3 s) until the next stage.
      const part =
        stage === "download"
          ? useProgress.getState().progress / 100
          : 0.9 * (1 - Math.exp(-(performance.now() - enteredAt) / 3000));
      const target = from + (to - from) * Math.min(1, Math.max(0, part));
      // 에셋 준비 중에는 바를 처음 8%까지 준비 진행률로 채운다
      const prepareTarget = preparing ? (8 * preparePercent) / 100 : target;
      setShown((value) => Math.max(value, preparing ? prepareTarget : target));
    }, 100);
    return () => clearInterval(id);
  }, [done, stage, preparing, preparePercent]);

  const percent = done ? 100 : Math.min(99, Math.floor(shown));

  // 프로젝트 매니저에서는 워밍업 오버레이를 가리지 않는다. 백그라운드 워밍업은 계속한다.
  // 일렉트론은 별도 스플래시 창이 진행률을 보여 주므로 창 안 오버레이는 그리지 않는다.
  // 진행률 보고와 준비 신호(revealAppWindow)는 위의 effect 가 그대로 보낸다.
  if (isElectron() || (available && browsing)) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`absolute inset-0 z-500 overflow-hidden bg-black text-text-primary select-none ${closing ? "pointer-events-none opacity-0" : "pointer-events-auto opacity-100"}`}
    >
      <img
        src="/splash.png"
        alt=""
        aria-hidden
        className="absolute inset-y-0 right-0 h-full w-4/5 object-cover object-center"
      />
      {/* <div className="absolute inset-0 bg-linear-to-r from-black from-20% via-black/80 via-35% to-transparent to-80%" />
      <div className="absolute inset-0 bg-linear-to-t from-black from-10% via-black/75 via-25% to-transparent to-55%" /> */}
      <div className="absolute inset-0 bg-linear-to-r from-black from-20% via-black/80 via-25% to-transparent to-60%" />
      <div className="absolute inset-0 bg-linear-to-t from-black from-10% via-black/75 via-25% to-transparent to-55%" />
      <div className="absolute top-12 left-12 flex items-center gap-4 text-base tracking-widest text-text-primary/80">
        <svg
          viewBox="0 0 32 32"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.2"
          aria-hidden
          className="size-8"
        >
          <path d="M16 2 29 9.5v13L16 30 3 22.5v-13z" />
          <path d="M16 2v28M3 9.5l26 13M29 9.5 3 22.5" opacity="0.5" />
        </svg>
        <span className="h-6 w-px bg-text-primary/30" />
        {/* <span>GRAPICAR TWIN STUDIO</span> */}
        <img
          src={logo}
          alt="Grapicar Twin Studio"
          className="relative h-10 -left-5"
        />
      </div>
      <div className="absolute bottom-1/5 left-12 max-w-4xl">
        <h1 className="text-5xl leading-none font-semibold tracking-tight md:text-7xl xl:text-8xl">
          Design your factory
          <br />
          <span className="bg-linear-to-b from-text-primary via-40% via-text-primary to-text-primary/60 bg-clip-text font-semibold text-transparent">
             simulate the future.
          </span>
        </h1>
        <p className="mt-5 text-base text-text-primary/60 md:text-lg xl:text-xl">
          Prepare your factory operations with Grapicar.
        </p>
      </div>
      <div className="absolute inset-x-12 bottom-16">
        <div className="mb-2 flex items-end justify-between gap-4 text-base tracking-wide">
          <span className="min-w-0 flex-1 truncate text-text-primary/90">{label}</span>
          <span className="shrink-0 tabular-nums tracking-wider text-text-primary/80">
            {percent}%
          </span>
        </div>
        <div className="h-1 w-full bg-text-primary/15">
          <div
            className={`h-full bg-brand-primary shadow-lg shadow-brand-primary/80 transition-all ease-out ${done ? "duration-500" : "duration-150"}`}
            style={{ width: `${done ? 100 : shown}%` }}
          />
        </div>
        <div className="mt-3 flex min-h-5 justify-between gap-4 text-text-primary/45">
          <span className="min-w-0 flex-1 truncate lowercase">{task}</span>
          <span className="shrink-0">{done ? "" : "Please wait…"}</span>
        </div>
      </div>
    </div>
  );
}
