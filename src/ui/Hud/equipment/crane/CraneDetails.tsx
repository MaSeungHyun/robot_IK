import Badge from "@/components/Badge";
import { CRANE_DEFAULTS as D } from "@/constants/crane";
import { craneUrl } from "@/constants/modelAssets";
import { useSceneStore } from "@/stores/useSceneStore";
import DetailRows from "@/ui/Hud/equipment/details/_components/DetailRows";
import DetailSection from "@/ui/Hud/equipment/details/_components/DetailSection";
import EquipmentChoiceSetting from "@/ui/Hud/equipment/details/_components/EquipmentChoiceSetting";
import EquipmentDetailLayout from "@/ui/Hud/equipment/details/_components/EquipmentDetailLayout";
import EquipmentEnabledSetting from "@/ui/Hud/equipment/details/_components/EquipmentEnabledSetting";
import EquipmentNumberSetting from "@/ui/Hud/equipment/details/_components/EquipmentNumberSetting";
import type { EquipmentDetailProps } from "@/ui/Hud/equipment/details/types";

const [SPEED_MIN, SPEED_MAX] = D.limits.speed, [ACCEL_MIN, ACCEL_MAX] = D.limits.accel;

/** 스태커 크레인: 팔레트 입고·출고 전용 (지게차/AGV/Rack_m 흐름과 섞지 않는다). 속도·가속도는 사양 미정이라 임시값을 설정에서 조정한다. */
export default function CraneDetails({ object }: EquipmentDetailProps) {
  const enabled = useSceneStore((state) => state.settings[object.id]?.enabled);
  const status = <Badge tone={enabled ? "idle" : "offline"}>{enabled ? "대기" : "중지"}</Badge>;

  return (
    <EquipmentDetailLayout object={object} status={status} summary={
      <DetailRows rows={[
        { label: "용도", value: "AS/RS 랙 팔레트 입고·출고 (크레인 전용)" },
        { label: "모델", value: craneUrl ? "StackerCrane.glb" : "임시 모델 (StackerCrane.glb 없음)" },
        { label: "연결", value: "🔗 컨베이어(크레인 입고) → 크레인 → 컨베이어(크레인 출고), 크레인 → AS/RS 랙(담당 통로)" },
        { label: "동작", value: "시뮬레이션 연동 전 (설정·배치만 가능)" },
      ]} />
    } settings={
      <DetailSection title="크레인 설정 (임시값)">
        <EquipmentNumberSetting id={object.id} field="craneRailLength" label="레일 길이" unit="m" min={D.limits.railLength[0]} max={D.limits.railLength[1]} />
        <EquipmentNumberSetting id={object.id} field="craneMastHeight" label="마스트 높이" unit="m" min={D.limits.mastHeight[0]} max={D.limits.mastHeight[1]} />
        <EquipmentNumberSetting id={object.id} field="craneTravelSpeed" label="주행 속도" unit="m/s" min={SPEED_MIN} max={SPEED_MAX} />
        <EquipmentNumberSetting id={object.id} field="craneTravelAccel" label="주행 가속도" unit="m/s²" min={ACCEL_MIN} max={ACCEL_MAX} />
        <EquipmentNumberSetting id={object.id} field="craneLiftSpeed" label="승강 속도" unit="m/s" min={SPEED_MIN} max={SPEED_MAX} />
        <EquipmentNumberSetting id={object.id} field="craneLiftAccel" label="승강 가속도" unit="m/s²" min={ACCEL_MIN} max={ACCEL_MAX} />
        <EquipmentNumberSetting id={object.id} field="craneForkSpeed" label="포크 속도" unit="m/s" min={SPEED_MIN} max={SPEED_MAX} />
        <EquipmentNumberSetting id={object.id} field="craneForkAccel" label="포크 가속도" unit="m/s²" min={ACCEL_MIN} max={ACCEL_MAX} />
        <EquipmentNumberSetting id={object.id} field="craneDwellSeconds" label="집기/놓기 정착 시간" unit="s" min={D.limits.dwell[0]} max={D.limits.dwell[1]} />
        <EquipmentChoiceSetting
          id={object.id}
          field="craneCycleMode"
          label="사이클 방식"
          fallback={D.cycleMode}
          options={[
            { value: "dual", label: "복합 (입고 직후 출고)" },
            { value: "single", label: "단일 (1건씩)" },
          ]}
        />
        <EquipmentNumberSetting id={object.id} field="craneRackLines" label="통로당 랙 줄 수 (미확정)" min={1} max={2} integer />
        <EquipmentEnabledSetting id={object.id} />
      </DetailSection>
    } />
  );
}
