# Capture 0.0.3 워터마크·crop 설계안

> 2026-11-05 실행 후속 승인: 사용자가 이미지 MIME 위장 검증을 위한 형식 판별 의존성 추가를 승인했다. 아래 초기 ‘새 의존성 0’은 이 목적에 한해 대체되며 magic-bytes.js 1.13.1과 prefix 분류 후 decode를 사용한다. [Goal과 승인 기록](../../development/2026-11-05-capture-v003-goal.md).

> 2026-11-05 범위 변경: 전체 0.0.3 구성은 [범위 재구성안](../../development/2026-11-05-capture-v003-scope.md)을 우선한다. 이 문서는 crop·워터마크의 상세 설계 이력으로 보존한다. 새 요소 제외 기능은 상세 계약 확정 전이며 이 문서만으로 전체 버전을 구현하지 않는다. [벤치마킹 전체 기록](../../development/2026-11-05-capture-benchmark.md).

작성일: 2026-10-25 KST. 검토 기준: `codex-governance-v111@6b21ba7d781fcaa4fafba4bcbabfd5c3eb212d04`. 이 문서는 구현 승인 전 설계 제안이며 제품 구현·버전 변경·시험 실행을 의미하지 않는다.

## 목적과 확인된 기준

사용자가 선택한 0.0.3 범위는 워터마크, crop, 관련 실행 예제다. 계획은 GPT-6.1-Sol/high, 향후 구현은 GPT-6.1-Sol/medium, 독립 검증은 GPT-6.1-Sol/high로 분리한다. 아래 API·기본값·Blob 한정·좌표 정책은 작성자의 권고안이며 사용자 확정 사항으로 간주하지 않는다. 구현 전에 이 두 문서의 계약을 함께 검토한다.

- 현재 공개 런타임 export는 `capture`, `CaptureError`, `paperSize` 세 개다. `src/core/snapshot.ts`의 세 출력 메서드는 모두 Promise와 `{value, meta}`를 반환한다. 출력마다 같은 불변 `VerifiedSvg`를 사용하며, 동시에 출력하면 BUSY다.
- `src/geometry/layout.ts`에는 crop이 없고, snapshot·layout의 strict option key 검사도 crop/워터마크를 거부한다. 과거 코드를 그대로 복구하지 않는다.
- 0.0.2는 2026-10-24 CLOSED다. 공개 artifact SHA256은 `90134e44b12abe35ba99cb856072224d2e7ffc13148658a9c4a52278e5715266`, 출처는 `79a40ad8`/run `40083599291`/attempt 1이다. checker 후속 병합 `6b21ba7d`와 구분한다. 근거는 저장소 로컬 `output/verification/2026-10-24-public-release-closure/followup-closure-summary.json`이다.
- native Safari 27.0.1·DPR2·1512×859에서 11 suite/175 검사를 확인한 기록이 있다. `output/verification/2026-10-24-native-ui/summary.json`의 제한된 증거이며, 일반 Safari/iOS 지원이나 전체 heap 누수 부재를 뜻하지 않는다. 오래된 HANDOFF·가이드의 “미게시/미실행” 문구로 이 최신 기록을 덮어쓰지 않는다.
- 현재 사용자 AGENTS의 Contract는 v1.11이다. 공식 immutable revision `c1ea9cb08edeecc3912b0d32fc17736f5ad3d006`의 heading을 확인한 원문을 읽었다. v1.12 자동 채택이나 보관된 Governance stash 복원은 하지 않는다.

## 접근법과 범위

| 방식 | 판단 |
|---|---|
| 매 출력에서 불변 SVG에 crop/layout을 적용하고 별도 워터마크 계층 합성 | **권고.** 원본 DOM 재배치 없이 출력별 조합·해제가 가능하며 SVG도 원본 구조를 유지한다. |
| capture 시 DOM에 워터마크를 넣거나 crop 크기로 다시 capture | 원본·snapshot 불변성, 다른 출력에서 해제, 원래 텍스트 줄 배치와 충돌하므로 제외한다. |
| 결과 전체를 PNG로 평탄화한 뒤 SVG에 내장 | SVG 계약과 기존 텍스트·클립 경계를 바꾸므로 제외한다. 이미지 워터마크 자체의 준비된 raster data URI 내장과는 다르다. |

