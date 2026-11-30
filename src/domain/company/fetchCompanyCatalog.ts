import { getCompanyCatalog } from "@/constants/companyCatalogs";
import type { CompanyCatalog, CompanyId } from "@/types/company";

/**
 * 회사별 허용 장비·템플릿 카탈로그를 조회한다.
 * 현재는 로컬 상수를 반환하며, 추후 `GET /api/companies/me/catalog`로 교체한다.
 */
export function fetchCompanyCatalog(companyId: CompanyId): CompanyCatalog {
  return getCompanyCatalog(companyId);
}
