# Spec Delta

## Purpose

사용자가 스캔한 페이지를 다른 곳에서 쓸 수 있는 파일로 저장하거나 공유할 수 있게 한다.

## ADDED Requirements

### Requirement: PDF 내보내기
시스템은 모든 페이지를 현재 순서와 편집 상태대로 하나의 PDF로 내보내야 한다(MUST).

#### Scenario: 여러 쪽 PDF
- **WHEN** 5쪽 문서를 PDF로 저장한다
- **THEN** 순서와 필터가 화면과 같은 5쪽 PDF가 생성된다

### Requirement: JPEG 내보내기
시스템은 페이지를 JPEG 파일로 저장할 수 있게 해야 한다(MUST).

#### Scenario: 이미지 저장
- **WHEN** 사용자가 JPEG 저장을 선택한다
- **THEN** 페이지마다 순번이 붙은 JPEG가 저장된다

### Requirement: 공유
기기가 파일 공유를 지원하면 시스템은 공유 화면을 열 수 있어야 하고(MUST), 지원하지 않으면 다운로드를 제공해야 한다(MUST).

#### Scenario: 공유 미지원
- **WHEN** 파일 공유가 없는 브라우저에서 내보낸다
- **THEN** 파일이 다운로드된다

### Requirement: 처리 중 내보내기 방지
시스템은 아직 처리 중인 페이지가 있으면 내보내기를 비활성화해야 한다(MUST).

#### Scenario: 처리 중
- **WHEN** 일괄 처리가 끝나지 않았다
- **THEN** 내보내기 버튼이 비활성 상태다
