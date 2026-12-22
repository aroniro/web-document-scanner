# Proposal

## Why

ML Kit 문서 스캐너의 경험(자동 테두리 검출, 보정, 편집, PDF/JPEG 저장)을 설치 없이 웹에서 쓰고 싶다. 특히 앨범에서 사진 여러 장을 고르면 한 장씩 손대지 않아도 착착 스캔되어야 한다.

## What Changes

- 폰과 PC 브라우저에서 동작하는 정적 웹앱(PWA)을 새로 만든다.
- 사진 여러 장을 선택하면 LiteRT.js와 FairScan 세그멘테이션 모델로 문서 영역을 찾고 원근 보정까지 자동으로 처리해, 끝나는 순서대로 화면에 쌓는다.
- 페이지별 모서리 수정, 회전, 필터(자동 보정·그림자 제거, 흑백 등), 순서 변경, 삭제, 페이지 추가를 제공한다.
- 결과를 여러 페이지 PDF 또는 JPEG로 저장·공유한다.
- 모든 처리는 기기 안에서 하며 사진을 서버로 보내지 않는다.
- 공개 저장소·샌드박스에 올려 모바일에서 HTTPS 주소로 시험할 수 있게 한다.

이번 범위에서 제외: 실시간 카메라 자동 촬영, 얼룩·손가락 지우기, 글자 방향 자동 인식, OCR.

## Capabilities

### New Capabilities
- `batch-scanning`: 여러 사진을 가져와 문서를 자동 검출·보정하는 일괄 처리
- `page-editing`: 스캔된 페이지의 모서리, 회전, 필터, 순서 편집
- `document-export`: 결과를 PDF/JPEG로 내보내고 공유

### Modified Capabilities

없음.

## Impact

- 빈 폴더에서 시작하는 새 프로젝트(Vite + TypeScript).
- 의존성: `@litertjs/core` 2.6.0, PDF 생성 라이브러리.
- FairScan 모델 `fairscan-segmentation-model.tflite` v1.2.0 (약 4.9MB)을 저장소에 포함한다.
- 라이선스: 모델이 GPL-3.0이므로 프로젝트 전체를 GPL-3.0으로 공개한다.
