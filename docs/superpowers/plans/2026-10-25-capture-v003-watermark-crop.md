# Capture 0.0.3 Watermark and Crop Implementation Plan

> 2026-11-05 실행 후속 승인: 이미지 형식 검증용 magic-bytes.js 1.13.1 추가가 승인되었다. 초기 의존성 0 조건을 해당 목적에 한해 대체한다. 새 `scripts/image-format-supply.mjs`/`build-image-format.mjs`, private `src/output/vendor/image-format.d.ts`, `test/unit/image-format.test.mjs`, build/license gate 및 THIRD_PARTY_NOTICES를 반영한다. `imageMimeMatches(bytes:Uint8Array,mime:string):boolean`은 검토된 외부 classifier를 감싸며 모듈 자체 binary parser는 추가하지 않는다.

> 2026-11-05 범위 변경: [범위 재구성안](../../development/2026-11-05-capture-v003-scope.md)이 전체 0.0.3 범위를 우선한다. 아래는 crop·워터마크 부분의 기존 미실행 계획이며, 새 요소 제외 기능의 상세 설계·회귀 계획을 반영하기 전에는 전체 버전 실행 계획으로 사용하지 않는다. [벤치마킹 전체 기록](../../development/2026-11-05-capture-benchmark.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. 실행 방식과 추가 agent 사용은 사용자 승인 범위 및 해당 시점 지침을 우선한다.

**Goal:** 불변 capture snapshot에서 출력별 CSS crop과 텍스트/Blob 이미지 워터마크를 조합·생략하고, Playground 및 한영 예제로 사용법을 제공한다.

**Architecture:** crop → 기존 출력 layout → 최종 해상도 watermark 순서로 합성한다. 검증 SVG의 원본 DOM 배치를 유지하며, source 검증 allowlist를 넓히지 않고 모듈 소유의 구조화 계층만 추가한다. no-feature 출력은 0.0.2 분기를 유지한다.

**Tech Stack:** TypeScript ES modules, DOM/SVG/Canvas 표준 API, SnapDOM 3.2.0 내부 adapter, node:test, 기존 TypeScript6.0.3·브라우저 fixture. 새 의존성 0개, Node>=24.

**Spec:** [0.0.3 설계안](../specs/2026-10-25-capture-v003-watermark-crop-design.md). 구현 전에 두 문서의 권고 API/정책을 검토한다. 현재는 계획 작성만 승인됐으며 아래 체크박스는 모두 미실행이다.

## Global Constraints

- 계획 GPT-6.1-Sol/high, 구현 GPT-6.1-Sol/medium, 독립 검증 GPT-6.1-Sol/high. snapshot/renderer를 공유하므로 구현 소유자1명이 순차 수행하고 단계별 fresh agent/전체scan 반복은 요구하지 않는다.
- 기준 `codex-governance-v111@6b21ba7d781fcaa4fafba4bcbabfd5c3eb212d04`, 현재 제품0.0.2 CLOSED. 다음 후보는 정확히0.0.3.
- 최신 사용자 AGENTS의 Contract v1.11을 사용한다. 공식 immutable `c1ea9cb08edeecc3912b0d32fc17736f5ad3d006` 원문을 확인했으며 v1.12 채택/보관 stash 복원은 범위 밖이다.
- 하나의 출력에 워터마크 하나; Blob PNG/JPEG/WebP만; URL/SVG/HTML 입력·rotation/repeat·웹폰트 추가 취득 없음.
- crop은 source-local CSS px, finite strict in-bounds; 소수 유지·clamp/epsilon 없음. sourceRect와 cropRect, output unit의 contentRect/watermarkRect를 구분한다.
- 최종/중간 Canvas8192변·32_000_000면적 할당 전 검사, image16_000_000 bytes, 기존 capture aggregate64_000_000 bytes 유지. natural dimension은 decode 후 검증이라는 한계도 보고한다.
- 원본 HTML layout/VerifiedSvg/source resource policy 불변, 신규 통신0. SVG는 원본 구조를 유지하고 검증된 watermark image만 data URI로 내장한다.
- 원본에 있는 워터마크 제거, 타일/전체페이지/ShadowDOM/PDF/partial·새 renderer 엔진·framework 확장은 제외한다.
- source/type/package의 마지막 의미 있는 변경 뒤 `npm run verify`를1회 실행한다. security 계약 변경 뒤 전체 security gate도1회 실행한다. 동일 실패를 가설 없이 반복하지 않는다.
- 이번 계획 작성에서는 제품/예제/버전/Git/remote/테스트 변경·실행0. 아래 구현 및 commit/PR/release는 후속 실행 승인과 해당 경계를 따른다.

## Review Focus

1. crop 크기로 HTML을 재배치해 줄바꿈을 바꾸는 오류: Task2의 원본 DOM/textRuns·SVG/Canvas crop strict 회귀.
2. 원본 크기 SVG fastpath 또는 shrinking sourcePlan이 crop/overlay를 누락·중복·흐림 처리하는 오류: Task2/4의 full-size crop·downscale overlay1회 회귀.
3. mutable 옵션·늦은 image decode가 취소/dispose 뒤 자원을 유지하는 오류: Task3/4의 옵션복사·op drain·참조/URL/Canvas 정리 회귀.
4. text 또는 image 입력이 SVG/CSS URL·폰트 요청으로 변하는 오류: Task3의 literal `<>&`, Blob-only/MIME/decode·no-acquisition security 회귀.
5. mm/px·비율·소수 crop가 출력 method마다 달라지는 오류: Task1/4의 숫자 literal·type·paper/encoder parity 회귀.

## 파일 맵

| 위치 | 예정 변경과 경계 |
|---|---|
| `src/types.ts`, `src/index.ts` | CropOptions/WatermarkPosition/WatermarkOptions type export; runtime export 추가 없음 |
| `src/geometry/layout.ts` | crop validation·cropped source size·LayoutPlan.cropRect; 현재 fit/paper/color 계산 유지 |
| `src/core/snapshot.ts` | 공통 watermark 옵션·OutputMeta.cropRect/watermarkRect·옵션 복사·prepare/cleanup·세 method 연결 |
| `src/engine/contract.ts` | 내부 PreparedWatermark와 renderer prepare/serialize/render 계약; 외부 engine 타입 노출 없음 |
| **신규** `src/output/watermark.ts` | 순수 옵션/배치·Blob 준비·모듈 소유 SVG 계층·최종 raster 합성; DOM 접근은 함수 호출 안 |
| `src/output/svg-renderer.ts` | crop viewport/translation·fastpath guard·direct shrinking source crop·final overlay1회 |
| `test/unit/layout.test.mjs`, `test/unit/capture-pipeline.test.mjs`, `test/unit/svg-renderer-limits.test.mjs`, `test/unit/snapshot-retention.test.mjs` | 기존 geometry/소유권/한도 계약 연결 |
| **신규** `test/unit/output-watermark.test.mjs`, `test/unit/snapshot-transforms.test.mjs`, `test/security/output-transforms.test.mjs` | 워터마크 입력/옵션·출력/취소·source security 경계 |
| `test/types/output-options.ts`, `test/consumer/output-types.test.mjs` | crop deferred negative를 positive로 변경; watermark union/forbidden combinations·SSR/runtime exports 유지 |
| **신규** `test/browser/crop-watermark-regression.{html,mjs}`, `scripts/resource-acceptance-server.mjs` | authored fixture route2개만 연결; 완료 flag/result/files convention 유지 |
| `playground/index.html`, `playground/app.mjs`, 필요 시 `playground/style.css`, `test/unit/playground.test.mjs` | crop/워터마크 설정과 null해제·파일 Blob·reset/cancel/URL 관리 |
| **신규** `examples/watermark-crop.mjs`, `examples/README.md` | 순차 clean→marked→clean 출력과 finally dispose 예제; framework 코드 복제 없음 |
| `docs/guide/{output-options,api,playground,support}.md`, `docs/user/{04-output-options,09-public-api,07-playground,08-browser-support}.md` | 실제 구현 계약·한영 예제·검증된 지원 범위만 갱신 |
| `docs/ko/{04-output-options,09-public-api,07-playground,08-browser-support}.md` | `npm run docs:sync`로 생성; guide 복사본을 직접 수정하지 않음 |
| `package.json`, `package-lock.json`, `test/consumer/import.test.mjs`, `docs/development/next-version-memory.md`, **신규** `docs/worklogs/2026-10-25-v003-watermark-crop.md` | 최종 후보 version0.0.3·자체 패키지 검증 literal·채택 항목 이력·작업 증거; 배포 workflow/0.0.2 예외 검사 확장 없음 |

`src/dom/prepare.ts`, `src/output/verify-svg.ts`, `src/resources/*`, engine supplier/vendor는 경계 대조 대상으로 읽되 이번 기능 때문에 기존 allowlist를 넓히지 않는다. 실제 변경 필요성이 생기면 정확한 공유 validation 이유와 영향 회귀를 먼저 기록하고 파일 맵을 갱신한다. `.codex`/AGENTS·운영 website는 변경하지 않는다.

### Task 1: 공개 타입과 crop 기하 계약

**Files:** `src/types.ts`, `src/index.ts`, `src/geometry/layout.ts`, `src/core/snapshot.ts`의 공개 타입 선언만, `src/output/svg-renderer.ts`의 full-source sourcePlan 타입 호환 초기화만, `test/unit/layout.test.mjs`, `test/types/output-options.ts`, `test/consumer/output-types.test.mjs`.

**Interfaces:** `CropOptions`, `WatermarkOptions`는 Spec의 정확한 union을 따른다. `src/core/snapshot.ts`에서 기존 `RasterOptions`/`SvgOptions`에 `watermark?: WatermarkOptions | null`을 합성하고, 이 두 타입을 사용하는 기존 BlobOptions union을 유지한다. 같은 파일의 OutputMeta에 선택 `cropRect?: Readonly<Rect>`와 `watermarkRect?: Readonly<Rect>`를 선언한다. `planLayout(source, options, mode, capturedDpr?, format?)` 시그니처는 유지하고 반환 `LayoutPlan.cropRect: Readonly<Rect>`를 추가한다. OutputMeta.cropRect는 명시 crop의 원본 CSS px, watermarkRect는 활성 overlay의 output unit이다. 타입 선언은 이 태스크에서 완료하고 실제 key 추가·런타임 옵션 처리·합성은 Task2/4에서 구현한다. 필수 LayoutPlan.cropRect 추가의 컴파일 마이그레이션으로 renderer의 기존 full-source `sourcePlan: LayoutPlan`에 `cropRect: sourceRect`를 추가한다. 여기서 sourceRect는 기존 `{x:0,y:0,...output.sourceSize}`이며 crop 동작을 바꾸지 않는다. 다른 명시적 `layout: LayoutPlan`은 `{...plan}`으로 cropRect를 보존하므로 별도 초기화가 필요 없다. cropRect의 source CSS px는 mm 환산 spread에서도 스케일하지 않는다. 기능 미사용 때 meta key를 추가하지 않는다.

- [ ] RED: layout test에 source640×420/crop `{x:10.25,y:20.5,width:100.5,height:50.25}`의 기본 raster101×50·scale2 201×101·SVG100.5×50.25, 200×200 contain draw `{x:0,y:50,width:200,height:100}`를 추가한다. x/y가 source crop 원점이라는 점을 단언한다.
- [ ] RED: crop null/추가 key/NaN/Infinity/음수/0변/우하단초과를 거부하고 `{x:639.5,y:419.5,width:.5,height:.5}`의 SVG와 정확 경계를 허용한다. tiny raster 반올림0은 INVALID_OPTIONS다. `cover`, `stretch`, align0/0.5/1, A4 margin10mm·JIS B4의 기존 unit 계산을 crop 종횡비로 확인한다.
- [ ] 실행: `npm run build && node --test test/unit/layout.test.mjs` → 새 유효 crop가 현재 INVALID_OPTIONS로 실패하는지 기록한다.
- [ ] 구현: `src/core/snapshot.ts`의 RasterOptions/SvgOptions·OutputMeta 공개 타입 선언을 위 Interfaces대로 연결한다. 이 단계에서는 snapshot 런타임 watermark 처리나 prepare/합성을 추가하지 않는다. layout의 strict key 목록에 crop을 연결하고 crop.width/height 기준 scale만 계산한다. `src/output/svg-renderer.ts`의 기존 full-source sourcePlan literal에는 `cropRect: sourceRect`만 초기화하여 Task1 build의 필수 field 계약을 맞춘다. renderer의 실제 crop translation/drawImage 및 overlay 행동 변경은 Task2/4에 남긴다. source offset을 LayoutPlan.cropRect에 저장하며 원본의 폭/높이는 바꾸지 않는다. 모든 Rect를 복사·freeze한다.
- [ ] 타입 RED→GREEN: `test/types/output-options.ts`의 crop negative만 positive로 전환한다. 세 method 및 SVG blob에서 crop+watermark 허용, image source URL string·잘못된 kind필드·SVG ppi·PNG quality·crop on capture·tiles/planTiles는 계속 타입 오류다. `OutputMeta.cropRect?/watermarkRect?` 타입도 확인한다.
- [ ] 검사: `npm run build && node --test test/unit/layout.test.mjs test/consumer/output-types.test.mjs` PASS. 기존 SSR/export3 및 sourceRect 불변을 확인한다. commit은 후속 Git 승인이 있을 때 이 태스크의 실제 파일만 한글 메시지로 분리한다.

### Task 2: 원본 배치를 유지하는 crop 렌더링

**Files:** `src/output/svg-renderer.ts`, `src/engine/contract.ts`, `src/core/snapshot.ts`, `test/unit/snapshot-transforms.test.mjs`(신규), `test/unit/svg-renderer-limits.test.mjs`, `test/unit/capture-pipeline.test.mjs`, `test/browser/crop-watermark-regression.{html,mjs}`(신규), `scripts/resource-acceptance-server.mjs`.

**Interfaces:** 렌더러는 기존 `VerifiedSvg`와 Task1 LayoutPlan.cropRect를 받는다. 원본 점 변환은 `draw.x+(sourceX-crop.x)*scaleX`다. SVG serialize fastpath는 full-source crop일 때만 가능하다.

- [ ] RED: snapshot-transforms test에서 동일 snapshot을 cropA→cropB→crop생략 순서로 출력해 원본 meta/source/verified SVG 불변과 명시 crop의 서로 다른 OutputMeta.cropRect를 확인한다. crop생략·watermark생략/null/opacity0 결과 meta는 기존 key shape를 유지해야 한다. 크기 같은 이동 crop가 fastpath에 의해 원본 SVG를 반환하면 실패해야 한다.
- [ ] RED: browser fixture에 원본 grid/텍스트/그림자/중첩clip·소수 좌표를 둔다. 1배 정수 crop는 같은 snapshot 전체 Canvas에서 독립 `drawImage`한 ROI와 채널 exact 비교한다. 소수 crop·DPR1/2·custom contain/cover/stretch·paper도 source crop를 독립 계산하고 crop 밖 색·원본 줄 rect 불변을 단언한다.
- [ ] 과거 RED를 별도 기록한다: 2026-10-13 Safari crop4pixel ROI/비교식을 기존 evidence·보관 archive에서 **필요 파일만 별도 디렉터리로** 검토해 재현한다. 현재 fixture의 assertion/오차를 낮추지 않는다. 과거 코드 통째 복원·타일 복원은 금지한다.
- [ ] 구현: direct SVG의 HTML wrapper는 원본 크기를 유지하고 crop 원점만 기하 translation/clip에 반영한다. fallback도 동일 행렬을 사용한다. direct shrinking은 전체원본 1배 Canvas를 유지하고 source `drawImage` rect에 crop x/y/width/height를 전달한다.
- [ ] 한도 RED→GREEN: 최종 출력은 작아도 full-source 중간 Canvas의 ceil(width/height)가8192변·32_000_000면적을 넘으면 Image/Canvas 할당 전에 OUTPUT_LIMIT인지 기존 limit mock으로 확인한다. crop로 큰 원본 제한을 우회하지 않는다.
- [ ] 검사: `npm run build && node --test test/unit/layout.test.mjs test/unit/snapshot-transforms.test.mjs test/unit/svg-renderer-limits.test.mjs` PASS. 브라우저 실행은 아래 Task6의 고정 source 검증에서 수행하며 이 단계에 임의 screenshot PASS를 기재하지 않는다.

### Task 3: 워터마크 입력·준비·배치의 안전 경계

**Files:** `src/output/watermark.ts`(신규), `src/engine/contract.ts`, `test/unit/output-watermark.test.mjs`(신규), `test/security/output-transforms.test.mjs`(신규).

**Interfaces:** `prepareWatermark(input: WatermarkOptions|null|undefined, layout: LayoutPlan, doc: Document, context: ManagedOperation): Promise<PreparedWatermark|null>`. 내부 PreparedWatermark는 readonly box/검증 색상·텍스트 또는 준비 dataURI와 작업 정리 함수이며 임의 markup가 아니다. `SvgRenderer.prepareWatermark(input, layout, context)`가 owner document를 이 함수에 전달한다.

- [ ] RED: text기본 `.04`/image기본 `.20`·opacity`.25`·position1/1·inset`.02`와 align공식을 검증한다. output400×200이면 inset4, image100×50 intrinsicratio2/widthRatio`.2`는40×20 박스, position1/1에서 x356/y176이다. text는 실제 measureText metric을 주입해 baseline/box 계산을 독립 검증한다.
- [ ] RED: missing/추가 key·type혼합·empty/공백/257codepoint/제어문자·잘못된 surrogate·비유한ratio/범위/최소표시1CSSpx미만·inset영역초과·허용되지 않은 color를 INVALID_OPTIONS로 거부한다. `<script>&` text가 XML node/URL이 아닌 문자로 보존되는지 단언한다.
- [ ] RED: URL/dataURL/외부SVG·가짜Blob·잘못된MIME·0/16_000_001bytes·decode실패·8193변/32_000_001면적을 거부한다. 올바른 PNG/JPEG/WebP·타 window Blob의 native brand는 허용한다. malformed byte를 MIME만으로 허용하지 않는다.
- [ ] 구현: FileReader 표준 dataURI·Image.decode·Canvas.measureText·DOM.createElementNS/textContent만 사용한다. byte 검사는 읽기 전, decoded 크기 검사는 decode 후, 모든 Canvas 검사는 할당 전에 둔다. 임의 binary/JWT/SVG parser나 image fetch를 추가하지 않는다.
- [ ] RED→GREEN: opacity0은 shape/Blob brand/size 검증 후 read/decode/network0·prepared null을 반환한다. Blob source URL/폰트 입력을 거부하고 text의 generic font 때문에 네트워크가 생기지 않는지 mock acquisition counter로 확인한다. 기존 source CSS URL/font/resolver 검사는 그대로다.
- [ ] 검사: `npm run build && node --test test/unit/output-watermark.test.mjs test/security/output-transforms.test.mjs` PASS. 성공/실패/늦은decode의 finally cleanup, signal/checkpoint 전파, 에러 원문 비노출을 확인한다.

### Task 4: 세 출력 method·두 raster 분기·수명주기 통합

**Files:** `src/core/snapshot.ts`, `src/engine/contract.ts`, `src/output/watermark.ts`, `src/output/svg-renderer.ts`, `test/unit/{snapshot-transforms,snapshot-retention,capture-pipeline}.test.mjs`, `test/browser/crop-watermark-regression.mjs`.

**Interfaces:** Task1에서 완성한 RasterOptions/SvgOptions/BlobOptions·OutputMeta 공개 타입을 그대로 소비하며 이 태스크는 런타임 옵션 처리·준비·합성을 담당한다. 내부 renderer `serialize(output,layout,prepared?)` / `render(output,context,layout,prepared?)`를 확장한다. snapshot은 crop/layout은 pure planning으로, watermark는 작업 잠금 이후 async prepare로 구분한다. `OutputMeta.watermarkRect?`는 활성 prepared box일 때만 존재한다. no-feature/null/opacity0은 기존 meta key shape를 유지하고, `cropRect?`도 crop 명시 때만 추가한다.

- [ ] RED: snapshot의 toSvg/toCanvas/toBlob strictkeys에서 crop/watermark를 허용하되 다른 key는 거부한다. `planLayout`에는 watermark를 spread하지 않고 검증된 size/fit/align/background/crop만 명시적으로 투영한다. crop 키는 layout 자체 strict schema에도 반영한다.
- [ ] RED: 첫 await 이후 소비자가 watermark.position/opacity·crop를 변경해도 처음 복사한 값으로 출력해야 한다. text→image→null→생략의 순차 출력과 snapshot 불변, BUSY 및 실패 뒤 다음 출력 복구를 확인한다.
- [ ] RED: toSvg와 SVG toBlob의 decode한 XML·meta는 같아야 한다. PNG/Canvas는 동일한 최종 Canvas pixels, JPEG/WebP는 encoder입력 Canvas가 동일하고 meta/크기/MIME가 맞아야 한다. unsupported native encoder는 기존 FORMAT_UNSUPPORTED다.
- [ ] 구현: output 원본 compose 후 마지막에 모듈 overlay를 추가한다. direct shrinking sourcePlan은 항상 overlay없음, 최종Canvas에 overlay-only SVG를1회 decode/draw한다. SVG는 원본 foreignObject/텍스트/검증font를 보존하고 source전체 PNG내장을 하지 않는다.
- [ ] RED→GREEN: 1배/확대/축소·비등방 stretch·mm·원본크기 fastpath에 실제 crop/overlay가 적용되는지 확인한다. downscale에서도 watermark final box/alpha·text크기가 유지되고 중복opacity나 함께축소된 흐림이 없어야 한다. 원본전체이미지화와 외부 href가 없는지 XML 구조로 확인한다.
- [ ] RED→GREEN: prepare image/overlay decode/encode 각 경계에서 abort·timeout·dispose를 주입한다. 늦은 완료는 버리고 모든 임시Canvas0/BlobURL revoke/handler·dataURI참조 해제, 작업 drain까지 BUSY, dispose후DISPOSED를 확인한다. 기존 snapshot-retention test에 새prepared 자원 참조 해제를 연결하되 전체heap누수 부재로 확대하지 않는다.
- [ ] 검사: 관련 unit 및 security gate를 실행해 PASS한다. 아직 전체 verify를 이 태스크마다 반복하지 않고 최종 의미있는 변경 뒤 Task6에서1회 실행한다.

### Task 5: 관련 Playground·독립 예제·한영 문서

**Files:** `playground/{index.html,app.mjs,style.css}`, `test/unit/playground.test.mjs`, `examples/watermark-crop.mjs`(신규), `examples/README.md`, 위 파일 맵의 `docs/guide`, `docs/user`, 생성 `docs/ko` 문서4쌍.

**Interfaces:** UI가 만드는 값은 Spec의 출력옵션만 사용한다. 이미지 `<input type=file accept="image/png,image/jpeg,image/webp">`의 File을 Blob으로 넘기며 자동 업로드·원격 URL 입력을 제공하지 않는다. 예제는 capture once→clean→marked→clean 순차 출력→finally dispose다.

- [ ] RED: playgroundtest에 crop off/default미전달·crop숫자소수 전달·text/image/null 선택·opacity0·reset/취소/error/repeatedoutput의 옵션/상태/URL소유권을 추가한다.
- [ ] 구현: crop enable+x/y/width/height, 워터마크 none/text/image·text/file·position preset·opacity·size ratio만 추가한다. position preset은 API0..1 값을 만든다. UI는 원본워터마크제거로 표기하지 않는다. Blob 소스는 코드예제에 literal serialization하지 않고 `const watermarkImage = fileInput.files[0]` 같은 준비변수를 보여준다.
- [ ] 예제 함수 `exportWatermarkedCrop(target: HTMLElement, image?: Blob)`의 JS 구현은 공개API만 사용하고 결과들을 반환한다. UI가 만든 preview/download Blob URL은 교체·실패·reset·pagehide에서 revoke하며 함수가 반환한 값의 소비자 소유권을 명시한다. 기존framework4종을 복사·재설계하지 않는다.
- [ ] 문서: guide output-options/api/playground/support를 원본으로 수정하고 영어 user4개를 수동 동기화한다. `npm run docs:sync`로 한국어 생성본을 갱신한다. 공개 type export 세 이름을 api guide/user에 모두 기재해 check-docs 계약을 만족시킨다. 원본0.0.1/0.0.2 이력은 보존하고 최신0.0.3 구현·실행 결과만 추가한다.
- [ ] 검사: `node --test test/unit/playground.test.mjs`, `npm run check:docs`, example `node --check examples/watermark-crop.mjs` PASS. 패키지 포함 guide에서 제외된 output/worklog/plan을 직접 상대링크하지 않는다. 별도 repo의 실제 website 수정·배포는 범위 밖이다.

### Task 6: 후보 동결·독립 브라우저/보안 검증·버전 핸드오프

**Files:** package/lock·consumer versionliteral·worklog·브라우저fixture/서버route 최종본. 이미 존재하는 `npm run verify`, `npm run test:frameworks`, `npm run test:research` 및 security gate를 영향에 따라 사용한다.

- [ ] 구현 시작 전에 0.0.2 artifact/dist45/대표fixture·기존 browser evidence manifest를 별도 output/tmp에 고정한다. 기존 canonical artifact를 사용하며 비교본을 새 pack으로 생성하지 않는다. 과거 crop evidence는 다른 디렉터리에 보존한다.
- [ ] 제품 기능이 GREEN이면 package.json과 lock root package version을0.0.3으로 바꾸고 현재 consumer의0.0.2 metadata literal을0.0.3으로 바꾼다. exact0.0.2 manual-session checker/workflow 예외는0.0.3으로 바꾸지 않는다. 차기 memory에 crop채택만 날짜추가하고 타일/partial 등 미채택 이력을 남긴다.
- [ ] 최종 source 동결 후 구현 담당 medium이 `npm run verify`를1회 실행한다. 기대: type/build/unit/consumer/licenses/docs 전부PASS(개수는 실제 추가 후 보고). `node --test test/security/*.test.mjs`도 최종 security계약 전체1회 실행한다. resource-server route를 바꿨으므로 `npm run test:research`도1회 수행한다. EPERM listen 등은 환경으로 분리하고 동일실패 gate만 허용환경에서 검증한다.
- [ ] public type/SSR/framework bundle 영향이 있으므로 `npm run test:frameworks`의 type/SSR/bundle을 확인한다. browserframework 전부를 무조건 재실행하지 말고 기존4consumer에 공통output옵션을 전달하는 경계가 변경됐는지 확인해 영향있는 integration을 선정한다.
- [ ] 독립 high가 실제 finaldiff와 파일hash를 읽고 새 canonical security diff scan을1회 실행한다. crop SVG/URL·Blob/text삽입·수명주기 경계를 포함하며, test/security deterministic 결과와 scan결과를 구분한다. Govdirty·보관stash·원격tracking은 scan범위에 넣지 않는다. source수정 시 영향받은최종gate/scancoverage를 갱신한다.
- [ ] 독립 browser runner는 `CAPTURE_RESOURCE_PORT=<소유한빈port> node scripts/resource-acceptance-server.mjs`의 새 `/crop-watermark-regression.html`을 열고 `body.dataset.cropWatermarkRegression`, `globalThis.cropWatermarkRegressionResults/Files`를 수집한다. 현재모듈에는 새 npm browser명령이 없으므로 기존fixture bootstrap/실행도구를 재사용하고 evidence/hash/UA/DPR/viewport를 별도 output 경로에 저장한다. 원래4328서버·기존탭/증거를 건드리지 않는다.
- [ ] 설치 Chrome DPR1/2, WebKit DPR2로 crop/overlay와 기존 native-downscale/svg-flow/svg-text-runs/paper-clip/css-boundary/image-cold/resource 핵심회귀를 선정한다. 공유 renderer 변경의 영향을 받는 기존 suite는 0.0.3 실제 candidate module hash로 재실행한다. 비영향 독립 증거만 재사용하고 제외 suite 이름·이유를 기록한다. **native Safari**에서 새suite와 crop4pixel재현·축소/그림자/clip/PNG·Canvas·SVG대표수용을 실행한다. 실제버전/DPR과 sourcehash를 고정하고 실행불가면 해당수용 미완료다.
- [ ] 비교: feature없음/null/opacity0의 기존0.0.2 value bytes/픽셀 불변, 새crop의 독립ROI exact, 새overlay1회·alpha/box·PNGCanvas·SVGdecode계약을 확인한다. JPEG/WebP 손실픽셀과 원본전체source screenshot동등성을 혼동하지 않는다. Safari기존4pixel실패 tolerance확대0, 기준수정은 별도material검토 대상이다.
- [ ] 최종 handoff에는 source/test/dist manifest·실행로그·실패분류·브라우저 actual/미실행·추가Canvas/URL/retainedowner 관측·작업서버정리를 담는다. 독립검증high PASS 전 완료로 표시하지 않는다. 로컬0.0.3구현완료와 원격CI/게시 준비완료를 구분한다.

## 완료 정의와 실행 경계

완료는 crop/워터마크/예제의 Spec 계약, 최종 verify/security/research/필요framework gate, 변경분 보안검토, Chrome 및 native Safari의 한정 증거가 모두 충족되고 기존0.0.2 no-feature 출력 및 meta key shape를 보존했을 때다. 실패·환경차단·미실행은 별도로 보고한다. 일반브라우저지원·장기heap·전체원본pixel동등성은 추가 보증하지 않는다.

후속 공개0.0.3은 별도의 release 단계다. canonical1artifact·라이선스/보안/consumer/출처·정확 npm 신원·운영 OIDC상태와 승인 경계를 다시 적용한다. 0.0.2만의 기존session/manualmetadata 정책예외를 자동 승계하지 않는다. 이 계획을 이유로 새token/Secret·subject변경·publish workflowdispatch·PR/merge/publish를 실행하지 않는다.

## 작성자 self-review

- Spec→Tasks 연결: crop/선택metadata/types1·2, watermark입력/자원3, 합성/취소/fastpath4, 예제/한영5, 기존출력/과거Safari/최종보안·browser6에 연결했다.
- 타입·태스크 순서: Task1 파일 목록에 공개 옵션·meta 선언의 실제 소유 파일인 `src/core/snapshot.ts`를 포함했다. Task1의 consumer type GREEN은 Task4 런타임 구현에 의존하지 않으며, Task4는 완성된 타입을 소비하는 런타임 통합이다. 현재 rg1회 확인에서 명시적 LayoutPlan literal은 renderer의 spread layout과 full-source sourcePlan뿐이므로, 후자의 cropRect 초기화도 Task1에 포함해 필수 field 추가 직후 build 가능하게 했다.
- 타입·이름: 공개 `crop`, `watermark`, `CropOptions`, `WatermarkPosition`, `WatermarkOptions`, 내부 `LayoutPlan.cropRect`, 출력의 선택 필드 `cropRect?/watermarkRect?`로 통일했다. geometry에는 watermark를 통째 전달하지 않는다.
- Review Focus5개에 각각 RED 회귀가 있다. font/URL·Blob와원본SVG·출력단위·원본layout·모듈워터마크해제를 구분했다.
- 이 문서 작성 중 제품 구현·버전 변경·테스트/브라우저·Git/remote 실행은 하지 않았다. 신규문서2개 외 기존기록을 수정하지 않았다. 실제 실행 방식은 사용자지정모델 medium/high를 유지하고, 설계검토 후 승인된 범위에서 시작한다.
