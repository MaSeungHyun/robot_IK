const TIME_ZONE = "Asia/Seoul";

const PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

type DateParts = { year: number; month: number; day: number; hour: string; minute: string };

function partsOf(value?: string | null): DateParts | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const map: Record<string, string> = {};
  for (const part of PARTS.formatToParts(date)) map[part.type] = part.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: map.hour,
    minute: map.minute,
  };
}

const dayNumber = ({ year, month, day }: DateParts) => Date.UTC(year, month - 1, day) / 86_400_000;

const pad = (value: number) => String(value).padStart(2, "0");

/** 2026-12-02 14:20 */
export function formatDateTime(value?: string | null) {
  const p = partsOf(value);
  if (!p) return "—";
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${p.hour}:${p.minute}`;
}

/** 오늘 14:20 / 어제 18:05 / 11월 28일. 날짜 비교는 한국 시간 기준. */
export function formatRelativeDay(value?: string | null, now: Date = new Date()) {
  const p = partsOf(value);
  const today = partsOf(now.toISOString());
  if (!p || !today) return "—";
  const diff = dayNumber(today) - dayNumber(p);
  if (diff === 0) return `오늘 ${p.hour}:${p.minute}`;
  if (diff === 1) return `어제 ${p.hour}:${p.minute}`;
  return `${p.month}월 ${p.day}일`;
}
