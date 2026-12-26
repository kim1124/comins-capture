# 입력과 자원 정책

0.0.3의 정적 HTML 계약입니다. 대상은 현재 document에 연결된 양의 크기를 가진 HTMLElement여야 합니다. body/documentElement 전체·다른 document·분리된 노드는 캡처하지 않습니다. 실제 검증 범위는 [지원 상태](support.md)를 따릅니다.

## 정적 HTML 범위

일반 HTML 텍스트·flex·table·IMG·CSS 이미지·장식용 before/after·선언된 웹 폰트를 처리합니다. 모든 CSS나 모든 HTML 요소의 재현을 보증하지 않습니다.

| 입력 | 처리·조건 |
|---|---|
| 일반 정적 HTML | 연결·크기·태그·계산 스타일 검사 후 복제 |
| IMG·CSS/pseudo 이미지 | loaded IMG와 지원 PNG/JPEG/WebP 바이트 필요 |
| 웹 폰트 | 접근 가능한 stylesheet의 font-face 선언과 해당 파일 바이트 필요 |
| SVG 이미지 | 직접 정규화 미지원. resolver로 소비자가 검증한 지원 raster Blob을 제공해야 함 |
| 폼 컨트롤·video·canvas·iframe·인라인 SVG·custom element·열린 Shadow DOM | UNSUPPORTED_CONTENT |
| 허용 목록에 없는 요소(`picture`·`kbd`·`wbr`·`details` 등)와 `data-capture` 속성이 있는 요소 | UNSUPPORTED_CONTENT |
| fixed/sticky·스크롤 이동·backdrop-filter·실행 중 animation | UNSUPPORTED_CONTENT |
| 캡처 root의 transform/zoom·세로 쓰기 | UNSUPPORTED_CONTENT |
| 조상의 확대·축소·회전·원근·zoom | UNSUPPORTED_CONTENT. 이동과 크기가 그대로인 반전·180도 회전은 허용하며, 출력에는 조상의 변환을 적용하지 않음 |
| CSS 변수 | 계산된 값으로 처리. 관련 스크롤바 규칙에 남은 var()는 UNSUPPORTED_CONTENT |
| `content-visibility:auto` | 0.0.3부터 표시된 그대로 캡처. 브라우저가 그리기를 건너뛴 요소는 자리 크기를 유지하므로, 내용이 더 크면 오류 없이 잘림. 전체가 필요하면 먼저 화면에 보이게 해야 함 |
| `text-overflow`·`line-clamp`로 줄인 글자 | 줄인 그대로 캡처. 원본 글자 노드를 잠시 바꿨다가 되돌리므로 MutationObserver가 호출될 수 있고, 글자 선택은 유지함 |
| 닫힌 Shadow DOM | 지원 밖. 플랫폼상 존재 감지 보장 불가 |

허용하는 태그는 `div span p a b strong i em u s small sub sup br hr h1`~`h6` `header footer main section article aside nav address blockquote pre code ul ol li dl dt dd table caption colgroup col thead tbody tfoot tr td th img figure figcaption time mark abbr cite q del ins label`입니다. `style`·`script`·`link`·`meta`·`template`·`noscript`는 건너뜁니다.

버튼·입력·저장 링크는 캡처 대상 밖에 둡니다. 레이아웃·이미지 decode·프레임워크 flush를 완료한 후 capture를 호출합니다. 준비 중 자원을 누락하거나 부분 성공을 반환하지 않습니다.

## 요소 제외

0.0.3부터 제공합니다.

`capture(target,{exclude:['.toolbar']})`는 검사·자원 준비·SVG 검증을 마친 뒤 일치하는 subtree를 빈 고정 크기 박스로 교체합니다. 원본 DOM·스타일은 수정하지 않고 측정된 박스 공간을 유지합니다. 다른 제외 정책에는 새 capture가 필요합니다.

