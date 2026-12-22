# Capture 출력 변환과 자원 제한

- **작업일:** 2026-12-15 KST
- **기준:** `com-capture-transforms-0.0.3`, `32297e1` 위 로컬 미커밋 변경
- **상태:** 로컬 구현 및 영향 검증, native Safari·연구 인수 별도

준비본 `bad078d`의 출력 변환과 제한된 block 제외를 최신 main 위에 선별 이식했다. 패키지와 lockfile 버전은 0.0.2를 유지하고 게시·원격 쓰기는 수행하지 않았다.

## 변경

- 래스터 crop, 텍스트·이미지 워터마크, 제한된 독립 block 제외 및 실행 예제를 이식했다. SnapDOM 3.2.0을 유지했다.
- SVG 문자열과 SVG Blob의 crop을 `INVALID_OPTIONS/output`으로 거부한다. 공개 타입도 crop을 허용하지 않는다. 내부 래스터 합성 및 crop 없는 SVG는 유지한다.
- `crypto.randomUUID`가 없는 HTTP 컨텍스트에서는 `getRandomValues`로 UUID v4를 생성한다.
- XML 1.0 금지 문자 U+FFFE/U+FFFF를 거부한다. DOMRect 직접 입력은 거부하며 일반 source-local 객체로 바꾸는 예제를 한영 가이드에 추가했다.
- 제외 노드 소유 관계를 preorder 한 번으로 구하고 SVG node ref와 남은 class를 인덱싱했다. 4,000개 제외의 pairwise contains 탐색을 금지하는 회귀를 추가했다. 중복 SVG ref 오류 계약은 유지한다.
- 개별 16,000,000 bytes·전체 64,000,000 bytes는 cache hit를 포함해 참조별 합산한다. Content-Length와 스트림 누적 크기를 확인하고 초과·취소 시 reader를 cancel한다. resolver/memory Blob 크기도 준비 전에 검사한다.
- magic-bytes.js 1.13.1의 고정 원본 해시, MIT 고지·라이선스·provenance, 내부 ESM 공급 경계를 이식했다. 배포 워크플로는 변경하지 않았다.
- README, 한영 출력/API/자원/Playground 가이드, 생성 국문, SECURITY, CHANGELOG를 정합화했다.

## 교차 검토 후 수정

- C08의 SVG 옵션 접근자에서 기존 crop 읽기 3회로 값이 달라질 수 있었다. 출력별로 한 번 읽은 값을 기하 계산과 메타데이터에 함께 사용하며 SVG 기하 단계에서도 crop을 거부한다.
- C11은 공통 조상 100개 아래 1,000개와 4,000개에서 스타일 조회가 각각 102,000회와 408,000회였다. 검증을 통과한 부모를 재사용하고 SVG 노드 인덱스를 확인과 제거에 공유한다. 제외 텍스트는 참조 집합으로 판정한다. 수정 뒤 스타일 조회는 각 노드 수 이하이며 SVG 식별자 조회는 각각 한 번이다.
- C12는 DOM에서 같은 URL을 묶을 때 참조 수를 보존한다. 전송과 디코딩은 재사용하며 읽기 한도와 준비 단계 총량은 참조 횟수만큼 계산한다. 동일한 이미지 5개에 각 16,000,000바이트인 경우 리졸버가 한 번 실행되고 디코딩 전에 거부된다.

## 검증

