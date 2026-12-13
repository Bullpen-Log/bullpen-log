<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

For Sinker app UI changes, follow [the Home and pitch-entry design rulebook](docs/designs/sinker-home-ui-rulebook.md). Keep both approved reference screens intact unless the user explicitly requests a change to them.

## GPT 발주·검수 / Claude 구현 — 전체 작업 체계 (2026-11-09 사용자 확정)

- 모든 세션은 `docs/WORKFLOW.md`를 먼저 읽는다. GPT `싱커 · 전체 총괄`이 프로젝트 전체를 총괄하고, 파트 GPT는 분석·설계·발주·독립 검수, 대응 Claude는 구체적인 발주에 따른 코드 구현·검사·납품을 맡는다. Claude 메인은 GPT 총괄 아래에서 구현을 조율한다.
- 초기 Claude '분석 전용'은 첫 보고 요청의 범위였으며 영구 역할이 아니다. 구체적인 구현 발주를 받으면 구현 담당으로 수행한다. 새 기능을 임의로 시작하지 않으며 범위·설계·공통 계약 변경은 대응 GPT에 질의한다. 정상적인 승인 범위 내 구현 선택은 자율 처리한다.
- 흐름: GPT 발주 → Claude 구현·납품 → 파트 GPT 독립 검수·보완 요청 → GPT 전체 총괄 최종 승인 → 기존 사용자 허가에 따른 커밋/푸시/배포·확인. 코드 검수 승인과 운영 배포 허가는 별개다. GPT의 간단한 영상/콘텐츠 검수와 운영 문서 작업은 직접 수행할 수 있다.

## 전체 Claude · GPT 세션의 변경 확인 · 충돌 예방 (2026-11-09)

- 모든 싱커 세션은 작업 시작·재개·수정 직전에 `docs/SESSION_COORDINATION.md`를 읽고 따른다. 같은 폴더를 열었다는 이유로 다른 세션 변경을 이미 알고 있다고 가정하지 않는다.
- `python3 scripts/session-guard.py check --session '<고유 채팅 ID>'`로 최근 변경과 담당 등록을 확인하고, 수정 전 claim·완료/중단 시 release를 수행한다. 관련 현재 파일·diff도 반드시 다시 읽는다. 겹친 수정은 해당 부분만 멈추고 메인과 담당을 조율한다.
- 기존 미완료 변경을 보존한다. Claude/GPT 공통 파일은 실제 수정 담당 한 명만 둔다. 작업별 현재 발주 범위를 따르며 이 협업 규칙 자체는 미발주 기능의 구현·DB·배포 승인이 아니다. 새 세션에도 이 규칙을 전달한다. 도구는 로컬 협조용이며 실시간 알림·원격 동기화·강제 파일 잠금을 보장하지 않는다.


## 싱커 암케어·운동영상 문체 (2026-12-13 사용자 기준)

- 수행 방법은 짧고 구체적인 합니다체, 화면 안내는 자연스러운 해요체로 쓴다. 버튼·제목은 짧게 쓴다. 같은 운동에서 말끝과 신체 부위·장비 용어를 통일한다.
- 훈계·막연한 강조·번역투·개발 메모체를 피한다. 행동과 확인할 자세를 직접 쓰고 긴 지시는 동작 순서대로 문장을 나눈다.
- 자세·방향·순서·범위·강도·속도·호흡·반복·수치·단위·주의사항·중단 기준의 의미를 유지한다. 모호한 셈 표현을 초·세트 수로 추정하지 않는다. 원문과 수정안 및 실제 표시 결과를 대조한다.
- 메커니즘과 투구 드릴은 별도 요청이 없는 한 제외한다. 공용 표시 코드를 바꿀 때는 적용 대상을 분리해 검증한다.

# 두 사람이 함께 개발할 때 — DB 규칙

이 저장소는 두 사람이 각자 컴퓨터에서 함께 개발한다. 그리고 **개발할 때 쓰는 DB가 실제 서비스 DB와 같다.** Supabase 프로젝트가 하나뿐이라, 내 컴퓨터에서 바꾼 것이 곧바로 상대방 컴퓨터와 실제 사이트(bullpen-log.vercel.app)에 반영된다. 아래 세 가지는 사람이든 AI 도구든 반드시 지킨다.

