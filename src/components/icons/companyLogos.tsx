import grapicarLogo from "@/assets/images/logo_grapicar@2x.png";
import hyundaiWiaLogo from "@/assets/images/logo_hyundai_wia.png";
import { cn } from "@/lib/style";
import type { CompanyId } from "@/types/company";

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

  return (
    <img
      src={hyundaiWiaLogo}
      alt="HYUNDAI WIA"
      className={cn("h-8 w-auto object-contain object-center", className)}
    />
  );
}