워터마크는 출력별 **텍스트 또는 이미지 하나**다. 반복·회전·다중 계층·임의 CSS·HTML·워터마크 자동 탐지/복원은 제외한다. crop은 캡처한 정적 HTMLElement 내부 사각형만 지원한다. 타일·전체 페이지·Shadow DOM·폼/scroll 상태·PDF·partial/fallback·새 엔진·새 framework adapter는 제외한다. 새 의존성은 기본 0개다.

## 최소 공개 API 제안

`src/types.ts`에 DOM 접근 없는 타입을 두고 `src/index.ts`에서 type export한다. 기존 runtime export 세 개와 BlobOptions의 format/quality/size 구분을 유지한다.

```ts
export type CropOptions = Readonly<Rect>;
export interface WatermarkPosition { readonly x: number; readonly y: number }
interface WatermarkBase {
  readonly position?: WatermarkPosition;
  readonly insetRatio?: number;
  readonly opacity?: number;
}
export type WatermarkOptions = WatermarkBase & (
  | { readonly kind: 'text'; readonly text: string;
      readonly fontSizeRatio?: number; readonly color?: string }
  | { readonly kind: 'image'; readonly source: Blob; readonly widthRatio?: number }
);
```

- `LayoutOptions<S>`에 `crop?: CropOptions`를 추가한다. `RasterOptions`, `SvgOptions`에는 공통 `watermark?: WatermarkOptions | null`을 합성한다. `toBlob({format:'svg'})`와 `toSvg()`에도 동일하게 적용한다.
- 생략 또는 `watermark:null`이면 모듈이 추가한 워터마크가 없다. 같은 snapshot에서 marked 출력 후 생략/null로 다시 출력할 수 있다. setter·clear API와 누적 상태는 추가하지 않는다. 원본 DOM/이미지에 이미 있는 워터마크를 제거하는 기능이 아니다.
- `capture()` 옵션에는 crop/워터마크를 추가하지 않는다. 출력 옵션 객체와 하위 위치/크기 값은 첫 await 전에 검증·복사하고, 뒤늦은 소비자 변경이 출력에 영향을 주지 않게 한다.
- `OutputMeta`에 선택 필드 `cropRect?: Readonly<Rect>`와 `watermarkRect?: Readonly<Rect>`를 추가한다. cropRect는 유효한 crop을 명시했을 때만, watermarkRect는 실제 opacity>0 계층이 있을 때만 기록한다. 생략/null/opacity0은 watermarkRect key도 생략한다. no-feature 출력의 기존 meta key shape를 보존하며 `SnapshotMeta`와 기존 `sourceRect`는 바꾸지 않는다. 메타데이터에 텍스트 원문·이미지 Blob/URI를 넣지 않는다.

## crop 좌표·레이아웃 계약

crop의 x/y/width/height는 **원본 snapshot의 로컬 CSS px**다. 문서 좌표·화면 좌표·DPR 픽셀이 아니다. `sourceRect`는 계속 `{x:0,y:0,width:원본폭,height:원본높이}`다.

