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
2. SQL Editor에서 server/migrations/001.sql을 새 DB에 한 번 적용한다. film 스키마를 Data API에 노출하지 않는다. 일반 사용자와 익명 역할은 RLS 및 스키마 권한으로 차단한다. 서버 DB 연결은 마이그레이션 소유자 또는 필요한 권한을 갖춘 전용 서버 역할만 사용한다. 실제 운영 전 최소 권한으로 분리한다.
3. Storage에서 kkeujeok-private이 비공개이고 기존 광범위한 storage.objects 정책이 없는지 확인한다. 두 계정 및 익명 세션으로 직접 목록 조회·다운로드·덮어쓰기가 거절되는지 확인한다.
4. Auth의 이메일 확인을 켜고 익명 가입을 끈다. 가입과 Magic Link 메일 템플릿에 인증번호 {{ .Token }}을 넣는다. SMTP와 발송 제한, 가입 남용 방지 방법을 검토한다. 실사용 전 인증번호 재발송과 만료, 다른 이메일 로그인, 재설치를 확인한다.
5. 앱에는 EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY (sb_publishable_로 시작), EXPO_PUBLIC_API_URL (끝 슬래시 없는 HTTPS 주소)만 공개 연결값으로 지정한다. EXPO_PUBLIC_MODE=play-test는 테스트 계정용이다. 환경 변경 시 네이티브 앱을 다시 빌드한다. 일반 웹 데모는 계속 모의 모드다.

## 3. API와 작업 처리기

비밀값은 서버의 비밀 관리 기능으로 주입한다. 채팅, 저장소, 모바일 환경 변수에는 넣지 않는다. 전체 프로젝트에서 server와 docs/IMAGE_PROMPT.md를 함께 제공하고, server에서 npm ci --omit=dev 후 npm start를 실행한다. Node 24 상시 실행 환경, TLS 프록시, 자동 재시작, 로그 마스킹과 경보가 필요하다. 서버가 멈춘 동안 정리와 환불 동기화도 중단된다. 요청 본문, 인증 헤더, 사진과 구매 토큰을 로그로 남기지 않는다.

| 서버 변수 | 용도 |
|---|---|
| DATABASE_URL | 전용 Supabase PostgreSQL 연결 문자열. TLS 인증서 검증 필수. 필요한 경우 NODE_EXTRA_CA_CERTS로 CA 파일 지정 |
| SUPABASE_URL, SUPABASE_SECRET_KEY | 프로젝트 URL과 서버 비밀 키. Auth 사용자 검증 및 비공개 Storage 전용 |
| CLAIM_PEPPER | 임의의 고정 비밀값 32자 이상. 변경하면 이전 무료 수령 기록을 연결하지 못할 수 있음 |
| PORT | 기본 3100 |
| OPENAI_API_KEY, IMAGE_MODEL, IMAGE_QUALITY | 유료 승인 후 서버에서만 지정. 모델의 편집·크기·품질·보관 옵션 지원부터 확인 |
| MAX_WON_PER_CALL, DAY_WON, MONTH_WON, USER_DAILY | 양의 정수. 요청당 보수적인 비용 상한, 최근 24시간·31일 예산, 계정당 24시간 횟수 |
| ENABLE_IMAGE_API | 기본 꺼짐. 별도 승인 후에만 approved 지정 |
| PLAY_MODE | 기본 꺼짐. 테스트 서버에서만 play-test. 운영 전환은 별도 승인 |
| GOOGLE_APPLICATION_CREDENTIALS | 서버의 Google 서비스 계정 파일 경로. 가능하면 워크로드 ID와 기본 인증 사용 |

승인 전에는 실제 전송과 상품 판매를 켜지 않는다. 이미지 편집은 명시적 동의 후 JPEG 한 장을 전송한다. 서버는 최대 8 MiB, 3200만 화소를 검사하고 회전 보정, EXIF 제거와 긴 변 1536px 이하 정규화를 거친다. 프롬프트는 v1.0만 사용한다. 승인 전 원본·모델 품질·원가 실험은 진행하지 않았다.

작업 ID와 필름 예약은 DB에서 처리한다. 동일 ID의 재요청은 재과금하지 않는다. 작업자는 대기 작업을 잠근 뒤 한 번만 호출한다. 성공 PNG 저장 뒤 정산하고 실패하면 반환한다. 원본은 작업 종료 후 30초 주기로 삭제를 시도한다. 전송·실행 중 10분 또는 대기 1시간을 초과하면 실패로 정리하고 미확정 API 요청을 재전송하지 않는다. 장기 장애 시 이 시간이 보장되지 않는다. 결과 파일은 기기 파일과 일기 기록 저장 확인 이후 삭제한다. 미수신 결과의 최장 보관 기한, 삭제 요청 절차와 공급자 보관 조건은 출시 전 확정해야 한다. 일기와 메모는 앱 삭제 시 사라질 수 있다. 구매 잔액은 계정에 유지된다.

## 4. Play Console과 결제

