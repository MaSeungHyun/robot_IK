import type { ReactNode } from "react";
import { cn } from "@/lib/style";

/** 일괄 적용 버튼과 같은 폭을 예약해, 버튼이 없는 행도 입력칸 너비가 다른 설정 행과 같게 한다. */
function ApplyAllSpacer() {
  return (
    <span className="relative shrink-0">
      <span className="invisible inline-flex h-6 items-center rounded-[3px] border border-[#2c2e33] px-1.5 text-[11px]" aria-hidden>
        일괄 적용
      </span>
    </span>
  );
}

/** 인스펙터 설정 행: 왼쪽은 라벨+입력(flex-1), 오른쪽은 일괄 적용 슬롯. `trailing={null}` 이면 슬롯 없음. */
export default function SettingRow({ children, trailing, className }: { children: ReactNode; trailing?: ReactNode | null; className?: string }) {
  return (
    <div className={cn("flex items-end gap-1", className)}>
      {children}
      {trailing !== undefined ? trailing : <ApplyAllSpacer />}
    </div>
  );
}
