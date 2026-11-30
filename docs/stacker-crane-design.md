# Rack / Stacker Crane / Conveyor 구조 설계 (AS/RS)

> 상태: 설계 확정(사용자 결정 반영, 2026-11-27) · **P0·P1 구현 완료**(10.1), P2 이후 미구현 · 대상 리포: Factory Simulator (`robot_IK`, branch `main`)
> 전제: AMR(팔레트 AMR)은 그대로. 랙이 AS/RS 랙으로 바뀌고, Stacker Crane 이 생기고, 크레인에 입·출고 컨베이어가 붙어서
> **AMR 은 크레인 컨베이어에 팔레트를 넣고(또는 꺼내 가고) 오기만 하면 된다.**
> 모델(GLB)은 아직 없다. **지금은 절차적(placeholder) 모델로 만들고, 실제 GLB 는 이름 붙은 empty 노드에서 상호작용 지점을 읽어 그대로 교체**되게 한다 (9장).
> 코드 경로·타입 이름은 실제 리포 기준이다. 직접 확인하지 못하고 추정한 부분은 **(확인 필요)** 로 표시했다.

---

## 0. 한눈에 보는 결정 사항

| # | 결정 | 이유 |
|---|------|------|
| D1 | Stacker Crane 은 **새 `EquipmentKind` = `"crane"`**. 랙은 새 kind 가 아니라 기존 `rack` 의 `rackType: "asrs"` 로 추가 | 랙은 이미 `fixed`/`mobile` 하위 타입 구조(`EquipmentModel.RackModel`). 크레인은 자체 상태기계·애니메이션이 있어 kind 분리가 자연스럽다 |
| D2 | 크레인 컨베이어는 **기존 `conveyor` kind + 새 `conveyorRole` (`craneIn` / `craneOut`)**. 크레인 GLB 에는 컨베이어를 넣지 않고 **P&D 접점(empty)** 만 둔다 | `rail_in_out.glb`·`PALLET_CONVEYOR` 롤러 이송·AMR 롤오프(`handoff`/`feed`) 코드를 그대로 재사용 |
| D3 | AMR↔컨베이어는 **기존 링크 재사용**: AMR→입고 컨베이어 = `handoff`, 출고 컨베이어→AMR = `feed`(pallet inbound 방식). 신규 링크는 `craneInfeed`·`craneOutfeed`·`aisle` 3개 | AMR 쪽 코드 변경 최소화 |
| D4 | 슬롯은 더 이상 전역 상수 `RACK_CONFIG.slots` 가 아니라 **랙 인스턴스별 `RackLayout`** (`slotsOf(rack)`). 고정 랙은 기존 동작 100% 유지 | 현재 `FactorySimulator.rackPallets` 가 전역 슬롯 배열 인덱스에 묶여 있어 AS/RS(수십 bay × 수 단)를 못 담는다 |
| D5 | 크레인 모션은 **구간(segment) 계획 → 경과시간 샘플링** (사다리꼴 속도, 3축). 스텝 크기와 무관하게 결정적 | 프로젝트가 `test:determinism` 로 속도/스텝 무관 결정성을 보장 |
| D6 | **GLB 노드 규약 = 기존 `*_point` empty 패턴 확장** (translation-only, 1 unit = 1 m, `.001` 접미사 무시). 플레이스홀더도 **같은 이름의 노드를 가진 Group** 으로 만들고, **같은 추출기(extractor)** 를 통과시킨다 | 교체 시 코드 변경 0. 누락 노드는 플레이스홀더 계산 기본값으로 대체 + 경고 |
| D7 | WMS 는 크레인과 분리된 **`Warehouse`(슬롯 상태·재고·예약) + `CraneScheduler`(명령 큐)**. 시뮬레이터는 얇은 훅만 가진다 | `FactorySimulator.ts` 가 이미 ~4000줄. 다른 작업자와 충돌 최소화 |
| D8 | **P&D 는 통로 양 끝으로 분리**: 입고 컨베이어 = 한쪽 끝, 출고 컨베이어 = 반대쪽 끝 (2026-11-27 확정) | 사용자 결정. rig 기본값도 동일 |
| D9 | **크레인은 랙에 넣고 빼는 용도로만**. 지게차·AGV·Rack_m 과 섞지 않는다: asrs 랙은 해당 링크 거부 + 지게차 랙 목록에서 제외 (2026-11-27 확정) | 기존 흐름 회귀 방지, 흐름 단순화 |
| D10 | **출고 후 공급**: 출고 컨베이어 → 롤러 AMR(`feed`) → 작업 로봇 옆 공급 지점(신규 `supply` 링크 + 로봇 선택 노드 `Robot_Supply_point`) (2026-11-27 신규) | 크레인은 로봇과 직접 상호작용하지 않는다 |

---

## 1. 현재 구조 조사 (설계에 영향을 주는 것만)

### 1.1 오브젝트 타입 / 설정

| 항목 | 위치 | 내용 |
|------|------|------|
| 종류 | `src/types/layout.ts` | `EquipmentKind = robot｜pallet｜conveyor｜amr｜dock｜scanner｜floor｜rack｜door｜rail｜transfer`. `FactoryLayout` 은 일부 kind 를 `Exclude` 로 제외 (신규 kind 추가 시 같이 확인) |
| 포즈 | 〃 | `EquipmentPose = {x, z, yaw}` (y-up, yaw 는 +y 회전), `SceneEquipment.elevation` 은 장착 높이 |
| 설정 | 〃 `EquipmentSettings` | 공용 필드 + 종류별 옵션(`rackType`, `rackStorage`, `rackStore`, `rackContents`, `amrRole`, `conveyorRole`, …). 새 설정은 optional 필드로 추가 |
| 기본값 | `src/constants/equipmentDefaults.ts` | `placementDefaults(kind, preset)` — 새로 놓을 때만 적용, 저장 씬엔 영향 없음 |
| 에셋 레일 | `src/constants/assetPresets.ts` | `ASSET_PRESETS` 카테고리 + 프리셋 카드 (`kind` 오버라이드로 다른 kind 배치 가능: 예 컨디션 레일 → `rail`) |
| 모델 분기 | `src/viewport/editor/EquipmentModel.tsx` | `switch(object.kind)`; 랙은 `RackModel` 이 `rackType === "mobile"` 로 `RackMobile`/`Rack` 선택 |
| HUD | `src/ui/Hud/equipment/details/**` | `EquipmentChoiceSetting`(`PLAY_LOCKED`: 재생 중 잠금 필드), `settingInfo.ts`(툴팁 문구) |

### 1.2 Rack

- `src/constants/rack.ts` `RACK_CONFIG`: Rack.glb 한 개의 **전역 상수**. 원점=바닥 중심, 선반은 로컬 **Z 방향**, 적재면은 로컬 **+X**. 슬롯은 `RACK_MODEL.slots` (`modelPoints.generated.ts`, `Rack_L_point`/`Rack_2R_point` 같은 empty 에서 생성) = **열 3개(L/C/R) × 단**. 슬롯 점 = 팔레트 **밑면 중심**.
- 함수: `rackSlotPoint(rack, slot)`, `rackSlotSides`(랙은 앞/뒤 구분 없이 양쪽 긴 면 모두 접근), `rackFacePoint`, `rackHeading`, `rackStandoff`.
- 시뮬 상태: `FactorySimulator.rackPallets: Map<rackId, ({id, grade, boxes, storedAt} | undefined)[]>` (L1480). 초기화 L541, 점유 `freeSlot(rack)` L1586, 저장/반출 L3849–3866, 스냅샷 L3989. 전부 `RACK_CONFIG.slots` 인덱스 기반.
- 접근 주체는 지게차(`ForkliftController`, `PalletCycle` 의 rack forklift)뿐. `rackReservations.ts` 는 지게차 정지 자세 예약.
- 이동식 `Rack_m`(2단, AGV 가 운반)은 `RackMobile.tsx`/`cycle.ts` 에 별도 상수(`Rack_m1/2/3_point`).

### 1.3 AMR / 팔레트 흐름

- `amrRole`: `pallet｜forklift｜rack｜shuttle｜agv｜ship`. **`ship` = 롤러 탑 AMR** (`createRollerTopModel`): 컨베이어 앞 대기 자세(`outboundPose`)에 서서 팔레트를 벨트로 **롤오프** (`PALLET_CONVEYOR.transferOffset/transferSeconds`, `PalletCycleHost.rollOut`).
- 컨베이어→AMR 팔레트 인수(`inboundUnit: "pallet"`)는 `CYCLE_CONFIG.feedReach / feedReceiveGap` (벨트 끝에서 AMR 이 롤러로 받음).
- 오케스트레이터: `src/domain/cycle/PalletCycle.ts`(상태기계 `cycleStates.ts`, 호스트 인터페이스 `PalletCycleHost` — React/store 의존 없음), `PalletDispatchController`, `AMRTrafficController`, `TransportQueue`.
- 출고: `outboundJobs.ts` `OutboundJob` (`created→assigned→forkliftPicking→forkliftDelivering→handedOff→amrDelivering→completed`) + `HandoffPoint(rackPd｜stage｜beltWait)`. **지금의 "랙→지게차→P&D→AMR→출하 컨베이어" 가 크레인으로 대체되는 구간.**

### 1.4 컨베이어

- `conveyorRole = "box｜inbound｜fed｜outbound｜ship"`. 직선 벨트는 `rail_in_out.glb` 네이티브 길이(`conveyorLength`), 스플라인은 `conveyorPaths.ts`, 스냅은 `conveyorSnap.ts`, 벨트 면은 GLB 의 `conveyorbelt` **머티리얼 이름**으로 추출(`scripts/gen-model-points.mjs`).
- 출고 벨트 대기열: `PALLET_CONVEYOR.maxPallets/palletGap/palletSpeed`.
- **참고 선례**: `src/domain/rail/RailTransfer.ts`(`RailNetwork`) = 상태기계 + `advance(dt)` + `getAnimatedParts()` + `canAccept()/deposit()` + 훅(`RailHooks`). 모델은 `Transfer_Forklift.glb` 의 이름 있는 노드(`Transfer_Forklift_fork`, `…_fork_end_point`)를 움직인다. GLB 가 없으면 박스로 대체(`models/Conveyor/TransferLift.tsx`). **크레인은 이 구조를 그대로 따른다.**

