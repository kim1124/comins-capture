# 단일 출력 옵션

## crop·워터마크

0.0.3부터 제공합니다. 0.0.2 이하에는 없습니다. 브라우저 검증 범위는 [지원 상태](support.md)를 따릅니다.

`toCanvas`와 래스터 `toBlob`은 출력별 `crop`과 `watermark`를 받습니다. SVG는 워터마크만 지원하며 `toSvg({crop})`와 `toBlob({format:"svg",crop})`는 영역 밖 원문 노출 방지를 위해 `INVALID_OPTIONS/output`으로 거부합니다. 순서는 **원본 crop → size·용지 여백·fit·align·배경 → 워터마크**입니다. 같은 불변 snapshot을 재사용하며 원본 DOM을 다시 캡처하거나 줄바꿈을 crop 크기에 맞춰 재계산하지 않습니다.

- `crop:{x,y,width,height}`는 snapshot 로컬 CSS px입니다. 문서/화면 좌표·DPR 픽셀이 아닙니다. 생략은 원본 전체이며 소수를 유지합니다. x/y는 0 이상, width/height는 양수이고 모든 값은 유한한 안전 범위의 수여야 합니다. 우/하단은 원본 경계 이하여야 하며 정확한 경계는 허용합니다. null·누락 필드·추가 key·범위 초과는 `INVALID_OPTIONS/output`입니다. 자동 clamp·epsilon 허용은 없습니다.
- 기본 raster 크기는 crop 각 변을 `floor(변×배율+0.5)`로 반올림하고, SVG crop은 거부합니다. 640×420 원본의 `{x:10.25,y:20.5,width:100.5,height:50.25}`는 기본 raster 101×50, 2배 201×101입니다. 반올림한 너비나 높이가 0이면 `INVALID_OPTIONS/output`입니다. `sourceRect`는 전체 원본을 유지합니다.
- 워터마크는 출력마다 text 또는 image 하나입니다. 생략/`null`은 모듈 추가 계층을 해제합니다. 원본 이미지·DOM에 이미 존재하는 워터마크를 제거하지 않습니다. setter·누적·반복·회전·임의 CSS/HTML은 없습니다.

| 옵션 | 기본값 | 범위·의미 |
|---|---|---|
| position | `{x:1,y:1}` | 각 값 0~1. inset 안의 가용 영역과 워터마크 박스의 같은 정규화 지점을 맞춤 |
| opacity | 0.25 | 0~1 |
| insetRatio | 0.02 | 0 이상 0.5 미만, 출력 짧은 변 기준 |
| text.fontSizeRatio | 0.04 | 0 초과 1 이하, 출력 짧은 변 기준 |
| text.color | `#000000` | `#RGB` 또는 `#RRGGBB`만 허용 |
| image.widthRatio | 0.20 | 0 초과 1 이하, 출력 짧은 변 기준. 높이는 원래 종횡비 |

`kind:'text'`의 text는 한 줄 1~256 Unicode code point입니다. 공백뿐인 값·단독 surrogate·C0/C1·줄/문단 분리자·방향 제어문자를 거부합니다. `<>&`는 문자 그대로 출력합니다. 고정 generic sans-serif와 실제 글자 bounding box를 사용하며 웹폰트/네트워크를 새로 준비하지 않습니다. 브라우저·OS 간 동일 글리프 픽셀은 보증하지 않습니다.

`kind:'image'`의 source는 native Blob이며 PNG/JPEG/WebP만 허용합니다. URL·data/blob URL 문자열·HTMLImageElement·SVG·GIF는 받지 않습니다. encoded 크기 0 초과 16,000,000 bytes 이하, decode한 자연 크기 각 변 8192·면적 32,000,000 이하입니다. resolver/network는 출력에서 호출하지 않습니다. 잘못된 옵션·Blob brand는 `INVALID_OPTIONS/output`, 미지원 MIME은 `RESOURCE_UNVERIFIABLE/output`, decode 실패는 `RESOURCE_FAILED/output`, 바이트·자연 크기 한도는 `OUTPUT_LIMIT/output`입니다. MIME 표기만으로 이미지 유효성을 인정하지 않습니다. decoder 내부 메모리의 할당 전 제한은 보증하지 않습니다.

