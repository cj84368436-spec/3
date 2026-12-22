# 끄적 · 토스 미니앱 우선 / Supabase 단독 백엔드

현재 개발 대상은 [앱인토스 WebView 사전 검증판](toss/README.md)이다. 아래는 기존 Android 프로젝트의 개발 이력이다.

[출시 그림체와 프롬프트 출처](docs/IMAGE_PROMPT.md) · Sunburst low 고정, 2차 비교 스타일 재구성.

5차 [달력·신고 검토·보안·APK 검증](docs/QA5.md)과 [이미지 모델 비교 계획](docs/MODEL_TEST.md)을 참조한다.

4차 작업은 [검증 기록과 확인 경로](docs/QA4.md), [개인정보처리방침 및 사진 국외 이전 초안](docs/PRIVACY.md)을 참조한다.

3차 작업은 cj84368436-spec/3의 4802de6과 PR #1을 기준으로 한다. Expo SDK 54, React Native, TypeScript와 Expo Router를 유지한다. Android에서 먼저 검증하고 iOS 출시는 보류한다. Supabase 테스트 DB/Edge Function/Cron이 구축되었다. 실제 유료 AI와 결제는 비활성화했다. [3차 검증과 기기 확인 방법](docs/QA3.md)을 참조한다.

## 빠른 실행

Node 24와 Python 3 환경에서 프로젝트 루트 기준으로 실행한다.

    npm ci
    npm run check
    npm run build
    python3 -m http.server 3172 --bind 127.0.0.1 --directory dist

브라우저에서 http://127.0.0.1:3172 로 접속한다. 샘플로 체험하기 → 그림으로 바꾸기 → 한 줄 메모 → 그림일기를 누른다. 카메라 왼쪽 책 아이콘은 일기 목록을 연다. 메모를 쓰기 전에도 완성된 그림을 자동으로 보관한다. 필름 표시에서 데모 잔액을 초기화한다. 웹과 기본 네이티브 빌드는 서버 결제나 AI 호출이 없는 모의 모드다.

## 테스트

웹 서버를 켜 둔 채 Python Playwright와 /usr/bin/chromium이 있는 환경에서 python3 tests/web.py 를 실행한다. docs에 캡처를 갱신한다. 서버 테스트는 별도 패키지이며 외부 계정 없이 임시 PostgreSQL을 실행한다. Linux 일반 사용자로 실행한다.

    cd server
    npm ci
    npm test

## 관련 파일

- [Supabase 단독 백엔드·설정·검증](docs/SUPABASE_EDGE.md)
- [서비스 설정·비용·출시 체크리스트](docs/ANDROID.md)
- [검증 기록](docs/VERIFICATION.md)
- [확정 프롬프트와 별도 보완 제안](docs/IMAGE_PROMPT.md), [측정 전 평가표](docs/quality.csv)
- [Supabase SQL](server/migrations/001.sql), [Edge Function](supabase/functions/kkeujeok-api/index.ts), [정산 로직](supabase/functions/kkeujeok-api/domain.mjs), [기존 Node 회귀 테스트 서버](server/api.mjs)

원본 레퍼런스를 앱이나 빌드에 포함하지 않는다. tests/art.js가 그리는 자체 데모 그림은 품질 판정에서 제외한다. B안과 수정 결과 화면의 두 점 눈, 손글씨, 하늘색, 버튼 순서를 유지한다. Google Fonts Gaegu는 임시 글꼴이며 assets/OFL.txt에 SIL OFL 1.1 원문을 보존했다.
