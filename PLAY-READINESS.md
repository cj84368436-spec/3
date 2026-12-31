# 끄적끄적 Google Play 배포 준비

앱 식별자는 com.kkeujeok.diary로 유지하고 표시 이름과 아이콘은 토스판과 맞춘다. 한국어 앱 이름은 끄적끄적, 영어 스토어 이름은 Doodlet이다.

## 빌드와 서명

- GitHub의 doodlet-unsigned-demo는 앱 패키지 구조를 검사한다. 결제와 실제 사진 변환이 꺼져 있고 서명이 없어 Play에 올릴 수 없다.
- EAS playTest는 내부 테스트용, production은 운영용이다. 각 환경에 EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_KEY(공개용), EXPO_PUBLIC_ENABLE_PLAY=yes가 필요하다. play-check.mjs가 빌드 프로필과 주소를 대조한다. 서버의 비밀키와 서명 파일은 저장소에 넣지 않는다.
- 테스트는 kkeujeok-test만 허용한다. 운영 빌드에는 승인한 프로젝트 식별자를 DOODLET_PLAY_PROJECT_REF로 별도 지정한다. 주소와 일치하지 않으면 빌드를 중단한다. 운영은 Android 이메일 인증을 지원하는 별도 프로젝트를 지정한다. 토스 전용 운영 서버는 이메일 토큰을 거부하므로 Android에 연결하지 않는다.
- Play Console에서 앱 소유권과 패키지명, 업로드 키 등록 여부, 기존 versionCode를 먼저 확인한다. 기존 키가 있다면 재사용한다. 배포 시 새 버전 번호를 지정하고 Play App Signing과 연결한 업로드 키로 서명한다.
- 서명 후 bundletool validate, jarsigner -verify 및 서명 인증서 대조, 실제 targetSdk·결제 의존성·권한·16KB 정렬 확인이 필요하다.

## 실사용 검증

1. 이메일 OTP를 받은 계정으로 로그인하고 로그아웃 및 재로그인 후 잔액을 대조한다.
2. 실제 사진 전송은 계약과 처리 국가를 확인하고 개인정보처리방침, 국외 이전 안내, 계정 삭제 웹 경로를 공개한 뒤 진행한다. 토스 전용 고지로 대체하지 않는다.
3. Play 상품은 kkeujeok.film.10 및 kkeujeok.film.25다. 토스 SKU는 사용하지 않는다. 표시는 Play에서 받은 현지 가격으로 대조한다. 테스트 카드 표시가 없으면 결제를 중단한다.
4. 구매 대기·승인·취소·강제 종료·재실행·중복 콜백·환불·재구매를 검증한다. 지급 후 미소비 주문과 미정산 필름을 서버 원장과 확인한다.
5. 실제 Android에서 카메라와 앨범, 저장 및 공유, 한글 줄바꿈, 오프라인 일기, 계정 삭제 및 기존 세션 차단을 확인한다.

## 스토어 문안 초안

짧은 설명  
사진 한 장을 손그림으로 바꾸고, 날짜와 날씨를 담은 그림일기를 남겨요.

상세 설명  
오늘의 사진을 고르면 AI가 색연필과 사인펜으로 끄적인 듯한 그림을 그려요. 짧은 메모를 적고 그날의 날씨를 골라 보세요. 그림만 보거나 줄노트와 원고지에 담아 저장하고 공유할 수 있어요.

달력에서 날짜를 누르면 그날의 그림을 다시 볼 수 있어요. 일기는 이 기기에 보관돼요. 앱을 지우거나 휴대폰을 바꾸기 전에 소중한 그림은 사진첩에도 저장해 주세요.

사진을 AI 그림으로 변환할 때 필름 1장을 사용해요. 필름은 앱에서 구매할 수 있고, 생성 실패가 확인되면 사용한 필름을 돌려드려요. AI가 만든 그림은 실제 사진과 다를 수 있어요.

## 운영 서버 연결 순서

1. 새 Android 전용 프로젝트에서 이메일 OTP를 설정한다. 기존 테스트 계정과 사진, 주문 원장은 복사하지 않는다. docs/SUPABASE_EDGE.md를 따라 스키마, 비공개 kkeujeok-private 버킷과 정리 작업을 점검한다. 토스 로그인 함수는 배포하지 않는다.
2. EAS playTest에는 preview 환경을, production에는 production 환경을 쓴다. 운영 환경과 kkeujeok-api 양쪽에 같은 DOODLET_PLAY_PROJECT_REF를 설정한다. 서버에 TOSS_ENV와 TOSS_PRODUCTION_REF를 설정하지 않는다. 결제 전환 전에는 PLAY_MODE와 GOOGLE_SERVICE_ACCOUNT_JSON을 비워 둔다. AI 활성화 설정도 별도 검증까지 비워 둔다.
3. 내부 시험은 테스트 프로젝트에서만 PLAY_MODE=play-test로 한다. 운영 전환 시 서버에 PLAY_MODE=production과 검증용 서비스 계정을 설정한다. 코드 배포 전 기존 주문 처리 중단을 막기 위해 기존 결제 환경의 프로젝트 일치 여부와 미처리 건을 확인한다.
4. node --test play-check.test.mjs server/play-project.test.mjs 를 실행한다. 이어서 내부 시험용 AAB는 eas build --platform android --profile playTest 로 생성한다. 운영 빌드는 승인된 업로드 키, 버전 번호와 심사 문서가 확인된 다음 production 프로필을 쓴다.
