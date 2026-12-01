export const WORKSPACE_MODES = [
  { id: "edit", label: "Edit", icon: "Pencil" },
  { id: "play", label: "Play", icon: "Play" },
] as const;

export const INSPECTOR_TABS = [
  { id: "equipments", label: "Equipments", icon: "Boxes" },
  { id: "details", label: "Details", icon: "Settings2" },
  { id: "dashboard", label: "Dashboard", icon: "ChartNoAxesCombined" },
] as const;

/** Object inspector (Blender-style) property tabs. */
export const OBJECT_PROPERTIES_TABS = [
  { id: "settings", label: "속성", icon: "SlidersHorizontal" },
  { id: "modifier", label: "모디파이어", icon: "Wrench" },
  { id: "link", label: "연결", icon: "Link" },
] as const;

/** Header Sim Time readout: DOM write interval (~30 Hz) and max extrapolation past the last snapshot (s, x speed). */
export const HEADER_CLOCK = { updateMs: 33, maxExtrapolationS: 0.3 } as const;

/** InfoTip card: text split on \n renders one option per line with this line-height and gap (px) between lines. */
export const INFO_TIP_LIST = { lineHeight: 1.6, itemGap: 4 } as const;

/** 하단 Footer 바 높이 (px). 헤더(40)보다 낮게 유지해 뷰포트 개방감을 지킨다. */
export const FOOTER_HEIGHT_PX = 32;

/** Footer FPS 표시를 DOM에 직접 쓰는 주기 (ms). 이 간격으로만 갱신해서 React 리렌더를 피한다. */
export const FOOTER_FPS_UPDATE_MS = 500;

/** 뷰포트 하단 오버레이(미니맵 등)를 Footer 위로 띄우는 여백 (px, Tailwind bottom-3과 동일). */
export const FOOTER_OVERLAY_GAP_PX = 12;