- 임시 패키지명 com.kkeujeok.diary를 등록 전 확인한다. 변경하면 app.json과 서버 Publisher API 주소를 함께 변경한다. 등록한 패키지명은 바꿀 수 없다.
- Play Console 개발자 계정, 본인 확인, 결제 프로필, Play App Signing과 업로드 키 보관이 필요하다. Google Cloud에서 Android Publisher API를 사용 설정하고 Play Console에 해당 앱 구매 조회와 주문 관리에 필요한 서비스 계정 권한만 부여한다.
- 일회성 소모품 kkeujeok.film.12와 kkeujeok.film.30의 예정가는 각각 1,500원과 3,300원이다. 다중 수량은 끈다. 실제 화면은 스토어가 반환한 현지 가격만 구매 가능하다. 구독·광고·유효기간은 없다.
- 별도 승인 후 테스트 전용 Play 트랙과 라이선스 테스터를 설정한다. 테스트 앱만 EXPO_PUBLIC_ENABLE_PLAY=yes와 EXPO_PUBLIC_MODE=play-test를 지정한다. 테스트 서버는 테스트 표시가 없는 구매의 적립을 거절한다. 이 서버 검사는 실제 카드 청구를 막지 못한다. Play 구매창에서 테스트 카드 표시가 없으면 결제를 취소한다.
- Play에서 내부 테스트 버전을 설치한다. 승인 카드, 거절 카드, 결제창 닫기, 지연 승인·거절, 구매 직후 강제 종료, 다른 계정에서의 재사용, 같은 상품 재구매, 소비 실패 후 재조회, 환불과 재설치를 각각 점검한다. 승인 전 증가량은 0, 승인 후 정확히 12 또는 30, 재검증 증가량은 0이어야 한다.
- 서버는 패키지에 귀속된 토큰을 ProductPurchaseV2로 조회하고 계정 식별값, 환경, 상태, 상품, 수량을 확인한다. DB 지급 확정 후 서버에서 consume을 실행한다. 미소비 주문은 1분마다 재검증한다. 취소·환불은 Voided Purchases API로 5분마다 조회한다. 29일 이상 중단 시 수동 대사가 필요하다. 사용한 필름의 환불은 음수 장부로 남겨 이후 잔액에서 상계하며 고객 고지와 정책 확정이 필요하다.

## 5. 출시 기준 및 비용

Google의 [대상 SDK 기준](https://developer.android.com/google/play/requirements/target-sdk)에 따라 2026년 8월 31일부터 일반 신규 앱과 업데이트는 API 36 이상이다. [Billing 지원 일정](https://developer.android.com/google/play/billing/deprecation-faq)과 OpenIAP 1.3.28의 Maven 의존성에서 Billing 8.3.0을 확인했다. 최종 AAB의 실제 종속성과 16 KB 페이지 지원, 권한, 서명, versionCode를 별도로 검사한다. Android Studio의 Generate Signed Bundle에서 업로드 키를 사용하거나 EAS playTest 프로필로 서명된 AAB를 만든다. 기본 prebuild의 디버그 서명은 제출용으로 사용하지 않는다.

2023년 11월 13일 이후 개설한 개인 계정은 [신규 계정 테스트 요건](https://support.google.com/googleplay/android-developer/answer/14151465)에 따라 통상 최소 12명이 14일 연속 비공개 테스트에 참여한 뒤 프로덕션 접근을 신청해야 한다. 내부 테스트와 별도다. 개인정보처리방침과 데이터 보안 양식, 계정 삭제 기능 및 웹 요청 경로, AI 콘텐츠 신고·제한, 콘텐츠 등급, 앱 접근 안내, 상표와 그래픽 권리, 출시 승인도 점검한다.

| 비용 | 계획용 추정 |
|---|---|
| Play 개발자 등록 | 신규 등록 시 통상 US$25 1회. 기존 계정 여부 확인 |
| [Supabase](https://supabase.com/pricing) | Free 한도 내 $0, Pro 월 $25부터. 추가 프로젝트와 초과 사용 별도 |
| 서버와 메일 | 소형 상시 서버 월 $5~20 가정. 메일과 트래픽, 백업 별도 |
| [이미지 편집](https://developers.openai.com/api/docs/guides/image-generation) | 공식 계산 예시의 출력 824토큰은 $0.02472. 같은 출력 1,000회는 $24.72이며 사진·텍스트 입력, 실패, 환율, 세금은 추가 |

예시 조건으로 Pro와 상시 서버, 위 출력 1,000회를 합치면 월 약 $54.72~69.72에 입력 비용 등이 추가된다. 모델·원화 단가는 미확정이다. 호출 제한은 설정한 요청당 상한을 기준으로 실패도 포함해 계산하며 공급자 실청구를 보장하지 않는다. [공식 가격표](https://developers.openai.com/api/docs/pricing)와 사용량을 대조하고 한도와 경보를 보수적으로 설정한다. 스토어 수수료와 부가세도 별도다. 승인 후 권한 확인된 사진 20장과 두 품질 후보를 비교해 합격률 85% 이상, 심각한 왜곡과 보이는 눈 누락 0건을 확인하기 전에는 판매가를 확정하지 않는다.