1. 생략은 원본 전체다. null·미지정 필수 값·추가 key·NaN/Infinity·음수 x/y·0 이하 width/height를 INVALID_OPTIONS/output으로 거부한다.
2. 소수를 유지한다. `x + width <= source.width`, `y + height <= source.height`를 유한한 JS number 합으로 검사한다. epsilon, clamp, 자동 확대·축소는 사용하지 않는다. 정확한 우/하단 경계는 허용하고 한계를 넘으면 거부한다.
3. crop을 정한 뒤 그 width/height를 입력 크기로 기존 size → 용지 여백 → fit/align을 계산한다. 별도 size가 없는 raster는 각 변 `floor(crop변 × scale + 0.5)`이며 반올림 결과가 0이면 기존 INVALID_OPTIONS다. 기본 SVG는 소수 crop width/height CSS px를 유지한다.
4. 예: 원본 640×420, crop `{x:10.25,y:20.5,width:100.5,height:50.25}`이면 기본 raster 101×50, scale 2는 201×101, 기본 SVG 100.5×50.25 CSS px다. 200×200 contain은 draw `{x:0,y:50,width:200,height:100}`, scaleX/Y=`200/100.5`다.
5. 원본 점의 출력 위치는 `draw.x + (sourceX-crop.x)*scaleX`, y도 동일하다. 내부 `LayoutPlan.cropRect`는 원본 CSS px이고 `drawRect/contentRect/clipRect`는 기존 출력 unit이다. `OutputMeta.cropRect`는 전자, `watermarkRect`는 후자다. 용지 SVG mm·raster PPI의 기존 반올림/여백 규칙은 유지한다.
6. 원본 HTML wrapper의 폭·높이·글꼴을 crop 크기로 바꾸지 않는다. crop 바깥 조상/형제도 기존 snapshot에 남기고 viewport/기하 변환으로 자른다. 따라서 원본 줄바꿈이나 textRuns의 적격성은 다시 계산하지 않는다.

## 워터마크 배치·문자·이미지 계약

순서는 **원본 crop → 출력 size/fit/align/배경 → 워터마크**다. 워터마크는 contentRect가 아닌 최종 출력 viewport 전체를 기준으로 하므로 용지 여백에도 위치할 수 있다. 원본과 함께 확대·축소하거나 crop으로 다시 자르지 않는다.

- 기본 position `{x:1,y:1}`, opacity `0.25`, insetRatio `0.02`다. position의 각 값은 0~1, opacity는 0~1, insetRatio는 0 이상 0.5 미만이다. 소수 계산을 유지한다.
- `L=min(output.width, output.height)`, inset=`L*insetRatio`다. inset을 뺀 viewport를 A, 측정한 워터마크 박스를 B라 할 때 `B.x=A.x+(A.width-B.width)*position.x`, y도 동일하다. 즉 position과 같은 정규화 지점이 A/B에서 일치한다. 0은 좌/상, 0.5는 중심, 1은 우/하다. 원시 좌상단 좌표를 비율로 지정하는 의미가 아니다.
- text 기본 fontSizeRatio `0.04`, image 기본 widthRatio `0.20`이다. 둘 다 유한한 `0 < 값 <= 1`이며 최종 짧은 변 L에 곱한다. 이미지 높이는 원래 종횡비로 계산한다. raster의 수치는 px, SVG는 viewBox unit이며 mm의 CSS 측정 환산은 96/25.4를 사용한다. 동일 비율이면 출력 형식/용지에 대해 같은 상대 배치를 유지한다.
- text는 한 줄 Unicode 1~256 code point, 공백만 있는 값·단독 surrogate·C0/C1 제어문자·줄/문단 분리자·방향 제어문자는 거부한다. `<>&`는 표준 DOM `textContent`로 보이는 문자로 보존한다. HTML/XML 문자열 보간을 하지 않는다.
- text는 고정 generic `sans-serif`만 사용한다. fontSize 외 임의 CSS/font-family/URL/font Blob을 받지 않는다. color는 `#RGB` 또는 `#RRGGBB`만 허용하고 기본 `#000000`이다. alpha는 opacity로만 지정한다. 웹폰트 준비나 신규 네트워크 요청은 없다. 원본에 이미 준비된 글꼴 검증·SYSTEM_FONT 진단 정책은 유지한다. 브라우저/OS 간 동일 glyph 픽셀은 보증하지 않는다.
- 표준 Canvas `measureText`의 actual bounding box로 텍스트 박스·baseline 오프셋을 계산하고 동일 font로 SVG text를 생성한다. 자동 축약·줄바꿈·가로 압축을 하지 않는다. 측정/표시 크기는 CSS px 환산 후 각 변 또는 font size가 1 이상이어야 한다. 박스가 A보다 크면 INVALID_OPTIONS로 거부한다. viewport 밖 자르기나 묵시적 크기 보정 대신 명시적 오류를 택한다. rotation은 없다.
- image는 native Blob brand 확인·복사 후 **PNG/JPEG/WebP만** 허용한다. URL 문자열·data/blob URL 문자열·HTMLImageElement·외부 SVG·GIF·임의 MIME은 받지 않는다. 파일 입력 Blob이 최소 예제다. 소비자가 resolver로 얻은 Blob을 넘길 수 있지만 출력이 resolver나 network를 새로 호출하지는 않는다.
- 이미지 encoded 크기는 0 초과·최대 `16_000_000` bytes다. decode 성공 및 자연 크기 각 변 8192 이하·면적 32_000_000 이하를 요구한다. 기존 capture의 개별 16_000_000/총 64_000_000 bytes 제한은 유지하고 이 출력에는 별도 워터마크 1개만 있으므로 새 aggregate cache를 만들지 않는다. snapshot 자원까지 포함한 총 보유량 제한을 새로 보증하는 것은 아니다.
- Blob MIME은 실제 decode 검증을 대신하지 않는다. 유효하지 않은 이미지/MIME은 RESOURCE_UNVERIFIABLE/output, decode 실패는 RESOURCE_FAILED/output, 바이트·크기 한도는 OUTPUT_LIMIT/output이다. 기존 CaptureError 코드만 사용한다.
- opacity 0도 형태·텍스트·숫자·Blob brand/size는 검증하지만 읽기·decode·측정·합성은 생략한다. 이 경우 watermarkRect key는 없고 생략/null과 출력 bytes 및 meta key shape가 같다. malformed 옵션을 숨겨 통과시키는 수단으로 사용하지 않는다.

