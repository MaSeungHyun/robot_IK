import { useEffect, useRef, useState } from "react";
import { Popover } from "radix-ui";
import Icon from "@/components/Icon";
import IconButton from "@/components/IconButton";
import InfoTip from "@/components/InfoTip";
import RangeField from "@/components/RangeField";
import SegmentedControl, { SEGMENTED_WIDTH_CLASS } from "@/components/SegmentedControl";
import { saveCustomHdr } from "@/lib/storage/hdrFileStore";
import {
  EXPOSURE_HARD_MAX,
  EXPOSURE_HARD_MIN,
  EXPOSURE_MAX,
  EXPOSURE_MIN,
  HDR_INTENSITY_HARD_MAX,
  HDR_INTENSITY_MAX,
  HDR_INTENSITY_MIN,
  ROTATION_HARD,
  useViewportSettingsStore,
  type BackgroundMode,
  type HdrSource,
} from "@/stores/useViewportSettingsStore";
import { getHdrPreview, HDR_PREVIEW_HEIGHT, HDR_PREVIEW_WIDTH } from "@/viewport/environment/hdrPreview";
import SceneLightSelect from "@/ui/Hud/simulation/SceneLightSelect";
import { SettingsRow, SettingsSection } from "@/ui/Hud/simulation/SettingsSection";

const HDR_OPTIONS: readonly { value: HdrSource; label: string }[] = [
  { value: "factory", label: "공장" },
  { value: "custom", label: "내 파일" },
  { value: "none", label: "없음" },
];

const BACKGROUND_OPTIONS: readonly { value: BackgroundMode; label: string }[] = [
  { value: "default", label: "기본" },
  { value: "color", label: "색상" },
  { value: "hdr", label: "HDR" },
];

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  hardMin,
  hardMax,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  hardMin?: number;
  hardMax?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  return (
    <SettingsRow label={label}>
      <RangeField label={label} value={value} min={min} max={max} step={step} hardMin={hardMin} hardMax={hardMax} onChange={onChange} format={format} />
    </SettingsRow>
  );
}

