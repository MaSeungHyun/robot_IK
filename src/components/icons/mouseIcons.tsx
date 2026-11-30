import type { LucideProps } from "lucide-react";

/** Compact mouse silhouette; `filled` is the button highlight ("left" | "right"). */
function MouseIcon({
  filled,
  className,
  size,
  strokeWidth = 1.75,
  ...props
}: LucideProps & { filled: "left" | "right" }) {
  const left = filled === "left";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      {...props}
    >
      {left ? (
        <path d="M12 3.6c-3.35 0-5.9 3.05-5.9 6.6V11H12V3.6Z" fill="currentColor" stroke="none" />
      ) : (
        <path d="M12 3.6c3.35 0 5.9 3.05 5.9 6.6V11H12V3.6Z" fill="currentColor" stroke="none" />
      )}
      <path d="M12 3.6c-3.35 0-5.9 3.05-5.9 6.6v5.3c0 2.85 2.42 5.15 5.9 5.15s5.9-2.3 5.9-5.15V10.2c0-3.55-2.55-6.6-5.9-6.6Z" />
      <path d="M12 3.6V11" />
      <path d="M6.1 11h11.8" />
    </svg>
  );
}

export function MouseLeft(props: LucideProps) {
  return <MouseIcon filled="left" {...props} />;
}

export function MouseRight(props: LucideProps) {
  return <MouseIcon filled="right" {...props} />;
}
