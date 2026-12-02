import Icon from "@/components/Icon";
import { cn } from "@/lib/style";

type AppSymbolProps = {
  className?: string;
};

/** 앱 심볼 로고: 포인트 색 큐브를 반투명 둥근 사각형에 얹은 형태. 타이틀바·헤더의 로고 이미지 자리에 쓴다. */
export default function AppSymbol({ className }: AppSymbolProps) {
  return (
    <span
      role="img"
      aria-label="Factory Simulator"
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-md bg-brand-primary/20 text-brand-primary",
        className,
      )}
    >
      <Icon icon="Box" aria-hidden="true" className="size-[18px]" />
    </span>
  );
}
