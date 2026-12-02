import { useEffect, useState } from "react";
import { serverClient } from "@/domain/server/serverClient";
import { cn } from "@/lib/style";

/** 서버 응답 확인 간격 (ms) */
const PING_INTERVAL_MS = 10000;

/** 서버 연결 상태. 주소는 보여 주지 않는다 */
export default function Indicator() {
  const [connected, setConnected] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = () => {
      void serverClient.ping().then((ok) => {
        if (!cancelled) setConnected(ok);
      });
    };
    check();
    const timer = window.setInterval(check, PING_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  if (connected === null) return null;

  return (
    <div role="status" className="flex items-center gap-2 text-[11px] text-text-secondary">
      <span
        className={cn(
          "h-[7px] w-[7px] rounded-full",
          connected
            ? "bg-safe shadow-[0_0_8px_var(--color-safe)]"
            : "bg-axis-x shadow-[0_0_8px_var(--color-axis-x)]",
        )}
      />
      {connected ? "서버 연결됨" : "서버에 연결할 수 없음"}
    </div>
  );
}
