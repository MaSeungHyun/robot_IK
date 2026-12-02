/** 에디터 뷰포트 방향 기즈모 모양의 장식 */
export default function Gizmo() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute right-[22px] top-4 flex flex-col items-center gap-0.5">
      <svg width="64" height="64" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="27" fill="var(--color-bg-primary)" fillOpacity={0.55} stroke="var(--color-text-primary)" strokeOpacity={0.1} />
        <line x1="32" y1="32" x2="52" y2="42" stroke="var(--color-axis-x)" strokeWidth="2.4" />
        <line x1="32" y1="32" x2="12" y2="42" stroke="var(--color-axis-z)" strokeWidth="2.4" />
        <line x1="32" y1="32" x2="32" y2="10" stroke="var(--color-axis-y)" strokeWidth="2.4" />
        <circle cx="52" cy="42" r="5.5" fill="var(--color-axis-x)" />
        <circle cx="12" cy="42" r="5.5" fill="var(--color-axis-z)" />
        <circle cx="32" cy="10" r="5.5" fill="var(--color-axis-y)" />
        <g textAnchor="middle" fontSize="8" fontWeight="700" fill="var(--color-bg-primary)">
          <text x="52" y="45.2">X</text>
          <text x="12" y="45.2">Z</text>
          <text x="32" y="13.2">Y</text>
        </g>
      </svg>
      <span className="text-[10px] font-semibold tracking-[0.12em] text-text-secondary">PERSP</span>
    </div>
  );
}
