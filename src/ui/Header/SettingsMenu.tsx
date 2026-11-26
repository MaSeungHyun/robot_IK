import { Popover } from "radix-ui";
import Icon from "@/components/Icon";
import IconButton from "@/components/IconButton";
import AutoConnectSelect from "@/ui/Hud/simulation/AutoConnectSelect";
import CeilingSelect from "@/ui/Hud/simulation/CeilingSelect";
import LoadAnimationSelect from "@/ui/Hud/simulation/LoadAnimationSelect";
import RenderQualitySelect from "@/ui/Hud/simulation/RenderQualitySelect";
import SceneLightSelect from "@/ui/Hud/simulation/SceneLightSelect";
import ShadowQualitySelect from "@/ui/Hud/simulation/ShadowQualitySelect";
import { SettingsSection } from "@/ui/Hud/simulation/SettingsSection";
import { useSceneStore } from "@/stores/useSceneStore";
import { useViewportSettingsStore } from "@/stores/useViewportSettingsStore";

/** Header dropdown for simulation/view settings; KPIs live in the Dashboard tab. */
export default function SettingsMenu() {
  const resetSettings = useViewportSettingsStore((state) => state.resetSettings);
  const setAutoConnect = useSceneStore((state) => state.setAutoConnect);

  const onReset = () => {
    resetSettings();
    // 편집 모드에서만 장면의 자동 연결도 기본값으로 되돌린다. 저장은 스토어 persist 가 맡는다.
    if (useSceneStore.getState().editing) {
      setAutoConnect(useViewportSettingsStore.getState().autoConnect);
    }
  };

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton icon="Settings" label="설정" tooltipSide="bottom" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          aria-label="시뮬레이션 설정"
          className="relative z-50 w-[360px] overflow-hidden rounded-lg border border-brand-primary/20 bg-bg-primary text-text-primary shadow-2xl outline-none"
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-primary/35 to-transparent" />
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 pb-2.5 pt-3">
            <h2 className="text-[13px] font-semibold tracking-[-0.01em]">시뮬레이션 설정</h2>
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
            <SettingsSection title="렌더링">
              <RenderQualitySelect />
            </SettingsSection>
            <SettingsSection title="조명">
              <ShadowQualitySelect />
              <SceneLightSelect />
            </SettingsSection>
            <SettingsSection title="시뮬레이션">
              <CeilingSelect />
              <LoadAnimationSelect />
            </SettingsSection>
            <SettingsSection title="편집">
              <AutoConnectSelect />
            </SettingsSection>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
