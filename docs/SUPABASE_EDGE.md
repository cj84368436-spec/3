# 끄적 · Supabase 단독 백엔드

Render/상시 Node 호스팅은 사용하지 않는다. 기존 001.sql의 비공개 film 스키마/Storage를 유지하며, 기존 Node 서버는 회귀 테스트용으로만 보존한다.

## 구조와 경계
- Expo Android: 촬영/선택 → 기기 JPEG 재인코딩 및 긴 변 1536px 제한 → 명시 동의 후 전송. 그림일기 날짜(기기 기록일), 날씨(사용자가 직접 선택, 위치 정보 없음), 메모, 줄노트/원고지/테두리 및 최종 PNG는 기기(ViewShot), 웹(Canvas)에서 합성한다. 그림만 내보내는 옵션도 유지한다. 메모는 OpenAI에 보내지 않는다.
- Edge Function kkeujeok-api: Supabase Auth의 실제 인증 사용자 검증, 원장 트랜잭션 호출, OpenAI 이미지 편집 요청, 비공개 결과 전달, Google Play 상품 검증/소비. 별도의 AI 텍스트 생성 호출은 추가하지 않았다.
- Supabase DB: 중복 방지, 계정별 잔액, 비용 상한, 작업 상태. Storage는 원본/변환 그림만 비공개 보관. 서버 이미지 디코딩/합성 없음. 원본 JPEG 헤더/크기 검사, 결과 PNG 헤더/크기 검사.
- Cron: 1분마다 DB가 3분 넘게 정체된 작업의 상태 변경과 필름 복구를 원자적으로 실행. 5분마다 내부 Edge Function을 호출해 원본/확인된 결과 삭제 및 (활성화 시) 구매 미소비/환불 동기화. 실제 장애 중엔 DB가 회복되기 전까지 소요 시간을 보장할 수 없다.
- OpenAI 요청 제한 95초(무료 Edge 150초 제한 대비 여유). 요청 실패/타임아웃 또는 이미지 검증/저장 실패 시 원장에 release를 한 번만 기록. Edge가 강제 종료되어 catch가 실행되지 않아도 Cron 복구. 동일 작업 ID에 대해 공급자 유료 요청을 다시 보내지 않으므로 타임아웃된 과금은 사업자 비용으로 남을 수 있다. 공급자가 처리 완료했어도 앱에 전달하지 못하면 보수적으로 실패/복구한다.

## 배포/설정
테스트 프로젝트 kkeujeok-test (서울, eifblvimushksrvfhhdi)에 001~007 적용. 새 테스트/운영 프로젝트는 SQL을 순서대로 한 번씩 적용한다. 003의 Cron은 005 일회용 인증 적용 후, 함수 배포 뒤에만 활성 URL을 구성한다. 프로젝트별 Edge endpoint는 아래 SQL에서 바꾼다.

    update film.edge_config
      set maintenance_url = 'https://PROJECT_REF.supabase.co/functions/v1/kkeujeok-api/maintenance'
      where singleton = true;

Supabase Secrets 기본 제공 SUPABASE_URL, SUPABASE_DB_URL 및 서버 전용 키를 사용한다. 무료 필름 해시용 pepper는 DB 비공개 설정에서만 관리한다. 호스팅 환경에서 pg_net 테이블 권한이 PUBLIC에 남을 수 있으므로 004만으로 헤더가 비공개라고 가정하지 않는다. 005는 매번 새 90초짜리 인증값을 발급하며 함수는 정리 전에 원자적으로 한 번만 소비한다. 큐에는 개인 정보나 재사용 가능한 키를 넣지 않는다. pepper를 교체하거나 다른 프로젝트로 이전 시 무료 수령 중복에 주의한다. Edge Function의 gateway JWT 검사를 끈 이유는 신규 서명 키 및 별도의 Cron 인증을 지원하기 위해서다. 모든 사용자 요청은 함수에서 Supabase Auth로 검증하며 내부 작업만 DB 생성 비밀 헤더를 확인한다.

앱 공개 환경값(비밀 아님):
- EXPO_PUBLIC_SUPABASE_URL=https://eifblvimushksrvfhhdi.supabase.co
- EXPO_PUBLIC_SUPABASE_KEY=프로젝트의 sb_publishable_ 공개 키
- EXPO_PUBLIC_MODE=play-test (실제 Play 결제 테스트 전까진 EXPO_PUBLIC_ENABLE_PLAY 설정하지 않는다)
- EXPO_PUBLIC_API_URL은 더 이상 필요하지 않다. Supabase URL에서 함수 URL을 구성한다.

서버 비밀값은 Supabase Edge Functions Secrets에만 설정한다. 사용자가 별도 유료 승인하기 전에는 설정하지 않는다.
- [출시 그림체](IMAGE_PROMPT.md)는 IMAGE_MODEL=gpt-image-2.6-sunburst 및 IMAGE_QUALITY=low로 고정한다. 모델 미설정 또는 값이 다르면 비활성화된다. 품질 생략 시 low를 쓴다. 모델 선택과 실제 유료 활성화 승인은 별개다.
- OPENAI_API_KEY, MAX_WON_PER_CALL, DAY_WON, MONTH_WON, USER_DAILY (양의 정수 비용 상한)
- ENABLE_IMAGE_API=approved 및 국외 이전 고지 확정 후 TRANSFER_NOTICE_APPROVED=v2 (다른 값/미설정 시 AI 호출 불가)
- PLAY_MODE=play-test, GOOGLE_SERVICE_ACCOUNT_JSON (비밀키 JSON). 미설정 시 결제 검증 비활성화. 프로덕션 판매는 별도 승인.
- Auth 이메일 OTP 템플릿, SMTP, 이메일 확인 및 익명 로그인 제한은 별도 실사용 설정/테스트 필요. Free 요금제 이메일 템플릿/발송 제한도 확인한다.
- 실제 사진 권한, 공급자 보관 정책, 모델 품질/응답 시간/원가, Android 실기기 ViewShot 및 결제 SDK, Play 테스트 계정과 환불은 출시 전 검증한다. 미수신 결과는 완성 후 7일에 만료한다.
- 운영용 Supabase 프로젝트, 최소 권한 DB 연결 계정, 경보, RLS/Storage 정책 점검, 계정 삭제·AI 신고 등은 출시 체크리스트에 유지한다.

## 검증 방법
- `npm run check`, `npm run build` (web), `cd server && npm ci && npm test` (DB와 Edge 코어)
- 정적 웹 서버에서 `python tests/edge-sheet-web.py`: 320/390px에서 줄노트, 원고지 PNG 1080px 내보내기와 메모 저장 재조회 검사.
- Supabase 테스트 Edge 요청: 사용자 토큰 없는 /me는 401, 서버 전용 maintenance 요청은 200, DB 복구 반복 시 release 1개/잔액 +1.
- 결제/AI 비밀값을 등록하지 않은 상태에서 작업 성공·실패·타임아웃·강제 종료·중복 요청은 로컬 모의 공급자/실제 PostgreSQL로 검증한다.
