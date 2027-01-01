# 끄적끄적 · Play Console 입력안

패키지 com.kkeujeok.diary · 스토어 기본 언어 한국어 · 영문 이름 Doodlet · 사진 카테고리 제안. 무료 설치, 광고 없음, 소모성 인앱 상품 2종. 이 문서는 내부 검토용이며 실제 제출 기록이 아닙니다.

## 데이터 보안

기기 밖으로 사용자 데이터를 전송하므로 수집은 ‘예’입니다. 아래 ‘선택’은 사용자가 해당 기능을 쓰지 않고 다른 기능을 이용할 수 있다는 전제입니다. 최종 앱에서 로그인이 필수라면 이메일과 사용자 ID는 필수로 변경하세요. 서버에 저장하는 정보는 일시적 처리로 체크하지 않습니다.

|유형|수집과 선택 여부|목적|근거|
|---|---|---|---|
|개인 정보 · 이메일 주소|예, 계정 이용 시 필요|계정 관리, 앱 기능|메일 인증, 로그인, 탈퇴 본인 확인|
|개인 정보 · 사용자 ID|예, 계정 이용 시 필요|계정 관리, 앱 기능, 부정 사용 방지|Supabase 사용자 ID, Play 계정 연동 식별값, 무료 필름 중복 방지|
|금융 정보 · 구매 내역|예, 선택|앱 기능, 부정 사용 방지|상품, 구매 토큰, 지급·취소·환불 원장|
|사진 및 동영상 · 사진|예, 선택|앱 기능, 안전 관리|변환 원본, 생성 결과, 신고 시 선택한 결과 축소본|
|앱 활동 · 앱 상호작용|예, 선택|앱 기능, 부정 사용 방지|작업 요청, 필름 사용과 신고 이력|
|앱 활동 · 기타 사용자 제작 콘텐츠|예, 선택|앱 기능, 안전 관리|신고 사유와 선택한 설명. 기기 일기 메모 제외|

공유 항목은 수집과 따로 답합니다. Supabase·OpenAI가 개발자 지시에 따라 처리하는 서비스 제공자 예외에 해당하는지, Google Play 구매 검증 전송에 적용할 예외가 있는지 각각 확인합니다. 해당 예외가 확인된 흐름만 공유에서 제외합니다. 외부에서 독자적인 목적으로 사용한다면 해당 데이터 유형의 공유 목적을 추가합니다. 사용자가 직접 선택해 내보내는 공유와 앱 서버의 자동 전송을 구분합니다.

전송 암호화는 앱의 HTTPS 경로 기준 ‘예’ 후보입니다. 최종 AAB 및 외부 SDK 전송까지 확인해야 확정됩니다. 기기 ID, 진단, 대략적 위치는 인증 로그의 IP 처리 목적과 SDK 기록을 확인한 뒤 결정합니다. 광고 ID, 연락처, 마이크, 카드번호, 실시간 위치, 일기 날짜·날씨·메모는 현재 앱이 직접 서버로 보내는 항목에서 발견되지 않았습니다. 사진에 보이는 얼굴이나 배경은 사진에 포함됩니다. 독립 보안 심사 완료 표시는 선택하지 않습니다.

## 계정과 앱 접근 권한

이메일 인증번호로 가입합니다. 계정 생성 방식은 사용자 이름과 기타 인증을 우선 검토합니다. 미리 발급한 비밀번호 계정은 로그인 전용입니다. 삭제는 설정 → 회원 탈퇴에서 이메일을 재인증합니다. 외부 삭제 URL은 실제 운영 도메인의 /delete-account/ 경로를 비로그인 상태에서 열어 메일 수신과 요청 접수까지 검증한 후 입력합니다. 홈페이지나 데모 주소를 넣지 마세요. 개별 일기 삭제는 기기 동작이므로 서버의 일부 데이터 삭제 지원 여부와 구분합니다.

앱 접근은 ‘일부 기능 제한’입니다. 운영자가 관리하는 별도 빈 계정에 일반 사용자 권한과 충분한 시험 필름을 부여하고 비밀번호를 발급합니다. 발급 계정은 서버 관리자만 바꿀 수 있는 app_metadata.doodlet_review_until에 심사 종료 예정 시각을 Unix 초 단위 정수로 설정합니다. 만료되면 일반 비밀번호 세션은 앱 API를 사용할 수 없습니다. 일반 계정에는 설정하지 않습니다. 이메일·비밀번호는 Play Console 전용 입력란에만 등록합니다. 로그인 재시도와 잔액을 점검하고 심사 기간 중 유지합니다. 관리자 계정, 개발자 메일함, 고정 OTP를 제공하지 않습니다. 탈퇴 확인용 이메일 인증은 별도이며 심사자가 삭제까지 시험할 수 있는 전용 수신 수단이 필요합니다.

### App access instructions

Open Settings (설정), select Sign in with password (비밀번호로 로그인), and enter the credentials in the access fields. Tap 로그인. No email code is needed to sign in. Return to the home screen and tap 앨범 to select a photo. Review the transfer notice and confirm only if you agree. One conversion uses one credit. The review account must have credits before testing. Open 필름 to inspect the store without placing a real order. Account deletion under 설정 → 회원 탈퇴 requires a fresh email verification code and permanently closes the account.

## 앱 콘텐츠와 등급

게임이 아닌 사진 편집·그림일기 앱입니다. 앱 내부 공개 피드·채팅·사용자 검색·위치 공유·도박·확률형 아이템·광고는 없으며 사용자가 기기 공유 메뉴로 내보낼 수 있습니다. 실물 상품 없이 디지털 필름을 구매합니다. 생성형 AI 기능이 있으며 생성 결과 신고를 제공합니다. IARC 문항에는 제공 콘텐츠와 생성 가능 범위를 구분해 답합니다. 등급은 설문 결과로 결정합니다. 연령 대상은 운영자가 정해야 하며 손그림 화풍만으로 아동 대상 여부를 정하지 않습니다. 뉴스·건강·금융 서비스·정부 기관 앱에 해당하는 기능은 확인되지 않았습니다.

## 참고 문서

[데이터 보안](https://support.google.com/googleplay/android-developer/answer/10787469) · [사용자 데이터](https://support.google.com/googleplay/android-developer/answer/10144311) · [심사 계정](https://support.google.com/googleplay/android-developer/answer/15748846) · [그래픽 자료](https://support.google.com/googleplay/android-developer/answer/9866151)
