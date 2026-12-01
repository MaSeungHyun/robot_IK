import type { EquipmentSettings } from "@/types/layout";

/**
 * Blender Array 복제 시 라인 라벨 증가 (copyIndex 는 2부터: 원본이 1번).
 * 끝이 숫자면 +1 ("1" → "2", "A1" → "A2").
 * 한 글자 알파벳(또는 알파벳 + 비숫자 접미, "A" / "A라인")이면 다음 글자 ("A" → "B", "Z" → "A").
 */
export function incrementLineLabel(source: string | undefined, copyIndex: number): string {
  const raw = source?.trim() ?? "";
  if (!raw) return "";
  const steps = Math.max(1, Math.floor(copyIndex)) - 1;
  const numbered = raw.match(/^(.*?)(\d+)$/);
  if (numbered) {
    const width = numbered[2].length;
    return numbered[1] + String(Number(numbered[2]) + steps).padStart(width, "0");
  }
  const letter = raw.match(/^([A-Za-z])(.*)$/);
  if (letter) return shiftLetter(letter[1], steps) + letter[2];
  return raw;
}

function shiftLetter(ch: string, steps: number) {
  const base = (ch === ch.toUpperCase() ? "A" : "a").charCodeAt(0);
  return String.fromCharCode(base + (((ch.charCodeAt(0) - base + steps) % 26) + 26) % 26);
}

/** 간판에 그릴 글자. 라벨이 비었으면 A, 배열 그룹이면 슬롯 인덱스에 맞는 글자(A, B, C…). */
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
