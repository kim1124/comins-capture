# Capture npm 벤치마킹 기록

작성일: 2026-11-05 KST. 상태: 기능 조사 기록. 구현·엔진 교체·릴리스 승인이 아니다.

## 조사 범위와 근거

브라우저에서 DOM을 이미지로 변환하는 npm 후보 8개를 비교했다. 서버용 Puppeteer/Playwright와 PDF 전용 패키지는 모집단에서 제외했다. npm 전체 패키지의 전수 순위가 아니다. 다운로드 수는 기능별 사용률·사용자 수·품질을 뜻하지 않는다.

2026-11-05 대화 중 npm Registry의 latest metadata, npm Downloads API, GitHub 기본 브랜치 최신 커밋을 직접 조회했다. 주요 5개 후보는 npm tarball의 README를 메모리에서 읽어 개발 브랜치와 배포본을 구분했다. 설치·패키지 코드 실행·렌더링 속도/정확도/메모리 비교는 하지 않았다. 원본 HTTP 응답 파일은 저장하지 않았으며 아래 표는 조회 결과를 옮긴 기록이다. 현재 상태 확인 시 재조회한다.

| 모듈 | 다운로드 2026-10-28~11-03 | npm latest | 해당 버전 게시일 UTC | 기본 브랜치 최신 커밋일 UTC |
|---|---:|---|---|---|
| html2canvas | 25,493,973 | 1.4.1 | 2022-01-22 | 미조회 |
| html-to-image | 11,434,037 | 1.11.13 | 2025-02-14 | 2026-11-02 |
| modern-screenshot | 4,526,992 | 4.7.0 | 2026-04-16 | 2026-04-16 |
| html2canvas-pro | 2,859,557 | 2.6.2 | 2026-11-04 | 2026-11-05 |
| @zumer/snapdom | 1,093,543 | 3.7.1 | 2026-11-03 | 2026-11-04 |
| dom-to-image | 532,585 | 2.6.0 | 2017-10-04 | 미조회 |
| dom-to-image-more | 316,848 | 3.11.0 | 2026-09-24 | 2026-09-24 |
| dom-to-image-improved | 1,832 | 2.8.0 | 2019-10-16 | 미조회 |

API 재조회 형식: `https://registry.npmjs.org/<package>/latest`, `https://api.npmjs.org/downloads/point/2026-10-28:2026-11-03/<package>`, `https://api.github.com/repos/<owner>/<repo>/commits?per_page=1`。 scoped package는 적절히 URL 인코딩한다.

주 비교 대상은 html-to-image(사용 규모), html2canvas-pro(최근 게시와 CSS), SnapDOM(기능 확장), modern-screenshot(반복 작업), dom-to-image-more(clone/리소스 제어)다. 위 5개 저장소는 조회 당시 archived=false였다. 최신 커밋 하나가 지속적인 유지보수 품질을 증명하지는 않는다.

## 기능 전체 목록

번호는 기록 식별자이며 0.0.3 구현 순서가 아니다. 공식 문서의 기능 선언은 Capture에서의 지원·품질을 증명하지 않는다.

