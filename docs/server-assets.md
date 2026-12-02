# 서버 에셋 (프로젝트별 암호화 저장)

Factory Simulator Server에서 받은 모델을 앱이 어떻게 저장하고 여는지 정리합니다. 서버 쪽 API는 서버 저장소 `README.md`를 보세요.

## 저장 위치

| 무엇 | 어디 | 비고 |
| --- | --- | --- |
| 받은 모델 | `<프로젝트>\Assets\<에셋ID>@<버전>\model.bin` | AES-256-GCM 암호화. 평문 `model.glb`는 디스크에 쓰지 않는다 |
| 받은 썸네일 | `<프로젝트>\Assets\<에셋ID>@<버전>\thumbnail.*` | 평문 |
| 받은 정보 | `<프로젝트>\Assets\<에셋ID>@<버전>\meta.json` | `source: "server"`, `projectId`, `accountId`, `keyId`, `sha256`(평문 GLB 해시) 등 |
| 카탈로그 썸네일 캐시 | `문서\Grapicar\Simulator\Cache\thumbnails\<회사>\<id>@<version>.<rev>.*` | Download 패널용. 프로젝트와 무관 |
| 에셋 키 | `문서\Grapicar\Simulator\asset-keys.bin` | safeStorage 로 암호화. 로그아웃하면 지운다 |

- 받은 에셋은 **그 프로젝트에서만** 쓴다. 다른 프로젝트에서 받은 에셋은 Assets 패널에 보이지 않고, 배치돼 있어도 기본 모델로 그린다. Download 패널에서 다시 받아야 한다.
- 예전 공용 캐시 `문서\Grapicar\Simulator\Library\` 는 더 이상 쓰지 않는다. 앱이 시작할 때 앱이 만든 폴더(`meta.json` 있는 에셋 폴더, `.thumbnails`)만 지운다.

## 암호화와 키

1. 다운로드할 때 메인 프로세스가 `GET /api/assets/key`로 이번 달 키(`keyId`, 32 bytes, `expiresAt`)를 받는다. 서버가 거절하면 받지 않는다.
2. 서버 응답 스트림을 바로 AES-256-GCM으로 암호화해 `model.bin`에 쓴다. 형식은 `"GSAE" | 버전(1) | IV(12) | 암호문 | 태그(16)`.
3. AAD는 `factory-simulator-asset/v1`, 프로젝트 id(`project.json`의 `id`), `<에셋ID>@<버전>`, `keyId`를 줄바꿈으로 이은 값이다. 파일을 다른 프로젝트로 복사하거나 다른 에셋 이름으로 바꾸면 복호화에 실패한다.
4. 평문 SHA-256이 서버 `fileRev`와 다르면 저장하지 않는다.

키는 `asset-keys.bin`에 `expiresAt`(발급 후 7일)까지 두고 오프라인에서도 쓴다. 지나면 서버에서 같은 `keyId`로 다시 받는다(로그인 필요). 서버가 401·403을 주면 저장된 키를 지우고, 모델은 열리지 않아 모델 로드 실패로 보인다. 다른 계정으로 받은 폴더도 열지 않는다.

## 렌더러에서 여는 방법

- URL: `simulator-asset://project/<scope>/<에셋ID>@<버전>/model.glb?v=<sha256 앞 12자>`
- `<scope>`는 `electron/main.cjs`가 편집기 창마다 만드는 임의 토큰(`--simulator-asset-scope=`)이다. 메인은 이 토큰으로 그 창에 열린 프로젝트 폴더만 찾고, 그 `Assets` 폴더 밖은 열지 않는다. 창이 닫히면 토큰도 무효다.
- 메인은 `model.bin`을 메모리에서 복호화해 `model/gltf-binary`로 내준다. 렌더러는 토큰이나 원본 파일 경로를 모른다.
- 배치된 설비는 `useServerAssetModelUrl(ref)`를 쓴다. 이 프로젝트에 받은 에셋일 때만 URL을 주고, 아니면 기본 모델로 그렸다가 받으면 다시 그린다.

## 프로젝트 manifest