## 1. `prisma migrate dev` 는 절대 실행하지 않는다

이 명령은 DB 상태가 내 컴퓨터의 마이그레이션 파일과 조금만 달라도 "DB를 초기화할까요? 모든 데이터가 사라집니다"라고 묻는다. 여기서 예를 누르면 운동 라이브러리를 포함한 모든 데이터가 지워진다. 상대방이 먼저 적용한 마이그레이션을 아직 안 받았을 때 특히 잘 일어난다. 같은 이유로 `prisma db push`, `prisma migrate reset` 도 쓰지 않는다.

DB 구조는 이렇게만 바꾼다.

1. `prisma/schema.prisma` 를 고친다
2. 바뀔 SQL 을 만든다: `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
3. 그 SQL 을 `prisma/migrations/<YYYYMMDDHHMMSS>_<이름>/migration.sql` 로 저장한다
4. 적용한다: `npx prisma migrate deploy` 다음 `npx prisma generate`

## 2. DB 구조를 바꿀 때는 한 명씩, 미리 말하고, 백업부터

**DB 구조 변경이란** 표나 칸을 새로 만들거나, 지우거나, 이름을 바꾸는 것이다. `prisma/schema.prisma` 가 바뀌고 `prisma/migrations/` 에 새 폴더가 생기는 작업이 여기에 해당한다. 화면·문구·동작만 고치는 것, 데이터(줄)를 넣고 지우는 것은 구조 변경이 아니다.

- **시작 전에 상대방에게 알린다.** 둘이 동시에 구조를 바꾸면 마이그레이션이 엇갈린다.
- **백업부터 한다:** `npm run backup`. 저장소 바깥(`~/bullpen-log-backups`)에 저장되며 회원 정보가 들어 있으니 공유하거나 깃에 올리지 않는다. Supabase Pro 요금제가 매일 자동으로 백업해 7일 보관하지만, 바꾸기 직전 상태는 이것으로만 남는다.
- **추가는 안전하다.** 새 표, 새 칸은 상대방 코드를 깨뜨리지 않는다. 단 새 칸에는 기본값(`@default`)을 주거나 비워 둘 수 있게(`?`) 만든다. 그래야 그 칸을 모르는 상대방 코드가 줄을 새로 넣을 때 실패하지 않는다.
- **지우기·이름 바꾸기는 상대방 코드를 그 순간 깨뜨린다.** 상대방과 맞추고, 그 칸을 쓰는 코드를 먼저 정리해 올린 뒤에 한다.
- **마이그레이션이 든 코드를 main 에 올리면 Vercel 빌드가 이 DB 에 바로 적용한다** (`package.json` 의 `build` 에 `prisma migrate deploy` 가 들어 있다). 미리보기(브랜치) 빌드도 같은 DB 를 쓰도록 설정돼 있으면 마찬가지다.
- 구조를 바꾼 뒤에는 상대방에게 "받아서 `npx prisma generate` 하라"고 알린다.

## 3. 같이 쓰는 내용은 지우기 전에 말한다

운동 라이브러리(운동·드릴·영상)와 Supabase 저장소의 영상 파일은 하나뿐이다. 한 사람이 지우면 둘 다, 그리고 실제 사이트에서도 없어진다. 테스트는 각자 자기 테스트 계정으로 하고, 테스트 데이터를 지울 때는 그 계정 것만 지운다.

## 4. 패치노트는 저절로 쌓인다 — 커밋 메시지를 잘 적자

관리자 → 패치노트에 **누가 · 어느 날 무엇을 고쳤는지**가 한 장씩 쌓인다. 손으로 적는 곳이 아니라 깃 기록에서 가져온다. `git push` 할 때 훅(`.githooks/pre-push`)이 `scripts/sync-patch-notes.mjs` 를 돌려 맞춘다.

- **커밋 제목이 곧 패치노트 제목이다.** 상대방이 목록에서 보는 한 줄이라 '수정', 'fix' 같은 말보다 무엇을 했는지 적는 편이 쓸모 있다.
- **커밋 본문에 '왜'를 적으면 상세 화면에 그대로 뜬다.** 나중에 되짚을 때 가장 도움이 되는 글이다.
- 한 장은 **한 사람의 하루치**다. 그날 한 커밋이 모두 한 장에 담긴다.
- 훅은 무슨 일이 있어도 `push` 를 막지 않는다. 못 맞췄으면 나중에 `npm run patch:sync` 로 다시 맞추면 된다. 처음부터 전부 다시 읽으려면 `npm run patch:sync -- --all`.
- 훅은 `npm install` 할 때 저절로 연결된다(`package.json` 의 `prepare`). 안 걸렸으면 `git config core.hooksPath .githooks`.
- 상세 화면의 **메모**만 사람이 적는 칸이다. 다시 맞춰도 메모는 지워지지 않는다. 받은 뒤에 할 일(예: `npx prisma generate`)을 여기 적어 두면 상대방이 본다. 상대방의 **Claude** 가 알아야 하는 것은 6번의 `HANDOFF.md` 에 적는다.

## 5. 서버 위치는 서울(icn1)

`vercel.json` 의 `"regions": ["icn1"]` 은 지우지 않는다. DB(Supabase)가 서울(ap-northeast-2)에 있어서, 화면을 만드는 서버도 서울에 있어야 한다. Vercel 의 기본값은 미국 워싱턴(iad1)인데, 그러면 화면 하나를 만들 때마다 미국 서버가 서울 DB 를 태평양 건너 여러 번 오가서(한 번에 약 0.2초) 탭 하나 옮기는 데 1초 가까이 걸렸다. 같은 화면을 서버가 DB 가까이 있을 때 재 보면 0.06초면 된다.

지역이 맞는지는 응답 머리의 `x-vercel-id` 로 본다 — `icn1::icn1::…` 이면 서울, `icn1::iad1::…` 이면 미국에서 돌고 있다.

## 6. 상대방에게 남기는 말은 `HANDOFF.md` 에 — Claude 가 알아서 읽는다

두 사람 다 Claude 로 작업한다. 받은 쪽이 해야 할 일(`npm install`, `npx prisma generate`, 환경변수 추가 등)이나 상대방 영역의 파일을 고친 사실을 말로만 전하면 빠뜨린다. `HANDOFF.md` 에 적어 두면 `CLAUDE.md` 가 그 파일을 불러오므로, 상대방의 Claude 가 작업을 시작할 때 저절로 읽는다.

- **푸시할 때**: 상대방이 받은 뒤 해야 할 일이 있거나 상대방 영역의 파일을 고쳤으면, `## <받는 사람>에게 — 날짜 · 보낸 사람` 아래에 적어 같은 푸시에 싣는다. 무엇을 왜 고쳤는지는 짧게 쓰고 자세한 건 커밋 번호로 가리킨다.
- **작업을 시작할 때, 그리고 `git pull` 로 새 커밋을 받은 뒤**: `git config user.name` 으로 누가 작업하는지 본다(`Kim Min` = 김민, `금윤호` = 금윤호). 그 사람 앞으로 온 말이 있으면 다른 일보다 먼저 사용자에게 알린다. 명령 실행 같은 할 일은 사용자 허락을 받고 한다. pull 로 `HANDOFF.md` 가 바뀌었으면 다시 읽는다 — 세션을 시작할 때 읽은 것은 옛 내용이다.
- **처리한 뒤**: 그 말을 파일에서 지우고 커밋한다. 지난 말은 git 이력에 남는다.
- 공개 저장소다. 비밀번호·키·`.env` 값은 절대 적지 않는다.
- 4번의 패치노트 메모는 사람이 관리자 화면에서 보는 곳이고, 이 파일은 Claude 가 읽는 곳이다. 급한 것은 둘 다 적어도 된다.

