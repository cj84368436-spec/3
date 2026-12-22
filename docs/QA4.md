# 끄적 4차 검증

기준 커밋 36c1562. Supabase 단독 구성과 ViewShot·Canvas 기기 합성을 유지한다. 테스트 프로젝트만 사용한다.

## 확인 경로

- 앱에서 로그인 후 설정 → 회원 탈퇴. 웹은 Expo 정적 빌드의 /delete-account/ 경로다. 같은 프로젝트의 공개 URL과 publishable 키, 앱 모드를 지정해 빌드해야 한다. 이메일 인증번호 발송 시 새 가입을 금지하며 삭제는 본인 ID, 명시적 확인, 최근 10분 이내 발급된 OTP 세션을 요구한다. Auth 이메일 템플릿에 인증번호를 설정한다. 완료 응답 202는 접수이며 삭제 완료가 아니다. 장애가 나면 정리 작업에서 재시도한다.
- 앱의 실제 생성 결과와 일기 상세에서 AI 생성 그림 → 신고하기로 사유를 선택한다. 같은 작업·사유는 같은 접수 번호를 반환한다. 검토 담당자는 비공개 film.reports의 open 항목을 확인하고 reviewed 또는 closed로 처리한다. 신고된 이미지를 별도 복제하지 않으므로 저장 확인 후 원본 결과 재열람은 보장하지 않는다. 담당자·응대 기준을 확정해야 한다.
- AI 표시를 일기 목록 및 합성 내보내기에 포함한다. 그림만 저장하는 원본 PNG는 변경하지 않는다.
- 일기 저장과 같은 기록에 ack 대상 ID를 남긴다. 저장 확인은 시작·복귀·30초 간격으로 재시도하고 성공 후 별도 확인값을 기록한다. 서버는 작업 한 건만 진행할 수 있고 ack 중복을 허용한다. 미수신 만료와 탈퇴 보관 기준은 [방침 초안](PRIVACY.md)에 정리했다.
- Play 사용 시 시작·복귀·활성 중 30초마다 구매를 조회한다. 공급자 검증과 원장 반영 후 소비하며 서버는 5분 주기로 최대 3건씩 점차 간격을 늘려 재처리한다. 토큰별 잠금과 원장 고유 제약으로 재지급·중복 환불을 방지한다. 취소·전액 환불에만 대응하며 한 번에 상품 한 개만 허용한다. 환불 동기화는 29일 범위이므로 장기 장애 시 별도 대사가 필요하다.

## OpenAI 점검

[종료 일정](https://developers.openai.com/api/docs/deprecations)에서 dall-e-3(2026-05-12), gpt-image-1(2026-10-23), gpt-image-1-mini와 gpt-image-1.5(2026-12-01) 종료 및 gpt-image-2 종료 예정(2027-02-10)을 확인했다. 기존 Edge는 환경값을 그대로 사용했다. 실제 비밀 설정은 조회하지 않았다.

[Images Edit 명세](https://developers.openai.com/api/reference/resources/images/methods/edit)에 맞춰 gpt-image-2.6-flare와 gpt-image-2.6-sunburst만 허용한다. JSON images 배열에 JPEG 데이터 URL을 넣고 store=false, n=1, PNG 결과를 사용한다. 기존 프롬프트를 유지한다. [데이터 보관 안내](https://developers.openai.com/api/docs/guides/your-data)를 계약과 대조한다. 실제 지원 권한·원가·품질·처리시간은 미검증이다.

## 재현과 범위

- Node 24에서 npm run check, npm run build, npx expo export -p android. Android 번들 생성은 APK나 실기기 검증과 다르다.
- server에서 npm test. 임시 PostgreSQL과 모의 공급자로 27건 통과. 운영용 인증·스토리지·결제 호출 없이 검증했다.
- 테스트용 공개 설정으로 빌드하고 dist를 로컬에서 제공한다. TEST_URL과 DEMO를 같은 주소로 설정하고 tests/web.py, tests/edge-sheet-web.py, tests/orientation-web.py, tests/account-web.py를 Python Playwright로 실행한다. 탈퇴 테스트는 Supabase 요청을 가로채며 실제 메일이나 삭제를 실행하지 않는다.
- 테스트 Supabase에서 인증 없는 요청 거부와 신규 테이블의 RLS·권한을 확인했다. 실제 OTP 탈퇴, Android 실기기, Play 테스트 구매·환불, OpenAI 실제 호출은 별도 검증 대상이다. 공개 웹 호스팅과 Play Console URL 등록, 운영 DB 반영은 하지 않았다.

## 보안 점검 결과

- kkeujeok-test에 006과 Edge Function v6 적용. 신규 두 테이블 및 원장의 RLS 활성화, anon 조회 차단과 authenticated 직접 쓰기 차단을 확인했다. 무인증 요청은 401이었다.
- npm audit --omit=dev 기준 앱 프로젝트 25건(높음 18, 보통 7), 로컬 회귀용 server 패키지 0건. 이는 npm 의존성 경고 개수이며 실제 악용 경로나 Supabase 런타임 전체의 안전성을 판정한 값은 아니다.
- Expo Router에서 사용하는 query-string 하위 decode-uri-component에 잘못된 URL 디코딩 관련 서비스 거부 경고가 있다. 빌드 도구 경로에도 image-size, tar, plist, postcss 등이 있다. 호환 범위 내 자동 수정으로 건수가 줄지 않아 잠금 파일은 유지했다. 공개 전 Expo SDK와 라우터 호환 버전, 수신 링크·이미지 처리, 네이티브 빌드를 함께 재검증한다.
