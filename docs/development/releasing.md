# 최초 공개 배포 준비

이 문서는 유지관리자를 위한 저장소 운영 안내입니다. 0.0.1은 2026-10-16, 0.0.2는 2026-10-24 npm에 게시했습니다. 아래 "남은 조건"은 0.0.1 최초 게시 전 기록이며, 후속 버전에는 확정 순서와 게시 후 종료 조건을 다시 적용합니다. 승인된 로컬 미게시 Comins Contract v1.12와 일치하는 Governance의 RELEASE_POLICY·OSS_LICENSE_POLICY·SENSITIVE_DATA_STANDARD를 기준으로 정리했습니다. 공통 정책 원본은 Governance가 소유합니다.

## 최초 게시 전 남은 조건

용지 치수는 2026-10-16 공개 업체 자료 교차 대조와 24조합 기하 검증으로 확인했습니다. JISC 로그인·공식 원문 열람은 필수 조건이 아닙니다. 원문 직접 열람 미실시와 검증 범위는 [대조 기록](../worklogs/2026-10-16-paper-dimension-corroboration.md)을 따릅니다.

- 최종 문서·Git revision과 정확한 tarball 고정 및 검증. private:false·publishConfig.access:public과 홈페이지·이슈 메타데이터는 로컬에 준비했으며 실제 게시 승인을 의미하지 않습니다.
- 최종 원격 CI·보호 설정 재확인. 보안 정책 보완은 PR #2·19a24db로 보호 병합했고 push CI38855390737에서 Sensitive data·Package가 통과했습니다. 이후 게시 경로 변경은 별도 PR·필수 CI·보안 검토로 확인합니다.
- [보안 정책](../../SECURITY.md)과 bug/feature Issue Forms의 보호된 기본 브랜치 반영 및 해당 PR의 필수 CI 확인. 작성 상태만으로 공개 반영을 주장하지 않습니다.
- Private Vulnerability Reporting·dependency alerts·기대 신원 Secrets의 현재 상태 재확인. 2026-10-16 후속 승인 뒤 PVR·dependency alerts 활성화와 알림 조회에 성공했고 열린 의존성 알림은0건입니다. 검증된 Comins 신원으로 기대값 Secrets2개를 저장하고 생성 메타데이터를 재확인했습니다. 원시 값은 기록하지 않았으며 게시 직전 신원 확인은 별도로 유지합니다.
- commit·push·PR·태그·Release·npm 게시의 유지관리자 승인.

Safari는 알려진 그림자·clip 실패로 정식 지원에서 제외합니다. Edge/Firefox·실제 모바일·저사양·장기 메모리는 미검증입니다. 구현 완료와 브라우저 검증·공개 배포 완료를 각각 구분합니다.

## 후보 확정 순서

1. [출시 조건](../release-readiness.md)과 [지원 상태](../guide/support.md)의 범위·실행 증거·남은 항목을 확인합니다.
2. version·lockfile·CHANGELOG·README·docs/guide를 같은 후보에 맞춥니다. 미지원 기능을 정식 지원으로 표시하지 않습니다.
3. `npm run verify`를 실행하고 관련 브라우저 증거의 소스·설정·의존성 동일성을 확인합니다. package metadata 변경은 영향을 받는 artifact 검증을 무효화하지만 동일 runtime의 성능 결과까지 자동 무효화하지는 않습니다.
4. 최종 후보마다 한 번 `npm pack --json --ignore-scripts`로 artifact를 만들고 반환 파일 목록을 package.json의 files 허용 범위와 비교합니다. 최초0.0.1은 이미 검증한 로컬 후보를 사용합니다. 이후 [trusted publishing 경로](trusted-publishing.md)의 workflow가 생성한 정확한 artifact가 기준이며 별도 로컬 후보로 바꾸지 않습니다.
5. 같은 tarball을 임시 디렉터리에 추출해 Gitleaks와 LICENSE·제3자 고지·내부 엔진 공급을 검사합니다. scanner 출력·탐지값은 보존하지 않고 상수 형태의 결과만 기록합니다.
6. 같은 tarball을 별도 소비 프로젝트에 설치해 공개 import·타입·SSR import·필요한 브라우저 소비 검사를 수행합니다. 해시·npm integrity·파일 수·검증 상태를 기록합니다.
7. 승인된 소스 revision과 정확한 후보를 연결해 게시 단계로 넘깁니다. 게시 직전에 다시 pack한 다른 파일로 바꾸지 않습니다.