## 7. 앱은 새 앱(native/)이 정식이다 — 웹은 PC · 맥에서만

2026-10-20 김민 결정. 정식 '불펜로그'(TestFlight, `com.bullpenlog.app`)는 Expo 로 만든 새 앱(`native/`)이다. 옛 앱(`mobile/`)과 '불펜로그 β'는 더 굽지 않는다.

- **휴대폰 기능을 고치면 새 앱 화면(`native/src`)을 고친다.** 웹 사이트는 PC · 맥에서만 쓴다 — 휴대폰 브라우저는 `proxy.ts` 가 '앱으로 써 주세요'(`/phone`)로 돌린다
  (개발 서버는 안 막는다 — 예전 휴대폰 웹 화면을 열어 견주며 고칠 수 있다). 웹 코드는 지우지 않는다. 앱이 아직 웹 화면을 띄워 쓰는 곳(체크인 · 타격 · 커뮤니티 목록 등)이 있다.
- **main 에 올리면 새 앱에 저절로 들어간다**(`.github/workflows/ios-native.yml`, `native/` · `lib/` 이 바뀐 푸시). 화면 코드(JS)만 바뀌었으면 굽지 않고
  업데이트로 3~5분 뒤 올라가고(Supabase 공개 버킷 `app-updates`), 사용자는 앱을 다시 켤 때 받는다(`/api/app-update`, `lib/app-update.ts`). 스위프트 · 네이티브 패키지 · app.json 처럼
  바닥 코드가 바뀌면(바닥 판 = 지문이 바뀜) 저절로 굽고 TestFlight 에 올린다(25분 + 애플 처리). 잇따라 올리면 마지막 것만. 웹만 바꾼 푸시는 Vercel 배포로 끝.