| 검사 | 결과 | 범위 |
|---|---|---|
| `npm run verify` | PASS | 타입·빌드, unit 111, consumer 6, 라이선스, 문서 42·언어 쌍 10 |
| `node --test test/security/*.test.mjs` 해당 실행 | PASS 43 | 통합 테스트와 함께 실행한 45개 중 보안 43개 통과 |
| HTTP integration | PASS 2 | 최초 sandbox `listen EPERM` 뒤 허용 환경에서 실패 2개만 재실행 |
| 설치 Chrome, DPR 1·2 | PASS | 각각 출력 22, 제외·용량 13, HeadlessChrome 158 |
| WebKit 2405, DPR 1 | PASS | 출력 22, 제외·용량 13, native Safari 증거 아님 |
| 비보안 HTTP 컨텍스트 | PASS | `isSecureContext=false`, `randomUUID` 없음, 공개 capture/Canvas 100×50, UUID v4 |
| `git diff --check` | PASS | staged 및 unresolved merge 항목 없음 |
| `com-check` | 설정 없음 | `.agents/com.json` 명령이 없어 저장소 필수 명령을 직접 실행 |
| `npm run test:research` | PASS 46 (상위 담당 결과) | clean worktree에서는 ignored 파일 누락으로 실패. 원본 자료 선별 복사 후 42 통과, 누락 스크린샷 4건 보충 후 영향 4개 파일 8 통과로 합산 46 통과 |

브라우저 JSON·스크린샷과 재실행 스크립트는 로컬 `output/verification/2026-12-15/`에 보존한다. 초기 exclusion fixture의 SVG crop 성공 기대를 새 거부 계약과 분리하여 래스터 조합·일반 SVG 원문 제거를 검증했다. HTTP fixture 첫 실행의 `.mjs` 라우트 차단은 fixture를 고쳐 해결했으며 제품 결함으로 분류하지 않는다.

## 잔여 리스크

- 연구 테스트는 원본 워크트리의 Git ignored `output/research/engine-contract/`와 `output/playwright/workbench/` 자료에 의존한다. 원본 자료를 수정하거나 테스트를 약화하지 않았다. 상위 담당이 자료 선별 복사와 실패 항목 재검증을 완료하여 합산 46 통과를 전달했다. 이 수치는 본 작업자의 직접 실행 결과와 구분한다.
- native Safari 및 독립 교차 리뷰는 상위 담당 범위다. Safari 자동화 비활성 및 화면 잠금으로 native Safari 실행을 보류했다. 이를 WebKit 지원 증거로 대체하지 않는다.
- 4,000개 제외 회귀는 반복 전체 탐색 제거를 검증한다. 동일 장비의 전체 캡처 시간 개선 배율은 측정하지 않았다.
- resolver가 이미 할당한 메모리, 전송 내부 버퍼, 이미지 decoder 내부 선할당은 byte limit이 제한하지 않는다.
- 기존 G1–G4 및 실제 게시 인수는 이번 영향 회귀만으로 완료되지 않는다.

## 실제 Safari CSS 배경 첫 출력

- 설치된 macOS Safari 27.2 DPR 2에서 1,000×1,000 PNG 배경을 100×100으로 캡처했다. 원본 SVG에 불투명 PNG가 있었지만 첫 Canvas의 10,000픽셀이 전부 투명했다. 같은 SVG Image를 즉시 다시 그려도 누락됐고 후속 프레임에서는 복구됐다. 이미 반환된 Canvas는 계속 투명했다.
- 새 데이터로 만든 PNG 기본 배율, JPEG 0.5배, 일부 투명한 PNG 2배가 모두 최초 출력에서 실패했다. 동기 디코딩용 이미지를 래스터 합성용 복사본에만 추가한 뒤 실제 Safari에서 10/10, 기존 엔진 검사 6/6 통과를 확인했다.
- 후속 구현은 인라인과 스타일 규칙에서 CSS 배경에 쓰인 검증된 이미지 URI만 중복 없이 수집한다. clip-path 지원 시 위치가 고정된 1픽셀 XHTML 이미지의 기여 영역을 전부 잘라내고 동일 리소스의 동기 디코딩을 요청한다. 라이브 DOM·공개 SVG는 수정하지 않는다. 추가 대기와 네트워크 요청은 없다. 내부 래스터 문자열에는 고유 배경 URI가 한 번씩 더 포함돼 큰 배경에서 일시적인 메모리 비용이 생긴다.
- 최종 회귀는 2배 여백, 반복·서로 다른 배경을 가진 네 패널, 공개 SVG 격리도 확인한다. 모듈별 최종 검증과 원본 근거는 상위 작업공간의 `docs/2026-12-15-patches/quality.md`에 기록한다.