## 내부 경계와 생명주기

`src/output/watermark.ts` 하나에서 타입 검증, immutable 정규화, Blob 준비, 표준 DOM overlay 생성과 final-resolution raster overlay를 담당한다. 기존 `prepareDom()`는 capture 전용이므로 output에서 재호출하지 않고 동일 MIME/바이트/decode 규칙을 적용한다. 새 외부 의존성·원본 resource resolver 변경은 없다.

`SvgRenderer`에 내부 `prepareWatermark(input, layout, operation)`을 추가하고 serialize/render에 준비된 계층을 전달한다. `PreparedWatermark`는 내부 구조화 데이터이며 소비자 SVG/HTML 문자열이 아니다. snapshot은 작업 잠금을 잡은 뒤 이를 준비하고, serialize/render/encode까지 같은 ManagedOperation으로 묶는다. 원본 DOM을 읽지 않고 renderer가 이미 보유한 owner document의 DOM/Image/측정 기능만 사용한다.

기존 `verifySvg`의 외부 source tag/attribute/CSS URL/font allowlist는 넓히지 않는다. 이미 검증된 원본 SVG와 모듈이 표준 DOM으로 만든 text/image 계층을 renderer에서 합친다. image href에는 이번 작업에서 검증·생성한 raster data URI만 들어간다. 이벤트·외부 href·임의 style/url·script가 들어갈 문자열 통로를 만들지 않는다.

- no crop + no/zero/null watermark이면 기존 렌더 분기로 진입하여 0.0.2 출력 값을 유지한다. `serialize()`의 원본 SVG 직접 반환은 실제 crop이 원본 전체이고 overlay가 없을 때만 허용한다.
- direct shrinking의 내부 sourcePlan은 **워터마크 없는 원본 전체 1배**다. `drawImage`의 source 사각형만 crop으로 바꾸고 최종 Canvas에 워터마크를 한 번 합성한다. overlay를 원본에 넣고 함께 축소하거나 두 번 그리지 않는다.
- SVG는 원본 foreignObject/글꼴/적격 textRuns를 보존하고 마지막 계층만 추가한다. 최종 overlay-only SVG를 raster Image로 읽어 이미 할당한 Canvas에 합성할 수 있으나, 원본 전체를 PNG로 바꾸어 SVG에 내장하지 않는다.
- 최종 Canvas·full-source 중간 Canvas 한 변8192/면적32_000_000 검사를 **할당 전** 유지한다. 작은 crop이라도 현재 direct shrinking에 필요한 큰 원본 중간 Canvas가 한도를 넘으면 OUTPUT_LIMIT다. 이를 해결하려고 무검증 타일화/재배치를 추가하지 않는다.
- 이미지 natural dimension은 decode 이후에만 알 수 있으므로 decoder의 내부 할당 전 차단이나 streaming 메모리 한도를 보증하지 않는다. bytes 검사는 읽기/인코딩 전에, 모든 Canvas 크기 검사는 생성/크기 설정 전에 수행한다.
- FileReader/Image decode/overlay decode는 op.wait/checkpoint, 취소·timeout·dispose 후 늦은 완료 정리와 연결한다. 반환한 Canvas는 소비자 소유, 임시 Canvas는 width/height=0, 모듈 Blob URL을 쓴다면 finally revoke, 이미지/event handler·작업별 Blob/data URI 참조는 detach한다. 준비 데이터는 snapshot에 cache하지 않는다.
- 출력 중 dispose → DISPOSED, signal 취소 → ABORTED, 시간 초과 → TIMEOUT, 병렬 출력 → BUSY를 유지한다. 실패 뒤 다음 출력이 가능해야 하고 disposed snapshot은 큰 출력 자원을 유지하지 않아야 한다.

