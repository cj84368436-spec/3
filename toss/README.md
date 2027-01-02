> [최신 운영 전환 안내](RELEASE.md) · 아래 내용은 기존 테스트 기록입니다.

> [환불 운영안 및 출시 전 확인 사항](REFUND-POLICY.md)

> [최신 보안 검증 보고서](SECURITY-FINAL.md)를 우선 확인하세요. 아래는 이전 단계 기록입니다.

# 끄적끄적 앱인토스 사전 검증판

출시 우선순위는 토스 비게임 미니앱이다. Android 원본은 PR #2의 `2ffd79d`에서 보존했다. 루트 Expo 프로젝트와 WebView의 의존성 및 타입 검사는 분리한다. 이 브랜치에서는 Android 소스, 그림체 프롬프트, 모델을 변경하지 않았다.

## 실행

Node 24에서 이 디렉터리를 기준으로 실행한다.

```sh
npm ci
npm run dev
# 별도 터미널에서 Python Playwright와 /usr/bin/chromium 사용
python tests/web.py
npm run build
npm run verify
npm run mtls
./node_modules/.bin/deno check --no-config --no-lock --node-modules-dir=none ../supabase/functions/kkeujeok-toss/index.ts
(cd ../server && npm test)
```

- 개발 주소는 http://127.0.0.1:5173 이다. [SDK 3.x의 공식 테스트 환경](https://developers-apps-in-toss.toss.im/documentation/integration/sdk-3.x#test-environment)은 브라우저 DevTools다. 카메라와 앨범은 기본 모의 이미지로 확인한다. 필름 버튼을 누른 후 토스 모의 로그인과 두 상품의 구매 성공 및 취소를 시험한다. 로컬 모의 지급은 브라우저에만 적용된다.
- `npm run build`는 업로드 없이 `doodlet.ait`를 생성한다. CLI가 매번 새 deploymentId를 만든다. `npm run verify`는 공식 리더로 번들을 열어 권한, SDK, 웹 파일과 원본 이미지 및 폰트 일치, 결제 호출과 비밀값 관련 문자열을 검사한다. 번들에는 모의 결제 모듈과 실제 구매 호출이 없다.
- 체험판은 선택한 사진을 서버로 보내지 않고 기존 샘플로 일기를 만든다. 샘플은 출시 그림체 검증에 사용하지 않는다. 체험 필름과 서버 잔액은 독립적이다. 일기와 메모는 익명 식별자별로 이 기기의 WebView에만 남고 데이터 초기화 시 사라진다. PNG는 기기에서 합성한다. 파일 공유 미지원 시 저장 후 앨범에서 공유하도록 안내한다.

## Supabase와 mTLS