### 1.5 링크 시스템

- `src/types/links.ts` `LINK_RULES`: `feed(conveyor→robot｜amr｜scanner｜rail) · load · pickup · deliver · emptyReturn · store(amr→rack) · collect · distribute · handoff(amr→conveyor)`. `linkTypeFor`, `resolveLink`, `LinkIndex`, `LINKABLE_KINDS`(규칙에서 자동 계산).
- 역할 검증: `src/domain/layout/linkConstraints.ts` `isSceneLinkAllowed`, `pruneInvalidLinks`(역할 변경/템플릿 로드 시 정리).
- UI: `src/viewport/editor/links/*` (`linkPoints.ts`, `LinkOverlay`, `LinkMarkers`) — `LINKABLE_KINDS` 기반이라 **규칙만 추가하면 마커가 자동 생성**. 문서 `docs/linking-design.md`, `docs/equipment-linking.md`.

### 1.6 시뮬레이션 / 상태 / 녹화

- `src/domain/simulation/FactorySimulator.ts`: 모든 장치를 구성·전진. `getAnimatedParts()`(L3618)가 지게차·사이클 차량·`railNet`·도어·벨트의 움직이는 부품을 모아 반환.
- `src/domain/recording/animatedParts.ts` `AnimatedPart`: **GLB 노드 이름 + 채널(`posX/posY/posZ/rot*/quat/fraction/speed`) + 값(해당 노드 로컬 좌표, m/rad)** — 크레인 3축이 그대로 들어간다. 이름은 "저작된 그대로"(GLTFLoader 가 `.` 제거) → **노드 이름에 `.` 금지** 규칙의 근거.
- 스토어: `useSceneStore`(objects/settings/links), `useSimulationStore`, `useDerivedMetricsStore`, `useLogStore`(`log("warn"|"error", msg, detail)`), `useModelStore`(시작 시 GLB 로드 결과).
- 결정성: 랜덤은 시드 + 시뮬 스텝에서만 (`PalletCycle.storeRandom`). 스크립트: `test:determinism`, `test:templates`, `test:scene-state`, `test:fleet` 등.

### 1.7 템플릿

- `src/constants/sceneTemplates.ts` → `src/constants/templates/*.json` (`scripts/generate-templates.mjs` 가 생성, `parseTemplates` 가 검증). **04·05 는 건드리지 않는다.** (참고: `09-factory-glb-rackm-agv.json` 은 파일만 있고 `SCENE_TEMPLATES` 에 등록되지 않음.) 새 AS/RS 템플릿은 **`11-factory-asrs.json`** 으로 추가.

### 1.8 GLB 상호작용 지점의 기존 처리 방식 (9장의 근거)

| 모델 | 방식 | 폴백 |
|------|------|------|
| Rack.glb | 루트 자식의 `*_point` empty → `scripts/gen-model-points.mjs` 가 JSON 파싱 후 `modelPoints.generated.ts` 생성. 접두사 무시, `1L_point`/`Rack_L_point`/`Rack_2R_point`, Blender `.001` 접미사 무시, 레벨 번호 없으면 높이순 | 없으면 스크립트가 **throw** (필수 자산) |
| Forklift.glb | `Forklift.Fork` 노드 + 자식 `Forklift_point` (오타 `Forklit_point` 도 허용). 런타임 `ForkliftModel.tsx` 가 `key()`(영숫자만 비교, `.` 제거 보정)로 노드를 찾아 `position.y` 구동 | 노드 없음 → `console.warn`, 포크 안 움직임. 스크립트는 원본 비율로 point 추정 |
| ScanTunnel.glb | `SCANNER_CONFIG.scanPointName` empty | 없으면 **모델 원점으로 폴백 + `console.warn`** (`scannerModel.ts`) |
| robot_base / robot_arm_place | `robot_base_point`, `robot_arm_place_point`, `pallet_point` empty. `registerRobotPedestal` 이 월드 위치 등록, `RobotPedestal.tsx` 가 GLB 높이와 상수 `pointHeight` 비교 | 불일치 `console.warn`, empty 없으면 bbox 윗면 |
| factory.glb 소품 | `GlbProps.tsx` 가 이름으로 노드 추출·병합, `propFootprints/propObstacles` 가 풋프린트 | 노드 없음 `console.warn` + skip |
| Transfer_Forklift.glb | `Transfer_Forklift_fork`(+`_end_point`) 이동 노드, 측정값은 `TRANSFER_CONFIG` | 파일 없으면 박스 (`import.meta.glob` **선택 자산**) |

공통 규칙(= 우리가 따를 것): ① 1 unit = 1 m, **스케일 없이 저작된 그대로** 사용 ② empty 는 **translation 만** (`assertPlain`: rotation identity · scale 1 아니면 throw) ③ 이름은 대소문자·`.001`·`.` 에 관대하게 매칭 ④ 헤드리스 시뮬(`pick-sim`, 워커)용으로 **빌드 타임 생성 파일** + 앱은 **로드 시 다시 읽어 불일치 경고** ⑤ 선택 자산은 `import.meta.glob` 으로 없으면 `undefined` → 대체 렌더 ⑥ 누락 시 throw 대신 경고 + 합리적 기본값.

---

## 2. 목표 구조와 좌표 규약

```
 (Z−) 입고 쪽 끝                                                       출고 쪽 끝 (Z+)
 AMR ─롤오프(handoff)▶ [craneIn ■■■▶]─┐                        ┌─[▶■■■ craneOut]─(feed)▶ AMR ─▶ 로봇 옆 공급 지점
                                      ▼                        ▲                          (supply)
                              P&D_In ●   ← 크레인 GLB empty →   ● P&D_Out
        ┌───────────────────────────────────────────────────────────────┐
        │   ◀══ 통로 = Z, Stacker Crane 주행 (레일) ══▶                  │
        └───────────────────────────────────────────────────────────────┘
   Rack A (asrs, 통로 −X 쪽 · 적재면 +X · 포크 −X)    Rack B (+X 쪽 · 적재면 −X, yaw 180° · 포크 +X)
```

**좌표 규약 (Rack.glb 와 동일하게 맞춘다)**: y-up, 1 unit = 1 m. **통로(aisle) = 로컬 Z**, 랙 열은 통로 양옆 ±X, 포크는 ±X 로 뻗는다. 즉 크레인 로컬 프레임 = 랙 한 줄의 로컬 프레임. 랙 두 줄은 `yaw 0` / `yaw π` 로 서로 마주 본다. (`RACK_FACE_YAW = -π/2` 처럼 "진행 방향 yaw ↔ 적재면 yaw" 변환 상수를 크레인용으로 하나 더 둔다.)

---

## 3. 오브젝트 설계

### 3.1 Rack — 신규 타입 `rackType: "asrs"` (AS/RS 랙)

