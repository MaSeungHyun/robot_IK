const AUTO_LOGIN_KEY = "factory-simulator.auto-login";
const SKIP_ONCE_KEY = "factory-simulator.auto-login-skip";

/** 자동 로그인 설정. 기본값은 켜짐 */
export function getAutoLogin() {
  try {
    return localStorage.getItem(AUTO_LOGIN_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setAutoLogin(value: boolean) {
  try {
    localStorage.setItem(AUTO_LOGIN_KEY, value ? "1" : "0");
  } catch {
    // 저장하지 못해도 이번 실행에서는 선택이 유지된다
  }
}

/** 회사 전환으로 로그인 창에 돌아올 때, 바로 다시 들어가지 않게 한 번 건너뛰도록 표시한다 */
export function markSkipAutoLoginOnce() {
  try {
    localStorage.setItem(SKIP_ONCE_KEY, "1");
  } catch {
    // 표시하지 못하면 자동 로그인이 다시 동작할 뿐이다
  }
}

/** 건너뛰기 표시를 읽고 지운다 */
export function consumeSkipAutoLoginOnce() {
  try {
    const skip = localStorage.getItem(SKIP_ONCE_KEY) === "1";
    if (skip) localStorage.removeItem(SKIP_ONCE_KEY);
    return skip;
  } catch {
    return false;
  }
}
