import grapicarLogo from "@/assets/images/logo_grapicar@2x.png";
import { cn } from "@/lib/style";
import type { CompanyId } from "@/types/company";

type LogoProps = {
  className?: string;
};

/** HYUNDAI WIA 가로형 워드마크 SVG (기존 색상 토큰 기반) */
export function HyundaiWiaLogo({ className }: LogoProps) {
  return (
    <svg
      viewBox="0 0 168 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="HYUNDAI WIA"
      className={cn("h-5 w-auto", className)}
    >
      <text
        x="84"
        y="22.5"
        textAnchor="middle"
        fontSize="17"
        fontWeight="700"
        letterSpacing="1.8"
        fontFamily="Pretendard, Inter, -apple-system, BlinkMacSystemFont, sans-serif"
      >
        <tspan fill="var(--color-text-primary)">HYUNDAI </tspan>
        <tspan fill="var(--color-brand-primary)">WIA</tspan>
      </text>
    </svg>
  );
}

/** 회사 ID에 맞는 로고 렌더링 */
export function CompanyLogo({ companyId, className }: { companyId: CompanyId; className?: string }) {
  if (companyId === "grapicar") {
    return (
      <img
        src={grapicarLogo}
        alt="Grapicar"
        className={cn("h-6 w-auto object-contain object-center", className)}
      />
    );
  }
  return <HyundaiWiaLogo className={className} />;
}
