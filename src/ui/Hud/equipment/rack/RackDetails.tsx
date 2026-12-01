import DetailRows from "@/ui/Hud/equipment/details/_components/DetailRows";
import Badge from "@/components/Badge";
import Checkbox from "@/components/Checkbox";
import InfoTip from "@/components/InfoTip";
import EquipmentDetailLayout from "@/ui/Hud/equipment/details/_components/EquipmentDetailLayout";
import DetailSection from "@/ui/Hud/equipment/details/_components/DetailSection";
import EquipmentChoiceSetting from "@/ui/Hud/equipment/details/_components/EquipmentChoiceSetting";
import EquipmentNumberSetting from "@/ui/Hud/equipment/details/_components/EquipmentNumberSetting";
import EquipmentTextSetting from "@/ui/Hud/equipment/details/_components/EquipmentTextSetting";
import EquipmentEnabledSetting from "@/ui/Hud/equipment/details/_components/EquipmentEnabledSetting";
import { TOGGLE_INFO } from "@/ui/Hud/equipment/details/_components/settingInfo";
import type { EquipmentDetailProps } from "@/ui/Hud/equipment/details/types";
import { applyToIds, bulkTargets } from "@/stores/actions/applyEquipmentSettings";
import { isLineSignEnabled } from "@/domain/layout/lineLabel";
import { useSceneStore } from "@/stores/useSceneStore";
import { slotsOf } from "@/domain/rack/rackLayout";
import { RACK_M_MODEL } from "@/constants/cycle";
import { ASRS_DEFAULTS } from "@/constants/asrsRack";
import RackSlotGrid from "@/ui/Hud/equipment/rack/RackSlotGrid";
import RackArraySection from "@/ui/Hud/equipment/rack/RackArraySection";

export default function RackDetails({ object }: EquipmentDetailProps) {
  const enabled = useSceneStore((state) => state.settings[object.id]?.enabled);
  const mobile = useSceneStore((state) => state.settings[object.id]?.rackType === "mobile");
  const asrs = useSceneStore((state) => state.settings[object.id]?.rackType === "asrs");
  const rackSettings = useSceneStore((state) => state.settings[object.id]);
  const showLineSign = isLineSignEnabled(rackSettings);
  const slotCount = slotsOf({ id: object.id }, { [object.id]: rackSettings }).length;

  const status = (
    <Badge tone={enabled ? "idle" : "offline"}>{enabled ? "보관 대기" : "중지"}</Badge>
  );

  return (
    <EquipmentDetailLayout object={object} status={status} summary={
      <DetailRows rows={[
        { label: "용도", value: asrs ? "스태커 크레인 전용 AS/RS 랙" : mobile ? "팔레트 순환 이동식 랙 (Rack_m)" : "AMR 팔레트 보관 랙" },
        { label: "보관 칸", value: mobile ? `${RACK_M_MODEL.levels.length}단 (만재 시 AGV 운반)` : `${slotCount}칸` },
        { label: "수신 상태", value: enabled ? "대기" : "중지" },
      ]} />
    } settings={
      <>
        <RackArraySection object={object} />
        <DetailSection title="랙 설정">
        <EquipmentChoiceSetting
          id={object.id}
          field="rackType"
          label="랙 종류"
          fallback="fixed"
          options={[
            { value: "fixed", label: "고정 랙 (Rack)" },
            { value: "mobile", label: "이동식 랙 (Rack_m, AGV 운반)" },
            { value: "asrs", label: "AS/RS 랙 (스태커 크레인 전용)" },
          ]}
        />
        {asrs && (
          <>
            <EquipmentNumberSetting id={object.id} field="asrsBays" label="bay 수 (Z 방향)" min={ASRS_DEFAULTS.limits.bays[0]} max={ASRS_DEFAULTS.limits.bays[1]} integer />
            <EquipmentNumberSetting id={object.id} field="asrsLevels" label="단 수" min={ASRS_DEFAULTS.limits.levels[0]} max={ASRS_DEFAULTS.limits.levels[1]} integer />
            <EquipmentNumberSetting id={object.id} field="asrsDepth" label="깊이 (1 = 단일, 2 = 2-deep)" min={1} max={2} integer />
            <label className="mt-2 flex items-center gap-2 text-xs text-text-secondary">
              <Checkbox
                label="라인 표시"
                checked={showLineSign}
                onCheckedChange={(checked) => {
                  const ids = bulkTargets(useSceneStore.getState(), object.id);
                  applyToIds(ids, () => ({ showLineSign: checked }));
                }}
              />
              라인 표시
              <InfoTip text={TOGGLE_INFO.showLineSign} label="라인 표시 설명" />
            </label>
            {showLineSign && (
              <EquipmentTextSetting id={object.id} field="lineLabel" label="라인 라벨" placeholder="A" />
            )}
          </>
        )}
        {!mobile && !asrs && (
          <EquipmentChoiceSetting
            id={object.id}
            field="rackStore"
            label="적재 사용"
            fallback="on"
            options={[
              { value: "on", label: "사용 (팔레트 입고)" },
              { value: "off", label: "사용 안 함 (입고 없음)" },
            ]}
          />
        )}
        {!mobile && !asrs && (
          <EquipmentNumberSetting id={object.id} field="outboundRatio" label="출고 확률" unit="%" min={0} max={100} />
        )}
        <EquipmentChoiceSetting
          id={object.id}
          field="acceptGrade"
          label="수신 용도"
          fallback="any"
          options={[
            { value: "any", label: "전체" },
            { value: "normal", label: "정상품 적재 팔레트만" },
            { value: "defect", label: "불량품 적재 팔레트만" },
          ]}
        />
        <EquipmentEnabledSetting id={object.id} />
        </DetailSection>
      </>
    }>
      {!asrs && <RackSlotGrid rackId={object.id} />}
    </EquipmentDetailLayout>
  );
}