- `exclude?: readonly string[]`는 기본 생략입니다. 최대 32개, 각각 공백 외 문자가 있는 길이 512 이하 CSS selector이며 ready 이전에 복사·freeze합니다. ready 이후 원본에서 대상을 확정합니다. 빈 목록·미일치는 no-op입니다. 일치한 display:none 요소에는 교체 박스를 만들지 않습니다. 복제본에서 원본 id와 class를 제거하고, 스크롤바 규칙은 제외되지 않은 요소를 기준으로 수집합니다. 중첩 일치는 최상위로 병합합니다. 잘못된 selector·capture root 일치는 `INVALID_OPTIONS/prepare`입니다.
- 대상은 양의 크기·static/relative·사방 margin 0의 block/flow-root여야 합니다. flow-root 또는 양축 overflow hidden/auto/scroll로 독립 formatting context를 형성해야 하며 기존 scroll 위치 0 조건도 유지합니다. 대상과 capture root까지 조상은 transform/zoom/float/다단/세로 쓰기 없이 일반 block/flow-root 문맥이어야 합니다. inline/table/flex/grid 문맥은 `UNSUPPORTED_CONTENT/prepare`입니다. capture root 바깥 조상으로 새 제외 제약을 확장하지 않습니다.
- 입력 allowlist·원본 변경 검사·리소스 정책을 그대로 적용합니다. 제외한 input/button/canvas/Shadow DOM도 미지원이고, 제외 이미지도 resolver/network 정책을 통과해야 합니다. 제외는 default-deny 우회가 아닙니다. 예제 toolbar는 버튼 대신 정적 일반 HTML로 구성합니다.
- 교체할 박스가 있고 원본 검사 노드 class에 엔진 생성 namespace인 `c`+숫자 token이 있으면 CSS 소유권 충돌을 피하기 위해 `UNSUPPORTED_CONTENT/prepare`로 거부합니다. 교체할 박스가 없으면 이런 class를 겹치지 않는 이름으로 바꿉니다. 다만 스크롤바 규칙의 `[class...]` 속성 selector가 이름을 바꾼 class에 의존할 수 있으면 `UNSUPPORTED_CONTENT/capture`로 거부합니다.
- 교체 박스에는 원본 id/class/title/alt·텍스트·이미지·자식·pseudo를 복사하지 않습니다. 비제외 노드와 공유하는 텍스트·이미지·스타일은 유지됩니다. 스크롤바 규칙은 비제외 노드와 맞는 selector만 남깁니다. 남길 selector가 제외한 요소에만 있는 id/class를 포함하거나, 속성 selector가 형제 결합자 또는 해석할 수 없는 구문과 함께 있으면 `UNSUPPORTED_CONTENT/capture`로 거부합니다. 이 기능은 출력 생략이며 원본 페이지·검증 중간 자원·폰트·접근 가능한 DOM의 보안 삭제나 개인정보 익명화를 보증하지 않습니다.

## 네트워크 정책

기본값은 `network:'deny'`, `credentials:'omit'`입니다. 앱이 이미 표시한 이미지·폰트도 캡처 과정에서 바이트 확보가 필요할 수 있습니다. 앱 자체의 요청과 resolver가 직접 수행한 외부 동작까지 이 정책이 통제하지는 않습니다.

신뢰하는 동일 출처 자원을 캡처가 직접 요청하게 할 경우입니다. capture와 target이 준비된 클라이언트 코드에서 실행합니다.

```js
const snapshot = await capture(target, {
  resources: {network:'same-origin'},
});
try {
  const result = await snapshot.toBlob({format:'png'});
  // result.value를 사용합니다.
} finally {
  snapshot.dispose();
}
```

다른 출처를 허용할 때는 origin만 명시합니다. 경로·쿼리·wildcard는 허용 목록 값이 아닙니다. 허용하더라도 CORS·CSP·응답 내용·decode 검사는 계속 적용됩니다.

```js
const options = {
  resources: {
    network:{origins:['https://assets.example.com']},
    credentials:'omit',
  },
};
```

credentials를 same-origin으로 지정해도 교차 출처 요청에는 credentials를 보내지 않습니다. redirect는 거부하며 이미지·폰트 오류가 나면 다른 출처나 포맷으로 자동 대체하지 않습니다.

## resolver로 바이트 제공

캡처 대상의 글꼴을 찾을 때 비활성 스타일시트와 현재 적용되지 않는 미디어 규칙은 건너뜁니다. 같은 글꼴을 `unicode-range`로 나눈 경우, 대상 문자와 겹치지 않는 조각은 요청하거나 SVG에 넣지 않습니다. 줄 높이 계산에 쓰이는 U+0020 조각은 유지합니다. 보존된 공백이나 inline 박스 사이 공백처럼 폭을 차지하는 공백은 다른 글자가 없어도 해당 웹 폰트를 요청하며, 접히는 들여쓰기만 있는 요소 때문에 폰트를 요청하지는 않습니다. 예를 들어 영문 A만 있는 단순한 문단은 한글 전용 파일을 요청하지 않습니다.

문자 변환, 가상 요소의 생성 콘텐츠, 결합 문자 등으로 필요한 범위가 불확실하면 조각을 보존합니다. 선택된 선언의 모든 `src`에 기존 검증을 적용합니다. 캡처 도중 미디어 조건이 바뀌어 선택된 폰트가 달라지면 `SOURCE_CHANGED`로 중단합니다.

이미 확보한 Blob을 URL 기준 Map에서 제공할 수 있습니다. 아래 함수의 cache는 애플리케이션이 채운 `Map<string, Blob>`이며 key는 해석된 절대 URL입니다.

