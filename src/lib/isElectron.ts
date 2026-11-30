export function isElectron() {
  return (
    window.location.protocol === "simulator:" ||
    (import.meta.env.DEV && new URLSearchParams(window.location.search).get("electron") === "1")
  );
}

/** 일렉트론 스플래시 창(?splash=1)인지 */
export function isElectronSplashWindow() {
  return isElectron() && new URLSearchParams(window.location.search).has("splash");
}

/** 일렉트론 로그인 전용 창(?window=login)인지 */
export function isElectronLoginWindow() {
  return isElectron() && new URLSearchParams(window.location.search).get("window") === "login";
}