opacity가 0보다 큰 이미지 워터마크는 magic-bytes.js 1.13.1로 처음 64 bytes의 signature가 선언 PNG/JPEG/WebP MIME과 일치하는지 검사한 뒤 브라우저 전체 decode를 수행합니다. 불일치는 `RESOURCE_UNVERIFIABLE/output`입니다. 라이브러리 분류와 decode를 함께 사용하며 완전한 파일 구조 검증이나 모든 polyglot의 부재를 보증하지 않습니다. opacity 0은 기존 계약대로 brand·MIME·크기·수치만 검사하고 읽기·분류·decode는 하지 않습니다.

워터마크는 contentRect가 아닌 최종 viewport 기준이어서 용지 여백에도 놓일 수 있습니다. `L=min(width,height)`, `inset=L*insetRatio`이고 x는 `inset+(width-2*inset-markWidth)*position.x`입니다(y도 동일). 숫자는 raster px 또는 SVG viewBox unit이며 mm 측정 환산은 96/25.4입니다. 표시 박스 각 변과 text font size는 CSS px 환산 후 1 이상이어야 하며 가용 영역보다 크면 `INVALID_OPTIONS/output`입니다. 자동 축약·줄바꿈·압축은 없습니다.

opacity 0도 옵션·텍스트·숫자·Blob brand/MIME/size를 검사하지만 읽기·decode·측정·합성은 생략합니다. 이때와 생략/null에는 `watermarkRect` key가 없습니다. `cropRect`는 crop을 명시한 경우만 추가되며 원본 CSS px이고 `watermarkRect`는 실제 합성한 박스의 출력 unit입니다. `contentRect`는 배치와 클리핑을 적용한 콘텐츠 사각형이며 좌표는 `meta.unit` 기준입니다.

```js
const marked = await snapshot.toBlob({
  format:'png', crop:{x:40,y:60,width:480,height:300},
  watermark:{kind:'text',text:'COMINS PREVIEW'},
});
const clean = await snapshot.toSvg({watermark:null});
```

옵션은 출력 호출 시 복사하며 워터마크를 snapshot에 캐시하지 않습니다. 출력은 순차 실행하고 겹치면 BUSY입니다. 취소 ABORTED·timeout TIMEOUT·dispose DISPOSED를 유지하며 늦게 끝나는 decode/encode가 정리될 때까지 잠금을 유지할 수 있습니다. snapshot은 finally에서 dispose하고 반환 Canvas·앱 Blob URL은 호출자가 해제합니다. 출력을 여러 타일로 나눠 받는 API와 partial·capture 단계 crop은 제공하지 않습니다.

## 크기·용지

| 출력 | size | 기본값 |
|---|---|---|
| Canvas·PNG·JPEG·WebP | `{kind:'scale', value:number \| 'device'}` | CSS 1배, device는 캡처 당시 DPR |
| 같은 래스터 출력 | `{kind:'pixels', width, height}` | 양의 정수 px |
| 같은 래스터 출력 | `{kind:'paper', name, system?, orientation?, ppi?, marginMm?}` | ISO·portrait·300 PPI·여백 0 |
| SVG 문자열·Blob | `{kind:'css', width, height}` | 원본 CSS 크기 |
| SVG 문자열·Blob | `{kind:'paper', name, system?, orientation?, marginMm?}` | mm 크기·동일 수치 viewBox. PPI 금지 |

name은 A3/A4/A5/B3/B4/B5, system은 iso/jis입니다. marginMm은 top/right/bottom/left 네 값을 모두 받습니다. 래스터는 mm×PPI÷25.4를 반올림하며 A4 300 PPI는 2480×3508 px, 10 mm 여백은 각 118 px입니다. PPI는 픽셀 계산용이며 파일 DPI 메타데이터를 재작성하지 않습니다.

다음은 portrait 기준 mm 치수이며 landscape는 두 변을 바꿉니다. B열은 ISO와 JIS의 치수가 다르므로 system을 구분해야 합니다.

| 이름 | ISO (mm) | JIS (mm) |
|---|---|---|
| A3 | 297×420 | 297×420 |
| A4 | 210×297 | 210×297 |
| A5 | 148×210 | 148×210 |
| B3 | 353×500 | 364×515 |
| B4 | 250×353 | 257×364 |
| B5 | 176×250 | 182×257 |