/** Blender 의 World 속성처럼, 헤더의 지구 아이콘에서 장면 조명과 HDR 환경을 조절한다. */
export default function WorldMenu() {
  const hdrSource = useViewportSettingsStore((state) => state.hdrSource);
  const hdrCustomName = useViewportSettingsStore((state) => state.hdrCustomName);
  const hdrCustomRevision = useViewportSettingsStore((state) => state.hdrCustomRevision);
  const hdrIntensity = useViewportSettingsStore((state) => state.hdrIntensity);
  const exposure = useViewportSettingsStore((state) => state.exposure);
  const setHdrSource = useViewportSettingsStore((state) => state.setHdrSource);
  const setHdrIntensity = useViewportSettingsStore((state) => state.setHdrIntensity);
  const setExposure = useViewportSettingsStore((state) => state.setExposure);
  const setCustomHdr = useViewportSettingsStore((state) => state.setCustomHdr);
  const backgroundMode = useViewportSettingsStore((state) => state.backgroundMode);
  const backgroundColor = useViewportSettingsStore((state) => state.backgroundColor);
  const backgroundIntensity = useViewportSettingsStore((state) => state.backgroundIntensity);
  const backgroundBlur = useViewportSettingsStore((state) => state.backgroundBlur);
  const hdrRotation = useViewportSettingsStore((state) => state.hdrRotation);
  const setBackgroundMode = useViewportSettingsStore((state) => state.setBackgroundMode);
  const setBackgroundColor = useViewportSettingsStore((state) => state.setBackgroundColor);
  const setBackgroundIntensity = useViewportSettingsStore((state) => state.setBackgroundIntensity);
  const setBackgroundBlur = useViewportSettingsStore((state) => state.setBackgroundBlur);
  const setHdrRotation = useViewportSettingsStore((state) => state.setHdrRotation);
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  // 미리보기는 어떤 소스에서 만든 것인지 키와 함께 둔다. 키가 다르면 아직 불러오는 중이다.
  const previewKey = `${hdrSource}:${hdrCustomRevision}:${hdrCustomName ?? ""}`;
  const [previewResult, setPreviewResult] = useState<{ key: string; url: string | null } | null>(null);
  const previewReady = previewResult?.key === previewKey;
  const preview = previewReady ? previewResult.url : null;
  const previewLoading = hdrSource !== "none" && !previewReady;

  useEffect(() => {
    if (hdrSource === "none") return;
    let cancelled = false;
    void getHdrPreview(hdrSource, hdrCustomRevision, hdrCustomName).then((url) => {
      if (!cancelled) setPreviewResult({ key: previewKey, url });
    });
    return () => {
      cancelled = true;
    };
  }, [hdrSource, hdrCustomRevision, hdrCustomName, previewKey]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(hdr|exr)$/i.test(file.name)) {
      setError(".hdr 또는 .exr 파일만 불러올 수 있습니다.");
      return;
    }
    try {
      await saveCustomHdr(file);
      setError(null);
      setCustomHdr(file.name);
    } catch {
      setError("파일을 저장하지 못했습니다.");
    }
  };

  const onSource = (source: HdrSource) => {
    // 불러온 파일이 없으면 먼저 파일을 고르게 한다.
    if (source === "custom" && !hdrCustomName) fileInput.current?.click();
    else setHdrSource(source);
  };

  const onReset = () => {
    setHdrIntensity(1);
    setExposure(1);
    setHdrSource("factory");
    setHdrRotation(0);
    setBackgroundMode("default");
    setBackgroundColor("#101820");
    setBackgroundIntensity(1);
    setBackgroundBlur(0);
    setError(null);
  };

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton icon="Globe" label="월드 (조명·HDR)" tooltipSide="bottom" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          aria-label="월드 설정"
          className="titlebar-no-drag relative z-50 w-[360px] overflow-hidden rounded-lg border border-brand-primary/20 bg-bg-primary text-text-primary shadow-2xl outline-none"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-primary/35 to-transparent" />
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 pb-2.5 pt-3">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em]">월드</h2>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-[22px] items-center gap-1 rounded border border-[#2c2e33] px-2 text-[11px] font-medium text-text-secondary outline-none hover:border-[#3a3d43] hover:text-text-primary focus-visible:border-brand-primary"
            >
              <Icon icon="RotateCcw" className="size-[11px]" />
              초기화
            </button>
          </div>
          <div className="flex flex-col gap-2 px-2.5 pb-3 pt-2.5">
            <SettingsSection title="조명">
              <SceneLightSelect />
              <SliderRow
                label="노출"
                value={exposure}
                min={EXPOSURE_MIN}
                max={EXPOSURE_MAX}
                step={0.05}
                hardMin={EXPOSURE_HARD_MIN}
                hardMax={EXPOSURE_HARD_MAX}
                onChange={setExposure}
              />
            </SettingsSection>
            <SettingsSection title="HDR 환경">
              <div
                className="mb-1.5 mt-0.5 flex w-full items-center justify-center overflow-hidden rounded border border-white/[0.06] bg-black/40 text-[11px] text-text-secondary"
                style={{ aspectRatio: `${HDR_PREVIEW_WIDTH} / ${HDR_PREVIEW_HEIGHT}` }}
              >
                {preview ? (
                  <img src={preview} alt="HDR 미리보기" draggable={false} className="h-full w-full object-cover" />
                ) : (
                  <span>{hdrSource === "none" ? "환경 없음" : previewLoading ? "불러오는 중" : "미리보기 없음"}</span>
                )}
              </div>
              <SettingsRow
                label="환경 맵"
                info={<InfoTip label="HDR 환경 설명" text="반사와 주변광에 쓰는 HDR 이미지를 고릅니다." />}
              >
                <SegmentedControl label="HDR 환경" value={hdrSource} options={HDR_OPTIONS} onValueChange={onSource} />
              </SettingsRow>
              <SettingsRow
                label="HDR 파일"
                hint={error ?? hdrCustomName ?? undefined}
              >
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  className="inline-flex h-6 items-center gap-1 rounded border border-[#2c2e33] px-2 text-[11px] font-medium text-text-secondary outline-none hover:border-[#3a3d43] hover:text-text-primary focus-visible:border-brand-primary"
                >
                  <Icon icon="FolderOpen" className="size-[11px]" />
                  불러오기
                </button>
              </SettingsRow>
              <SliderRow
                label="HDR 강도"
                value={hdrIntensity}
                min={HDR_INTENSITY_MIN}
                max={HDR_INTENSITY_MAX}
                step={0.05}
                hardMin={HDR_INTENSITY_MIN}
                hardMax={HDR_INTENSITY_HARD_MAX}
                onChange={setHdrIntensity}
              />
              <SliderRow
                label="HDR 회전"
                value={hdrRotation}
                min={0}
                max={360}
                step={1}
                hardMin={-ROTATION_HARD}
                hardMax={ROTATION_HARD}
                onChange={setHdrRotation}
                format={(v) => `${Math.round(v)}°`}
              />
            </SettingsSection>
            <SettingsSection title="배경">
              <SettingsRow
                label="배경 표시"
                info={<InfoTip label="배경 표시 설명" text="뷰포트 배경을 기본, 단색, HDR 이미지 중에서 고릅니다." />}
              >
                <SegmentedControl label="배경 표시" value={backgroundMode} options={BACKGROUND_OPTIONS} onValueChange={setBackgroundMode} />
              </SettingsRow>
              {backgroundMode === "color" ? (
                <SettingsRow label="배경 색">
                  <div className={`flex ${SEGMENTED_WIDTH_CLASS} shrink-0 items-center justify-end gap-2`}>
                    <span className="text-[11px] uppercase tabular-nums text-text-secondary">{backgroundColor}</span>
                    <input
                      type="color"
                      value={backgroundColor}
                      onChange={(event) => setBackgroundColor(event.target.value)}
                      aria-label="배경 색"
                      className="h-6 w-10 cursor-pointer rounded border border-[#2c2e33] bg-transparent p-0"
                    />
                  </div>
                </SettingsRow>
              ) : null}
              {backgroundMode === "hdr" ? (
                <>
                  <SliderRow
                    label="배경 밝기"
                    value={backgroundIntensity}
                    min={HDR_INTENSITY_MIN}
                    max={HDR_INTENSITY_MAX}
                    step={0.05}
                    hardMin={HDR_INTENSITY_MIN}
                    hardMax={HDR_INTENSITY_HARD_MAX}
                    onChange={setBackgroundIntensity}
                  />
                  <SliderRow
                    label="배경 흐림"
                    value={backgroundBlur}
                    min={0}
                    max={1}
                    step={0.01}
                    hardMin={0}
                    hardMax={1}
                    onChange={setBackgroundBlur}
                  />
                </>
              ) : null}
            </SettingsSection>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept=".hdr,.exr"
            hidden
            onChange={(event) => {
              void onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