| ID | 기능 | 비교 근거 | 활용 및 검토점 | 0.0.3 권고 |
|---|---|---|---|---|
| B01 | 요소 제외 | html-to-image filter, SnapDOM exclude | 버튼·툴바 제외; 자리 유지/재배치 의미 구분 | 자리 유지만 포함 |
| B02 | clone·캡처 전용 스타일 조정 | html2canvas onclone, dom-to-image-more adjustClonedNode/onclone | 원본 불변; 임의 변경과 검증 정책 충돌 | 보류 |
| B03 | 최신 CSS·텍스트 재현 | html2canvas-pro, SnapDOM | 색상 함수·CSS 변수·object-fit·그림자·clip·mask·blend·filter·줄바꿈 | 기존 경로 회귀만; 지원 확대 보류 |
| B04 | 폰트·이미지 준비/실패 진단 | html-to-image, dom-to-image-more, SnapDOM | 리소스 준비, CORS·정책 차단·decode·timeout 구분 | 기존 정책 유지; 공개 진단 확장 보류 |
| B05 | 폰트·이미지 재사용 | html-to-image fontEmbedCSS, dom-to-image-more 사용 폰트 선별 | 캐시 수명·무효화·메모리 검토 | 보류 |
| B06 | 폼의 현재 값·체크 상태 | SnapDOM | native control 차이·비밀번호 정책 | 보류 |
| B07 | 현재 스크롤 상태 보존 | SnapDOM, dom-to-image-more preserveScroll | 중첩 scroll·clip·fixed/sticky; 전체 콘텐츠와 구분 | 보류 |
| B08 | Canvas·인라인 SVG 포함 | SnapDOM, dom-to-image-more clone 교체 예제 | 읽을 수 있는 2D Canvas·외부 SVG 참조; WebGL 별도 | 보류 |
| B09 | 영역 선택·crop | html2canvas x/y/width/height, SnapDOM clip | 각 모듈 좌표 계약은 다름; Capture snapshot 로컬 좌표로 설계 | 포함 |
| B10 | 진행 상태·오류 알림 | modern-screenshot progress, html2canvas-pro onProgress/onError | 단계 알림과 실제 완료율 구분 | 보류 |
| B11 | 긴 이미지·분할 렌더링/인코딩 | SnapDOM 3.7.1 README | 전체 Canvas 없이 구간 처리; 품질·한도·인코더 검증 | 보류 |
| B12 | 반복 캡처 context·Worker·자동 재캡처 | modern-screenshot, SnapDOM | snapshot 다중 출력과 DOM 재캡처를 구분 | 보류 |
| B13 | Shadow DOM·Web Components | SnapDOM, html2canvas-pro | slot·스타일·리소스 경계 | 보류 |
| B14 | iframe | SnapDOM | 동일 출처와 교차 출처 구분; 교차 출처 접근 제한 | 보류 |
| B15 | PDF·페이지 나눔 | SnapDOM 플러그인 | 이미지 PDF와 검색 가능한 문서 구분; 표·문단 분할 | 보류 |
| B16 | HTML·텍스트/JSON·요소 맵 출력 | SnapDOM 플러그인 | 이미지 외 출력과 민감 데이터 처리 | 보류 |
| B17 | 편집 가능한 벡터·Figma 연계 | SnapDOM 플러그인 | foreignObject SVG와 다른 출력 계약 | 보류 |
| B18 | GIF·영상 기록 | SnapDOM 플러그인 | 정적 snapshot과 다른 수명·시간축 | 보류 |
| B19 | 포맷·배율·크기·품질·배경 | 주요 비교 모듈 공통 | Capture 기존 기능과 대비; ISO/JIS 용지 등 기존 계약 유지 | 기존 기능 회귀 |

## 기존 계획 및 별도 아이디어

| ID | 항목 | 근거와 취급 |
|---|---|---|
| C01 | 텍스트/이미지 워터마크 | 기존 0.0.3 계획에서 계승. 이번 npm 조사로 보편적 핵심 기능이라고 확인한 것은 아님 |
| C02 | 마스킹·개인정보 가림 | 요소 제외와 관련된 아이디어. 선택 영역 픽셀 처리와 SVG 원문 삭제는 별도 계약; 0.0.3 보류 |
| C03 | DOM 텍스트 추출·OCR | 앞선 대화의 참고 항목. DOM 추출과 이미지 OCR 분리; 0.0.3 제외 |
| C04 | 이미지에 합성된 워터마크 제거 | 인페인팅으로 원본 복원 보장 불가; 0.0.3 제외 |
| C05 | 서버·URL 캡처 | 브라우저 npm 모듈과 다른 운영 모델; 이번 비교 모집단 및 0.0.3 제외 |
| C06 | 가상화 테이블 전체 캡처 | DOM에 없는 행은 애플리케이션 연동 필요; 긴 이미지 출력과 별개이며 0.0.3 제외 |

## 공식 출처

- [html-to-image](https://github.com/bubkoo/html-to-image) — 배포본 1.11.13과 개발 중 README를 구분한다.
- [html2canvas 설정](https://html2canvas.hertzen.com/configuration), [지원 CSS](https://html2canvas.hertzen.com/features)
- [html2canvas-pro](https://github.com/yorickshan/html2canvas-pro)
- [modern-screenshot](https://github.com/qq15725/modern-screenshot)
- [dom-to-image-more](https://github.com/IDisposable/dom-to-image-more)
- [SnapDOM](https://github.com/zumerlab/snapdom), [기능](https://github.com/zumerlab/snapdom/blob/main/FEATURES.md)
- [Tesseract.js](https://github.com/naptha/tesseract.js), [OpenCV 텍스트 검출·제거](https://opencv.org/blog/text-detection-and-removal-using-opencv/)

버전 번호는 조사 시점에 한정한다. 변경 가능한 웹 문서의 후속 내용은 해당 배포본의 기능으로 자동 소급하지 않는다. Capture의 고정 엔진 3.2.0을 최신 SnapDOM으로 교체하는 계획은 포함하지 않는다.

0.0.3의 현재 범위 제안은 [재구성안](2026-11-05-capture-v003-scope.md)을 따른다. 보류 항목의 차기 버전 번호나 구현 순서는 확정하지 않았다.
