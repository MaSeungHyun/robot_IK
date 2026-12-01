import { useState, type FormEvent } from "react";
import Button from "@/components/Button";
import Input from "@/components/Input";
import { CompanyLogo } from "@/components/icons/companyLogos";
import { COMPANY_CATALOGS } from "@/constants/companyCatalogs";
import { openWorkspaceWindow } from "@/lib/appWindow";
import { isElectronLoginWindow } from "@/lib/isElectron";
import { cn } from "@/lib/style";
import { useCompanyStore } from "@/stores/useCompanyStore";
import type { CompanyId } from "@/types/company";

/** StartupOverlay(z-500)보다 낮고 HUD(z-40)보다 높아, 로딩이 끝난 뒤에 게이트가 보인다 */
const LOGIN_GATE_Z_CLASS = "z-[450]";

const COMPANY_ORDER: CompanyId[] = ["grapicar", "hyundai-wia"];

type CompanyLoginGateProps = {
  /** page: 로그인 전용 창. overlay: 웹에서 시뮬레이터 위 게이트 */
  layout?: "overlay" | "page";
};

/**
 * 스플릿 로그인 게이트.
 * 좌측 3D 공장 비주얼 + 우측 워크스페이스 로그인 폼 및 하단 빠른 회사 계정 입장 버튼.
 * 기존 색상 토큰 및 공용 Input · Button 컴포넌트를 사용한다.
 */
export default function CompanyLoginGate({ layout = "overlay" }: CompanyLoginGateProps) {
  const companyId = useCompanyStore((state) => state.companyId);
  const selectCompany = useCompanyStore((state) => state.selectCompany);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);

  if (companyId && layout === "overlay") return null;

  const enterCompany = (nextCompanyId: CompanyId) => {
    if (entering) return;

    if (isElectronLoginWindow()) {
      setEntering(true);
      setNotice(null);
      void openWorkspaceWindow(nextCompanyId).catch(() => {
        setEntering(false);
        setNotice("워크스페이스를 열지 못했습니다. 다시 시도해 주세요.");
      });
      return;
    }

    selectCompany(nextCompanyId);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (entering) return;

    const normalized = email.trim().toLowerCase();
    if (normalized.includes("wia") || normalized.includes("hyundai")) {
      enterCompany("hyundai-wia");
      return;
    }
    if (normalized.includes("grapicar")) {
      enterCompany("grapicar");
      return;
    }
    setNotice("데모 모드에서는 아래 빠른 회사 계정 버튼으로 바로 입장할 수 있습니다.");
  };

  const overlay = layout === "overlay";

  return (
    <div
      role={overlay ? "dialog" : "main"}
      aria-modal={overlay ? true : undefined}
      aria-labelledby="company-login-title"
      className={cn(
        "absolute inset-0 grid grid-cols-1 overflow-hidden bg-bg-primary text-text-primary lg:grid-cols-[1.2fr_1fr]",
        overlay && LOGIN_GATE_Z_CLASS,
      )}
    >
      {/* 좌측 3D 스마트 팩토리 비주얼 영역 */}
      <div className="relative hidden overflow-hidden border-r border-brand-primary/15 bg-bg-secondary lg:flex lg:flex-col lg:justify-between">
        <img
          src="/splash.png"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-105 object-cover opacity-50"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--color-brand-primary) 18%, transparent), transparent 55%), linear-gradient(180deg, color-mix(in srgb, var(--color-bg-secondary) 75%, transparent) 0%, color-mix(in srgb, var(--color-bg-secondary) 35%, transparent) 45%, color-mix(in srgb, var(--color-bg-primary) 92%, transparent) 100%), linear-gradient(to right, color-mix(in srgb, var(--color-brand-primary) 8%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--color-brand-primary) 8%, transparent) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 100% 100%, 44px 44px, 44px 44px",
          }}
        />
        <div className="relative z-10 flex items-center gap-2.5 p-8 text-xs font-semibold tracking-[0.18em] text-text-primary/90">
          <span className="h-2 w-2 rounded-full bg-brand-primary shadow-[0_0_10px_var(--color-brand-primary)]" />
          GRAPICAR · FACTORY SIMULATOR
        </div>
        <div className="relative z-10 p-8">
          <p className="text-xs font-medium tracking-[0.14em] text-brand-primary">DIGITAL TWIN STUDIO</p>
          <p className="mt-2 max-w-md text-sm leading-6 text-text-secondary">
            소속 계정에 등록된 전용 로봇·물류 설비와 3D 공정 환경을 즉시 시뮬레이션합니다.
          </p>
        </div>
      </div>

      {/* 우측 로그인 + 빠른 회사 계정 입장 패널 */}
      <div className="relative flex items-center justify-center bg-bg-primary px-6 py-10 sm:px-12">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 text-center">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-brand-primary lg:hidden">
              GRAPICAR · FACTORY SIMULATOR
            </p>
            <h1 id="company-login-title" className="mt-2 text-2xl font-semibold tracking-tight text-text-primary">
              워크스페이스 로그인
            </h1>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="workspace-email" className="sr-only">
                이메일
              </label>
              <Input
                id="workspace-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (notice) setNotice(null);
                }}
                placeholder="이메일"
                autoComplete="username"
                disabled={entering}
                className="h-11"
              />
            </div>
            <div>
              <label htmlFor="workspace-password" className="sr-only">
                비밀번호
              </label>
              <Input
                id="workspace-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (notice) setNotice(null);
                }}
                placeholder="비밀번호"
                autoComplete="current-password"
                disabled={entering}
                className="h-11"
              />
            </div>

            {notice && <p className="text-xs text-warning">{notice}</p>}

            <Button type="submit" fill disabled={entering} className="mt-1 h-11 w-full font-semibold">
              {entering ? "입장 중..." : "로그인"}
            </Button>
          </form>

          {/* 구분선 */}
          <div className="my-7 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-xs font-medium text-text-secondary">빠른 회사 계정 입장</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          {/* 회사 로고 버튼 2개 */}
          <div className="grid grid-cols-2 gap-3">
            {COMPANY_ORDER.map((id) => {
              const catalog = COMPANY_CATALOGS[id];
              return (
                <Button
                  key={id}
                  type="button"
                  aria-label={catalog.name + " 빠른 입장"}
                  disabled={entering}
                  onClick={() => enterCompany(id)}
                  className="group h-14 px-3 transition-all duration-150 hover:border-brand-primary/70 hover:bg-brand-primary/10"
                >
                  {id === "grapicar" ? (
                    <CompanyLogo
                      companyId={id}
                      className="transition-transform duration-150 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <span className="text-sm font-semibold text-text-primary">{catalog.name}</span>
                  )}
                </Button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
