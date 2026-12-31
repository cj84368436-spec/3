# 끄적끄적 토스 QR 결제 검증

기본 빌드와 판매 설정은 꺼 둔다. SDK 3.x에서 토스앱 QR 결제는 실제 청구된다. 이 코드는 비공개 QR 검증용이며 공개 판매용 설정은 포함하지 않는다.

## 준비

각각 toss 디렉터리에서 sh tests/qr-build.sh login, sh tests/qr-build.sh image, sh tests/qr-build.sh iap으로 만들고 검증한다. dist-qr/의 이름이 붙은 파일만 구분해 사용한다. login은 인증만, image는 인증과 사진 변환, iap은 인증과 구매/복구를 허용한다. image와 iap을 동시에 허용하지 않는다. 빌드만으로 판매나 사진 전송이 켜지지 않는다. 실제 구매 및 유료 생성은 별도 승인 이후에만 수행한다.

- 기존 테스트 프로젝트와 비공개 도메인만 사용한다. 토스 로그인 등록, 약관·국외 이전 확인, mTLS 및 주문 조회 설정이 먼저다. 실제 사진 변환과 환불 접수 가능 여부도 확인한다.
- 서버의 기존 sandbox 설정과 별개로 TOSS_QR_LOGIN=approved를 명시해야 DEFAULT 인가 코드가 허용된다. 기존 SANDBOX 코드와 동시에 허용하지 않는다. QR 로그인을 먼저 확인하고 테스트 계정의 서버 UID를 지정한다.
- 판매를 별도로 승인한 경우에만 서버 TOSS_IAP_QR=approved 및 TOSS_IAP_TEST_UID를 설정한다. TOSS_SKU_10과 TOSS_SKU_25는 각각 10장과 25장에 대응해야 한다. 콘솔 상품 이름·금액·노출 여부를 대조한다.
- QR 빌드는 VITE_TOSS_TEST_ENDPOINT에 기존 테스트 함수 주소를 지정하고 VITE_TOSS_QR_LOGIN과 VITE_TOSS_IAP_QR을 각각 approved로 지정한다. 인증서나 비밀키를 번들에 넣지 않는다. 기본 번들 검증은 결제 코드가 없어야 통과하며 QR 빌드에 그대로 적용하지 않는다.

## 확인 순서

1. 비허용 계정과 판매 중지 상태에서 상품 호출이 차단되는지 확인한다. 허용 계정에서는 로그인 후 판매 상품 확인을 누른다. 가격은 SDK 표시 금액을 사용한다.
2. 취소 시 잔액이 그대로인지 확인한다. 실제 비용 승인 후에만 구매한다. 승인 후 앱을 닫았다면 다시 로그인하고 구매 내역 다시 확인을 눌러 재구매 없이 한 번만 지급되는지 확인한다.
3. 판매 중단 시 TOSS_IAP_QR을 먼저 해제한다. 미지급 주문·환불 복구를 위해 QR 로그인과 기존 상품 매핑을 유지한다. 이미 열린 결제창 및 진행 중 주문은 별도로 대조한다.

[토스 결제 가이드](https://developers-apps-in-toss.toss.im/guide/monetization/in-app-payment) · [주문 검증](https://developers-apps-in-toss.toss.im/api/iap)
