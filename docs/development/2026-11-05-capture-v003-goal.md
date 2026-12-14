# Capture 0.0.3 실행 프롬프트와 Goal

설정일: 2026-11-05 KST. Goal 상태: active로 생성. 문서 상태와 실제 Goal 상태는 별도이며 최종 판정은 Goal 도구의 현재 상태를 따른다.

실행 중 사용자 승인 보완: 이미지 워터마크의 MIME 위장 GIF를 재현한 뒤, 사용자는 ‘검증된 형식 판별 의존성 추가를 허용하고 기존 기능 범위 유지’를 선택했다. 이 후속 승인이 아래 최초 프롬프트와 Goal 원문의 ‘의존성 추가 없음’을 해당 목적에 한해 대체한다. magic-bytes.js 1.13.1(MIT, 전이 의존성 없음) 하나를 고정하고 라이선스·생성물 무결성·브라우저 검증을 추가한다. Goal 도구는 objective 수정 기능이 없어 최초 목적 문구는 보존되며 실행은 이 후속 승인을 함께 따른다.

## 실행 프롬프트

Comins Capture 0.0.3의 로컬 구현 및 검증을 완료한다. 범위 기준은 [0.0.3 재구성안](2026-11-05-capture-v003-scope.md)이다. snapshot 출력별 strict in-bounds crop, 텍스트 또는 PNG/JPEG/WebP Blob 워터마크 하나, capture 시 선택자 기반 하위 요소 제외(레이아웃 자리 유지), Playground와 한영 조합 예제를 구현한다.

먼저 요소 제외의 상세 계약과 기존 crop/워터마크 계획을 정합화한다. 원본 DOM·snapshot 불변성, 기존 출력/meta 호환, 리소스 default-deny·검증·수명·한도를 유지한다. 엔진 교체·의존성 추가·폼/스크롤/Canvas 입력 지원 확대·긴 이미지·OCR·이미지 워터마크 제거는 하지 않는다. 구현 전 의미 있는 회귀 테스트의 실패를 확인하고 최소 변경으로 통과시킨다.

관련 전체 verify·research·변경분 보안·설치 Chrome 및 native Safari 검증을 수행한다. 성공·실패·환경 차단·미실행을 구분하고, 새로운 기능 조합과 기존 경로 호환을 확인한다. WebKit으로 native Safari를 대체하지 않는다. 필수 인수 조건이 충족된 경우에만 Goal을 complete로 표시한다.

실행 증거와 미해결 사항을 [작업 기록](../worklogs/2026-11-05-v003.md)에 남긴다. 원격 push·PR/merge·publish·배포·파괴적 작업은 수행하지 않는다. 공개 출시 완료를 주장하지 않는다.

## 실행 기준

- 사용자 승인: 이번 대화의 ‘프롬프트를 작성하고 goal로 설정해서 0.0.3 작업을 시작한다’는 요청이 로컬 실행 승인이다. 기존 설계의 ‘구현 승인 전’ 문구는 이 승인보다 오래된 기록이다.
- Contract: 공식 immutable `c1ea9cb08edeecc3912b0d32fc17736f5ad3d006`의 v1.11을 이번 대화에서 확인했다. Governance 현재 v1.13을 자동 채택하지 않는다.
- 기존 checkout `codex-governance-v111`에서 진행하며 기존 미추적 조사/설계 문서 4개를 보존한다. 불필요한 worktree·브랜치·commit은 만들지 않는다.
- 출력 변환은 global_worker Sol 6.1/medium, 최종 독립 리뷰는 global_reviewer Sol 6.1/high를 사용한다. 주 세션 모델이 역할명만으로 변경된다고 주장하지 않는다.
- 최초 기준은 신규 외부 의존성·에셋 복제 없음이었으며, 위 후속 승인에 따라 magic-bytes.js 한 개의 private runtime 공급만 예외로 추가했다. 고정 엔진·법적 고지·provenance 검증은 유지하고 더 높은 Contract를 자동 채택하지 않는다.

## 체크리스트

- [x] 실행 프롬프트 기록 및 active Goal 생성.
- [x] baseline `npm run verify`: unit 84, consumer 6, type/build/licenses/docs PASS.
- [x] 요소 제외 상세 계약·실패 회귀 확정.
- [x] crop·워터마크 구현 및 집중 회귀.
- [x] 요소 제외 구현 및 집중 회귀.
- [x] Playground·한영 예제·0.0.3 버전/문서 정합화.
- [x] 최종 verify·research·보안·독립 리뷰.
- [ ] Chrome 및 native Safari 인수와 증거 보존.
- [ ] 필수 인수 조건을 대조하여 실제 Goal 완료 여부 판정.

현재 로컬 구현과 실행 가능한 검증은 통과했으나 native Safari는 Mac 잠금·사용자 해제 불가로 미실행이다. 최초 실행과 두 후속 Goal 턴에서 동일 차단을 확인하여 실제 Goal을 blocked로 전환했다. complete로 표시하지 않았다. 게시·배포·원격 CI는 실행하지 않았다. Mac 잠금 해제 후 재개 시 동일 소스의 native Safari 인수부터 수행한다.
