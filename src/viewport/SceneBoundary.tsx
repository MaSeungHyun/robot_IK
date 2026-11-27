import { Component } from "react";
import type { ReactNode } from "react";
import IconButton from "@/components/IconButton";
import { reloadAppIgnoringCache } from "@/lib/appWindow";

/** 모델 로드가 깨졌을 때 보이는 안내와 강제 새로고침 버튼 */
function SceneLoadError() {
  return (
    <div
      role="alert"
      className="absolute bottom-6 right-6 flex items-center gap-3 rounded-xl bg-slate-900 p-4 text-sm text-rose-300"
    >
      <p>모델을 불러오지 못했습니다. 새로고침으로 초기화한 뒤 다시 시도해 주세요.</p>
      <IconButton
        icon="RefreshCw"
        label="강제 새로고침"
        tooltipSide="top"
        className="text-rose-200 hover:text-rose-100 focus-visible:text-rose-100 focus-visible:ring-rose-300/60"
        onClick={reloadAppIgnoringCache}
      />
    </div>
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
