# Proposal

## Why

지금은 앨범 사진만 가져올 수 있다. ML Kit 문서 스캐너처럼 앱 안에서 바로 찍되, 테두리가 보이고 알아서 촬영되어야 종이 여러 장을 빠르게 처리할 수 있다.

## What Changes

- 카메라 화면을 추가하고 문서 테두리를 실시간으로 겹쳐 보여 준다.
- 문서가 잠시 안정되면 자동 촬영하고, 수동 셔터와 자동 촬영 끄기를 제공한다.
- 연속으로 여러 장 찍은 뒤 기존 편집·내보내기 화면으로 넘긴다.
- 카메라를 쓸 수 없으면 이유를 알리고 사진 선택을 안내한다.

범위에서 제외: 플래시·확대·수동 초점, 기본 카메라 앱 수준의 고해상도 정지 촬영.

## Capabilities

### New Capabilities
- `camera-capture`: 카메라 미리보기에서 문서를 검출하고 자동 또는 수동으로 연속 촬영

### Modified Capabilities

없음. 찍은 사진은 `add-web-document-scanner`의 처리·편집·내보내기 동작을 그대로 따른다.

## Impact

- `src/`의 검출 Worker 통신(`protocol.ts`, `worker.ts`, `queue.ts`), 화면(`main.ts`, `index.html`, `style.css`), 새 카메라 모듈.
- 브라우저 카메라 권한이 필요하다(HTTPS). 새 의존성은 없다.
- 선행: `add-web-document-scanner`(배포됨, 실기기 확인 작업 3개가 남아 있음).
