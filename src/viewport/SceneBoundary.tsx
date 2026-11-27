import { Component } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import Button from "@/components/Button";
import Icon from "@/components/Icon";
import { cn } from "@/lib/style";
import { reloadAppIgnoringCache } from "@/lib/appWindow";

/** 모델 로드가 깨졌을 때 뷰포트 한가운데 보이는 안내와 다시 불러오기 버튼 */
function SceneLoadError() {
  // HUD(`pointer-events-none` + 자식 `pointer-events-auto`, z-40)가 뷰포트를 덮어
  // 예전 오른쪽 아래 아이콘 버튼이 클릭되지 않을 수 있다. body 포털로 그 위에 올린다.
  return createPortal(
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="scene-load-error-title"
      className={cn("pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/60")}
    >
      <div className="flex flex-col items-center gap-4 rounded-xl border border-white/10 bg-bg-primary px-8 py-6 text-center shadow-2xl">
        <p id="scene-load-error-title" className="text-sm text-text-primary">
          모델을 불러오지 못했습니다.
        </p>
        <Button type="button" fill onClick={reloadAppIgnoringCache}>
          <Icon icon="RefreshCw" className="size-4" aria-hidden />
          다시 불러오기
        </Button>
      </div>
    </div>,
    document.body,
  );
}

export default class SceneBoundary extends Component<
  { children: ReactNode; resetKey: number },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(previous: { resetKey: number }) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed)
      this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? <SceneLoadError /> : this.props.children;
  }
}
