# 회사별 계정 및 장비 목록 분리 설계

> 작성일: 2026-11-30  
> 목적: 로그인한 계정의 소속 회사에 따라 사용 가능한 장비·템플릿을 분리해 노출하고, 추후 실제 서버 API 연동 시 그대로 교체할 수 있는 프론트엔드 구조를 잡는다.

---

## 1. 가능 여부 및 복잡도 요약

- **가능 여부:** 충분히 가능하다.
- **복잡도:** **낮음~중간 (프론트엔드 카탈로그 필터링 + 진입 화면 추가 수준)**.
- 기존 3D 모델, 시뮬레이션 엔진, 장비 배치/링크 로직, 씬 JSON 포맷은 건드리지 않는다.
- 현재 장비 목록이 `ASSET_PRESETS`(`src/constants/assetPresets.ts`) 한 곳에 모여 있고, 템플릿도 `SCENE_TEMPLATES`(`src/constants/sceneTemplates.ts`) 한 곳에서 관리되고 있어, **회사별 카탈로그 레이어**만 위에 얹으면 깔끔하게 분리된다.

---

## 2. 전체 아키텍처 (서버 연동 대비)

향후 실제 서버가 붙으면 로그인 후 `GET /api/companies/me/catalog` 같은 엔드포인트로 회사별 허용 장비·템플릿 목록을 내려받게 된다.  
초기 단계에서는 **같은 타입의 로컬 카탈로그 데이터**를 사용하되, UI는 항상 스토어(`useCompanyStore`)가 들고 있는 카탈로그만 바라보게 만든다.

```
[앱 시작]
   └─ CompanyLoginGate (임시 로그인: Grapicar / Hyundai WIA 버튼)
         └─ companyId 선택 → fetchCompanyCatalog(companyId) (현재: 로컬 상수, 추후: 서버 API)
               └─ useCompanyStore { companyId, catalog }
                     ├─ AssetRail        → catalog.assets 기준으로 카테고리/프리셋 필터링
                     ├─ TemplateFlyout   → catalog.templateIds 기준으로 템플릿 필터링
                     └─ Header           → 현재 회사명 배지 + 회사 전환(로그아웃) 버튼
```

### 핵심 타입 (`src/types/company.ts`)

```ts
export type CompanyId = "grapicar" | "hyundai-wia";

export type AssetPresetRef = {
  kind: EquipmentKind;
  /** 생략 시 해당 kind의 모든 프리셋 허용 */
  presetIds?: string[];
};

export type CompanyCatalog = {
  id: CompanyId;
  name: string;
  description: string;
  /** AssetRail에 노출할 장비 종류 및 프리셋 목록 */
  allowedAssets: AssetPresetRef[];
  /** TemplateFlyout에 노출할 템플릿 id 목록 */
  allowedTemplateIds: string[];
  /** 진입 시 자동 로드할 기본 템플릿. 현재 확정 기준에서는 생략하고 빈 씬으로 시작한다. */
  defaultTemplateId?: string;
};
```

- 서버가 나중에 `allowedAssets`(장비 코드 리스트)만 내려줘도 `ASSET_PRESETS`와 매칭해 그대로 렌더링할 수 있다.
- 허용된 프리셋이 0개인 `kind`(예: Grapicar에서 `crane`)는 `AssetRail` 아이콘 자체를 숨긴다.

---

## 3. 회사별 장비·템플릿 분류안

### 3-1. Grapicar (`grapicar`)

기존 공장 시뮬레이터 기본 장비 세트.

| 카테고리 (`kind`) | 포함 프리셋 (`preset.id`) | 비고 |
| --- | --- | --- |
| `robot` | `all`, `normal`, `defect`, `depalletize` | `demo` 로봇암 제외 |
| `conveyor` | `default`, `inbound`, `outbound`, `condition` | 크레인 전용 `craneIn`/`craneOut` 제외 |
| `scanner` | `default`, `strict` | 전체 |
| `pallet` | `normal`, `defect` | 전체 |
| `amr` | 전체 (`default`, `shuttle`, `agv`, `forklift` 계열) | 전체 |
| `dock` | `palletSource` | 전체 |
| `rack` | `any`, `normal`, `defect`, `mobile` | `asrs` 랙 제외 |
| `crane` | _(숨김)_ | Hyundai WIA 전용 |
| `door` | `closed`, `open` | 전체 |
| `floor` | `default` | 전체 |

- **템플릿:** `01` ~ `10` (기존 Grapicar 공장/AGV/AMR 템플릿)

