import grapicarLogo from "@/assets/images/logo_grapicar@2x.png";
import { cn } from "@/lib/style";
import type { CompanyId } from "@/types/company";

/** 로그인 등에서 쓰는 앱(Grapicar) 로고. 회사 전용 마크는 표시하지 않는다. */
export function CompanyLogo({ companyId, className }: { companyId: CompanyId; className?: string }) {
  if (companyId !== "grapicar") return null;

  return (
    <img
      src={grapicarLogo}
      alt="Grapicar"
      className={cn("h-6 w-auto object-contain object-center", className)}
    />
  );
}