JIS 치수는 [TAKEO의 JIS P0138 치수표](https://takeopaper.com/knowledge/specific)와 [후지필름의 용지 치수표](https://www.fujifilm.com/fb/ja/support/colorprint/howto/paper/size)를 교차 확인했습니다. ISO는 [ISO 216:2007 공개 preview](https://preview.sist.si/sist-preview/36631/c0883203ea25445c9992bb09343620c5/ISO-216-2007.pdf)의 기존 대조 결과를 사용합니다. 이 표는 출력 크기 프리셋이며 종이의 물리적 허용차·측정 조건을 포함한 규격 전체 적합성이나 인증을 보증하지 않습니다.

## 배치·포맷

원본 crop → 출력 크기·용지 여백 → fit·align → 워터마크 순서로 계산합니다. fit 기본 contain, align 기본 `{x:0.5,y:0.5}`입니다. cover는 넘친 부분을 출력 영역에서 자르고 stretch는 축별 배율을 적용합니다. align 값은 0~1입니다.

background 기본 투명, JPEG만 기본 흰색입니다. #RGB/#RGBA/#RRGGBB/#RRGGBBAA, 16개 기본 CSS 색상명(소문자), transparent·null을 받습니다. JPEG에서는 투명·null과 불투명하지 않은 #RGBA·#RRGGBBAA 배경을 INVALID_OPTIONS로 거부합니다. 임의 CSS 함수·URL은 모든 형식에서 거부합니다.

JPEG/WebP quality 기본값은 0.92이며 PNG/SVG에는 지정하지 않습니다. 브라우저 네이티브 인코더가 요청 MIME을 생성하지 못하면 FORMAT_UNSUPPORTED입니다. 다른 형식으로 대체하지 않습니다. SVG는 foreignObject를 포함하며 순수 벡터나 디자인 도구 호환을 보증하지 않습니다.

```js
const png = await snapshot.toBlob({
  format:'png',
  size:{kind:'paper', name:'A4', ppi:300,
    marginMm:{top:10,right:10,bottom:10,left:10}},
  background:'#fff',
});
const svg = await snapshot.toSvg({size:{kind:'paper',name:'A4'}});
```

## 한도·소유권

각 Canvas는 한 변 8192 px·면적 32,000,000 px 이내입니다. 출력이 한도를 넘으면 OUTPUT_LIMIT이며 자동으로 줄이지 않습니다. 기존 direct foreignObject/XHTML div·CSS zoom 경로와, 원본보다 작은 영역을 crop하는 모든 래스터 경로에서 두 축 모두 1 이하이며 적어도 한 축이 1 미만인 래스터 출력은 원본을 배율1 Canvas로 확정한 뒤 축소합니다. 0.0.3부터 원본이 중간 Canvas 한도를 넘으면 최대 64조각으로 나눠 그립니다. 출력 1픽셀이 한 방향으로 원본 약 8,000px 이상이나 면적 32,000,000px 이상을 대표할 만큼 줄이면 최종 출력이 작아도 OUTPUT_LIMIT일 수 있고, 64조각으로 부족하면 OUTPUT_LIMIT입니다. 소수 원본 크기는 최종 source crop에 유지하고 임시 Canvas는 작업별 finally에서 해제합니다. 원본보다 작은 영역으로 crop하지 않는 reciprocal 경로·실효 배율1·확대는 유지합니다. SVG 축소는 아래 제한된 텍스트 보정을 적용하며, 일반 텍스트 전체의 줄 배치 보존을 보증하지 않습니다. 반환 Canvas와 소비자가 생성한 Blob URL은 소비자가 해제합니다.

출력 중 브라우저의 GPU 연결이 끊기면 Canvas가 오류 없이 비워집니다. 브라우저가 2D context의 `isContextLost()`나 Canvas의 `contextlost` 이벤트를 지원하면 `toBlob()`은 인코딩한 뒤, `toCanvas()`는 그리기가 끝난 뒤 이를 확인합니다. 그리는 중이나 인코딩한 뒤에 끊긴 것을 확인하면 출력 한 번에 최대 한 번만 다시 그리고, 또 끊기면 ENGINE_FAILED입니다. `toCanvas()`가 반환한 Canvas도 반환한 뒤에 끊길 수 있습니다. 반환 직후 `contextlost` 이벤트를 구독하고, 직접 인코딩한 뒤 2D context의 `isContextLost()`도 확인해 필요하면 다시 출력합니다.

출력 meta는 캡처 meta에 width/height/unit(px·css-px·mm), mime, contentRect를 추가합니다. mime은 toBlob·toSvg에서 출력 형식이고 toCanvas에서는 null입니다. sourceRect는 원본 CSS 영역입니다. 명시적 crop의 cropRect와 실제 워터마크의 watermarkRect가 선택적으로 추가됩니다. totalWidth·totalHeight·타일 메타데이터는 없습니다.

## SVG 축소의 제한된 텍스트 보존

0.0.2부터 직접 foreignObject/CSS zoom SVG 경로의 실효 배율이 두 축 모두 1 미만일 때, 적격한 절대 배치 단일 텍스트와 일반 block의 단일 Text 문단을 원본 배율로 처리한 뒤 기하 축소합니다. mm 출력은 CSS px 환산 후 배율을 판정합니다. 컨테이너의 그림자·클리핑 경로는 유지하며 PNG를 내장하거나 글꼴 크기·폭을 변경하거나 nowrap을 강제하지 않습니다.

적격 범위는 패딩·테두리·요소 자식·생성 콘텐츠·텍스트 효과가 없는 단순 LTR·가로쓰기 텍스트입니다. 절대 배치는 원본 한 줄에 한정하며, 일반 block은 static/relative의 단일 Text 노드로 된 한 줄·여러 줄 문단을 허용합니다. 일반 block은 외부 조상까지 보수적인 block 문맥을 요구하며 flex/grid·table·inline·flow-root·float·다단 등은 보정하지 않습니다. 캡처 내부의 float·음수 margin·박스 밖 효과나 비조상 요소와의 겹침 등 페인트 순서가 달라질 수 있는 문맥도 보정하지 않습니다. 이 조건은 일반 CSS의 효과 영역을 계산하는 기능이 아니며 검증한 제한적 block 문맥만 대상으로 합니다. 혼합 인라인·RTL·원본 transform/zoom 등 비적격 구조에도 기존 경로를 유지합니다. 검사 예산을 초과하면 일반 block 보정을 생략하며 기존 capture 입력 제한은 변경하지 않습니다. fallback 경로의 기존 줄 재배치까지 해결하는 것은 아닙니다. 일반 문단은 원본 used 크기를 유지하고, static의 무시되던 inset을 활성화하지 않으며, 캡처 중 전체 줄 rect 변화도 검사합니다. 원본 배치·글꼴 속성은 캡처 시 불변 데이터로 보관하므로 출력 시 원본 DOM을 다시 읽지 않습니다. 기본 SVG·실효 배율 1·확대·기존 reciprocal 경로·래스터 출력은 이 텍스트 보정의 대상이 아닙니다.

배율 문자열의 CSSOM 반올림을 피하되, 브라우저 내부 수치 연산까지 모든 배율에서 정확하게 상쇄된다고 보장하지 않습니다. 이는 일부 텍스트 재배치의 보완이며 일반 HTML 전체의 완전 벡터 변환이 아닙니다. WebKit에서 기존 SVG를 외부에서 다시 확대할 때 발생하는 그림자·clip 문제도 별도로 남습니다. 실제 지원·검증 범위는 [지원 상태](support.md)를 따릅니다.

## 검증 경계

2026-10-15 정리 후 고정 후보를 실제 Chrome 154.0.8037.98에서 검증했습니다. 기본·2배·custom·A4·JIS B4와 SVG의 치수·MIME·decode 및 대표 원본/출력 비교를 확인했습니다. 당시 Safari는 그림자·clip 재현 실패로 정식 지원에서 제외했습니다. 0.0.2의 해당 결함 보완과 native macOS Safari 27.0.1 한정 검증 결과는 [지원 상태](support.md)를 따릅니다.

## DOMRect 좌표 변환

crop은 일반 객체만 받습니다. DOMRect/DOMRectReadOnly를 직접 넘기면 `INVALID_OPTIONS/output`입니다. 변환 예시는 대상과 조상에 `transform`(반전·180도 회전 포함)·`translate`·`rotate`·`scale`·`zoom`이 없고 선택 영역이 대상 안에 있을 때 캡처 직전 화면 좌표를 사용합니다. 기존 snapshot에는 캡처 당시 좌표를 사용합니다. 바뀐 레이아웃을 출력하려면 좌표를 다시 측정하고 새로 캡처합니다.

```js
const targetRect = target.getBoundingClientRect();
const selectionRect = selection.getBoundingClientRect();
const crop = {x: selectionRect.x - targetRect.x, y: selectionRect.y - targetRect.y,
  width: selectionRect.width, height: selectionRect.height};
const output = await snapshot.toCanvas({crop});
```

워터마크 텍스트의 XML 1.0 금지 문자(U+FFFE, U+FFFF 포함)는 `INVALID_OPTIONS/output`입니다.
