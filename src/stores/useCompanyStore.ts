import { create } from "zustand";
import { fetchCompanyCatalog } from "@/domain/company/fetchCompanyCatalog";
import { resetWorkspaceForCompanyChange } from "@/stores/actions/resetWorkspaceForCompanyChange";
import { isCompanyId, type CompanyCatalog, type CompanyId } from "@/types/company";

/** 탭을 닫기 전까지 선택한 회사를 유지하는 sessionStorage 키 */
const COMPANY_SESSION_STORAGE_KEY = "factory-simulator:company-id";

function readSessionStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function readStoredCompanyId(): CompanyId | null {
  const storage = readSessionStorage();
  if (!storage) return null;
  const value = storage.getItem(COMPANY_SESSION_STORAGE_KEY);
  return isCompanyId(value) ? value : null;
}

function writeStoredCompanyId(companyId: CompanyId | null) {
  const storage = readSessionStorage();
  if (!storage) return;
  if (companyId) storage.setItem(COMPANY_SESSION_STORAGE_KEY, companyId);
  else storage.removeItem(COMPANY_SESSION_STORAGE_KEY);
}

function readQueryCompanyId(): CompanyId | null {
  try {
    if (typeof window === "undefined") return null;
    const value = new URLSearchParams(window.location.search).get("company");
    return isCompanyId(value) ? value : null;
  } catch {
    return null;
  }
}

function readPreloadCompanyId(): CompanyId | null {
  try {
    if (typeof window === "undefined") return null;
    const value = window.electronApp?.getCompanyId?.();
    return isCompanyId(value) ? value : null;
  } catch {
    return null;
  }
}

function readInitialCompanyId(): CompanyId | null {
  return readQueryCompanyId() ?? readPreloadCompanyId() ?? readStoredCompanyId();
}

function catalogFor(companyId: CompanyId | null): CompanyCatalog | null {
  return companyId ? fetchCompanyCatalog(companyId) : null;
}

interface CompanyState {
  companyId: CompanyId | null;
  catalog: CompanyCatalog | null;
  selectCompany: (companyId: CompanyId) => void;
  clearCompany: () => void;
}

const initialCompanyId = readInitialCompanyId();

export const useCompanyStore = create<CompanyState>((set) => ({
  companyId: initialCompanyId,
  catalog: catalogFor(initialCompanyId),
  selectCompany: (companyId) => {
    writeStoredCompanyId(companyId);
    set({ companyId, catalog: fetchCompanyCatalog(companyId) });
    resetWorkspaceForCompanyChange();
  },
  clearCompany: () => {
    writeStoredCompanyId(null);
    set({ companyId: null, catalog: null });
    resetWorkspaceForCompanyChange();
  },
}));
