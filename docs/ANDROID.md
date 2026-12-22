# 끄적 Android 설정과 출시 전 작업

## 1. 지금 가능한 테스트

서버 설정이 없어도 웹과 기본 Android 빌드에서 촬영, 사진 선택, 모의 변환, 그림 저장 및 공유와 그림일기 흐름을 점검할 수 있다. Android 실기기는 Android Studio의 SDK Manager에서 SDK Platform 36, Build Tools 36.0.0, Platform Tools, NDK 27.1.12297006과 CMake를 준비하고 ANDROID_HOME과 adb 경로를 지정한다. Java 17 이상과 Node 24 환경에서 USB 디버깅을 허용한 뒤 아래를 실행한다. 빌드 중 SDK 사용 조건과 필요한 설치 항목을 검토한다.

    npm ci
    adb devices
    npx expo prebuild -p android --no-install
    npx expo run:android --device

Expo Go에서는 Play Billing을 검증할 수 없다. 개발용 APK는 eas.json의 internal 프로필로도 준비할 수 있다. EAS는 선택 사항이며 계정 연결과 빌드 요금 확인 전에는 실행하지 않았다. iOS는 공통 카메라·저장·공유 경로를 유지하고 Play 구매 코드는 Android에서만 로드한다.

## 2. 전용 Supabase 프로젝트