[토스 서버 API](https://developers-apps-in-toss.toss.im/documentation/integration/server-api)에는 클라이언트 인증서가 필요하다. `npm run mtls`는 일회용 CA와 인증서를 생성하고 루프백에서만 검증한 뒤 제거한다. PATH에 edge-runtime이 있으면 Supabase 사용자 워커 검사도 수행한다. Deno 2.9.10과 Supabase 공식 이미지 public.ecr.aws/supabase/edge-runtime:v1.83.0의 로컬 워커에서 인증서가 없는 요청은 거부되고 올바른 인증서가 있는 요청은 성공했다. 호스팅된 프로젝트와 토스 서버 간 연결은 미검증이다.

- 함수 후보는 `supabase/functions/kkeujeok-toss`다. 기존 film.accounts, free_claims, ledger 및 상품 수량을 재사용한다. 로그인 정보와 주문 원문을 기록하지 않는다. 사용자 및 주문을 구분하는 HMAC 키를 교체할 때 기존 식별자 이관이 필요하다.
- 토스 발급 인증서와 개인 키는 Supabase 테스트 프로젝트의 Secrets에만 TOSS_CERT, TOSS_KEY로 설정한다. TOSS_HMAC_SECRET은 충분한 난수로 생성한 32바이트 이상 별도 값이다. TOSS_ENV는 sandbox, TOSS_SKU_10과 TOSS_SKU_25는 콘솔이 발급한 서로 다른 소모성 SKU를 사용한다. 첫 1장 무료, 필름 10장 약 1,903원, 25장 약 3,905원으로 설정하고 실제 스토어 표시가를 확인한다.
- 국내명은 끄적끄적, 영문명은 Doodlet, 등록 예정 appName은 `doodlet`이다. 콘솔 등록 확인 후 서버와 번들을 함께 적용한다. 콘솔 이름이 다르면 config, 공유 스킴과 함수 CORS를 함께 수정한다. 현재 함수는 private-apps.tossmini.com의 해당 앱과 SANDBOX 입력만 허용한다. 브라우저 모의 인가 코드는 실서버로 보내지 않는다. VITE_TOSS_TEST_ENDPOINT는 이번 번들에 지정하지 않았다.
- 실제 연동 전에는 [로그인](https://developers-apps-in-toss.toss.im/api/toss-login)의 인가 코드 교환 결과를 기준으로 세션과 기존 생성 작업의 권한을 연결해야 한다. Supabase JWT가 없는 최초 교환에는 별도 게이트웨이 인증 정책과 요청 제한이 필요하다. Origin이나 referrer만으로 사용자를 인증하지 않는다. QR 환경의 DEFAULT 인가 코드는 현재 차단한다. 계정 연결 해제 콜백과 기기 데이터 정리, 탈퇴, 사진 국외 이전 동의와 AI 신고를 연결한 뒤 실제 생성을 검토한다.
- 보안 패치는 `server/migrations/009_toss_security.sql`을 먼저 적용한 격리된 테스트 DB에서만 배포한다. `TOSS_TEST_ENABLED=approved`와 유효한 인증서/키, 별도 HMAC 비밀값 및 실제 테스트 SKU가 모두 필요하다. 최초 코드 교환에는 JWT 대신 실제 공급자의 일회용 인가 코드 검증, DB 기반 재사용 방지와 호출 한도를 적용한다. 성공한 로그인 코드를 재사용하지 말고 재시도 시 새 코드를 요청한다. `TOSS_WELCOME_MODE=free`는 기존 1장 무료 정책이며 `disabled`는 신규 웰컴 필름 지급을 잠근다. 광고 완료 클라이언트 이벤트로는 지급하지 않는다.
- [주문 조회](https://developers-apps-in-toss.toss.im/api/iap) 모의 테스트는 구매자 일치, 상품 및 상태 확인, 중복 지급과 환불 방지를 포함한다. 앱의 지급 콜백과 서버는 아직 분리돼 있다. 실연동 시 서버 승인 후 지급 완료를 알리고 미지급 주문 복구, 환불 재조회, 구매 내역과 기기 변경 후 잔액을 확인해야 한다.

## 비게임 사전 점검

[비게임 출시 가이드](https://developers-apps-in-toss.toss.im/checklist/app-nongame)에 맞춰 공통 내비게이션, 라이트 모드, TDS 버튼, 사용자 동작 후 로그인과 권한 요청, 카메라 거부 시 앨범 대체, 안전영역, intoss 공유 링크를 준비했다. 첫 화면에 강제 로그인이나 결제창을 띄우지 않는다. WebView SDK 3.13.0 DevTools에서 카메라, 앨범, 로그인, 결제 성공과 취소, 뒤로가기, 홈, 계정 구분을 시험했다. 애니메이션 네 프레임, 새로고침 복구, 일기 저장·수정·삭제, 달력, PNG 다운로드와 공유 미지원 안내도 확인했다.

실제 토스 앱의 공통 메뉴와 종료, 카메라 회전, 권한, 파일 저장·공유, 키보드와 양대 OS 안전영역, 접근성, 초기 로딩 성능은 실기기 확인이 필요하다. Vite의 JS 청크 크기 경고가 있다. 서비스 약관과 개인정보처리방침, 연결 해제와 주문 정산까지 확인하기 전에는 심사를 신청하지 않는다. [SDK 3.x QR 결제는 실과금](https://developers-apps-in-toss.toss.im/documentation/common/monetization/iap/in-app-purchase)될 수 있어 이번 단계에서 제외했다.

보안 점검 및 다음 배포 조건은 [SECURITY-QA.md](SECURITY-QA.md)를 참고한다.
