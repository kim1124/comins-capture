# Capture 0.0.3 요소 제외 실행 계약

작성일: 2026-11-05. 사용자 실행 요청에 따라 기존 범위안의 미결 세부사항을 확정한 로컬 구현 계약이다. crop·워터마크는 [기존 설계](2026-10-25-capture-v003-watermark-crop-design.md)를 따른다. 구현·브라우저 인수 결과는 [작업 기록](../../worklogs/2026-11-05-v003.md)에서 별도로 관리한다.

## 공개 옵션과 경계

- `capture(target, {exclude: readonly string[]})`: 기본 생략, 빈 목록은 기존 동작. 최대 32개, 각각 공백 외 문자가 있는 길이 512 이하의 CSS selector. 목록은 ready 이전에 복사·freeze한다. callback, 별도 mode, 재배치는 없다.
- selector 해석·대상 확정은 ready 이후 원본 inspection에서 수행한다. 루트가 일치하거나 문법이 잘못되면 INVALID_OPTIONS/prepare. 미일치는 no-op, 중첩 일치는 최상위 대상 하나로 병합한다. display:none으로 기존 inspection에서 빠진 요소는 출력에도 없으므로 no-op다.
- 현재 전체 입력 allowlist 검사·리소스 취득/검증을 모두 통과해야 한다. 제외로 input/button/Canvas/Shadow DOM 등 미지원 입력을 허용하거나 default-deny를 우회하지 않는다. 제외 영역 이미지도 resolver/network 정책이 필요하다.
- 제외 대상은 `display:block` 또는 `flow-root`, static/relative, 양의 너비·높이, 사방 margin 0이어야 한다. flow-root 또는 양축 overflow hidden/auto/scroll로 원래부터 독립 formatting context를 형성해야 한다. 원본 scroll 값 0 조건은 그대로다.
- 대상 및 대상부터 capture root까지의 조상은 transform/zoom/float/multicol/비수평 writing-mode가 없어야 하고 조상 display는 block/flow-root여야 한다. inline/table/flex/grid 문맥은 UNSUPPORTED_CONTENT/prepare다. capture root 바깥의 레이아웃은 제외가 변경하지 않으며 기존 capture 제한을 유지한다.
- 원본 검사 노드의 class에 엔진 namespace `c` + 숫자가 있으면 실제 제외 요청은 UNSUPPORTED_CONTENT로 거부한다. 원본 class와 생성 CSS의 소유권 충돌을 숨겨 통과시키지 않는다. 빈 목록·미일치·옵션 생략 경로는 변경하지 않는다.

## 구조와 보안

full inspect → resolve → prepare → engine → 기존 verifySvg → verifiedDomText까지 전체 원본을 검증한다. 그 뒤 모듈 소유 후처리로 대상 subtree를 비어 있는 border-box div로 대체한다. 실제 측정 width/height, 위치·clear·방향만 유지하고 visibility hidden/overflow hidden 및 고정 min/max 크기를 설정한다. 원본 id/class/title/alt·텍스트·이미지·자식·pseudo 식별자는 복사하지 않는다.

engine이 생성한 단일 `.cN` 및 `.cN::before/after` 규칙은 생존 요소가 해당 class를 사용하는 경우만 유지한다. 공유 rule은 비제외 콘텐츠를 위해 보존한다. 기타 CSS는 URL이나 실제 content를 포함하면 소유권이 불명확하므로 거부한다. 알 수 없는 at-rule도 거부하고 준비된 font-face만 유지한다. CSS 전체를 정규식으로 재작성하지 않고 CSSOM을 사용한다. 외부 source SVG 검증 allowlist를 넓히지 않는다.

제외 subtree의 textRun metadata도 제거하여 SVG 축소 보정 경로에서 텍스트가 재등장하지 않게 한다. 동일한 텍스트·이미지가 비제외 노드에 있으면 유지한다. snapshot은 새 제외 정책을 적용하지 않으며 다른 정책에는 새 capture가 필요하다. 원본·스타일·DOM 속성을 임시 변경하지 않는다.

이 기능은 캡처에서 불필요한 영역을 빼는 기능이다. 원본 페이지·검증 중간 자원·준비된 폰트·접근 가능한 DOM의 보안 삭제나 개인정보 익명화를 보증하지 않는다.

## 파일·회귀 계획

1. `src/dom/exclude.ts`: DOM-free 옵션 복사·검증, 검사된 노드의 대상/기하 선택, 검증 SVG의 구조화 후처리. `test/unit/exclusion-options.test.mjs`의 실패 후 구현한다.
2. `src/core/capture.ts`: 옵션 전달. `src/dom/inspect.ts`: full 검사 후 대상 선택. `src/core/dom.ts`: full verify 후 redaction 및 제외 textRun 제거. no-match는 원래 SVG 그대로 반환한다.
3. `test/browser/exclusion-regression.{html,mjs}`: 원문/속성/전용 image/pseudo 제거, 동일 텍스트 유지, 원본 불변·주변 픽셀 exact, 중첩·미일치·빈 목록·mutable 옵션·루트/문법 오류·inline/flex 거부·미지원 입력 및 리소스 정책 비우회. 최초 RED 증거는 output/verification/2026-11-05-v003/exclusion-red.json에 보존한다.
4. Playground는 명시적인 flow-root 툴바 예제로 제한을 설명한다. crop·워터마크 조합과 PNG/SVG 출력 검증을 연결한다. 전체 verify 및 Chrome/native Safari 인수는 최종 통합 뒤 별도 실행한다.