```js
async function captureWithResources(target, cache) {
  return capture(target, {
    resources: {
      network:'deny',
      resolve: async ({url, signal}) => {
        if (signal.aborted) throw signal.reason;
        return cache.get(url);
      },
    },
  });
}
```

호출자는 반환 snapshot을 사용한 뒤 dispose해야 합니다. resolver는 `{resourceRef, kind, url, signal}`을 받고 `Blob | undefined`를 반환합니다. kind는 image/font입니다. undefined는 무시나 성공이 아니라 네트워크 정책 적용으로 이어지므로 deny 상태에서 미해결 자원은 실패합니다. 비동기 fetch를 구현한다면 전달받은 signal을 연결하고 바이트의 MIME·유효성을 확인합니다. MIME 매개변수는 무시합니다. 폰트는 `application/octet-stream`과 구형 폰트 MIME도 파일 시그니처가 맞으면 받습니다. 이미지는 PNG/JPEG/WebP MIME과 실제 바이트가 일치해야 합니다.

폰트는 읽을 수 있는 stylesheet의 font-face가 필요하며 local() 선언·출처 불명 FontFace·검증할 수 없는 활성 stylesheet는 거부합니다. 여러 src 파일 중 하나만 정상이라고 나머지 손상을 통과시키지 않습니다. SYSTEM_FONT 진단은 실제 폰트와 관계없이 모든 캡처에 포함됩니다. 시스템 폰트와 fallback이 환경에 따라 달라질 수 있음을 알리며 브라우저 간 같은 글리프를 보증하지 않습니다.

### `data:` 자원과 CSP

0.0.3부터 base64 `data:` 이미지와 폰트는 요청 없이 읽으므로 `network:'deny'`에서도 캡처합니다. resolver가 있으면 먼저 호출합니다. 크기 한도와 형식 검사는 다른 자원과 같습니다. base64가 아닌 `data:` 주소와 SVG 이미지는 `RESOURCE_UNVERIFIABLE`입니다.

캡처와 PNG·JPEG·WebP·Canvas 출력은 내부에서 `data:` 이미지를 사용합니다. 페이지에 CSP가 있으면 `img-src`에 `data:`를 허용하고, 웹 폰트를 쓰면 `font-src`에도 허용합니다. 이미지를 막으면 `UNSUPPORTED_ENVIRONMENT`로 실패합니다.

## 자원·출력 한도

| 항목 | 한도 |
|---|---|
| 개별 준비 자원 | 16,000,000 bytes |
| 준비 자원 합계 | 64,000,000 bytes |
| 입력 이미지 | 한 변8192px·면적32,000,000px |
| 검사 대상 HTML 노드 | 10,000개 |
| 단일 출력 Canvas | 한 변8192px·면적32,000,000px |

숫자 한도 이내라도 브라우저 메모리·decode·지원 입력 검사를 통과해야 합니다. 최대 크기 전체의 성능이나 성공을 실측한 것은 아닙니다.

## 캡처 중 상태와 SVG 검증

`ready → DOM 검사 → 자원 준비 → 엔진 직렬화 → SVG 검증 → 원본 변경 검사 → snapshot` 순으로 처리합니다. ready는 프레임워크 렌더와 자원 준비를 기다리는 용도이며 전달받은 signal을 존중해야 합니다. 검사 뒤 원본 DOM·계산 스타일·대상 안의 위치·크기가 바뀌면 SOURCE_CHANGED로 종료할 수 있습니다. 페이지 스크롤처럼 대상 전체가 함께 움직이는 변화는 `display:contents` 요소가 있어도 허용합니다.

생성된 SVG의 요소·속성·CSS URL을 허용 목록으로 검사하고 script·이벤트·외부 자원·DOCTYPE·entity·불확실한 CSS 구문을 거부합니다. 모든 출력은 같은 검증 SVG에서 생성합니다. 임의 SVG 입력을 받는 범용 sanitizer API나 소비 애플리케이션 전체의 네트워크 차단 기능은 아닙니다.

오류는 [문제 해결](troubleshooting.md), 호출 옵션은 [API](api.md), 출력 크기·포맷은 [출력 옵션](output-options.md)을 참고하십시오.

개별 16,000,000 bytes·전체 64,000,000 bytes 한도에서 IMG는 같은 URL이어도 나타날 때마다, CSS 이미지와 폰트는 URL마다 한 번 합산합니다. 브라우저에 따라 CSS 이미지가 요소마다 SVG에 들어갈 수 있으며, 이때 캡처 단계 SVG가 32,000,000자를 넘으면 `OUTPUT_LIMIT/capture`입니다. Content-Length와 스트림 누적 크기로 초과를 조기 거부하고 reader를 취소합니다. resolver/memory Blob도 준비 전에 검사하며 소비자 resolver의 기존 할당이나 전송 내부 버퍼까지 제한하지 않습니다.
