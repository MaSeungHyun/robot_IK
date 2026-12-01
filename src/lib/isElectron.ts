export function isElectron() {
  return (
    window.location.protocol === "simulator:" ||
    (import.meta.env.DEV && new URLSearchParams(window.location.search).get("electron") === "1")
  );
}

function windowParam() {
  return new URLSearchParams(window.location.search).get("window");
}

/** 일렉트론 스플래시 창(?splash=1 또는 ?window=splash)인지 */
export function isElectronSplashWindow() {
  const params = new URLSearchParams(window.location.search);
  return isElectron() && (params.has("splash") || params.get("window") === "splash");
}

/** 일렉트론 로그인 전용 창(?window=login)인지 */
export function isElectronLoginWindow() {
  return isElectron() && windowParam() === "login";
}

/** 일렉트론 프로젝트 매니저 전용 창(?window=manager)인지 */
export function isElectronManagerWindow() {
  return isElectron() && windowParam() === "manager";
}

/** 일렉트론 편집기 창(?window=editor). 레거시로 창 쿼리가 없는 본 창도 편집기로 본다. */
export function isElectronEditorWindow() {
  if (!isElectron() || isElectronSplashWindow() || isElectronLoginWindow() || isElectronManagerWindow()) return false;
  return windowParam() === "editor" || !windowParam();
}