### 3-2. Hyundai WIA (`hyundai-wia`)

이번에 제작한 장비 4종만 노출한다. **바닥/벽, 도어, AMR, 팔레트 등 공통 장비는 포함하지 않는다.**

| 카테고리 (`kind`) | 포함 프리셋 (`preset.id`) | 비고 |
| --- | --- | --- |
| `robot` | `demo` | 이번 제작 데모 로봇암 (`src/demo/models/RobotArm.glb`) |
| `rack` | `asrs` | 이번 제작 AS/RS 랙 |
| `crane` | `default` | 이번 제작 스태커 크레인 |
| `conveyor` | `craneIn`, `craneOut` | 크레인 전용 입출고 컨베이어 |

- **템플릿:** `demo-asrs-crane`, `demo-car-door-asrs` (`SCENE_TEMPLATES`의 실제 `id`, 파일명 11·12)

> **참고:** 기존 저장된 씬 JSON을 불러올 때 현재 회사 카탈로그에 없는 장비가 들어 있더라도 **렌더링·시뮬레이션은 깨지지 않고 그대로 동작**한다. 카탈로그 필터는 "새로 배치할 수 있는 목록(`AssetRail`)과 템플릿 목록"에만 적용하는 것이 안전하다.

---

## 4. 화면 및 전환 UX 흐름

1. **앱 진입 (임시 로그인 게이트)**
   - 앱을 열면 `CompanyLoginGate`가 전체 화면 오버레이로 뜬다.
   - 카드/버튼 2개: **`Grapicar`**, **`Hyundai WIA`** (각 회사 설명 + 대표 장비 요약 한 줄).
   - 클릭 즉시 해당 회사로 로그인 처리되고 기존 시뮬레이터 화면으로 진입한다.
   - 3D 모델 프리로드(`StartupOverlay`)는 선택 전 백그라운드에서 돌거나, 선택 직후 이어서 끝나므로 체감 대기 시간이 늘어나지 않는다.

2. **작업 중 회사 전환**
   - 상단 `Header` 우측(또는 좌측 로고 옆)에 현재 회사 배지(`Grapicar` / `Hyundai WIA`)와 **전환** 버튼을 둔다.
   - 회사 전환 시:
     - 편집/배치/링크 모드 해제
     - 해당 회사 카탈로그로 `AssetRail`·`TemplateFlyout` 즉시 갱신
     - 씬을 비우고 편집/배치/링크 모드를 해제한다 (아래 6번)

---

## 5. 예상 변경 파일

### 신규 파일
- `src/types/company.ts` — `CompanyId`, `CompanyCatalog` 타입
- `src/constants/companyCatalogs.ts` — Grapicar / Hyundai WIA 장비·템플릿 매핑 및 조회 헬퍼
- `src/stores/useCompanyStore.ts` — 선택된 회사 상태, 로그인/전환 액션
- `src/ui/Auth/CompanyLoginGate.tsx` — 시작 시 회사 선택(임시 로그인) 화면

### 수정 파일
- `src/App.tsx` — `CompanyLoginGate` 마운트
- `src/ui/Hud/asset/AssetRail.tsx` — `useCompanyStore` 기반 `ASSET_PRESETS` / `SCENE_TEMPLATES` 필터링
- `src/ui/Hud/Header.tsx` (또는 현재 상단 바 컴포넌트) — 현재 회사 표시 및 전환 버튼 추가

---

## 6. 확정 기준

1. **Hyundai WIA의 장비 범위 — 공통 장비 제외**
   - `robot(demo)`, `rack(asrs)`, `crane(default)`, `conveyor(craneIn/craneOut)` 4종만 노출한다.
   - 바닥/벽(`floor`), 도어(`door`), AMR, 팔레트 등 공통 장비는 넣지 않는다.
2. **회사 진입/전환 시 초기 씬 — 빈 화면**
   - 앱 시작, 회사 선택, 회사 전환 모두 템플릿을 자동 로드하지 않고 빈 씬으로 시작한다.
   - 회사 전환 시 편집/배치/링크 모드도 해제한다.
   - `CompanyCatalog.defaultTemplateId`는 사용하지 않는다.
3. **새로고침 시 유지 — `sessionStorage`**
   - 선택한 `companyId`는 `sessionStorage`에 저장해 탭을 닫기 전까지 유지한다.
   - 새 탭을 열거나 `clearCompany()`(회사 전환)를 호출하면 `CompanyLoginGate`가 다시 표시된다.
   - 새로고침 후에도 같은 회사를 유지하지만, 씬은 빈 화면으로 시작한다.
