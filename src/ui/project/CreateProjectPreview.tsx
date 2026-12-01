import logo from "@/assets/images/logo_grapicar@2x.png";

/** 새 프로젝트 대화상자 왼쪽 미리보기 카드. 제목은 입력 중인 이름을 그대로 반영한다. */
export default function CreateProjectPreview({ name }: { name: string }) {
  const title = name.trim() || "New Project";
  return (
    <div className="bridge-project-card-surface hidden overflow-hidden rounded-md border border-white/10 sm:block">
      <div className="aspect-square p-4">
        <img src={logo} alt="" draggable={false} className="block h-full w-full object-contain" />
      </div>
      <div className="border-t border-white/10 px-3 py-3">
        <p className="truncate text-sm font-semibold text-text-primary">{title}</p>
        <p className="mt-1 text-xs text-text-secondary">Digital Twin Project</p>
      </div>
    </div>
  );
}
