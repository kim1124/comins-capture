# Capture 0.0.3 완료 기준 대조

최신 실제 Goal 상태: blocked. 최초 실행과 두 후속 Goal 턴에서 native Safari 접근이 동일한 Mac 잠금으로 차단됨을 확인했다. source/consumer147파일과 dist52파일은 마지막 검증 manifest와 동일하다. 아래 active 조회는 이전 대조 시점 기록이다. 사용자 잠금 해제 전 추가로 실행할 필수 검증이 없어 Goal을 complete로 처리하지 않고 blocked로 전환했다.

2026-11-05 KST. 판정: 로컬 구현·실행 가능한 검증은 충족, native Safari 인수는 미충족. 전체 Goal은 완료하지 않는다. 기준은 [Goal](2026-11-05-capture-v003-goal.md), [현재 범위](2026-11-05-capture-v003-scope.md), [crop/워터마크 설계](../superpowers/specs/2026-10-25-capture-v003-watermark-crop-design.md), [요소 제외 설계](../superpowers/specs/2026-11-05-capture-v003-exclusion-design.md)다.

## 요구사항별 근거

| 요구사항·산출물 | 판정 | 현재 근거 |
|---|---|---|
| 실행 프롬프트·실제 Goal | 충족 | Goal 문서 저장, 도구 조회 active. 이미지 형식 판별 의존성 추가의 후속 사용자 승인은 원래 의존성0 제한에 우선 |
| crop 좌표·경계·소수·단위·fit·용지 | 로컬 충족 | geometry/types unit, crop-watermark ChromeDPR1/2와 WebKitDPR2 각20개; 독립 ROI exact 및 원본 줄배치 유지. native Safari는 아래 별도 미충족 |
| 단일 text/Blob 워터마크·위치/비율·crop 후 합성 | 로컬 충족 | 정규화·문자/숫자/Blob 검증 unit, final-resolution overlay 및 SVG/PNG/Canvas parity. JPEG/WebP는 native encoder 지원을 전제로 MIME·입력Canvas·box 검증 |
| PNG/JPEG/WebP 입력·잘못된 MIME 거부 | 로컬 충족 | image-format-positives.json 및 webkit-webp-input.json. 실제 source prefix 분류와 native decode, GIF를 PNG로 선언한 거부 회귀. 완전한 binary/polyglot 검사로 확대하지 않음 |
| 선택자 제외·자리 유지·원문 잔존 방지 | 로컬 충족 | exclusion 각12개, 원본·주변pixels exact·exclusive image/pseudo 제거·동일 비제외텍스트 유지·root/inline/flex/class충돌 거부. 지원 범위는 설계의 독립 block/BFC 문맥 |
| 원본 DOM·불변 snapshot·옵션 복사 | 충족 | snapshot-transforms unit, source textRuns/DOM 불변 browser 조건, capture exclude ready 전 복사, clean→marked→clean 독립 예제 |
| default-deny·전체 입력/SVG 검증 | 충족 | 미지원 입력/제외 이미지 정책 비우회, 기존 verifySvg allowlist 불변, 보안43검사 및 diff scan18surface. 모듈이 사용자 resolver 자체를 sandbox하지는 않음 |
| 취소·timeout·dispose·BUSY·한도·임시 자원 정리 | 로컬 충족 | prepare/overlay decode의 abort/timeout/dispose6조건, 각 단계 Canvas0정리·drain lease, unit98 및 기존 소유권 검사. 장기heap/GPU 무누수 보증 아님 |
| 기존 기능 미사용 및 null/opacity0 호환 | 충족 | baseline-chrome-dpr1/2.json: 정확0.0.2artifact 대비 기존 bytes/pixels/meta key shape. PNG/SVG null0는 신규fixture, JPEG/WebP는 zero-lossy-parity.json의 지원 인코더15조건PASS; WebKitWebP 출력 미지원skip1 |
| Playground crop·종류/file·위치 프리셋·크기비율·취소/reset·code | 충족 | 명시Task5의 누락된 위치/크기 입력을 이번 후속에서 보완. playground unit4PASS 및 실제 image-file PNG/SVG+crop+exclude+center, 잘못된 GIF, URL2생성/2해제, 원본불변5검사PASS |
| 독립 예제·한영 안내 | 충족 | exportWatermarkedCrop(target,image?)는 cleanBefore→text→optional image→cleanAfter 후 finally dispose. actual Chrome optional image 유/무2PASS 및 clean bytes동일. 문서10쌍생성/검사PASS |
| package/lock0.0.3·공개타입·SSR·실제tarball 소비 | 충족 | root runtime export3개 유지, type/consumer6, React/Vue/SvelteSSR, Chrome/WebKit각4framework 출력·dispose·취소·재마운트PASS. 새 예제/Playground는 package file 목록 밖이며 library bytes는 동결과 동일 |
| source/test/dist 및 공급·라이선스 증거 | 충족 | continuation-manifest.json에 source/consumer147파일+dist52파일. 고정엔진과 classifier원본4파일/License/provenance gatePASS. 이전 보안동결manifest138파일은 별도 보존 |
| verify/research/security·독립리뷰 | 충족 | 최신verify98unit/6consumer/type/build/license/docsPASS. research46PASS, security43PASS, 독립high R1/R2/R3종결 및 후속UI3파일review차단0 |
| canonical 변경분 보안scan | 지정 snapshot 충족 | scan8110f383-c2f3-4db1-968d-0f26aa771d54 complete,18개authoritative source/config/tooling 후보0. 그 뒤 UI옵션전달3파일과 독립예제/문서후속은 별도review·테스트이며 원래scan의 immutable digest로 덮지 않음. renderer/검증/공급 소스는 불변 |
| native Safari 신규 기능·기존4pixel 재현·대표 출력 인수 | **미충족** | CUA재조회도 Mac locked, 사용자현재해제불가. 실행 중인 Safari검증 job은 없고 재현·인수 결과 없음. WebKit을 native 증거로 대체하지 않음 |
| 공개 출시/원격작업 | 미실행, 이번 로컬Goal의 게시 산출물 아님 | push·PR/merge·publish·배포·원격CI·출시canonicalartifact확정 없음. 0.0.2예외 승계 없음 |

## 현재 상태와 재개 지점

이전 Goal 턴은 구현·검증을 추가한 진전이었다. 이번 후속은 상세 계획의 Playground 위치/크기 조절과 독립 예제 순서 누락을 보완하고, 파일 입력 UI·지원 손실 인코더의 null0 비교를 새로 검증한 진전이다. native Safari 차단은 유지되며 전체 완료를 증명하지 못했다. 사용자의 잠금 해제 또는 native Safari 접근 가능 상태가 생기면 동일 소스/fixture의 native 검증과 source hash 대조부터 재개한다. 브라우저 보안·OS 설정을 바꾸거나 잠금/인증을 우회하지 않는다.

세부 실행 이력은 [작업 기록](../worklogs/2026-11-05-v003.md)에 유지한다. 이미 통과한 불변 library 영역의 전체 게이트를 새로운 근거 없이 반복하지 않는다.
