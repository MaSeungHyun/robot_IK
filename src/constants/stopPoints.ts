import type { StopRole } from "@/types/layout";

/** 정차 위치 역할별 표시 이름 (상세 패널 버튼·목록) */
export const STOP_ROLE_LABEL: Record<StopRole, string> = { unload: "하역 위치", service: "셔틀 교체 위치", ship: "출고 위치", stage: "출하 대기 위치", rackDrop: "Rack_m 하차 위치" };
/** 정차 위치 역할별 색 (상세 패널·뷰포트 정차 마커) */
export const STOP_ROLE_COLOR: Record<StopRole, string> = { unload: "#f59e0b", service: "#a78bfa", ship: "#22c55e", stage: "#38bdf8", rackDrop: "#f472b6" };
