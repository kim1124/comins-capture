# 소비 예제

`npm run build` 후 `node examples/geometry.mjs`로 용지 크기 계산을 실행합니다. DOM은 필요 없습니다.

[프레임워크 예제](frameworks/README.md)는 공개 capture를 사용하고, 실제 tarball 설치본으로 타입·SSR을 검사하고 실제 브라우저 소비 검증 환경을 구성합니다. Playground 역시 같은 루트 API를 사용합니다. [프레임워크 가이드](../docs/guide/frameworks.md)를 참고하십시오.

## 0.0.3 로컬 후보: crop·워터마크·요소 제외

[watermark-crop.mjs](watermark-crop.mjs)는 브라우저 앱에서 package root를 해석하는 bundler/import map과 함께 가져와 호출합니다. import 시 DOM에 접근하지 않습니다. 렌더가 완료된 연결된 HTMLElement와 선택적인 PNG/JPEG/WebP `File`을 `exportWatermarkedCrop(target, file)`에 전달합니다. 함수는 clean → text+crop → 선택적 image Blob+crop → clean 순서로 PNG를 생성하고 finally에서 snapshot을 dispose합니다. 반환값은 `{cleanBefore,text,image,cleanAfter}`이며 각 출력은 `{value:Blob,meta}`입니다. 파일을 생략하면 image만 undefined입니다. 생성한 Blob URL은 앱이 revoke해야 합니다.

예제 target과 `.toolbar` 사이 조상은 block/flow-root여야 하며 `.toolbar`는 양의 크기·margin 0·static/relative의 flow-root로 준비합니다. 버튼 대신 정적 일반 HTML을 사용합니다. 제외해도 미지원 입력·이미지 자원 정책 검사는 생략하지 않습니다. 작은 대상/긴 텍스트/과도하게 세로로 긴 이미지로 워터마크가 들어가지 않으면 INVALID_OPTIONS가 될 수 있습니다. 자세한 [출력 한도](../docs/guide/output-options.md)와 [제외 제약](../docs/guide/dom-integration.md)을 확인하십시오. 이 예제는 미게시 0.0.3 후보용이며 이전 공개 0.0.2 설치본의 API가 아닙니다.
