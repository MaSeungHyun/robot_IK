import Button from "@/components/Button";
import Input from "@/components/Input";
import type { ServerSession } from "@/types/server";
import Indicator from "./Indicator";
import type { LoginState } from "./useLogin";

function sessionLabel(session: ServerSession) {
  return session.account.displayName?.trim() || session.account.username;
}

/** 가운데 로그인 패널. 개발 모드에서만 서버 없이 입장하는 줄이 붙는다 */
export default function Dialog({ login }: { login: LoginState }) {
  const { session, entering, notice, autoLogin } = login;

  return (
    <div className="w-[472px] backdrop-blur-sm rounded border border-text-primary/15 border-t-2 border-t-brand-primary bg-bg-primary/80 px-7 pb-[22px] pt-[26px] shadow-[0_30px_60px_color-mix(in_srgb,black_55%,transparent)]">
      <h1 id="company-login-title" className="text-xl font-bold tracking-tight text-text-primary">
        Factory Simulator
      </h1>
      
      {session && !entering && (
        <div className="mt-4 rounded border border-brand-primary/25 bg-brand-primary/5 p-2.5">
          <p className="text-xs text-text-secondary">
            {session.verified ? "로그인되어 있어요" : "서버에 연결하지 못해 저장된 로그인으로 들어가요"}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Button
              type="button"
              fill
              disabled={entering}
              onClick={() => login.enterSession(session)}
              className="h-9 flex-1 font-semibold"
            >
              {sessionLabel(session)}(으)로 계속
            </Button>
            <Button type="button" disabled={entering} onClick={login.signOut} className="h-9 px-3">
              로그아웃
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={(event) => void login.submit(event)} className="mt-5 flex flex-col gap-3">
        <div className="flex flex-col gap-[5px]">
          <label htmlFor="login-username" className="text-[11px] font-semibold tracking-[0.08em] text-text-secondary">
            아이디
          </label>
          <Input
            id="login-username"
            type="text"
            value={login.username}
            onChange={(event) => login.changeUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={!session}
            disabled={entering}
            className="h-10 rounded-[3px]"
          />
        </div>
        <div className="flex flex-col gap-[5px]">
          <label htmlFor="login-password" className="text-[11px] font-semibold tracking-[0.08em] text-text-secondary">
            비밀번호
          </label>
          <Input
            id="login-password"
            type="password"
            value={login.password}
            onChange={(event) => login.changePassword(event.target.value)}
            placeholder="비밀번호"
            autoComplete="current-password"
            disabled={entering}
            className="h-10 rounded-[3px]"
          />
        </div>

        <label htmlFor="login-auto" className="mt-0.5 flex cursor-pointer items-center gap-[9px]">
          <input
            id="login-auto"
            type="checkbox"
            checked={autoLogin}
            onChange={(event) => login.changeAutoLogin(event.target.checked)}
            className="h-4 w-4 cursor-pointer accent-brand-primary"
          />
          <span className="text-[13px] font-semibold text-text-primary">자동 로그인</span>
          
        </label>

        {notice && (
          <p role="alert" className="text-xs text-warning">
            {notice}
          </p>
        )}

        <Button type="submit" fill disabled={entering} className="mt-1.5 h-11 w-full rounded-[3px] font-bold tracking-[0.06em]">
          {entering ? "로그인 중..." : "로그인"}
        </Button>
      </form>

      <div className="mt-4 border-t border-text-primary/10 pt-3">
        <Indicator />
      </div>

      {/* {import.meta.env.DEV && (
        <div className="mt-3 border-t border-dashed border-text-primary/10 pt-3">
          <p className="mb-2 text-[10px] font-semibold tracking-[0.12em] text-text-secondary/70">DEV · 서버 없이 입장</p>
          <div className="grid grid-cols-2 gap-2">
            {COMPANY_ORDER.map((id) => (
              <Button
                key={id}
                type="button"
                aria-label={COMPANY_CATALOGS[id].name + " 서버 없이 입장"}
                disabled={entering}
                onClick={() => login.enterCompany(id)}
                className="h-10 px-2"
              >
                {id === "grapicar" ? (
                  <CompanyLogo companyId={id} />
                ) : (
                  <span className="text-xs font-semibold text-text-primary">{COMPANY_CATALOGS[id].name}</span>
                )}
              </Button>
            ))}
          </div>
        </div>
      )} */}
    </div>
  );
}
