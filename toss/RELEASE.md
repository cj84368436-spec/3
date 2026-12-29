# 끄적끄적 운영 전환 준비

이 브랜치는 검토용이다. 기존 테스트 프로젝트는 그대로 유지한다. CI의 반복 문자 주소는 정적 빌드 검증용이며 이 번들을 업로드하지 않는다.

## 운영 전 필수 확인

1. 대표관리자 로그인 동의와 약관 등록을 완료한다. legal/ 아래 문서는 공개 검토본의 사본이다. 실제 계약 법인·처리 국가·리전·보유 기간·중개자 연락처와 시행일을 확정한 뒤 세 페이지와 앱의 고지를 동기화한다. 버전 변경 시 서버와 클라이언트의 동의 버전도 함께 변경한다. 현재 검토본으로 운영 승인을 활성화하지 않는다.
2. 별도 운영 프로젝트에 전체 마이그레이션과 비공개 버킷, 정리 작업, 운영 감시를 구축하고 접근 차단·환급·복구를 확인한다. 운영 프로젝트의 이 API는 토스 세션 전용이다. 기존 Android API는 기존 프로젝트에 유지한다.
3. 토스에 운영 프로젝트의 /functions/v1/kkeujeok-toss/unlink POST 주소와 인증을 등록한다. 서버에만 TOSS_CERT, TOSS_KEY, TOSS_HMAC_SECRET, TOSS_UNLINK_BASIC, TOSS_SKU_10, TOSS_SKU_25를 지정한다. 인증값은 각각 별도 생성하고 실제 프록시 경로로 TOSS_TRUSTED_XFF_HOPS를 검증한다. 공개 환경에 QR·테스터 설정은 넣지 않는다.
4. 운영 모드는 TOSS_ENV=production, TOSS_PRODUCTION_REF에 운영 프로젝트 식별자, TOSS_POLICY_VERSION=transfer-v3, TOSS_WELCOME_MODE=disabled 또는 free를 명시하고 검증 후 TOSS_RELEASE=approved로 연다. 광고 지급은 포함하지 않는다. 운영 도메인은 https://doodlet.apps.tossmini.com 이며 비공개 QR은 별도 sandbox 설정으로 검증한다.
5. 생성 한도 MAX_WON_PER_CALL, DAY_WON, MONTH_WON, USER_DAILY, USER_DAY_WON, USER_MONTH_WON을 실측 후 정한다. 모델 및 공급자 키 확인 후 TRANSFER_NOTICE_APPROVED=v3, ENABLE_IMAGE_API=approved, TOSS_PUBLIC_IMAGE=approved가 모두 있어야 공개 생성이 가능하다. 동의하지 않은 사진은 전송하지 않는다.
6. 토스 상품 대조 기준은 10장 1,903원, 25장 3,905원이다. 결제창 표시 가격을 우선한다. 실제 지급·취소·중단·재접속 복구·환불·연결 해제·신고·탈퇴를 기기에서 검증한다. TOSS_PUBLIC_IAP=approved로 상품 조회를 연다. 신규 판매 중단 시 콘솔 노출도 끄고 이미 결제한 주문 복구는 유지한다.
7. toss에서 npm ci 후 기본 체험판은 npm run build 및 npm run verify로 확인한다. 운영용은 VITE_DOODLET_ENDPOINT에 운영 프로젝트의 HTTPS /functions/v1/kkeujeok-toss 전체 주소를 지정하고 npm run build:release를 실행한다. 운영용에서 VITE_TOSS_* 값은 허용하지 않는다. 실제 운영 주소와 정책 원문, 도메인, 콘솔 항목, 비상 중단 및 알림을 확인하고 별도 승인 후 심사를 요청한다.