- 한 오브젝트 = **랙 한 줄**(통로 한쪽). bay(Z 방향) × level(Y 방향), 선택적 2-deep.
- **슬롯 소스 우선순위**: ① GLB 의 슬롯 empty (`Rack_B{bb}_L{ll}_point`, 9.2) → ② 설정(`bays/levels/bayPitch/levelPitch/firstLevelY`)으로 계산한 격자(플레이스홀더).
- 기존 `Rack.glb` 이름(`Rack_2R_point`: 열 L/C/R = bay 1~3, 숫자 = 단)도 어댑터가 받아 **현재 Rack.glb 를 임시 AS/RS 랙으로 쓸 수 있다**(3 bay 짜리 개발용).
- 큰 랙은 모듈 반복(`modules`, 모듈 길이 = GLB bounds Z 또는 `Rack_Module_pitch`)으로 구성 — GLB 는 3~5 bay 모듈 하나만 있으면 된다.
- 지게차/AMR 의 직접 접근 금지 (2026-11-27 확정, **구현됨**): `isSceneLinkAllowed` 에서 `store`/`deliver` 의 `to` 가 asrs 랙이면 거부하고, 시뮬레이터의 지게차용 `racks` 에서도 제외. 크레인만 `aisle` 링크로 접근.
- **랙 줄 수·깊이는 미확정**(12.1 #3): 한 오브젝트 = 한 줄이고 `asrsDepth`(1｜2)·`asrsBays`·`asrsLevels` 를 설정으로 둔다. 통로당 2줄이 기본(두 오브젝트를 마주 보게 배치).
- 정적 모델이므로 기존처럼 `useInstanceModel(model, true)` 인스턴싱 유지. **슬롯 위 팔레트/박스는 동적 cargo 오브젝트(월드에 부착)** 로 인스턴싱과 분리.
- 내비 풋프린트(`floorRackCircles`, `propObstacles`)는 `RackLayout.bounds` 에서 계산 (확인 필요: 현재 `RACK_CONFIG.footprint` 직접 참조 지점).

### 3.2 Stacker Crane — 신규 `kind: "crane"`

**기구학 (3축)**

| 축 | 노드(9장) | 채널 | 범위 | 비고 |
|----|-----------|------|------|------|
| 주행 travel | `Crane_Travel` | `posZ` | 레일 양 끝 empty 사이 | 통로 방향 |
| 승강 lift | `Crane_Carriage` | `posY` | 0 ~ 마스트 높이 | 캐리지(포크 데크) |
| 포크 fork | `Crane_Fork` (+중간단 `Crane_Fork_Mid*`) | `posX` | −stroke ~ +stroke | 양방향 텔레스코픽, 중간단은 ½ 스트로크 |

**모션 모델**: 축마다 `(vMax, aMax)` 사다리꼴. 거리 `d` 의 소요시간 `t(d) = d ≥ v²/a ? d/v + v/a : 2·√(d/a)`. **주행·승강은 동시 구동**(소요 = `max(t_travel, t_lift)`), **포크는 순차**. 이동 한 건은 `MotionPlan = Phase[]`(축별 시작/목표/소요)로 미리 계산하고 `advance(dt)` 는 경과시간만 누적해 샘플링 → 스텝 크기 무관·결정적(D5).

**상태기계** (`cycleStates.ts` 스타일, 전이 로그):

`idle → toPickup → forkIn(pick) → liftUp(δ) → forkOut(retract) → toTarget → forkIn(place) → lowerDown(δ) → forkOut(retract) → (dual: toPickup2 …) → idle/ returnHome`

- **single command**: 입고 1건 또는 출고 1건. **dual command**: 입고를 놓은 직후 곧바로 출고 대상으로 이동(복귀 생략). 설정 `cycleMode`.
- `δ` = 팔레트를 들어올리는 여유(`liftClearance`, 기존 `RACK_LIFT_CLEARANCE`/`forkClearance` 관례).
- 팔레트 월드 위치는 **축 값으로부터 계산**(`cranePayloadWorld(pose, axes)`; `transferPoint(tf, down)` 와 같은 방식). 씬 그래프 재부모화에 의존하지 않아 헤드리스에서도 동일.

**설정(`EquipmentSettings` 추가, optional)** — 플레이스홀더 기본값, 실제 장비 사양 확정 시 교체

| 필드 | 기본 | 설명 |
|------|------|------|
| `craneTravelSpeed / craneTravelAccel` | 2.5 m/s / 0.5 m/s² | 주행 |
| `craneLiftSpeed / craneLiftAccel` | 0.6 m/s / 0.6 m/s² | 승강 |
| `craneForkSpeed / craneForkAccel` | 0.6 m/s / 0.8 m/s² | 포크 |
| `craneDwellSeconds` | 0.5 s | 집기/놓기 정착 시간 |
| `craneCycleMode` | `"dual"` | `single｜dual` |
| `craneRackLines` | 2 | 통로당 랙 줄 수 `1｜2` — **미확정**, 12.1 #3 |
| `craneRailLength / craneMastHeight` | 20 m / 8 m | 모델 노드가 없을 때의 레일 길이·마스트 높이 |
| `craneHome` | `"pdIn"` | 대기 위치(`pdIn｜pdOut｜middle`) |
| `enabled` | true | 기존 공통 필드 재사용 |

레일 길이·마스트 높이·포크 스트로크는 **기본적으로 rig(GLB 또는 계산값)** 에서 온다. 구현에서는 모델 노드가 없을 때의 값으로 `craneRailLength`/`craneMastHeight` 설정을 쓴다 (포크 스트로크는 `CRANE_DEFAULTS.forkStroke`). 위 속도·가속 값은 **사양 미정인 임시값**이며 상세 패널에서 바꿀 수 있다 (12.1 #4).

### 3.3 크레인 컨베이어 (P&D 입·출고)

- 새 `ConveyorRole`: **`craneIn`**(AMR→크레인), **`craneOut`**(크레인→AMR). 벨트 물리는 `outbound` 와 동일(팔레트 이송, `maxPallets`, `palletGap`), 종단 동작만 다름: `craneIn` 끝은 **정지(stopper) 후 `pickReady`**, `craneOut` 시작은 크레인이 놓는 칸(`dropFree`).
- **스냅**: 컨베이어 끝점(`Conv_Pick_point`, 없으면 belt 끝)이 크레인의 `Crane_PD_In_point` 에 일치하도록 `conveyorSnap.ts` 에 크레인 P&D 스냅 추가. 스냅되면 `craneInfeed`/`craneOutfeed` 링크를 **자동 생성**(수동 링크도 허용).
- 센서 모델: `CraneConveyorPort = { occupied: boolean; palletId?: string; ready: boolean }` — 크레인이 `ready` 일 때만 집으러 가고, AMR 은 `!occupied` 일 때만 롤오프(`outboundBusy`/`outboundTransferring` 훅과 같은 의미).
- 크레인 입·출고 컨베이어는 공장 입하/출하(`rail_in_out.glb`)와 별개다. `craneIn`/`craneOut` 은 `rail_condition.glb`(TransferConveyor) 바깥쪽 끝단 프레임과 반복 롤러를 잘라 0.1 m 단위로 조립한다 (`src/models/Conveyor/craneConveyorModel.ts`). 향후 `CraneConveyor.glb` 의 `Conv_Start/Drop/Pick/End_point`(9.2) 가 있으면 그 포인트를 우선한다.
- **P&D 는 통로 양 끝에 나눠 둔다** (2026-11-27 확정): 입고 컨베이어는 레일 시작 쪽 끝(`Crane_PD_In_point`), 출고 컨베이어는 반대 끝(`Crane_PD_Out_point`). 크레인 rig 기본값도 이 배치(둘 다 포크가 뻗는 +X 쪽, z 가 양 끝).
- 컨베이어 역할 표시: `craneIn` 은 출하(outbound) 와 같은 흐름·표식(AMR 이 시작점에 올림), `craneOut` 은 입하(inbound) 와 같은 표시 (`conveyorTemplate`). 길이는 `conveyorLength` 를 0.1 m 단위로 조절한다 (`isCranePortRole`). 공장 입하/출하만 `isRailInOutRole` + `rail_in_out.glb` 네이티브 길이를 쓴다.

---

## 4. 링크 설계

| 링크 | from → to | 의미 | 비고 |
|------|-----------|------|------|
| `handoff` (기존) | AMR(롤러) → conveyor(`craneIn`) | AMR 이 입고 컨베이어에 팔레트를 넣는다 | `isSceneLinkAllowed`: `to` 컨베이어 role 이 `craneIn`/`outbound` 이어야 함 |
| `feed` (기존) | conveyor(`craneOut`) → AMR | 출고 컨베이어 끝에서 AMR 이 팔레트를 받는다 | pallet inbound 방식(`feedReach/feedReceiveGap`) 재사용 |
| `craneInfeed` (신규) | conveyor(`craneIn`) → crane | 입고 컨베이어 = 이 크레인의 입고 P&D | 라벨 "크레인 입고" |
| `craneOutfeed` (신규) | crane → conveyor(`craneOut`) | 이 크레인의 출고 P&D | 라벨 "크레인 출고" |
| `aisle` (신규) | crane → rack(asrs) | 크레인이 담당하는 랙(보통 2줄) | 통로 양옆 정렬 검증(`|x|`가 통로 폭 이내) |
| `supply` (신규, 2026-11-27) | AMR → robot | 출고 컨베이어에서 받은 팔레트를 작업 로봇 옆 공급 지점(`Robot_Supply_point`, 없으면 계산값)으로 가져가 부품을 제공 | 기존 `deliver`(amr→robot)와 별개로 둔다 — `deliver` 는 적재/하역용 팔레트 이동이라 의미가 다름. 재사용 가능 여부는 12.2 #10 에서 확정 (P4 에서 구현) |

- 수정 파일: `types/links.ts`(규칙·`LinkType`), `domain/layout/linkConstraints.ts`(역할 검증), `viewport/editor/links/*`(색/아이콘 매핑, `LINKABLE_KINDS` 가 자동 반영), `docs/linking-design.md`.
- `pruneInvalidLinks` 가 템플릿 로드/역할 변경 시 위 규칙으로 정리한다.
- 기존 지게차 `store`(amr→rack) 는 일반 랙 전용으로 유지 — **asrs 랙으로의 `store`/`deliver` 는 거부** (구현됨). `craneInfeed` 의 from 은 `craneIn` 컨베이어, `craneOutfeed` 의 to 는 `craneOut` 컨베이어, `aisle` 의 to 는 asrs 랙만 허용 (구현됨). `handoff` 는 `craneOut` 컨베이어를 받지 않고, `sceneValidation` 은 `craneIn` 도 출하 컨베이어로 인정한다.

---

## 5. 플로우 변경

**입고**: (기존) 로봇 적재 → 셔틀 AMR → … → 팔레트 → **(신규, 2026-11-27 확정)** **롤러 탑 AMR 이 팔레트를 받아 싣고 있다가** 입고 컨베이어(통로 입고 쪽 끝)의 `transferPoint` 에 정차 → 롤러로 롤오프(`handoff`) → 컨베이어가 `Pick` 위치로 이송 → 크레인 입고 명령 → 슬롯에 적치 → AMR 은 즉시 다음 작업.

**출고**: 출고 수요(기존 `outboundRatio`/`PalletCycle.outboundRandom` 개념) → WMS 가 재고 선택 → 크레인 출고 명령 → 출고 컨베이어(통로 **반대쪽 끝**)에 놓음 → 롤러 탑 AMR 이 수령(`feed`) → **작업 중인 로봇 근처의 공급 지점으로 이동해 부품(팔레트)을 제공**(신규 `supply` 링크, 9.2 F). 기존 출하 컨베이어/도크로 보내는 흐름은 이 경로에 쓰지 않는다.

**대체/공존**
- **크레인은 팔레트를 랙에 넣고 빼는 용도로만** 쓴다 (2026-11-27 확정). AS/RS 랙은 지게차·AGV·Rack_m 흐름과 **섞지 않는다**: AS/RS 랙으로의 지게차 `store`·AMR `deliver` 링크는 `isSceneLinkAllowed` 에서 거부하고, 시뮬레이터의 지게차용 랙 목록에서도 asrs 랙은 제외한다 (구현됨). 기존 템플릿의 고정 랙/Rack_m/지게차 흐름은 **동작 불변**이며, 크레인 흐름은 크레인·AS/RS 랙이 씬에 있을 때만 켠다.
- `OutboundJob` 에 `executor: "forklift" | "crane"` 와 크레인용 상태(`craneRetrieving`, `craneDelivering`)를 두거나, 크레인 전용 `CraneJob` 을 별도로 둔다. **권장: 별도 `CraneJob`(블라스트 반경 최소)**, 5단계에서 KPI 통합.
- AMR 은 코드 변경 최소: 입고 컨베이어를 `outboundBelts()`/`outboundPose()`/`outboundBusy()`/`rollOut()` 훅이 보는 "출고 벨트" 집합에 포함(확인 필요: 훅 구현 위치 `FactorySimulator`), 출고 컨베이어는 `isPalletInbound` 인 feed 소스로 취급.

---

## 6. WMS 로직 (`src/domain/wms/`)

**데이터**: 슬롯 상태 `empty｜reservedIn｜occupied｜reservedOut｜blocked` + 재고 레코드(기존 `rackPallets` 레코드 `{id, grade, boxes, storedAt}` 를 확장).

**정책 (설정으로 선택, 기본값 굵게)**
- 입고 슬롯 할당 `storage`: **`nearest`**(P&D 에서 예상 소요시간 최소: `t_travel/t_lift` 로 계산) · `levelBalanced`(단별 균등) · `random`(시드).
- 출고 선택 `retrieval`: **`fifo`**(`storedAt` 최소) · `nearest` · `random`(시드).
- `acceptGrade`(기존)로 정상/불량 구역 분리 가능.
- 2-deep 사용 시: 앞칸이 막히면 `blocked`, 재배치 명령 생성(2단계 옵션, 초기엔 1-deep).

**스케줄러 `CraneScheduler`**: 크레인별 명령 큐. 입고 요청(`craneIn` 포트 `ready`) / 출고 요청(수요 + `craneOut` `dropFree`) → 우선순위(출고 마감 > 입고 정체 > 거리) → **dual command 매칭**(입고 슬롯 근처의 출고 대상 우선). 예약은 **선점 후 실행**(슬롯 `reservedIn/Out`)해서 AMR/크레인 경쟁을 막는다 (`RackReservationRegistry` 와 같은 발상).

**결정성**: 모든 선택은 시뮬 스텝 안에서, 동률은 id 오름차순, 랜덤은 시드(`PalletCycle.storeRandom` 패턴).

---

## 7. 데이터 모델 (TypeScript 스케치)

```ts
// src/types/layout.ts
export type EquipmentKind = /* 기존 … */ | "crane";
// FactoryLayout 의 Exclude 목록에도 "crane" 추가 (확인 필요)

export type ConveyorRole = "box" | "inbound" | "fed" | "outbound" | "ship" | "craneIn" | "craneOut";

export type EquipmentSettings = {
  /* 기존 필드 … */
  rackType?: "fixed" | "mobile" | "asrs";
  /** asrs 랙 (GLB 슬롯 empty 가 있으면 GLB 가 우선, 없을 때만 사용되는 격자 값) */
  asrsBays?: number; asrsLevels?: number; asrsDepth?: 1 | 2; asrsModules?: number;
  asrsBayPitch?: number; asrsLevelPitch?: number; asrsFirstLevelY?: number;
  /** 크레인 */
  craneTravelSpeed?: number; craneTravelAccel?: number;
  craneLiftSpeed?: number;   craneLiftAccel?: number;
  craneForkSpeed?: number;   craneForkAccel?: number;
  craneDwellSeconds?: number;
  craneCycleMode?: "single" | "dual";
  craneHome?: "pdIn" | "pdOut" | "middle";
  /** WMS (크레인 또는 랙에 설정; 확인 필요: 어느 쪽이 UX 상 자연스러운지) */
  wmsStorage?: "nearest" | "levelBalanced" | "random";
  wmsRetrieval?: "fifo" | "nearest" | "random";
};

// src/types/links.ts
export type LinkType = /* 기존 … */ | "craneInfeed" | "craneOutfeed" | "aisle";
```

```ts
// src/domain/crane/craneRig.ts  — three 의존 없는 순수 데이터 (헤드리스/워커 공용)
export type Vec3 = { x: number; y: number; z: number };
/** 값이 어디서 왔는지: GLB 노드 / 플레이스홀더 계산 기본값 (경고·디버그용) */
export type RigSource = "glb" | "default";

export type CraneRig = {
  /** 크레인 로컬(루트) 프레임, 정지(rest) 자세 기준, m */
  railStart: Vec3; railEnd: Vec3;            // 주행 범위 (z 만 의미, y=레일 상면)
  mastTop: Vec3;                              // 캐리지 최대 상승 한계
  carriageRest: Vec3;                         // 캐리지 최저 자세(= lift 0)
  forkPoint: Vec3;                            // 포크 수축 시 팔레트 밑면 중심 (캐리지 프레임 오프셋 포함)
  forkStroke: number;                         // 한쪽 최대 돌출 (m)
  pdIn?: Vec3; pdOut?: Vec3;                  // P&D 팔레트 밑면 중심 (루트 프레임)
  parts: { travel: string; carriage: string; fork: string; forkMid: string[] };  // 실제 노드 이름
  sources: Partial<Record<keyof CraneRig | string, RigSource>>;
};

export type CraneAxes = { travel: number; lift: number; fork: number };   // rest 기준 변위(m); fork 부호 = 방향

// src/domain/rack/rackLayout.ts
export type RackSlotAddr = { bay: number; level: number; deep: number };    // 1-based
export type RackSlotDef = RackSlotAddr & { index: number; name: string; x: number; y: number; z: number };  // 랙 로컬, 팔레트 밑면 중심
export type RackLayout = {
  slots: RackSlotDef[];
  bounds: { min: Vec3; max: Vec3 };
  front: number;                              // 적재면 로컬 x (기존 RACK_CONFIG.front)
  bays: number; levels: number;
  source: RigSource;
};
export const slotsOf = (rack: SceneEquipment, settings: EquipmentSettings, models: RigProvider): RackLayout => /* … */;
```

```ts
// src/domain/wms/Warehouse.ts
export type SlotState = "empty" | "reservedIn" | "occupied" | "reservedOut" | "blocked";
export type StoredPallet = { id: string; grade: CargoGrade; boxes: number; storedAt: number };   // = 기존 rackPallets 레코드
export type SlotRecord = { state: SlotState; pallet?: StoredPallet; reservedBy?: string /* craneId/jobId */ };

// src/domain/crane/CraneJob.ts
export type CraneJobKind = "store" | "retrieve" | "relocate";
export type CraneJobState = "queued" | "toPickup" | "picking" | "toTarget" | "placing" | "done" | "failed";
export type CraneJob = {
  id: string; kind: CraneJobKind; craneId: string;
  palletId: string | null;
  from: { type: "port"; conveyorId: string } | { type: "slot"; rackId: string; slot: RackSlotAddr };
  to:   { type: "port"; conveyorId: string } | { type: "slot"; rackId: string; slot: RackSlotAddr };
  state: CraneJobState; timestamps: Partial<Record<CraneJobState, number>>; reason?: string;
};
```

**스토어/상태**
- `useSceneStore`: 변경 없음(kind/settings/links 가 optional 확장). 저장 파일은 **추가 필드만** 있어 별도 마이그레이션 불필요 (`domain/layout/*Migration.ts` 패턴은 필요 시).
- 시뮬레이터 상태(`FactorySimulator`): `rackPallets` → 일반 랙은 그대로, asrs 랙은 `Warehouse`. 둘을 `RackStore` 인터페이스(`slotsOf`, `isFree`, `put`, `take`, `snapshot`)로 감싸 **Phase 0 에서 동작 변화 없이** 도입.
- 스냅샷/HUD: `CycleSnapshotItem.kind` 에 `"crane"` 추가, 크레인 상태·현재 명령·큐 길이·점유율. KPI(`useDerivedMetricsStore`): 시간당 처리량, 크레인 가동률, 평균 사이클 타임, dual 비율, 단/구역별 점유.
- 녹화: `getAnimatedParts()` 에 `Crane_Travel posZ / Crane_Carriage posY / Crane_Fork posX (+ Mid)` 추가 → `docs/sim-recording.md` 갱신, 크레인 노드 이름이 GLB 와 같아야 녹화 뷰어가 그대로 재생.

**기존 코드에서 건드릴 지점 (Phase 0 리팩터 대상)**: `FactorySimulator` 의 `RACK_CONFIG.slots` 인덱스 사용 — L541(초기화), L1429, L1480(`rackPallets`), L1581/1586(`freeSlot`), L2696, L2873, L3705–3717, L3849–3866, L3989(스냅샷); `constants/rack.ts` 의 `rackSlotPoint/rackSlotSides/rackFacePoint`(slot 인덱스 + `RACK_CONFIG` 전역 의존) → `rack` 인스턴스 인자로 `RackLayout` 을 받는 오버로드 추가.

---

## 8. 파일/모듈 계획

```
src/
  types/layout.ts, links.ts                      수정 (kind, role, rackType, 설정, 링크)
  constants/
    crane.ts                                     CRANE_DEFAULTS (속도·가속·여유·플레이스홀더 치수, 한글 주석)
    asrsRack.ts                                  ASRS_DEFAULTS (bay/level 피치 등)
    modelAssets.ts                               craneUrl / asrsRackUrl / craneConveyorUrl (import.meta.glob 선택 자산)
    modelPoints.generated.ts                     CRANE_MODEL / ASRS_RACK_MODEL (GLB 가 있을 때만 값, 없으면 null)
    assetPresets.ts, equipmentDefaults.ts        '크레인' 카테고리, 'AS/RS 랙' 프리셋, 컨베이어 craneIn/craneOut 프리셋
  domain/
    crane/ craneRig.ts, rigNames.ts, craneKinematics.ts, CraneController.ts, CraneNetwork.ts, CraneJob.ts, cranePorts.ts
    rack/  rackLayout.ts, RackStore.ts
    wms/   Warehouse.ts, CraneScheduler.ts, strategies.ts
    layout/linkConstraints.ts                    수정
    conveyor/conveyorSnap.ts                     크레인 P&D 스냅 추가
    recording/animatedParts.ts                   변경 없음 (사용만)
  lib/three/
    glbRig.ts                                    범용: 이름 있는 노드 수집/검증 (RigReport)
    craneModels.ts                               플레이스홀더 절차 모델 (createRollerTopModel 과 같은 위치/스타일)
  models/
    StackerCrane/ StackerCrane.tsx (view 구독), craneRigExtract.ts, cranePlaceholder.ts
    Rack/ RackAsrs.tsx
  viewport/editor/EquipmentModel.tsx             case "crane", RackModel 분기
  viewport/editor/links/*                        신규 링크 마커/색
  ui/Hud/equipment/details/ CraneDetails…, RackAsrs…  설정 패널 (PLAY_LOCKED: rackType/asrsBays/…)
scripts/
  gen-model-points.mjs                           크레인/ASRS 섹션 추가 (GLB 없으면 건너뜀)
  check-glb-rig.mjs                              모델러/CI 용 노드 규약 검사 CLI (신규)
  generate-templates.mjs                         11-factory-asrs.json 추가 (04/05 불변)
  verify-crane.mjs                               기구학·WMS 단위 검증 (신규, package.json test:crane)
docs/stacker-crane-design.md                     (이 문서) + docs/glb-node-spec-crane.md (9.2 를 모델러용으로 분리)
```

- **의존 방향**(기존 `verify-architecture.mjs` 규칙 준수): `domain/*` 는 store/React 의존 금지, `three` 는 `domain/crane` 에서 최소화(순수 rig 데이터). three 의존 추출은 `models/`·`lib/three/`.
- `package.json` 의 `test:*` 에 `test:crane`, `test:rig` 추가. (현재 다른 작업자가 `package.json` 을 수정 중이므로 충돌에 유의.)

---

## 9. GLB 상호작용 지점, 플레이스홀더, 로더/어댑터 (t954u)

### 9.1 원칙

1. **플레이스홀더도 "GLB 와 같은 이름의 노드를 가진 `Group`"** 으로 만든다. 이름 있는 empty(`*_point`)와 구동 그룹(`Crane_Travel` …)을 똑같이 갖는다.
2. 도메인/시뮬은 노드를 직접 보지 않고 **`CraneRig` / `RackLayout` / `ConveyorPorts` (순수 데이터)** 만 본다. 이 데이터는 **하나의 추출기**가 만든다: `extract(root: Object3D | glTF JSON)`. 플레이스홀더든 실제 GLB 든 같은 추출기를 통과한다.
3. 노드가 없으면 **throw 하지 않고** 플레이스홀더 계산 기본값으로 대체 + 경고(1.8 의 Forklift/ScanTunnel/Pedestal 선례). 값마다 `source: "glb" | "default"` 를 기록한다.
4. 선택 자산(`import.meta.glob`)이라 파일이 없어도 앱이 뜬다. 시작 시 필수 로드 목록(`modelUrls.ts` `MODEL_URLS`)에 **넣지 않는다** — 넣으면 로드 실패/30초 타임아웃이 "모델을 불러오지 못했습니다" 오버레이(`SceneBoundary`)를 띄운다. 자체 `ModelErrorBoundary` 로 감싸 실패 시 플레이스홀더 + `log("warn")`.

### 9.2 노드 네이밍 규약 — **모델러 전달용** (이 절만 복사해서 전달; 별도 파일 `docs/glb-node-spec-crane.md` 로 분리 예정)

#### A. 공통 규칙

| 항목 | 규칙 |
|------|------|
| 단위/스케일 | **1 unit = 1 m**, 오브젝트 스케일 1 (Apply Scale). 시뮬은 모델을 **저작된 그대로**(리스케일 없음) 쓴다 |
| 축 | glTF 표준 **Y-up, 오른손좌표**. Blender 내보내기 "+Y Up". 변환: glTF **+X = Blender +X**, glTF **+Y = Blender +Z**, glTF **+Z = Blender −Y** (통로/주행 방향 = glTF +Z = Blender −Y) |
| 이름 | 영문·숫자·`_` 만. **`.` 금지**(GLTFLoader 가 `.` 를 지워 이름이 어긋남). 대소문자는 무시. Blender 중복 접미사 `.001` 은 무시하지만 만들지 말 것 |
| empty (`*_point`) | Blender **Plain Axes** empty, **회전 (0,0,0)·스케일 1** (Apply All Transforms). **위치만** 읽는다. 방향은 이 문서의 축 규칙으로 정해진다(empty 회전은 읽지 않음) |
| 움직이는 부품 | 빈 그룹(empty) 아래에 메시. 시뮬은 그룹의 **position 만** 바꾼다 → 그룹은 **회전 0·스케일 1**, 메시는 Apply Transform 완료 |
| 피벗 | 각 구동 그룹의 원점 = 아래 표의 "피벗" 위치. 저장 자세(rest) = 아래 "rest 자세" |
| 바닥 | 루트 y=0 이 바닥. 메시는 바닥 아래로 내려가지 않게 |
| 애니메이션 클립 | 불필요 (시뮬이 구동) |
| 점 의미 | "팔레트 밑면 중심" = 팔레트(pallet.glb, 하단 중심)를 그 점에 놓으면 지지면에 닿는 위치 |

#### B. `StackerCrane.glb` (스태커 크레인)

**rest 자세**: 포크 수축(0), 캐리지 최저, 주행은 임의(Start/End 로 범위를 따로 지정).
**루트** `StackerCrane`: 원점 = 통로 중심선(x=0) · 레일 중간(z=0) · 바닥(y=0). 통로 방향 = **+Z**, 포크는 **±X** 로 뻗음.

```
StackerCrane                     ← 루트 (이름 자유, 첫 씬 노드)
├─ Crane_Rail_Start_point        ← 주행 범위 한쪽 끝 (Crane_Travel 피벗이 갈 수 있는 최소 z), y=0
├─ Crane_Rail_End_point          ← 주행 범위 반대쪽 끝 (최대 z)
├─ Crane_PD_In_point             ← 입고 P&D: 크레인이 팔레트를 집는 곳 (팔레트 밑면 중심)
├─ Crane_PD_Out_point            ← 출고 P&D: 크레인이 팔레트를 내려놓는 곳
├─ (정적 메시: 레일, 바닥 프레임, 상부 가이드 레일)
└─ Crane_Travel                  [구동 Z] 주행 그룹
   ├─ Crane_Mast_Top_point       ← 캐리지 상한 (Crane_Carriage 피벗이 올라갈 수 있는 최대 높이)
   ├─ (메시: 마스트, 구동부)
   └─ Crane_Carriage             [구동 Y] 승강 그룹
      ├─ Crane_Fork_point        ← 포크 수축 시 팔레트 밑면 중심 (x≈0)
      ├─ Crane_Fork_Reach_point  ← 포크 +X 최대 돌출 시 팔레트 밑면 중심 (스트로크 = |x − Fork_point.x|)
      ├─ Crane_Fork_Mid1         [구동 X, 선택] 중간단 (시뮬이 스트로크의 ½ 이동). Mid2… 가능
      └─ Crane_Fork              [구동 X] 최상단 포크 (팔레트를 직접 받침, 풀 스트로크로 ±X 이동)
```

| 노드 | 종류 | 필수 | 피벗/위치 의미 | 폴백(없을 때) |
|------|------|:---:|----------------|----------------|
| `Crane_Travel` | 구동 그룹 (posZ) | ● | 마스트 바닥 중심 | 모델 전체를 주행 그룹으로 감쌈 + 경고 (레일도 같이 움직임) |
| `Crane_Carriage` | 구동 그룹 (posY) | ● | 포크 데크 윗면 중심, rest = 최저 | 승강 정지(고정) + 경고 |
| `Crane_Fork` | 구동 그룹 (posX) | ● | 포크 중심, rest = 수축 | 포크 정지 + 경고 |
| `Crane_Fork_Mid*` | 구동 그룹 (posX) | 선택 | 중간단 | 없으면 단일 포크 |
| `Crane_Rail_Start_point` / `End_point` | point | ● | 피벗이 도달 가능한 양 끝 z | 모델 bounds Z ± 마스트 반폭, 또는 설정 `craneRailLength` |
| `Crane_Mast_Top_point` | point | ● | 캐리지 피벗 상한 y | bounds 최대 y − 상부 여유 (`CRANE_DEFAULTS.topClearance`) |
| `Crane_Fork_point` | point | ● | 팔레트 밑면 중심 (캐리지 기준) | 캐리지 피벗 위 `CRANE_DEFAULTS.forkRestHeight` |
| `Crane_Fork_Reach_point` | point | ● | 최대 돌출 | `CRANE_DEFAULTS.forkStroke` (팔레트 깊이 + 랙 깊이 여유) |
| `Crane_Fork_Reach_Neg_point` | point | 선택 | −X 쪽 돌출이 다를 때만 | 대칭 가정 |
| `Crane_PD_In_point` / `Crane_PD_Out_point` | point | ● | 루트 기준 팔레트 밑면 중심. **x 부호 = 포크가 뻗는 쪽**, y = 지지면 높이 | 레일 `Start/End` 끝 + `CRANE_DEFAULTS.pdOffset`, 경고 + **컨베이어 자동 스냅 비활성** |

#### C. `Rack_AS.glb` (AS/RS 랙, 한 줄 · 모듈 또는 전체)

**루트** `Rack_AS`: 원점 = 랙 블록의 바닥 중심. 선반(bay)은 **+Z 로 증가**, 단(level)은 **+Y 로 증가**, **적재면(통로 쪽) = +X** (현재 Rack.glb 와 동일). 반대편 랙은 시뮬이 yaw 180° 로 놓는다 — 모델은 한 방향만 만든다.

| 노드 | 필수 | 의미 | 폴백 |
|------|:---:|------|------|
| `Rack_B{bb}_L{ll}_point` (예 `Rack_B01_L01_point`) | ● | bay `bb`(01~), level `ll`(01~)의 **팔레트 밑면 중심** (선반 빔 위). 단 간격은 일정하게 | 설정(`asrsBays/Levels/BayPitch/LevelPitch/FirstLevelY`)으로 계산한 격자 + 경고 |
| `Rack_B{bb}_L{ll}_D{d}_point` | 선택 | 2-deep 일 때 안쪽 칸 (`D1` = 통로 쪽, `D2` = 안쪽). 생략 시 1-deep | 1-deep |
| `Rack_Face_point` | 선택 | 적재면 평면의 바닥 위 점 (x = 면 위치) | bounds 최대 x |
| `Rack_Module_Start_point` / `Rack_Module_End_point` | 선택 | 모듈 타일링 길이 (z 차). 큰 랙을 모듈 반복으로 만들 때 | bounds Z 길이 |

- 기존 `Rack.glb` 의 이름(`Rack_L_point`, `Rack_2R_point`, `1L_point` …)도 받는다: 열 L/C/R → bay 1/2/3, 숫자 → level. (개발용 임시 호환)
- 정적 모델이면 충분하다 (팔레트는 시뮬이 슬롯 점에 얹는다).

#### D. `CraneConveyor.glb` (크레인 입·출고 컨베이어, 선택)

**루트** 원점 = 벨트 중심선의 바닥 위. 벨트 축 = **Z**. (현재 `rail_in_out.glb` 와 같은 규약; 이 파일이 없으면 `rail_in_out.glb` 로 대체)

| 노드 | 필수 | 의미 | 폴백 |
|------|:---:|------|------|
| `Conv_Start_point` | ● | 상류 끝, 롤러 윗면 높이 (팔레트 밑면 중심) | `rail_in_out.glb` bounds / `conveyorLayoutConfig` |
| `Conv_End_point` | ● | 하류 끝 | 〃 |
| `Conv_Drop_point` | 선택 | AMR 이 롤오프한 팔레트가 처음 놓이는 점 | `Start` + 팔레트 깊이/2 |
| `Conv_Pick_point` | ● | 하류 정지 위치 = **크레인이 집거나 놓는 점** (스냅 시 `Crane_PD_*_point` 와 일치시킴) | `End` − 팔레트 깊이/2 |
| `Conv_Stopper` | 선택 | 끝 스토퍼 구동 그룹(posY) | 절차 스토퍼 박스 (기존 `stopper` 와 동일) |
| 머티리얼 `conveyorbelt` | 선택 | 벨트 면 (현재 `scripts/gen-model-points.mjs` 가 이 이름으로 추출) | 없으면 벨트 애니메이션 생략 |

#### E. 전달 전 체크리스트 (모델러)

- [ ] 단위 m, 스케일 1, +Y Up 으로 내보냈다
- [ ] 위 표의 **필수(●) 노드**가 모두 있고 이름에 `.` 이 없다
- [ ] empty 는 회전 0·스케일 1, 구동 그룹도 회전 0·스케일 1
- [ ] 크레인: 포크 수축·캐리지 최저 자세로 저장했다, `Crane_Fork_Reach_point` 가 실제 최대 돌출 위치다
- [ ] 랙: 모든 bay×level 슬롯 empty 가 있고 단 간격이 일정하다
- [ ] `node scripts/check-glb-rig.mjs <파일.glb>` 가 오류 0 으로 통과한다 (개발팀이 제공)

#### F. 로봇 측 공급 지점 `Robot_Supply_point` (2026-11-27 추가, 로봇 GLB 선택 노드)

크레인이 꺼낸 팔레트를 AMR 이 작업 로봇 근처로 가져다 줄 때 **AMR 이 서는 자리(팔레트 밑면 중심)** 이다.

| 노드 | 필수 | 의미 | 폴백 |
|------|:---:|------|------|
| `Robot_Supply_point` | 선택 | **로봇 로컬 프레임** 기준 AMR 이 팔레트를 내려놓거나 대기하는 점 (바닥 y=0 위, 로봇 앞쪽). 회전·스케일은 읽지 않는다 | 로봇 앞쪽 도달 반경(`reach`) 안쪽에 계산한 점 + 경고 (로봇 받침대 `*_point` 폴백과 같은 방식) |

- 로봇이 돌면 같이 돈다(로봇 로컬 좌표). 모델이 없으면 로봇 위치/방향 + `reach` 로 계산하므로 지금은 노드가 없어도 동작한다.
- 위치만 읽는 `*_point` 규약(9.2 A)은 동일. 로봇 GLB 를 수정할 수 없으면 설정(`supplyOffset`)으로 대체하는 안도 가능(12.2 #10).


### 9.3 로더 / 어댑터 설계

```
                 ┌────────────── 플레이스홀더 ──────────────┐
 settings ──────▶│ buildPlaceholderCrane(cfg): Group        │──┐  (같은 이름의 노드를 가진 Group)
                 └──────────────────────────────────────────┘  │
                 ┌────────────── 실제 GLB ──────────────────┐  │      ┌──────────────────────┐
 craneUrl? ─────▶│ useGLTF(url).scene.clone(true)           │──┼────▶ │ extractCraneRig(root)│ ─▶ { rig: CraneRig,
                 └──────────────────────────────────────────┘  │      │  (+ RigReport)       │      bind: CraneBindings,
                 ┌────────── 빌드 타임(헤드리스) ───────────┐  │      └──────────────────────┘      report }
 models_original ▶ scripts/gen-model-points.mjs (glTF JSON) ──┘  ← 같은 규칙(rigNames.ts)
```

**모듈 책임**
- `src/lib/three/glbRig.ts` (범용, 크레인/랙/컨베이어 공용)
  - `collectRigNodes(root): Map<normKey, RigNode[]>` — `RigNode = { name, object, parentKey, local: Vec3, root: Vec3, plain: boolean }`. **rest 자세에서 한 번** `updateMatrixWorld(true)` 후 루트 기준 위치를 기록(애니메이션 적용 전에 호출 — `TransferModel` 이 `base = fork.position.clone()` 을 저장하는 방식과 같은 이유).
  - `normKey(name)`: `.001` 접미사 제거 → 소문자 → 영숫자만 (`ForkliftModel.key()` 와 `findGlbNode` 의 sanitize 보정을 통합). `userData.name`(저작 원본 이름)도 함께 비교.
  - `resolveSpec(spec, nodes, defaults): { values, report }` — `RigSpec = [{ id, pattern(RegExp|string), kind: "point"|"group", required, parent?, fallback(ctx) }]`.
- `src/domain/crane/rigNames.ts`: 위 `RigSpec` 표(정규식·필수 여부·폴백 함수 이름)만 담은 **순수 데이터 모듈**(import 없음). 앱·스크립트가 공유 → 이름 규약이 한 곳에서만 정의된다.
- `src/models/StackerCrane/craneRigExtract.ts`: `extractCraneRig(root: Object3D, cfg): { rig, bind, report }`.
  - `rig` = `CraneRig`(7장, 순수 데이터).
  - `bind` = `{ travel, carriage, fork, forkMid[] : { object, rest: Vec3 } }` — 구동 그룹의 객체와 **rest position**.
  - 폴백 계산식은 `constants/crane.ts` 의 이름 있는 상수(`CRANE_DEFAULTS`)로, 설정값/랙 높이(`RackLayout.bounds`)에서 도출.
- `src/models/StackerCrane/StackerCrane.tsx`: `TransferLift`(`models/Conveyor/TransferLift.tsx`) 패턴 — `view?: () => CraneView` 를 `useFrame` 에서 읽어 `bind.travel.object.position.z = rest.z + axes.travel`, `carriage.y`, `fork.x` (중간단은 ½) 적용. 인스턴스마다 `scene.clone(true)` 라 바인딩도 인스턴스별. GLB 가 없거나 실패하면 `cranePlaceholder` 를 쓰고, **같은 추출기**로 `rig` 를 만든다.
- `src/models/Rack/RackAsrs.tsx` + `src/domain/rack/rackLayout.ts`: `extractRackLayout(root | null, settings): RackLayout`. 슬롯 이름 정규식 `^rack_?b(\d+)_?l(\d+)(?:_?d(\d+))?_?point$`(정규화 이름 기준) + 레거시(`rack_?(\d*)([lcr]?)_?point`) 매핑. 단/ bay 번호가 없으면 높이/Z 순위로 부여(기존 "by height" 규칙 재사용).
- `src/models/Conveyor/cranePorts.ts`: `extractConveyorPorts(root | null, conveyorLength)`.

**두 경로의 일관성 (헤드리스 vs 앱)**
- `RigProvider = { crane(modelKey): CraneRig; rack(modelKey, settings): RackLayout; conveyor(...): ConveyorPorts }` 를 시뮬레이터에 **주입**한다. 앱은 런타임 추출 결과(실제 GLB가 진실), 헤드리스(`pick-sim`/워커/`verify-*`)는 `modelPoints.generated.ts` 의 `CRANE_MODEL`/`ASRS_RACK_MODEL`(GLB 가 없으면 `null` → 계산 기본값).
- `scripts/gen-model-points.mjs` 에 **선택 섹션** 추가: `models_original/StackerCrane.glb` 가 있으면 glTF JSON 에서 `rigNames.ts` 규칙으로 추출(translation 체인 합성; `assertPlain` 재사용), 없으면 `null` 로 기록하고 **throw 하지 않는다**. (스크립트가 TS 를 읽는 방법: `verify-ik.mjs` 의 `ts.transpile` 선례 또는 `pick-sim.mjs` 의 vite 서버 — 확인 필요)
- 앱은 로드 시 런타임 rig 와 generated rig 를 비교해 **차이 > 0.01 m 면 경고**(기존 "GLB 와 generated 가 다르면 경고" 선례) → GLB 교체 후 `gen-model-points` 재실행을 상기.

**GLB 로드 위치**: `constants/modelAssets.ts` 에 `pedestalFiles` 와 같은 `import.meta.glob` 로 `craneUrl`, `asrsRackUrl`, `craneConveyorUrl` (없으면 `undefined`). 컴포넌트는 `url ? <GlbModel/> : <Placeholder/>`.

### 9.4 검증 / 경고

모든 항목은 **비치명적**: 해당 값만 기본값으로 대체하고 계속 진행한다. 심각도 → 출력: `error` = `log("error", …)`, `warn` = `log("warn", …)`, `info` = `console.debug`. 같은 (파일, 코드, 노드) 는 **한 번만**, 끝에 요약 한 줄: `StackerCrane.glb 규약 검증 — 오류 0 · 경고 3 · 정보 2 (필수 11/13 사용)`.

| 코드 | 심각도 | 조건 | 처리 |
|------|:----:|------|------|
| `NODE_MISSING_REQUIRED` | warn | 필수(●) 노드 없음 | 폴백 값 사용, `sources[id]="default"` |
| `NODE_MISSING_OPTIONAL` | info | 선택 노드 없음 | 무시 |
| `AXIS_NODE_MISSING` | warn | `Crane_Travel/Carriage/Fork` 없음 | 해당 축 애니메이션 불가(고정), 모델은 표시 |
| `RIG_EMPTY` | error | 구동 노드·포인트가 하나도 없음 | 전체 플레이스홀더로 교체 표시 |
| `NOT_PLAIN` | warn | empty/구동 그룹에 회전≠0 또는 스케일≠1 | 위치만 사용, "이동 방향이 틀어질 수 있음" |
| `NAME_DOT` | info | 이름에 `.`(로더가 제거) / `.001` 접미사 | 정규화로 매칭 |
| `NAME_DUPLICATE` | warn | 정규화 이름 충돌 | 첫 번째 사용 |
| `UNIT_SUSPECT` | warn | 마스트 높이가 2~40 m 밖, 레일 길이가 1 m 미만/200 m 초과 | "mm 로 내보냈거나 스케일 오류?" |
| `AXIS_SUSPECT` | warn | 레일 방향이 Z 가 아님(`|Δx| > 0.05·|Δz|`), 슬롯 bay 증가 방향이 +Z 가 아님 | 규약 위반 안내 |
| `PD_UNREACHABLE` | warn | `|PD.x − Fork_point.x| > stroke + tol` 또는 `PD.y` 가 승강 범위 밖 | 해당 P&D 비활성 + 안내 |
| `SLOT_DUP` / `SLOT_GAP` | warn | 같은 (bay, level) 중복 / 격자에 빈 칸 | 중복은 첫 번째, 빈 칸은 그대로 두거나 기본 격자로 채움(설정) |
| `SLOT_PITCH` | warn | bay/level 간격이 균일하지 않음(> 1 cm) | 명시 좌표 그대로 사용(스케줄러 비용계산은 실좌표 기준) |
| `SLOT_UNREACHABLE` | warn | 슬롯이 크레인 스트로크/마스트 상한 밖 (`aisle` 링크 시점에 검사) | 해당 슬롯 `blocked` |
| `SLOT_NONE` | error | 슬롯 empty 0개 | 설정 격자로 폴백 |
| `LEGACY_NAMES` | info | 기존 Rack.glb 이름 규칙 사용 | 매핑해서 사용 |
| `CONV_ORDER` | warn | `Conv_Start→End` 방향이 Z 와 반대, `Pick` 이 `End` 보다 상류 | 방향 뒤집어 해석 + 안내 |
| `RIG_MISMATCH` | warn | 런타임 rig 와 `modelPoints.generated.ts` 가 > 0.01 m 차이 | `gen-model-points` 재실행 안내 |

**노출 위치**: ① `useLogStore` (기존 로그 패널) ② 크레인/랙 상세 패널에 "모델 노드" 접이식 목록(노드 → `glb`/`기본값` 배지, 위치) ③ 개발 모드 콘솔 요약.
**CLI** `node scripts/check-glb-rig.mjs <file.glb> [--type crane|rack|conveyor]`: glTF JSON 만 읽어(빌드 도구 의존 없음) 표로 출력, 오류가 있으면 exit 1 → 모델러 인수 검사/PR CI 에 사용. `package.json` 에 `test:rig` 로 등록(샘플 픽스처 `scripts/fixtures/rig-*.glb` 로 회귀 검사).

### 9.5 플레이스홀더 모델 (지금 만들 것)

- `lib/three/craneModels.ts` (`createRollerTopModel` 과 같은 위치/스타일): 공용 `MeshStandardMaterial` 3~4종, 지오메트리 공유.
- **크레인**: 레일 2줄(박스), 마스트 2기둥(높이 = `RackLayout` 최고 슬롯 + `topClearance`), 상부 가이드, 캐리지 데크 + 포크 2갈래(양방향 이동 가능한 판), 주행 베이스. 구동 그룹/empty 이름은 9.2 B 와 **정확히 동일**. 치수는 `CRANE_DEFAULTS`(한글 주석, 명명 상수).
- **AS/RS 랙**: `asrsBays × asrsLevels` 격자에서 기둥/빔을 **`InstancedMesh`** 로 생성(슬롯 수백 개), `Rack_B01_L01_point` … empty 도 같은 이름으로 생성 → 추출기가 동일하게 `RackLayout` 계산.
- **컨베이어**: 기존 `rail_in_out.glb` 그대로 + `Conv_*_point` 는 `conveyorLayoutConfig` 에서 계산해 삽입하지 않고 `extractConveyorPorts` 의 폴백이 처리.
- 플레이스홀더는 `userData.placeholder = true` 로 표시(경고 억제, 디버그 오버레이에 "PLACEHOLDER" 배지).

### 9.6 GLB 교체 절차 (모델 도착 후)

1. 모델러가 9.2 체크리스트로 `StackerCrane.glb`, `Rack_AS.glb`, (`CraneConveyor.glb`)를 전달.
2. `src/assets/models_original/` 에 복사 → `node scripts/check-glb-rig.mjs …`(오류 0 확인) → 최적화본을 `src/assets/models/` 에 복사.
3. `node scripts/gen-model-points.mjs` → `modelPoints.generated.ts` 갱신(헤드리스용).
4. 앱 실행: 콘솔/로그의 규약 검증 요약 확인(경고가 있으면 모델러에게 회신 또는 `CRANE_DEFAULTS` 조정), 크레인 상세 패널의 "모델 노드" 목록이 전부 `glb` 인지 확인.
5. `test:crane` / `test:rig` / `test:determinism` 통과 확인. **코드 변경 없음**이 목표.

---

## 10. 단계별 구현 계획

각 단계는 **기존 템플릿(01~10) 동작이 바뀌지 않아야** 한다 (`test:determinism`, `test:templates`, `test:scene-state`, `test:fleet`, `test:architecture` 통과). `tsc -b` 는 항상.

| 단계 | 내용 | 산출물 / 수용 기준 |
|------|------|---------------------|
| **P0 리팩터 (동작 불변)** | `RackLayout`/`slotsOf(rack)` 도입, `rackPallets` → `RackStore` 인터페이스, `RACK_CONFIG.slots` 인덱스 직접 사용 제거. `glbRig.ts`/`rigNames.ts`/`RigReport` 인프라 + 단위 검증. `scripts/check-glb-rig.mjs` 뼈대 | 기존 템플릿 결과(KPI·로그) 바이트 단위 동일, `test:rig`(픽스처) 통과 |
| **P1 타입·에디터** | `kind "crane"`, `rackType "asrs"`, `conveyorRole craneIn/craneOut`, 신규 링크 3종 + 제약, 에셋 레일 프리셋(크레인 / AS/RS 랙 / 입·출고 컨베이어), 플레이스홀더 모델 3종, `EquipmentModel` 분기, 상세 패널(설정), 컨베이어 P&D 스냅 + 링크 자동 생성, 저장/로드, `templateValidation` 허용 kind 추가 | 배치·이동·링크·저장/불러오기·undo 동작, 시뮬 미연결, 모델 노드 목록 패널(플레이스홀더 = 전부 `default`/`placeholder`) |
| **P2 크레인 기구학** | `craneKinematics`(사다리꼴 `t(d)`, `MotionPlan`), `CraneController` 상태기계, `StackerCrane.tsx` view 구독, `getAnimatedParts()` 연결, 수동 테스트 명령(HUD "테스트 입고/출고" 또는 헤드리스) | `verify-crane.mjs`: 이동 시간이 해석해와 ±1 step 이내, 스텝 크기 0.01/0.1/1 s 결과 동일, 녹화에 3축 파츠 기록 |
| **P3 입고 흐름** | `Warehouse`(슬롯 예약·재고), `CraneScheduler`(single), 컨베이어 `craneIn` 포트(`ready`/`occupied`), AMR `handoff` 연동(`outboundBelts` 훅), cargo 위치를 축 값에서 계산, **템플릿 `11-factory-asrs.json`** (generate-templates.mjs) | `flow-check`: AMR→컨베이어→크레인→슬롯 완주, 데드락 0, 팔레트 보존(`cargo` 유실 없음) |
| **P4 출고 흐름 + dual** | 출고 수요→재고 선택(FIFO/nearest), `craneOut` 포트, AMR `feed` 수령, dual command 매칭, 정책 설정 3종 | 장시간(예: 2 sim-hour) 런에서 입고=출고 균형, dual 비율/사이클타임 KPI 가 단일 대비 개선 |
| **P5 KPI·HUD·녹화·문서** | KPI(처리량/가동률/사이클타임/점유), 스냅샷 `kind:"crane"`, 상세 패널, `docs/sim-recording.md`·`docs/linking-design.md`·`docs/equipment-linking.md` 갱신, `docs/glb-node-spec-crane.md` 분리 | 문서·툴팁(`settingInfo.ts`) 한글 완비 |
| **P6 실제 GLB 교체 + 옵션** | 9.6 절차로 교체, 2-deep + 재배치, 다중 크레인/통로, 자동 레이아웃(`autoLayout`) 지원 여부 결정 | 코드 변경 없이 교체 완료(성공 기준), 노드 검증 경고 0 |

**마일스톤**: M1 = P1 (에디터에서 AS/RS 라인을 그릴 수 있음) → M2 = P3 (입고 end-to-end 시연) → M3 = P4 (입·출고 순환, KPI) → M4 = P6 (실제 모델 적용).

### 10.1 구현 현황 (2026-11-27)

| 단계 | 상태 | 비고 |
|------|:---:|------|
| P0 슬롯 리팩터 | ✅ 완료 | `domain/rack/rackLayout.ts` (`slotsOf`/`rackLayoutOf`), `FactorySimulator` 와 랙 상세 UI 가 랙별 슬롯 사용. 고정/Rack_m 동작 불변(`PalletCycle` 은 전역 슬롯 그대로) |
| P1 타입·에디터 | ✅ 대부분 | `kind "crane"`, `rackType "asrs"`, `conveyorRole craneIn/craneOut`, 링크 `craneInfeed`/`craneOutfeed`/`aisle` + 제약, 프리셋, 플레이스홀더 크레인·랙, 상세 패널(`CraneDetails`, 랙 asrs 옵션), 저장 검증 kind. 크레인·AS/RS 랙은 GLB 가 있으면 노드에서 rig/슬롯을 읽고 없으면 플레이스홀더 (`glbRig`, `craneRigExtract`, `asrsRackExtract`) |
| P1 보류 | ⏳ | 컨베이어 P&D 스냅·링크 자동 생성, 컨베이어 `Conv_*_point` 추출(`extractConveyorPorts`), 랙 모듈 타일링, AS/RS 랙/크레인의 내비 풋프린트, 모델 노드 목록 패널, `check-glb-rig.mjs`/`gen-model-points` 섹션, 신규 링크의 에디터 색/마커, `supply` 링크와 `Robot_Supply_point` |
| P2~ | 미착수 | 다음 = P2 크레인 기구학 |


**검증 전략**: 순수 로직(기구학·WMS·추출기)은 헤드리스 단위 검증(`verify-crane.mjs`, `check-glb-rig.mjs` + 픽스처 GLB 몇 개: 정상 / 노드 누락 / 스케일 오류 / 레거시 이름), 흐름은 `flow-check.mjs --file=…` 로 픽스처 씬, 결정성은 기존 `test:determinism` 에 크레인 씬 추가.

---

## 11. 리스크

| 리스크 | 영향 | 대응 |
|--------|------|------|
| `FactorySimulator.ts` 대형 파일 + 타 작업자 동시 수정(현재 워킹트리에 미커밋 변경 존재) | 충돌 | 로직은 `domain/crane|wms|rack` 로 격리, 시뮬레이터엔 얇은 훅(`craneNet`) 만. P0 리팩터는 작은 PR 로 먼저 머지 |
| 슬롯 전역 상수 → 인스턴스별 전환(P0) 시 회귀 | 기존 템플릿 결과 변동 | KPI/로그 스냅샷 비교, 고정 랙은 기존 코드 경로 유지 |
| AMR 덱 형식: 셔틀(고정 덱) vs 롤러 | 롤오프 불가 | 열린 질문 Q1. 기본 가정 = 롤러 탑(`ship` 역할 재사용) |
| 크레인 P&D 주변 AMR 내비/교통(컨베이어 정차 자세, 보행/대기 영역) | 정체/데드락 | P&D 정차 자세를 `outboundPose` 와 동일 규칙으로, 크레인/랙/컨베이어를 `floorRackCircles`·`propObstacles` 장애물에 등록 |
| 결정성 깨짐(실시간/비시드 랜덤, 스텝 의존 적분) | `test:determinism` 실패 | 구간 계획 + 경과시간 샘플링, 시드 랜덤, 동률 id 정렬 |
| 성능: 슬롯 수백 개, 인스턴싱과 동적 cargo 혼재 | FPS 저하 | 랙 정적 `InstancedMesh`, cargo 는 점유 슬롯만 생성, 크레인은 단일 인스턴스(비인스턴싱) |
| GLB 규약 위반/모델러 오해 | 교체 시 재작업 | 9.2 를 모델러용 단독 문서로, `check-glb-rig` 로 인수 검사, 픽스처 샘플 GLB 제공(플레이스홀더를 GLB 로 내보내 참고용으로 줄 수도 있음) |
| 선택 GLB 가 시작 로드 목록에 들어가면 "모델을 불러오지 못했습니다" 오버레이 유발 | UX | 9.1-4: `MODEL_URLS` 제외, 자체 에러 경계 + 플레이스홀더 |
| 템플릿 04/05 변경 금지 | — | 신규 템플릿(11)만 추가, 검증 목록에서 04/05 해시 고정 |
| 기존 지게차/AGV 흐름과 공존 시 우선순위 | 혼선 | "씬에 crane 존재" 로 분기, 혼합 씬은 P6 이후 |

---

## 12. 결정 사항과 열린 질문

### 12.1 사용자 결정 (2026-11-27)

사용자 답변을 정리한 것이다. **확정**은 설계·구현에 바로 반영했고, **미확정**은 임시 기본값 + 설정으로 두고 확인되면 교체한다.

| # | 항목 | 상태 | 결정 / 임시 처리 | 반영 위치 |
|---|------|:---:|------------------|-----------|
| 1 | AMR 덱 | 확정 | 입고 시 **롤러 탑 AMR 이 팔레트를 받아서 싣고 있다가**, 크레인 입고 컨베이어로 **롤러로 밀어 넣는다** (`amrRole: "ship"` 롤러 탑 재사용, 새 역할 불필요). 셔틀(고정 덱) AMR 은 이 흐름에 쓰지 않는다 | 0장 D3, 4장, 5장 |
| 2 | P&D 배치 | 확정 | 입고·출고 P&D 컨베이어를 **통로 양 끝으로 나눠서** 둔다 (한 컨베이어 양방향 겸용 안 함). 크레인 rig 기본값: `pdIn` = 레일 시작 끝, `pdOut` = 레일 반대 끝 | 2장, 3.3, 9.2 |
| 3 | 랙 구성 | **미확정** | 사용자도 "랙 하나에 두 개가 있는 것 같다" 수준. **통로당 랙 줄 수·깊이를 설정**으로 둔다. 기본값 = 통로당 2줄(마주 보는 랙 2개 오브젝트), 1-deep, 크레인 1대/통로. 크레인 설정 `craneRackLines`(1｜2), 랙 설정 `asrsDepth`(1｜2) | 3.1, 3.2 |
| 4 | 속도·가속 | **미확정** | 장비 사양 모름. 3.2 의 값을 **임시 상수**(`constants/crane.ts`, 한글 주석)로 두고 상세 패널에서 조정. 포크 비대칭 스트로크(`Reach_Neg`)도 미확인 → 기본은 대칭 ±X | 3.2, `CRANE_DEFAULTS` |
| 5 | 크레인 역할 | 확정 | 크레인은 **랙에 팔레트를 넣고 빼는 용도로만** 쓴다. 이 흐름에 **지게차·AGV·Rack_m 을 섞지 않는다** — AS/RS 랙은 지게차 `store`·AMR `deliver` 링크를 거부하고(`linkConstraints.ts` 구현됨), 시뮬레이터의 지게차용 랙 목록(`FactorySimulator.racks`)에서도 제외한다. 기존 템플릿의 고정 랙/Rack_m 흐름은 그대로 | 5장, 3.1, 4장 |
| 6 | **출고 후 공급 (신규)** | 확정(개요) | 크레인이 꺼내 출고 컨베이어에 놓은 팔레트는 **AMR 이 출고 컨베이어에서 받아(`feed`) 작업 중인 로봇 근처로 가서 부품을 제공**한다 (라인사이드 공급). 크레인 자체는 로봇과 상호작용하지 않는다. 세부(공급 지점 위치, 팔레트 반납 등)는 12.2 | 4장 `supply` 링크, 5장, 9.2 F |

### 12.2 남은 열린 질문

1. **랙 구성 확인**: 통로당 랙 2줄(양쪽) 맞는지, 1-deep 로 시작해도 되는지, 크레인 1대/통로 가정이 맞는지 (임시 기본값으로 진행 중, 12.1 #3).
2. **속도/가속·포크**: 실제 장비 사양(현장 자료)이 생기면 `CRANE_DEFAULTS` 만 교체. 포크가 한쪽만 뻗는 구조인지(양방향 텔레스코픽 가정이 맞는지) 확인.
3. **팔레트 방향**: 포크 축(X)과 팔레트의 긴 변 방향(기존 `palletTurn` 규칙)을 어떻게 정할지.
4. **WMS 기본 정책**: 입고 `nearest`/출고 `fifo` 로 충분한지, ABC(회전율) 구역화 필요 여부.
5. **WMS 설정 위치**: 크레인 설정 vs 랙 설정 vs 씬 전역 (한 통로에 크레인 1대이므로 크레인 쪽 제안).
6. **포트 핸드셰이크**: 컨베이어 센서/스토퍼 모델링 수준(단순 `ready` 플래그로 충분한지).
7. **모델 파일명/접두사**: `StackerCrane.glb`, `Rack_AS.glb`, `CraneConveyor.glb`, 노드 접두사(`Crane_`, `Rack_`, `Conv_`) 확정 — 모델러와 합의 후 `rigNames.ts` 에 반영. 로봇 측 `Robot_Supply_point` 이름도 함께.
8. **gen 스크립트의 TS 공유 방식**: `ts.transpile`(verify-ik 선례) vs vite 서버(pick-sim 선례) vs 규칙을 `.mjs` 로 두고 TS 에서 import.
9. **자동 레이아웃**(`autoLayout.ts`, `designRules.ts`)에서 크레인/AS/RS 를 배제할지 지원할지 (현재: 배제, 수동 배치만).
10. **공급 지점 세부 (신규)**: ① 로봇마다 공급 지점이 하나인지(여러 방향 허용?), ② 로봇 기준 어느 쪽·몇 m 앞인지(모델에 `Robot_Supply_point` 를 둘지, 없으면 로봇 도달 반경 앞 계산값 사용), ③ 공급한 팔레트를 AMR 이 기다렸다 되가져가는지/두고 가는지, ④ 로봇이 부품을 어떻게 쓰는지(기존 `load`/`depalletize` 와 연결할지, 시각 효과만 둘지), ⑤ 공급 요청의 주체(로봇 수요 vs 크레인 출고 수요).
11. **모델 노드 패널/스냅**: 컨베이어 P&D 자동 스냅·링크 자동 생성을 P1 후속으로 할지 P3 에 넣을지.
