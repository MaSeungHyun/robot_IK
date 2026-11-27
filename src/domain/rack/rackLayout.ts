import { RACK_CONFIG, type RackSlot } from "@/constants/rack";
import { asrsFrame, asrsSlotsOf } from "@/domain/rack/asrsLayout";
import type { EquipmentSettings } from "@/types/layout";

/**
 * 랙 한 개(인스턴스)의 슬롯 배치. 예전에는 전역 상수 RACK_CONFIG.slots (Rack.glb 한 개) 를 모든 랙이 공유했지만,
 * AS/RS 랙처럼 bay x 단 수가 다른 랙이 생기므로 랙마다 슬롯 목록을 가져온다.
 * 고정 랙(Rack.glb)은 기존 RACK_CONFIG.slots 를 그대로 돌려줘 동작이 바뀌지 않는다.
 */
export type RackLayout = {
  /** 슬롯 목록. 인덱스 = 시뮬레이터의 슬롯 번호 (rackStored / rackPallets / rackContents 의 인덱스). */
  slots: readonly RackSlot[];
  /** 적재면(통로 쪽) 로컬 x. */
  front: number;
  /** 슬롯이 어디서 왔는지: 고정 랙 모델(Rack.glb) / AS/RS (GLB 슬롯 또는 설정 격자). */
  source: "model" | "asrs";
};

type SettingsMap = Record<string, EquipmentSettings | undefined>;

/** 랙의 슬롯 배치. (호출 시점에 RACK_CONFIG 를 읽으므로 스크립트가 슬롯 수를 줄여도 따라간다.) */
export function rackLayoutOf(rack: { id: string }, settings: SettingsMap): RackLayout {
  if (settings[rack.id]?.rackType === "asrs") {
    const slots = asrsSlotsOf(settings[rack.id]);
    return { slots, front: asrsFrame(slots).front, source: "asrs" };
  }
  return { slots: RACK_CONFIG.slots, front: RACK_CONFIG.front, source: "model" };
}

/** 랙의 슬롯 목록 (슬롯 번호 → 로컬 좌표). */
export function slotsOf(rack: { id: string }, settings: SettingsMap): readonly RackSlot[] {
  return rackLayoutOf(rack, settings).slots;
}

/** AS/RS 랙 여부 (크레인만 접근하는 랙: 지게차·AMR 직접 접근 없음). */
export const isAsrsRack = (rack: { id: string }, settings: SettingsMap) => settings[rack.id]?.rackType === "asrs";