`project.json`의 `assets`에 `{ id, version, sha256, keyId }`를 저장할 때 기록한다(`sha256`·`keyId`는 받은 폴더의 `meta.json`에서). 편집기를 열면 manifest와 지금 장면의 서버 에셋을 프로젝트 `Assets` 폴더·서버 목록과 비교해, 없거나 해시가 다른 것을 Download 패널 상단에 보여 주고 레일 Download 버튼에 점을 띄운다. "모두 받기"로 한 번에 받는다.

## 개발자 도구

배포 빌드(`app.isPackaged`)에서는 모든 창의 `webPreferences.devTools`가 꺼지고, View 메뉴에서 Toggle Developer Tools를 빼고, F12·Ctrl+Shift+I/J/C를 막는다. 개발 중에는 그대로 열 수 있다. 다운로드는 메인 프로세스에서만 하므로 렌더러 네트워크 탭에는 토큰·파일이 보이지 않는다.

화면에 그리려면 GPU에 올려야 하므로 메모리·GPU 덤프까지 막을 수는 없다. 그 부분은 계약·라이선스로 다룬다.

## 프로젝트를 열 때 미리 받기 (스플래시)

편집기 창이 프로젝트를 열면 장면을 올리기 전에 `server:assets-prepare`(`prepareProjectAssets`, `electron/serverClient.cjs`)가 돈다.

1. `manifest.assets` 와 장면에 배치된 서버 에셋(`settings.serverAsset`)을 합쳐 목록을 만든다.
2. 각 에셋이 이 프로젝트 `Assets/<id>@<version>` 에 있는지, 평문 해시가 서버 `fileRev` 와 같은지, 키를 구할 수 있고 실제로 복호화되는지 확인한다.
3. 없거나 바뀌었거나 깨진 것만 서버에서 받는다(키도 이때 받는다). 진행은 스플래시 문구로 `에셋 확인 중 (2/5)` → `에셋 받는 중 (2/5)` 로 나온다.
4. 끝나면 받은 에셋 목록을 다시 읽고(`reloadCache`) 편집기를 띄우므로 첫 프레임부터 받은 모델이 그려진다.

오프라인·로그인 없음·서버가 키를 거절하면 막지 않는다. 못 받은 에셋은 `useServerAssetStore.unusable` 로 표시되고, 장면의 그 설비는 기본 모델로 바꿔 그리지 않고 자리 표시 상자(주황 와이어 상자)로 남는다. Download 패널 위쪽에도 안내가 나온다.
스플래시는 준비가 끝날 때까지(최대 90초) 완료로 넘어가지 않는다 (`useAssetPrepareStore`).


### 유실된 에셋 대화상자

준비가 끝났는데도 장면에 쓰는 에셋을 쓸 수 없으면(오프라인·서버 거절·복호화 실패·없음) 프로젝트를 열 때 한 번 `유실된 에셋` 대화상자(`LostAssetsDialog`)가 에셋 이름·id 와 사용 설비 수를 보여 준다.

- `장면에서 제외`: 그 설비를 메모리의 장면에서 보통 삭제 경로(`removeMany`, 되돌리기 가능)로 지우고 프로젝트를 저장 필요로 표시한다. 프로젝트 파일은 저장하기 전까지 바뀌지 않는다.
- `남겨두기`(Esc 포함): 설비를 자리 표시 상자로 두고, 나중에 Download 에서 받으면 모델이 다시 나타난다.
- 시뮬레이션(Play)은 로봇암·스캐너 같은 설비가 모델 정보로 동작하므로, 못 받은 에셋은 기본 모델로 계속 실행한다.

### 받은 에셋 삭제

Assets 패널 카드를 우클릭 → `삭제`. 장면에서 이 에셋(어느 버전이든)을 쓰는 설비가 있으면 `사용 중인 에셋` 확인창이 뜨고, 삭제하면 `Assets/<id>@<version>` 파일과 그 설비를 함께 지운다(설비는 되돌리기로 복구 가능). 쓰는 설비가 없으면 기존 확인창으로 파일만 지운다.

## Assets 패널

일렉트론에서는 이 프로젝트에 받은 서버 에셋만 카드로 보인다. 내장 모델 카드는 보이지 않으며, 바닥/벽 그리기 도구만 남는다.
받은 에셋이 하나도 없으면 "서버에서 에셋을 받아주세요." 와 `바로가기`(Download 패널 열기) 버튼이 나온다. 서버 API 가 없는 웹 미리보기는 내장 카드를 그대로 쓴다.