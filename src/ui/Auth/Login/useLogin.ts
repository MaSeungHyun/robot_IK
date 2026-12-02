import { useEffect, useState, type FormEvent } from "react";
import { isServerApiAvailable, serverClient, ServerRequestError } from "@/domain/server/serverClient";
import { openWorkspaceWindow } from "@/lib/appWindow";
import { consumeSkipAutoLoginOnce, getAutoLogin, setAutoLogin } from "@/lib/autoLogin";
import { isElectronLoginWindow } from "@/lib/isElectron";
import { useCompanyStore } from "@/stores/useCompanyStore";
import type { CompanyId } from "@/types/company";
import type { ServerSession } from "@/types/server";

/** 로그인 폼 상태와 동작 */
export function useLogin() {
  const selectCompany = useCompanyStore((state) => state.selectCompany);
  const serverAvailable = isServerApiAvailable();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);
  const [session, setSession] = useState<ServerSession | null>(null);
  const [autoLogin, setAutoLoginState] = useState(getAutoLogin);

  const enterCompany = (companyId: CompanyId) => {
    if (isElectronLoginWindow()) {
      setEntering(true);
      setNotice(null);
      void openWorkspaceWindow(companyId).catch(() => {
        setEntering(false);
        setNotice("워크스페이스를 열지 못했습니다. 다시 시도해 주세요.");
      });
      return;
    }
    selectCompany(companyId);
  };

  const enterSession = (value: ServerSession) => {
    if (!value.appCompanyId) {
      setNotice(`이 계정의 회사(${value.account.companyId})는 아직 앱에서 지원하지 않습니다.`);
      return;
    }
    enterCompany(value.appCompanyId);
  };

  // 저장된 로그인이 있으면 자동 로그인(켜져 있을 때) 하거나 "계속" 버튼을 보여 준다
  useEffect(() => {
    if (!serverAvailable) return;
    const skipAuto = consumeSkipAutoLoginOnce();
    let cancelled = false;
    void serverClient
      .session()
      .then((value) => {
        if (cancelled || !value) return;
        setUsername((current) => current || value.account.username);
        // 자동으로 들어갈 때는 "계속" 카드를 보여 주지 않는다
        if (!skipAuto && getAutoLogin() && value.verified && value.appCompanyId) {
          enterCompany(value.appCompanyId);
          return;
        }
        setSession(value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // 시작할 때 한 번만 확인한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverAvailable]);

  const changeUsername = (value: string) => {
    setUsername(value);
    if (notice) setNotice(null);
  };

  const changePassword = (value: string) => {
    setPassword(value);
    if (notice) setNotice(null);
  };

  const changeAutoLogin = (value: boolean) => {
    setAutoLoginState(value);
    setAutoLogin(value);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (entering) return;

    if (!serverAvailable) {
      setNotice("이 환경에서는 서버에 로그인할 수 없습니다.");
      return;
    }
    if (!username.trim() || !password) {
      setNotice("아이디와 비밀번호를 입력해 주세요.");
      return;
    }

    setEntering(true);
    setNotice(null);
    try {
      const next = await serverClient.login(username.trim(), password);
      setPassword("");
      if (!next.appCompanyId) setEntering(false);
      enterSession(next);
    } catch (error) {
      setEntering(false);
      setNotice(
        error instanceof ServerRequestError || error instanceof Error
          ? error.message
          : "로그인하지 못했습니다. 다시 시도해 주세요.",
      );
    }
  };

  const signOut = () => {
    setSession(null);
    setNotice(null);
    void serverClient.logout().catch(() => {});
  };

  return {
    username,
    password,
    notice,
    entering,
    session,
    autoLogin,
    changeUsername,
    changePassword,
    changeAutoLogin,
    submit,
    signOut,
    enterSession,
    enterCompany,
  };
}

export type LoginState = ReturnType<typeof useLogin>;