## 수용 기준과 잔여 조건

1. pure geometry/type/strict-key·모든 출력 형식·수명주기·자원 거부 계약을 RED→GREEN으로 고정한다. PNG/Canvas와 decode한 SVG의 crop/워터마크 좌표 및 내용이 일치해야 한다. JPEG/WebP는 손실 인코딩 픽셀 exact를 주장하지 않고 encoder 입력 Canvas·치수/MIME·워터마크 위치를 확인한다.
2. 설치 Chrome과 **native Safari**에서 같은 fixture·실제 버전/DPR·폰트·source hash를 기록한다. WebKit은 조기 회귀에 활용하지만 native 대체 증거가 아니다. Safari 접근이 차단되면 해당 수용을 미실행으로 두고 잠금/인증 우회를 하지 않는다.
3. 과거 Safari integer crop `4 pixels/max channel delta 1/alpha delta 0`를 같은 ROI와 기준으로 먼저 재현한다. 근거 `docs/development/next-version-memory.md`, 2026-10-13 manifest·visual evidence를 보존한다. 허용치 확대·ROI 축소·assertion 제거로 PASS를 만들지 않는다. 재현되지 않으면 원본/candidate hash와 환경 차이를 기록하고 새 crop strict 비교도 실행한다.
4. 동일 브라우저/fixture에서 no-option 및 null/opacity0 값은 기존 0.0.2 PNG/SVG bytes·Canvas pixels와 동일해야 한다. JPEG/WebP도 baseline 자체 반복이 결정적인 사례에서 bytes를 비교하고, 비결정성이 관측되면 그 이유를 분리하며 equality 완료로 처리하지 않는다. snapshotId/시간 같은 metadata의 가변값은 byte 비교 대상이 아니다.
5. final source 동결 후 `npm run verify`, 의미 있게 변경한 security 전체 gate 및 변경분 canonical security diff scan을 수행한다. 브라우저 suite는 crop/overlay와 영향받은 기존 경계만 선정하며 이미 검증한 불변 영역을 무조건 반복하지 않는다.
6. 0.0.3 구현/검증과 게시 승인은 별개다. package/lock 버전 변경은 구현 마지막 단계에 한정하며, 0.0.2의 manual npm session 예외는 승계하지 않는다. immutable-subject OIDC exchange404의 현재 운영 해결·canonical release 정책 충족은 후속 0.0.3 게시 전 조건이다. 이번 제품 계획에서 계정/권한/정책 예외나 workflow 우회를 추가하지 않는다.

## 구현자에게 남기는 권고 결정

승인 전 검토할 결정은 Blob-only image, normalized 위치/비율 크기, generic font 한정, 한 줄 256 code point/색상 제한, 엄격한 crop 범위·oversize 거부, 추가 OutputMeta 필드다. 이 문서의 구현계획은 이 권고값을 기준으로 작성한다. 확정되지 않은 기능을 추가하거나 원본 워터마크 제거로 재해석하지 않는다. 자세한 파일·태스크는 [구현계획](../plans/2026-10-25-capture-v003-watermark-crop.md)을 따른다.
