# 끄적끄적 통합 서버 운영 절차

토스 미니앱과 Google Play는 기존 kkeujeok-test 프로젝트 한 곳을 사용합니다. 프로젝트 식별자는 eifblvimushksrvfhhdi입니다. 서버 이름을 바꿀 필요는 없습니다. 새 프로젝트 생성과 유료 전환은 필요하지 않습니다. 두 앱에서 같은 사람이 가입해도 서로의 일기·필름·주문을 조회하거나 사용할 수 없습니다. 이미지 생성 비용 한도와 저장소 사용량은 합산됩니다.

## 전환 순서

1. 비공개 QR과 Play 내부 시험은 전환 전에 끝냅니다. 기존 시험판의 프로필을 유지하고 운영용 플래그를 섞지 않습니다. 013까지 적용한 DB에서 server/shared-preflight.sql로 상태를 확인합니다. 미처리 주문·작업·미수신 이미지와 탈퇴 요청을 먼저 정리합니다. 실제 전환 직전까지 자동 정리와 보안 감시를 유지합니다.
2. 토스 로그인·연결 해제, 판매 상품과 개인정보 고지, Google Play 심사 계정 및 삭제 사이트를 준비합니다. 테스트용 유료 구매가 남아 있으면 정산을 마치고 별도 보존·정리 계획을 확인합니다. 기존 계정과 원장을 일괄 삭제하지 않습니다.
3. 백업 복구 가능 여부를 확인하고 QR 시험 배포를 중단합니다. 신규 로그인·주문이 없는 상태에서 TOSS_TEST_*, TOSS_QR_*, TOSS_IMAGE_TEST*, TOSS_IAP_QR, TOSS_IAP_TEST_*와 PLAY_MODE=play-test를 해제합니다. 기존 테스트 HMAC 키와 다른 운영 전용 토스 키를 사용합니다. 서비스 개시 후 임의로 키를 교체하면 계정 파생값이 달라지므로 교체 전 이관 설계가 필요합니다.
4. 전환 시각을 UTC 밀리초 ISO 형식으로 한 번만 기록하고 DOODLET_LIVE_SINCE에 지정합니다. 예시는 2027-01-02T04:00:00.000Z입니다. 이 값을 복사하지 말고 실제 시험 종료 시각으로 지정하세요. 이전 이메일 계정과 토스 세션·계정은 운영 API를 거부합니다. 기존 시험용 이메일은 운영 계정으로 자동 이전되지 않습니다. 심사용 빈 계정은 전환 후 만듭니다.
5. 두 함수 모두 같은 서버 환경을 사용합니다. DOODLET_SHARED_MODE=production, TOSS_ENV=production으로 지정하고 DOODLET_PLAY_PROJECT_REF와 TOSS_PRODUCTION_REF 모두 위 식별자로 맞춥니다. PLAY_DELETE_ORIGIN에는 외부 계정 삭제 페이지의 HTTPS 출처만 입력합니다. 경로와 마지막 슬래시는 제외합니다. 운영 전환 후에는 시험 빌드로 되돌려 운영 원장을 사용하지 않습니다.
6. 토스 허용 설정은 toss/RELEASE.md를 따릅니다. Play 결제를 열 때만 PLAY_MODE=production과 검증용 서비스 계정을 설정합니다. 양쪽 AI 공통 승인과 비용 제한을 설정한 뒤 Android는 PLAY_TRANSFER_NOTICE_APPROVED=v2, 토스는 TRANSFER_NOTICE_APPROVED=v3와 TOSS_PUBLIC_IMAGE=approved로 각각 활성화합니다. 플랫폼별 실제 고지와 동의 버전을 먼저 대조합니다.
7. 공개 전 토스와 Google Play에서 별도 계정으로 시작·재접속·구매·환불·탈퇴를 점검합니다. 상대 플랫폼의 잔액과 세션이 변하지 않는지 확인합니다. 기존 QR·테스트 토큰 거절과 웹 탈퇴 요청의 출처 제한을 확인합니다. 서버 이상 시 신규 판매를 콘솔에서 중지하고 신규 이미지 생성을 중지하되 기존 결제 복구와 삭제 작업은 유지합니다.

## 빌드

토스 운영 빌드는 toss 폴더에서 VITE_DOODLET_SHARED=live 및 VITE_DOODLET_ENDPOINT=https://eifblvimushksrvfhhdi.supabase.co/functions/v1/kkeujeok-toss 를 설정해 npm run build:release로 검증합니다. QR용 VITE_TOSS_* 변수는 모두 제거합니다.

Google Play production과 외부 계정 삭제용 웹 빌드는 EXPO_PUBLIC_DOODLET_SHARED=live, EXPO_PUBLIC_MODE=production과 같은 프로젝트의 URL·공개 키를 사용합니다. EAS에는 DOODLET_PLAY_PROJECT_REF를 고정하고 앱 빌드에서 EXPO_PUBLIC_ENABLE_PLAY=yes를 확인합니다. playTest와 로컬 모의 빌드에서는 통합 운영 플래그를 제거합니다. 앱 요청의 빌드 표시는 환경 실수 방지용이며 실제 권한은 각 서버의 검증된 세션과 원장으로 판정합니다.

## 한계

한 프로젝트의 장애·용량 한도는 양쪽에 영향을 줍니다. 운영 전환 이후 개발 검증은 로컬 DB와 모의 공급자를 사용합니다. 거래 원장의 건별 보관 기준과 중복 지급 방지용 대조값은 RC4-SECURITY.ko.md를 참고하세요.
