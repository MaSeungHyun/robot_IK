import { cn } from "@/lib/style";

type SeparatorProps = {
  orientation?: "horizontal" | "vertical";
  className?: string;
};

/**
 * 구역을 나누는 선. 기본 모습은 프로젝트 매니저(최근 프로젝트와 목록 사이)의 가로 구분선과 같다.
 */
export default function Separator({ orientation = "horizontal", className }: SeparatorProps) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={cn(
        orientation === "vertical" ? "w-px self-stretch bg-text-primary/10" : "h-px bg-text-primary/10",
        className,
      )}
    />
  );
}
