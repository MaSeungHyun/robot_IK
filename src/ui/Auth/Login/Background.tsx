/** 장면 뷰처럼 지평선에서 뻗어 오는 원근 바닥 격자와 X·Z 축선 */
export default function Background() {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-bg-primary">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(180deg, var(--color-bg-primary) 0%, var(--color-bg-secondary) 38%, color-mix(in srgb, var(--color-brand-primary) 22%, var(--color-bg-secondary)) 50%, color-mix(in srgb, black 40%, var(--color-bg-secondary)) 51%, color-mix(in srgb, black 40%, var(--color-bg-secondary)) 100%)",
        }}
      />
      <div
        className="absolute inset-x-0 top-[150px] h-[110px]"
        style={{
          backgroundImage: "radial-gradient(ellipse at 50% 100%, color-mix(in srgb, var(--color-brand-primary) 30%, transparent), transparent 70%)",
        }}
      />
      <div className="absolute inset-x-0 bottom-0 top-[256px] overflow-hidden [perspective:520px]">
        <div
          className="absolute left-[-60%] top-0 h-[240%] w-[220%] origin-[50%_0]"
          style={{
            transform: "rotateX(68deg)",
            backgroundImage:
              "linear-gradient(to right, color-mix(in srgb, var(--color-brand-primary) 34%, transparent) 1.5px, transparent 1.5px), linear-gradient(to bottom, color-mix(in srgb, var(--color-brand-primary) 34%, transparent) 1.5px, transparent 1.5px), linear-gradient(to right, color-mix(in srgb, var(--color-text-primary) 10%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, var(--color-text-primary) 10%, transparent) 1px, transparent 1px)",
            backgroundSize: "200px 200px, 200px 200px, 40px 40px, 40px 40px",
            backgroundPosition: "50% 0",
          }}
        >
          <div className="absolute inset-y-0 left-1/2 -ml-[1.5px] w-[3px] bg-axis-z shadow-[0_0_10px_var(--color-axis-z)]" />
          <div className="absolute inset-x-0 top-[9%] h-[3px] bg-axis-x shadow-[0_0_10px_var(--color-axis-x)]" />
        </div>
      </div>
      <div
        className="absolute inset-x-0 top-[256px] h-[150px]"
        style={{ backgroundImage: "linear-gradient(180deg, var(--color-bg-secondary) 0%, transparent 100%)" }}
      />
    </div>
  );
}
