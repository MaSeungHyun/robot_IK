import type { EquipmentSettings } from "@/types/layout";

/**
 * 라인 라벨을 슬롯 인덱스 기준으로 증가한다. copyIndex 1 = 원본, 2 = 다음 값.
 * 끝이 숫자면 +1 ("1" → "2", "9" → "10", "L1" → "L2").
 * 앞이 알파벳이면 엑셀 열 방식 ("A" → "B", "Z" → "AA", "A라인" → "B라인"). 대소문자 유지.
 * copyIndex 가 1보다 작으면 반대로 내려 원점 라벨을 구한다.
 */
export function incrementLineLabel(source: string | undefined, copyIndex: number): string {
  const raw = source?.trim() ?? "";
  if (!raw) return "";
  const steps = Math.trunc(copyIndex) - 1;
  if (!steps) return raw;
  const numbered = raw.match(/^(.*?)(-?\d+)$/);
  if (numbered) {
    const width = numbered[2].replace("-", "").length;
    const next = Number(numbered[2]) + steps;
    const sign = next < 0 ? "-" : "";
    return numbered[1] + sign + String(Math.abs(next)).padStart(width, "0");
  }
  const letters = raw.match(/^([A-Za-z]+)(.*)$/);
  if (letters) return shiftLetters(letters[1], steps) + letters[2];
  return raw;
}

function lettersToNum(token: string) {
  let n = 0;
  for (const ch of token) n = n * 26 + (ch.toUpperCase().charCodeAt(0) - 64);
  return n;
}

function numToLetters(value: number, upper: boolean) {
  let n = Math.max(1, Math.trunc(value));
  const base = upper ? 65 : 97;
  let out = "";
  while (n > 0) {
    n -= 1;
    out = String.fromCharCode(base + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

function shiftLetters(token: string, steps: number) {
  const upper = token[0] === token[0].toUpperCase();
  return numToLetters(lettersToNum(token) + steps, upper);
}

/** 비그룹이거나 증가가 꺼진 경우의 표시 글자. 그룹 순서는 displayArrayLineLabel 을 쓴다. */
export function displayLineLabel(settings: Pick<EquipmentSettings, "lineLabel" | "arrayGroup"> | undefined): string {
  const raw = settings?.lineLabel?.trim() ?? "";
  if (raw) return raw;
  return incrementLineLabel("A", (settings?.arrayGroup?.index ?? 0) + 1);
}

/** 라인 표시 간판 노출. 구 저장본은 showLineSign 이 없고 lineLabel 만 있으면 켠 것으로 본다. */
export function isLineSignEnabled(settings: Pick<EquipmentSettings, "showLineSign" | "lineLabel"> | undefined): boolean {
  if (settings?.showLineSign === true) return true;
  if (settings?.showLineSign === false) return false;
  return !!(settings?.lineLabel && settings.lineLabel.trim());
}
