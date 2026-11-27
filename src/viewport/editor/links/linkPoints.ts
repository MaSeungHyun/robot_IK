import type { SceneEquipment } from "@/types/layout";
import { beltLength, beltPoint } from "@/domain/conveyor/conveyorLayout";

/** 링크 경로·클릭 가능 마크의 기본 시안. 브랜드(#02dfef)보다 밝게 해서 눈에 띄게 한다. */
export const LINK_COLOR = "#5ef6ff";
/** 선택 오브젝트에 닿는 경로·연결됨 마크, 연결 대상 설비 아웃라인 (= CSS --color-link-active). 기존 #ff9a3c보다 밝다. */
export const LINK_ACTIVE_COLOR = "#ffb347";

/** 클릭 불가 (유효하지 않은 대상). 채도 낮은 어두운 회색. */
export const LINK_MARK_DISABLED_COLOR = "#6b7380";
/** 클릭 불가 마크의 불투명도. */
export const LINK_MARK_DISABLED_OPACITY = 0.28;
/** 링크 모드에서 아직 고르지 않은 대기 마크. 기존 #c8d2dc보다 밝다. */
export const LINK_MARK_IDLE_COLOR = "#e8eef4";
/** 대기 마크의 불투명도. 클릭 불가보다 진해서 구분된다. */
export const LINK_MARK_IDLE_OPACITY = 0.9;
/** 클릭 가능 대상을 가리킬 때. 같은 시안 계열을 더 밝게. */
export const LINK_MARK_HOVER_COLOR = "#c8ffff";
/** 소스 배지 글자·아이콘 (시안 원 위에 올려 대비를 만든다). */
export const LINK_MARK_SELECTED_ICON = "#0b1014";
/** 소스·연결·호버·클릭 가능 마크의 불투명도. */
export const LINK_MARK_SOLID_OPACITY = 1;

/** 기본 링크 경로 리본 폭 (월드 단위). */
export const LINK_PATH_WIDTH = 0.22;
/** 선택 오브젝트에 닿는 경로 폭. 기본보다 굵게. */
export const LINK_PATH_WIDTH_ACTIVE = 0.32;
/** 선택된 경로 폭. 가장 굵게. */
export const LINK_PATH_WIDTH_SELECTED = 0.4;
/** 선택·활성 경로의 불투명도. */
export const LINK_PATH_OPACITY_EMPHASIZED = 1;
/** 기본 경로 불투명도. */
export const LINK_PATH_OPACITY = 0.75;
/** 다른 대상이 선택된 동안, 선택에 닿지 않는 경로의 불투명도. */
export const LINK_PATH_OPACITY_DIM = 0.25;

/** Floor point where an equipment takes part in links: belt pick zone, robot base, station/dock centre. */
export function linkPoint(object: SceneEquipment) {
  if (object.kind === "conveyor") {
    const p = beltPoint(object, beltLength(object) / 2);
    return { x: p.x, z: p.z };
  }
  return { x: object.x, z: object.z };
}
