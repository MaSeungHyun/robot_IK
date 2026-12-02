import { cn } from "@/lib/style";
import { useCompanyStore } from "@/stores/useCompanyStore";
import Background from "./Background";
import Dialog from "./Dialog";
import Gizmo from "./Gizmo";
import { useLogin } from "./useLogin";

/** StartupOverlay(z-500)보다 낮고 HUD(z-40)보다 높아, 로딩이 끝난 뒤에 게이트가 보인다 */
const LOGIN_GATE_Z_CLASS = "z-[450]";

type LoginProps = {
  /** page: 로그인 전용 창. overlay: 웹에서 시뮬레이터 위 게이트 */
  layout?: "overlay" | "page";
};

/** 장면 뷰형 로그인 화면: 원근 격자 배경 + 방향 기즈모 + 가운데 로그인 패널 */
export default function Login({ layout = "overlay" }: LoginProps) {
  const companyId = useCompanyStore((state) => state.companyId);
  const login = useLogin();
  const overlay = layout === "overlay";

  if (companyId && overlay) return null;

  return (
    <div
      role={overlay ? "dialog" : "main"}
      aria-modal={overlay ? true : undefined}
      aria-labelledby="company-login-title"
      className={cn(
        "absolute inset-0 flex items-center justify-center overflow-hidden text-text-primary",
        overlay && LOGIN_GATE_Z_CLASS,
      )}
    >
      <Background />
      <Gizmo />
      <div className="relative">
        <Dialog login={login} />
      </div>
    </div>
  );
}
