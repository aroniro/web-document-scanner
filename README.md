# 문서 스캐너

앨범에서 사진 여러 장을 고르면 문서 영역을 찾아 펴고, 편집해서 PDF/JPEG로 저장하는 웹앱입니다.
모든 처리는 브라우저 안에서 하며 사진을 서버로 보내지 않습니다.

스캔한 페이지는 기기 안(IndexedDB)에 임시 저장되어 새로고침해도 남습니다. 카메라로 찍은 사진은 "완료"를 누르기 전에도 저장됩니다. 지우려면 "선택"에서 삭제하세요.
여러 장을 JPEG로 저장하면 폰에서는 공유 창이, 그 밖에는 ZIP 다운로드가 열립니다.
PDF는 A4 크기로 만듭니다. 파일 이름을 정하고 "작은 용량"으로 줄일 수 있습니다. 사진을 길게 눌러 끌면 순서가 바뀌고, 크게 보기에서 그 쪽의 필터만 바꿀 수 있습니다. 배포된 주소는 처음 열어 준비가 끝난 뒤부터 인터넷 없이도 쓸 수 있습니다.
페이지를 누르면 크게 보고 확대할 수 있고, 거기서 회전, 모서리 수정, 순서 이동, 삭제를 합니다. 필터는 고르는 즉시 모든 쪽에 적용됩니다.
여러 쪽을 고치려면 "선택"을 누르거나 사진을 길게 누릅니다. 고른 쪽만 삭제, 회전, 저장, 공유할 수 있습니다.
카메라 화면 왼쪽 아래의 작은 사진을 누르면 방금 찍은 것을 확인하고 지울 수 있습니다.

## 카메라 촬영

"카메라"를 누르면 문서 테두리가 실시간으로 표시되고, 약 0.7초 안정되면 자동으로 찍습니다.
"완료"를 누르면 찍은 순서대로 페이지에 추가됩니다. 자동을 끄고 셔터 버튼만 쓸 수도 있습니다.

- HTTPS 주소(또는 localhost)에서만 카메라를 쓸 수 있습니다.
- 영상 프레임을 저장하므로 기본 카메라 앱 사진보다 해상도가 낮을 수 있습니다.
- 플래시, 확대, 초점 조절은 없습니다.
- 측정 예(폰 1대): 검출 210~230ms, 영상 2160x3860.
- 주소에 `?debug`를 붙이면 검출 시간과 영상 크기가 표시됩니다.

## 실행

```
npm install
npm run dev      # 개발 서버
npm test         # 단위 테스트
npm run build    # dist/ 생성
npm run preview  # 빌드 결과 확인
```

`?accel=wasm`을 주소에 붙이면 GPU 대신 CPU로 처리합니다.

## 배포 (GitHub Pages)

1. 공개 저장소의 `main` 브랜치에 올립니다.
2. 저장소 Settings → Pages → Source를 "GitHub Actions"로 바꿉니다.
3. Actions의 `pages` 작업이 끝나면 `https://<사용자>.github.io/<저장소>/` 를 폰에서 엽니다.

`dist/`는 다른 HTTPS 정적 호스팅에 그대로 올려도 됩니다. 폰에서는 HTTPS 주소가 필요합니다.

## 모델과 라이선스

- 세그멘테이션 모델: [fairscan-segmentation-model](https://github.com/pynicolas/fairscan-segmentation-model) v1.2.0 (GPL-3.0, `public/models/`)
- 추론: [@litertjs/core](https://www.npmjs.com/package/@litertjs/core) (Apache-2.0)
- PDF: [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT)

이 프로젝트는 GPL-3.0입니다. [LICENSE](LICENSE)를 보세요.
