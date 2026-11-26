import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import SegmentedControl from "@/components/SegmentedControl";
import type { RenderQuality } from "@/constants/viewport";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";
import { SettingsRow } from "@/ui/Hud/simulation/SettingsSection";

const OPTIONS: readonly { value: RenderQuality; label: string }[] = [
  { value: "performance", label: "성능 우선" },
  { value: "balanced", label: "균형" },
  { value: "high", label: "높음" },
];
const RENDERER_OPTIONS = [
  { value: "webgl", label: "WebGL (기본)" },
  { value: "webgpu", label: "WebGPU" },
] as const;

export default function RenderQualitySelect() {
  const quality = useViewportSettingsStore((state) => state.renderQuality);
  const setQuality = useViewportSettingsStore((state) => state.setRenderQuality);
  const bloom = useViewportSettingsStore((state) => state.bloomEnabled);
  const setBloom = useViewportSettingsStore((state) => state.setBloomEnabled);
  const webgpu = useViewportSettingsStore((state) => state.webgpu);
  const setWebGPU = useViewportSettingsStore((state) => state.setWebGPU);
  const activeRenderer = useViewportSettingsStore((state) => state.activeRenderer);
  const notice = useViewportSettingsStore((state) => state.rendererNotice);
  const antialias = useViewportSettingsStore((state) => state.antialias);
  const setAntialias = useViewportSettingsStore((state) => state.setAntialias);
  const onWebGPU = activeRenderer === "webgpu";

  return (
    <>
      <SettingsRow label="렌더링 품질" info={<InfoTip label="렌더링 품질 설명" text="해상도·후처리 수준입니다. 대형 레이아웃이나 저사양 PC는 성능 우선을 쓰세요." />}>
        <SegmentedControl label="렌더링 품질" value={quality} options={OPTIONS} onValueChange={setQuality} />
      </SettingsRow>
      <SettingsRow
        label="렌더러"
        info={<InfoTip label="렌더러 설명" text="WebGL은 호환성이 높은 기본값, WebGPU는 지원 브라우저에서 대형 씬이 더 빠를 수 있습니다." />}
        hint={(
          <>
            <p>현재: {activeRenderer === null ? "초기화 중" : onWebGPU ? "WebGPU" : "WebGL"}</p>
            {notice ? <p>{notice}</p> : null}
          </>
        )}
      >
        <SegmentedControl label="렌더러" value={webgpu ? "webgpu" : "webgl"} options={RENDERER_OPTIONS} onValueChange={(value) => setWebGPU(value === "webgpu")} />
      </SettingsRow>
      <SettingsRow label="안티앨리어싱" info={<InfoTip label="안티앨리어싱 설명" text="가장자리 계단을 줄입니다. WebGL은 후처리 샘플 2, WebGPU는 화면 샘플링입니다. 끄면 프레임이 올라가고, WebGPU에서는 장면을 다시 불러옵니다." />}>
        <Checkbox label="안티앨리어싱" checked={antialias} onCheckedChange={setAntialias} />
      </SettingsRow>
      <SettingsRow
        label="AMR 빛 번짐"
        info={<InfoTip label="AMR 빛 번짐 설명" text="AMR 상태등의 빛 번짐(블룸) 효과입니다. 성능이 부족하면 끄세요." />}
        hint={onWebGPU ? "WebGPU에서는 지원되지 않음" : undefined}
      >
        <Checkbox label="AMR 빛 번짐" checked={bloom && !onWebGPU} disabled={onWebGPU} onCheckedChange={setBloom} />
      </SettingsRow>
    </>
  );
}