1. 테스트용과 실제 운영용을 분리한다. 기존 다른 앱 프로젝트에 SQL을 적용하지 않는다. [Supabase](https://supabase.com/dashboard)에서 전용 프로젝트와 리전을 정한다. 생성 시 비용을 확인한다.
2. SQL Editor에서 server/migrations/001~008 마이그레이션을 새 DB에 순서대로 한 번 적용한다. film 스키마를 Data API에 노출하지 않는다. 일반 사용자와 익명 역할은 RLS 및 스키마 권한으로 차단한다. 서버 DB 연결은 마이그레이션 소유자 또는 필요한 권한을 갖춘 전용 서버 역할만 사용한다. 실제 운영 전 최소 권한으로 분리한다.
3. Storage에서 kkeujeok-private이 비공개이고 기존 광범위한 storage.objects 정책이 없는지 확인한다. 두 계정 및 익명 세션으로 직접 목록 조회·다운로드·덮어쓰기가 거절되는지 확인한다.
4. Auth의 이메일 확인을 켜고 익명 가입을 끈다. 가입과 Magic Link 메일 템플릿에 인증번호 {{ .Token }}을 넣는다. SMTP와 발송 제한, 가입 남용 방지 방법을 검토한다. 실사용 전 인증번호 재발송과 만료, 다른 이메일 로그인, 재설치를 확인한다.
5. 앱에는 EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY (sb_publishable_로 시작)만 공개 연결값으로 지정한다. EXPO_PUBLIC_MODE=play-test는 테스트 계정용이다. 환경 변경 시 네이티브 앱을 다시 빌드한다. 일반 웹 데모는 계속 모의 모드다.

## 3. API와 작업 처리기 (Supabase 단독)

[Supabase Edge 구성·환경값·Cron·복구 검증](SUPABASE_EDGE.md)을 따른다. Render와 상시 Node 서버 호스팅은 사용하지 않는다. 기존 Node 서버는 로컬 회귀 테스트에만 남겨둔다. EXPO_PUBLIC_API_URL 대신 Supabase 프로젝트 URL에서 Edge Function 경로를 자동 구성한다. 앱에서 JPEG 재인코딩/1536px 축소, 그림일기 테두리·줄노트/원고지·날짜·수동 날씨·메모 합성, 내보내기를 담당한다.

AI 키와 Google Play 서비스 계정 비밀값은 Supabase Secrets에만 등록한다. 실제 AI 요청 및 구매 검증 활성화는 별도 승인 필요. 무료 Edge Function 최대 실행 시간 150초에 대비해 OpenAI 요청은 95초로 중단한다. 작업 실패/타임아웃은 즉시 트랜잭션으로 복구하며, 강제 종료에도 1분 간격 DB Cron이 3분 이상 정체된 작업을 찾아 필름을 한 번만 복구한다. 원본과 저장 확인된 결과는 5분 간격 정리 작업에서 재시도한다. DB/Storage 장애 시 완료 시간이 보장되지 않는다. 미수신 결과는 완성 후 7일에 만료한다. 출시 전 개인정보 고지와 삭제 경로를 검토한다.

## 4. Play Console과 결제

- 임시 패키지명 com.kkeujeok.diary를 등록 전 확인한다. 변경하면 app.json과 서버 Publisher API 주소를 함께 변경한다. 등록한 패키지명은 바꿀 수 없다.
- Play Console 개발자 계정, 본인 확인, 결제 프로필, Play App Signing과 업로드 키 보관이 필요하다. Google Cloud에서 Android Publisher API를 사용 설정하고 Play Console에 해당 앱 구매 조회와 주문 관리에 필요한 서비스 계정 권한만 부여한다.
- 일회성 소모품 kkeujeok.film.10과 kkeujeok.film.25의 예정가는 각각 1,900원과 3,900원이다. 다중 수량은 끈다. 실제 화면은 스토어가 반환한 현지 가격만 구매 가능하다. 구독·광고·유효기간은 없다.
- 배포 전 008_film_products.sql로 상품 ID와 지급 수량 조합을 검증한다. 이전 상품은 신규 지급 대상에서 제외한다. 이미 지급한 12장·30장 거래는 저장된 수량으로 소비 재시도 및 환불을 처리한다. 기존 필름 잔액은 변경하지 않는다. 이전 상품을 판매한 환경이라면 신규 판매를 중단하고 미지급·대기 주문 정산을 마친 뒤 전환한다.
- 별도 승인 후 테스트 전용 Play 트랙과 라이선스 테스터를 설정한다. 테스트 앱만 EXPO_PUBLIC_ENABLE_PLAY=yes와 EXPO_PUBLIC_MODE=play-test를 지정한다. 테스트 서버는 테스트 표시가 없는 구매의 적립을 거절한다. 이 서버 검사는 실제 카드 청구를 막지 못한다. Play 구매창에서 테스트 카드 표시가 없으면 결제를 취소한다.
- Play에서 내부 테스트 버전을 설치한다. 승인 카드, 거절 카드, 결제창 닫기, 지연 승인·거절, 구매 직후 강제 종료, 다른 계정에서의 재사용, 같은 상품 재구매, 소비 실패 후 재조회, 환불과 재설치를 각각 점검한다. 승인 전 증가량은 0, 승인 후 정확히 10장 또는 25장, 재검증 증가량은 0이어야 한다.
- 서버는 패키지에 귀속된 토큰을 ProductPurchaseV2로 조회하고 계정 식별값, 환경, 상태, 상품, 수량을 확인한다. DB 지급 확정 후 서버에서 consume을 실행한다. 미소비 주문은 5분 주기 작업에서 재시도 간격을 늘려 검증한다. 취소·환불은 Voided Purchases API로 5분마다 조회한다. 29일 이상 중단 시 수동 대사가 필요하다. 사용한 필름의 환불은 음수 장부로 남겨 이후 잔액에서 상계하며 고객 고지와 정책 확정이 필요하다.

## 5. 출시 기준 및 비용

Google의 [대상 SDK 기준](https://developer.android.com/google/play/requirements/target-sdk)에 따라 2026년 8월 31일부터 일반 신규 앱과 업데이트는 API 36 이상이다. [Billing 지원 일정](https://developer.android.com/google/play/billing/deprecation-faq)과 OpenIAP 1.3.28의 Maven 의존성에서 Billing 8.3.0을 확인했다. 최종 AAB의 실제 종속성과 16 KB 페이지 지원, 권한, 서명, versionCode를 별도로 검사한다. Android Studio의 Generate Signed Bundle에서 업로드 키를 사용하거나 EAS playTest 프로필로 서명된 AAB를 만든다. 기본 prebuild의 디버그 서명은 제출용으로 사용하지 않는다.

2023년 11월 13일 이후 개설한 개인 계정은 [신규 계정 테스트 요건](https://support.google.com/googleplay/android-developer/answer/14151465)에 따라 통상 최소 12명이 14일 연속 비공개 테스트에 참여한 뒤 프로덕션 접근을 신청해야 한다. 내부 테스트와 별도다. 개인정보처리방침과 데이터 보안 양식, 계정 삭제 기능 및 웹 요청 경로, AI 콘텐츠 신고·제한, 콘텐츠 등급, 앱 접근 안내, 상표와 그래픽 권리, 출시 승인도 점검한다.

| 비용 | 계획용 추정 |
|---|---|
| Play 개발자 등록 | 신규 등록 시 통상 US$25 1회. 기존 계정 여부 확인 |
| [Supabase](https://supabase.com/pricing) | Free 한도 내 $0, Pro 월 $25부터. 추가 프로젝트와 초과 사용 별도 |
| 별도 서버 | 없음. Supabase Edge/DB/Storage 무료 한도 내 $0, 메일과 초과 사용 별도 |
| [이미지 편집](https://developers.openai.com/api/docs/guides/image-generation) | 공식 계산 예시의 출력 824토큰은 $0.02472. 같은 출력 1,000회는 $24.72이며 사진·텍스트 입력, 실패, 환율, 세금은 추가 |

Supabase 무료 한도 내 별도 서버비 없이 위 출력 1,000회 $24.72에 입력 비용 등이 추가된다. 모델·원화 단가는 미확정이다. 호출 제한은 설정한 요청당 상한을 기준으로 실패도 포함해 계산하며 공급자 실청구를 보장하지 않는다. [공식 가격표](https://developers.openai.com/api/docs/pricing)와 사용량을 대조하고 한도와 경보를 보수적으로 설정한다. 스토어 수수료와 부가세도 별도다. 승인 후 권한 확인된 사진 20장과 두 품질 후보를 비교해 합격률 85% 이상, 심각한 왜곡과 보이는 눈 누락 0건을 확인하기 전에는 판매가를 확정하지 않는다.