- 앱 안 새 웹뷰는 `applicationNameForUserAgent={APP_UA}` 를 단다(안 달면 휴대폰 막기에 걸린다). 휴대폰 사파리 창으로 열어야 하는 새 주소는 `proxy.ts` 의 `OPEN` 에 더한다.
- 운동 · 드릴 영상은 앱 안에 든다(`native/plugins/library-videos`). 새 영상을 올리면 맥에서 `npm run library:bundle -- --hevc` 를 돌려야 다음 굽기에 들어간다(안 돌리면 앱이 처음 볼 때 받는다).

## 맥 미니 메인·맥북 서브 인계(2026-11-06)
- 맥 미니가 메인, 맥북은 서브. 금윤호 일본/일본어/법률, 김민 미국/영어/법률 담당.
- 출시 작업은 docs/releases/sinker-us-jp-launch-2026-11.md, 영상비교는 docs/releases/sinker-video-compare-launch-checklist.md를 먼저 읽는다. 구속/ABS 이번 출시 제외.
- 맥북 작업 종료마다 HANDOFF.md에 변경·검사·미검증·다음 일을 기록해 문서 커밋/푸시로 공유한다(사용자 지속 승인). 앱 코드 배포 승인은 별도 범위를 확인한다. 맥 미니 실제 수신을 추정하지 않는다.

## 맥북 전체 세션은 맥 미니의 서브(2026-11-10 사용자 확정)

- 이 맥북에서 작업하는 모든 싱커 GPT·Claude 세션은 메인·서브1·파트별·향후 세션까지 맥 미니 전체 총괄 및 해당 파트 세션을 지원하는 서브다.
- ‘맥북 메인’은 이 컴퓨터 내부의 연락·조율 명칭일 뿐 프로젝트 전체 총괄이 아니다. 맥 미니의 기존 담당·발주·설계·최종 검수 권한을 대체하거나 미인계 작업을 중복 구현하지 않는다.
- 승인 범위만 수행하고 변경 파일·검사·미검증·다음 작업을 인계한다. 사용자 직접 지시가 우선이며 이 역할 규칙으로 배포·DB·외부 메시지 권한을 확대하지 않는다.

## 운동영상·메커니즘 영상의 컴퓨터 간 검수 인계(2026-11-11)
- 해당 검수를 시작·재개하기 전에 `docs/reviews/handoff/README.md`를 읽고 원격 진행 기록을 수신한다. 각 영상 판정/수정 메모/종료 후 공유용 체크포인트·영상별 기록을 저장·읽기 검증하고 검수 기록만 원격에 공유한다. 사용자에게 인계 지시를 반복 요청하지 않는다. 이 기록 공유·문서 전송은 사용자 지속 승인이다.
- 운동영상과 메커니즘·검수자별 기록을 분리한다. 로컬 전용 JSON은 보존하되 그것만을 재개 근거로 쓰지 않는다. 양쪽 변경 충돌·오프라인은 덮어쓰지 않고 알린다. 민감정보·원본/서명 URL은 공개 저장소에 올리지 않는다. 앱/DB/영상 수정·배포 승인은 별도다. 실제 수신 전 맥북 연결 완료라 하지 않는다.