문서도 배포 내용입니다. README나 docs/guide 변경 뒤에는 이전 후보가 현재 checkout 전체를 포함한다고 보고하지 않습니다. 이전 artifact·해시·검증 기록은 보존하고 새 후보 디렉터리를 사용합니다.

## 첫 게시와 이후 게시

새 npm 패키지는 registry에 존재하기 전 staged publishing/trusted publisher를 등록할 수 없으므로 첫 공개 버전은 유지관리자2FA로 대화형 bootstrap 게시합니다. 자동화 토큰은 사용하지 않습니다. 실제 최초 게시 전 현재 공식 npm 동작과 계정·패키지 준비 상태를 다시 확인해야 합니다.

첫 게시 직후 kim1124/comins-capture·publish.yml·npm environment를 trusted publisher로 등록합니다. 이후에는 trusted publisher의 staged publish와 유지관리자2FA 승인을 사용하고 토큰 게시를 허용하지 않습니다. [게시 경로와 신원 검사](trusted-publishing.md)의 코드·설정·실제 실행 결과를 각각 확인하며 workflow 작성만으로 provider 등록이나 실제 staging 성공을 주장하지 않습니다.

계정 식별 정보는 승인된 공개 handle·GitHub noreply·용도가 정해진 service identity 경계를 따릅니다. npm에는 GitHub noreply 대신 이메일 검증을 완료한 전달 가능한 Comins service identity를 사용합니다. 기대값은 이 저장소의 GitHub Actions Secrets `COMINS_NPM_PUBLIC_NAME`·`COMINS_NPM_PUBLIC_EMAIL`에만 보관합니다. 설정 시 검증된 기존 Comins 서비스 신원과 npm profile을 값 노출 없이 비교하고 이메일 검증·게시용2FA·비어 있는 개인 프로필을 확인합니다. 이 일치는 기대값 설정·검증을 대신하지 않습니다. 게시 직전 기대값과 현재 신원을 다시 확인하고 결과가 없거나 불일치하면 중단합니다.

배포용 service identity·권한·인증·소유권을 검증할 때 개인 연락처나 토큰을 로그에 노출하지 않습니다. provider Secrets는 평문 재조회가 불가능하므로 생성 메타데이터 확인만으로 게시 시점의 값 일치까지 주장하지 않습니다. 이후 publish workflow에는 마스킹된 Secrets를 사용하는 fail-closed 신원 검사를 연결해야 합니다. provenance는 지원되는 GitHub Actions trusted publishing 경로에서 확인합니다.

## 게시 후 종료 조건

registry에 버전이 보이는 상태는 게시 완료 확인의 시작입니다. 정확한 버전·dist-tag·게시자/유지관리자 identity·공개 artifact 무결성·서명·provenance를 확인하고 공개본을 별도 소비 프로젝트에 설치해 검증합니다. 보호된 소스 병합·필수 CI·release run과 로컬/원격 기본 브랜치 상태도 맞춥니다.

모든 해당 확인이 끝난 뒤 종료 시각·버전·artifact·실행 결과·남은 리스크를 추가 기록합니다. 미확인 항목이 있으면 published 상태로 남기고 closed로 표시하지 않습니다. 남은 브랜치·worktree 삭제는 별도 승인 대상입니다.

0.0.1 후보의 과거 기록은 [후보 준비 보고서](../worklogs/2026-10-15-0.0.1-candidate-preparation.md), 전체 근거는 [문서 목차](../README.md)에서 찾습니다.
