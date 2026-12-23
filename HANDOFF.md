## 김민에게 — 2026-12-23 · 금윤호

- 투구 프로그램에 '비시즌 구속 훈련'(16주, 선발·구원)을 더했습니다. 투구 드릴·처방 영역(`lib/mechanics`, `app/actions/mechanics.ts`, 앱 투구 프로그램 화면)이 바뀌었습니다. DB·패키지·네이티브 설정 변경은 없어 받은 뒤 할 일은 없습니다.
- 출시 전 베타 정책 때문에 대표관리자만 쓸 수 있습니다. 시범 영상은 63개 동작 중 21개만 연결했고 나머지는 '시범 확인 필요'로 둡니다. 세트별 상세 기록은 21일 뒤 하루 요약만 남습니다. 실제 아이폰 확인은 아직입니다.

## 금윤호에게 — 2026-12-19 · 김민

- 트레이닝의 오늘 운동 만들기·다시 만들기에서 선택한 운동에 해당하는 코치 제외 동작만 만들기 버튼 위에 표시합니다. 설정에서 해당 항목을 수정해도 부위·시간·장비는 유지됩니다. 이미 만든 일정은 그대로 둡니다.
- 앱의 오늘 운동 응답에 선택 필드 coachLimits를 추가했습니다. API 검사 기준에는 기존 채팅 응답의 선택 필드 renewalPending도 동기화했습니다. 앱과 서버 타입·린트, API 모양, 동의 유지, 트레이닝 선택·화면 전환, 모의 저장 충돌과 취소를 확인했습니다. DB 스키마·의존성 변경은 없습니다.
- 실기기 미검증입니다. 업데이트 후 제한이 있는 계정에서 설정 저장과 다시 만들기를 확인하면 됩니다.

## 김민에게 — 2026-12-19 · 금윤호

- 트레이닝 카드의 ‘운동하기’는 그 자리에서 내용을 펼칩니다. 제목을 누르면 기존 상세 화면이 열리고, 오늘 운동 아이콘에는 완료한 종목 수를 원형으로 표시합니다.
- 웹과 iOS 배포 전에 AI 코치 동의 유지 검사가 실행됩니다. 동의문 범위를 변경할 때는 제품의 동의 버전과 검사 기준을 함께 갱신합니다. DB와 의존성 작업은 없습니다.

## 김민에게 — 2026-12-18 · 금윤호

- 싱커 트레이닝 탭에 오늘 운동·암케어·투구 레슨을 펼쳐 각 항목을 준비하고 시작하는 화면을 적용합니다. 투구 레슨 장비에는 드릴에서 지원하는 장비만 저장합니다.
- 격리 iPhone 17e 시뮬레이터에서 세 종류의 준비·시작 경로를 확인했습니다. 앱 화면과 검사만 바뀌므로 DB·의존성 작업은 필요 없습니다.

## 김민에게 — 2026-12-16 · 금윤호

- #44에서 사전 공유한 AI 코치 기억과 변경 이력 표 두 개를 추가합니다. 최신 코드를 받은 뒤 `npx prisma generate`를 실행하면 됩니다. 이미 적용된 운영 DB에서 SQL을 다시 실행하지 않습니다.
- 기억은 사용자가 직접 켜고 확인한 내용만 저장합니다. 새 일정 충돌·불펜 비교 알림도 개별 선택입니다. 기존 기록의 일괄 변경은 없습니다.

## 오늘 운동 만들기·운동 중 교체 및 진행률 · 2026-12-15

- 김민 요청으로 일일 장비 3개를 제외하고 필수 장비를 보완했다. 단축 일정은 새 앱에서 확정 전에 확인하고 기존 일정은 유지한다. 교체 후보와 남은 세트, 진행률, 직접 바꾼 차례를 맞췄다.
- 원격 main 암케어 변경 포함. 앱·서버 타입, API 354개와 주소 10개, 맨몸 회복 800건, 운동 구성 9,480건 및 iPhone 17 시뮬레이터 주요 흐름 통과. 통합 검사는 작업 전후 1,760개 통과와 같은 16개 실패. 실기기는 미검증이다.
- DB 변경 없음. 기존 앱 요청은 유지한다. 싱커 TestFlight 및 운영 서버 배포 요청으로 수동 iOS 빌드를 사용한다.

## 암케어 루틴 생성과 세트 기록 · 2026-12-15

- 김민 요청으로 단계 직접 선택, 컨디션·투구강도 제한 완화, 강화 세트 50% 이상 수행 시 횟수 인정, 세트별 저장과 이어하기, 장비 변경 시 완료분 유지, 필요 장비·제한 이유 안내, 짝 운동 교체를 반영한다. training-home-data.ts는 armcareCardData의 세트 집계만 변경했다.
- 앱과 서버 API를 함께 변경했다. DB 구조 변경은 없다. 정책 및 실행·저장 67건, 격리 DB 검사, 타입·린트와 iPhone 17 시뮬레이터 검증을 마쳤다. 실기기·운영 계정·영상 재생은 미검증이다.
- 이번 요청은 main 반영까지다. iOS 자동 업데이트와 TestFlight는 보류하고 다음 앱 배포 때 서버 반영 상태를 함께 확인한다.

## 트레이닝 추가 검토 6건 · 2026-12-15

- 김민 요청으로 암케어 탭 전환 선택 유지, 오늘 장비 기준 운동 추가 안내, 추가 세트 임시 복원과 계획·추가·선택 구분, 장비 일괄 선택과 오류 해제, 프로그램 시작 회차·선택 동작 표시, 운동 영상 첫 화면 위치를 고쳤다. 메커니즘과 회차 인정 조건은 유지한다.
- 서버와 앱을 함께 반영한다. app.loadAppTraining의 progress.sets에 extra, optional을 선택 항목으로 더했다. DB 구조와 의존성 변경은 없다. 메인과 싱커 TestFlight 배포 요청.
- iPhone 17 기본형 격리 환경에서 6건 검증. 트레이닝 1,759건 통과 및 기존 17건 실패. 타입, 린트, 앱 API 354건, 세트 13건, 운동 완료 241건, 라이브러리 127건, 암케어 재생 60건과 부위별 보강 20건 통과. 실기기·실제 영상 재생은 미검증이다.

## 트레이닝 운동 선택과 세트 진행률 · 2026-12-15

- 요청한 추가 검토 1·2만 변경했다. 두 운동이 준비되면 프로그램 등록 직후에는 근력 프로그램을, 일일 카드 진입 때는 오늘 운동을 선택한다. 첫 세트 전에는 목록과 시작 버튼을 함께 전환한다.
- app.loadAppTraining 응답의 progress에 하위 호환용 선택 필드 sets를 추가했다. 앱과 서버를 같이 반영한다. 운동별 목표 세트 기준으로 진행률을 표시하고, 남은 세트가 있으면 마치기 창에서 알린다. 회차 인정 기준은 유지했다.
- iPhone 17 기본형 격리 환경에서 두 시작 경로와 6/12, 7/12에서 돌아가기, 12/12 종료를 확인했다. 타입·린트·앱 API, 세트 9건과 운동 완료 241건 통과. 트레이닝 1,759건 통과, 기존 17건 실패. 로컬 Next.js 요청 밖의 종료 후처리 오류로 완료 상태는 재조회했다. 운영 환경·실기기 미검증. 후속 요청에 따라 60e6f821을 메인에 반영하고 TestFlight와 iOS 화면 자동 업데이트는 합본 배포 때까지 보류한다.

## 싱커 트레이닝 6건 재검증 · 2026-12-15

- 김민 작업으로 워밍업에서 돌아와 일정을 만들 때 버튼의 로딩 표시를 빼고 문구와 중복 탭 방지를 유지했다. 전날 열린 같은 프로그램은 상세에서도 이어간다. 두 운동이 준비되면 첫 세트 전 전환 안내와 실제 일일 운동 이름을 표시한다.
- 암케어의 전송 대기와 목록 오류가 겹치면 한 번에 다시 보낸다. 보통·회복에서 강화 장비 안내를 숨기고, 큰 글자에서 프로그램명과 운동 시작 버튼이 잘리지 않도록 했다.
- 승인된 iPhone 17 기본형 시뮬레이터와 격리 서버로 6건을 검증했다. 워밍업 복귀 후 회복 일정 생성은 수정 전 3회 모두 멈췄고 수정 후 4회 정상이다. 앱과 서버 타입·린트, 프로그램 244건, 암케어 대기열 16건·플레이어 60건, API 검사를 통과했다. 트레이닝은 1,759건 통과, 기존 17건 실패다.
- 12월 15일 후속 요청에 따라 트레이닝 개선 4개 커밋(a4f4b182부터 ca5702cf까지)을 메인에 포함한다. 이번 푸시는 TestFlight와 iOS 화면 자동 업데이트를 보류한다. 다음 합본 배포 때 앱과 서버의 적용 상태를 함께 확인한다. 실기기와 배포 빌드는 미검증이다.

## 싱커 트레이닝 2차 검토 · 2026-12-14

- 김민 작업으로 프로그램과 일일 일정을 첫 세트 전까지 함께 두고, 워밍업만 연 오늘의 빈 운동은 종류를 바꿀 때 교체한다. 마친 운동과 세트가 있는 운동은 유지한다. 일정을 먼저 만든 뒤 프로그램을 등록해도 일일 일정이 남는다.
- 여유 횟수는 추가 세트를 포함해 가장 큰 번호에만 묻는다. 보류한 세트는 답으로 다시 보내지 않는다. 초안과 타이머, 프로그램 시작·진도 표시, 암케어 짝 운동·체크 전송, 기록·라이브러리와 큰 글자 배치를 고쳤다. 설정 문체와 메커니즘은 유지했다.
- 서버와 앱을 함께 반영해야 한다. 부위별 보강 응답에 선택 필드 `coverage.age`만 추가했다. DB 구조와 네이티브 의존성 변경은 없다. 사용자 지시에 따라 로컬 브랜치 `codex/training-review-2-1214`에서만 커밋했다. 푸시와 배포는 하지 않았다.
- 서버·앱 타입과 변경 파일 린트, API 354개, 프로그램 244개·운동 완료 241개, 암케어 플레이어 60개·목록 20개·루틴 48개, 대기열 92개 및 격리 계정 6개의 흐름을 확인했다. 트레이닝은 1,759개 통과, 기존과 같은 17개 실패다. 실기기에서 VoiceOver·햅틱·코치 버튼 간격·큰 글씨·네트워크 단절과 복귀는 확인이 남았다.

## 싱커 프로그램 5종 개선 · 2026-12-14

- 투구량·강도·등판 신호로 고정 프로그램을 바꾸지 않는다. 몸 상태, 통증, 성장기, 직접 선택한 회복과 전날 일반 하체 운동 조정은 유지한다. 장비는 시작 전 안내하고 보유 여부·숙련도로 운동을 바꾸지 않는다. 진행 중 별도 운동을 만드는 카드 작업은 포함하지 않는다.
- 다음 회차는 선택 던지기를 제외한 처방 세트의 절반 이상과 배정된 스쿼트·힌지·수평 밀기·점프·플라이오 푸시업 각각 1세트가 필요하다. 양쪽 저장 방식에서 운동별 상한을 적용한다. 종료 결과는 실제로 수행한 같은 종목의 겹치지 않는 초반·후반 기록을 마지막 날까지 비교한다.
- 버티기는 초 단위로, 대비 운동은 앞 운동과 휴식 시간으로 표시한다. 앱 응답에는 programHolds만 추가했다. 파운데이션은 바벨 연습을 반복한다. 빌드업·웨이브는 가벼운 주를 제외한 3주간 같은 등록 건의 해당 운동 세트·횟수·무게를 채운 주기만 증량한다. 스퍼트는 3주 차 파워 증량과 상체 날 머리 위 밀기를 뺐고 한쪽씩 하는 점프를 줄였다. 블라스트는 던지기 증가를 7주 차로 옮겼고 속도 단계에서는 5~6주 차 기록보다 약 10% 낮게 추천한다.
- 프로그램에서 실제로 기록한 세트는 암케어 부하·이력에서 분리한다. 같은 날 같은 운동을 별도로도 기록하면 일별 요약이 하나여서 세트 출처를 완전히 분리할 수 없다. DB 구조 변경은 없다.
- 격리된 로컬 검사에서 프로그램 244건, 운동 완료 241건, 중재·판정 23건, 암케어 저장 50건, 암케어 정책, 가상 사용자 12조건 × 105회차, 21회차 종료 결과와 기준 무게를 확인했다. 웹·앱 타입 검사와 변경 파일 린트, 앱 API 계약 검사 통과. 전체 통합 테스트와 실기기 화면 확인은 하지 않았다. 기존 iOS 앱의 화면 코드 업데이트와 서버 반영 대상이다. 네이티브 설정과 의존성 변경은 없다. TestFlight는 합본 배포 때 진행한다.

## 싱커 트레이닝 담당자에게 — 2026-12-14 · 일일 운동 생성 통합

- 파워와 근력 주운동을 먼저 확보하고 유사 동작의 중복을 제한한다. 맞춤 부하, 정상 체크인 복귀, 중량 추천, 남은 세트 교체, 등척성 운동 12종 편성과 이전 재활 기록 연결을 함께 반영했다. 별도 프로그램 로직은 이번 작업 범위에서 제외했다.
- 운동 중 무게가 선택 사항인 경우와 오래된 기록을 자동 입력하지 않는 조건을 함께 유지했다. 서버와 기존 앱용 JS 업데이트 대상이다. DB 구조, 앱 네이티브 설정과 의존성 변경은 없다. 등척성 운동은 이미 등록되어 있어 등록 스크립트를 다시 실행할 필요가 없다.
- 563종 로컬 목록으로 일일 통합 검사 1,645개, 주운동 960개 조합, 순서와 교체 9,480개 일정, 등척성 3,780개 조합을 확인했다. 자유 운동 중량은 가상 선수 22명으로 180일 검증했다. 서버와 앱 타입 검사 및 변경 파일 린트 통과.
- 제한 장비에서 일부 상체 당기기 주운동을 구성할 수 없거나 예상 시간이 짧아질 수 있다. 실기기에서는 업데이트 후 무게 선택 입력, 오래된 중량 표시와 남은 세트 교체를 확인한다. 프로그램 통합 검사는 별도 작업으로 남아 있다.

## Sinker team — 2026-12-13 · Arm care QA follow-up (main only)

- The daily plan now requires a new tier selection when the saved tier exceeds the current limit, including on deep links. Completed sets survive regeneration. A normal plan that misses the required majority gets a second pass with the same eligibility rules.
- Generation and cancellation check the displayed plan revision. Generation rechecks check-ins, throws, workout preference and recent completions inside the write transaction. No schema change.
- Manual arm care now permits back-to-back strength at condition 7+ when other checks pass. Manual selection allows up to four shoulder/arm load days in any seven-day window including today. Two consecutive days or four load days in the preceding six cap these users at normal without strength moves. Same-day load, symptoms, throwing, equipment and coach scheduling are unchanged.
- Tested with synthetic accounts in PGlite and the 119-exercise fixture. Time rounding remains unchanged. Verify on device at the combined release. Hold TestFlight, app updates and the web deployment for the combined release.

## Sinker team — 2026-12-13 · Kim Min (Codex) · Arm care and feature cleanup

- Arm care requires a chosen tier and equipment. App API 9 sends both. Older clients receive the update prompt on generation only. This is a main-only change. Hold TestFlight for the combined release. Coordinate the next web deployment with the API 9 app update because older clients cannot select equipment.
- Recovery is capped at eight sets and 18 estimated minutes including carried sets. With no other limits, condition 4 permits normal, and 3 or below permits recovery. At condition 7 and effort 7 the adult boundary is 35 versus 36 pitches.
- The retired screens and coach actions are removed. Existing records are retained. No new migration or dependency is required.
- Checked web and iOS builds, isolated arm care and coach scenarios, and RPC shapes. Verify equipment selection, offline completion and relaunch on an updated device.

## 금윤호에게 — 2026-12-12 · 김민(Claude) — 암케어 단계(강화 · 보통 · 회복) · **받으면 `npx prisma generate`**

- 공유 DB 에 `ExerciseVideo.armcareTier`(비워 둘 수 있는 TEXT) 하나를 더했다 — 마이그레이션 `20261212180000_armcare_tier`, 백업 `db-2026-12-12-13-50.json` 뒤, 사전 공유 [#43](https://github.com/Bullpen-Log/bullpen-log/issues/43). 암케어 119개에 단계 값을 넣고, 검토로 확인한 29개의 근육 목록(부위 칩)을 고쳤다(`scripts/armcare-tier-2026-12-12.mjs`, 캐시 `library:exercises:v85`).
- 오늘 암케어는 사용자가 [강화 | 보통 | 회복]을 고른다(예전 보통 · 짧게 자리, 권한 것보다 센 단계는 잠김). 루틴 이름은 강화 루틴 · 보통 루틴 · 회복 루틴(코치 첨부 이름도 같다). 첫 바퀴에 여덟 부위를 하나씩 꼭 넣고 남는 시간에 어깨 뒤쪽 · 견갑 · 팔꿈치 안쪽을 더한다. 시간은 강화 25 · 보통 20 · 회복 18분. 컬 · 푸시다운도 팔꿈치 앞쪽 · 뒤쪽 자리에 들어간다(해머컬만 뺀다). 규칙은 `lib/armcare/routine.ts`(armcareTierOf · tierPool · SLOTS).
- 새 암케어 운동을 넣을 때 `armcareTier` 를 적어 주면 된다. 비우면 강도로 어림한다(높음 강화 · 중간 보통 · 낮음 이하 회복).

## Kim Min and Sinker release lead — 2026-12-12 · Notification Center

- [Notification Center coordination](https://github.com/Bullpen-Log/bullpen-log/issues/41) covers only `20261212121500_notification_center`. It extends Notification and adds NotificationPreference, NotificationOperation and NotificationAnalysisWait. Access all four through authenticated server actions or server jobs. Original records and calendar data are preserved.
- After pulling, run `npx prisma generate` and restart the local server. Existing bell and app read actions remain supported. Run notification tests on isolated fixtures only. Never send test pushes to members.

## Kim Min — 2026-12-12 · First exercise guide

- Training now links to its settings before a workout. The automatic guide switch defaults on and is stored per signed-in account on this device. It controls both first detail and first start. Explicit previews and server-managed per-item hides remain available.
- The guide shows only the training rationale. Use each video's stored priority order. A second valid purpose is optional and starting never requires opening it. Preserve the settings shortcut when integrating other Training tab changes.
- No migration, new package, changes to exercise records, source media or API rollout are required. Tests use synthetic training sessions and an iOS Simulator.

## Kim Min and Sinker release lead — 2026-12-11 · AI Coach UX

- Coach now offers a one-message attachment from supported app screens. Keep ownership and opt-in checks in both the native entry point and the chat action. The training, pitch, statistics and video screens supply optional context. No video file is uploaded.
- Coach cards check the displayed goal or program again before changing it. Keep the optional program binding in `lib/program/day-ops.ts` when changing the training flow. Check-ins and health consent are rechecked for plans that use them.
- This commit has no Prisma schema or migration changes. Calendar classification is tracked separately. Verification uses synthetic athletes, an isolated database, a mock AI provider and an iOS Simulator. Live AI response quality and delivery of push notifications on a physical phone remain unverified.

## Kim Min — 2026-12-11 · Training accessibility

- The Training Arm Care and Mechanics action labels reflow for large text and narrow layouts. The Program detail footer keeps its note clear of the Coach launcher. Both original destinations and locked states were verified on the same iPhone 17e simulator with standard and accessibility text.
- This rollout contains these two accessibility fixes. The Today card is tracked separately.

## Kim Min and Sinker release lead — 2026-12-11 · AI Coach audit follow-up

- The sole Coach migration is `20261211150000_coach_audit_fix`. It adds four nullable columns for the request's consent grant and each new reply's original author, locale, and register. Both ALTER statements use one transaction. Existing histories are retained. Run `npx prisma generate` after pulling. [Advance migration notice](https://github.com/Bullpen-Log/bullpen-log/issues/29)
- The authenticated server rejects stale chat results and applies late ownership and opt-out checks to notifications. Calendar, arm care, training, and program card writes share their transaction-aware helpers with the existing manual actions.
- The iOS binary declares Japanese and keeps the installed name Sinker. The prior account and existing clients remain supported by the server. Physical iPhone delivery and live model language quality remain unverified.

## Kim Min and Sinker release lead — 2026-12-11 · AI Coach

- This release adds one nullable column, `CoachProfile.notify`, and the server-only `CoachNudge` ledger. The sole pending migration is `20261211120000_coach_proactive_nudges`, after `20261210130000_user_item_guide`. Existing profiles keep their preferences and must opt in to scheduled notifications. Run `npx prisma generate` after pulling. Never run `prisma migrate dev` against the shared database.
- iOS and the server release together. The revised provider consent is versioned; existing users will be asked to confirm it before AI chat resumes. Account style and conversation history are retained. No background model calls are made for scheduled notices.
- The weekly notice opens the linked week by date and checks access on the server. The release verification used local fixtures, an isolated restore and simulator evidence. Actual device push and live model output remain unverified.

## 김민과 싱커 전체 총괄에게 — 2026-12-10 · 첫 운동 가이드

- 라이브러리에서 처음 여는 운동과 첫 세션의 가이드 진입을 연결했습니다. 화면은 운동별 ‘수행 방법’을 중심으로 보여 주며, 설정에서 숨긴 가이드를 다시 열 수 있습니다.
- `20261210130000_user_item_guide`는 가이드 숨김 상태를 보관하는 서버 전용 테이블을 추가합니다. 작업 전에 GitHub #25에서 운영 DB 변경을 알렸습니다. 개발 환경에서 변경을 받으면 `npx prisma generate`로 클라이언트를 갱신해 주세요.
- 동작별 참고 클립과 수치형 강도 계산은 승인된 영상과 운동별 기준이 등록된 항목에 표시됩니다. 배포 후 DB 마이그레이션, 웹 배포, 앱 업데이트 상태를 각각 확인합니다.

## 김민과 김민의 GPT에게 — 2026-12-10 · 계정별 AI 코치와 메인 대화

- 이 변경을 받은 개발 환경에서 `npx prisma generate`로 클라이언트를 갱신하세요. 계정별 코치와 말투는 `CoachProfile.style`에, 메인 대화 표시는 `CoachThread.mainOf`에 보관합니다. 사용자가 지운 대화에 늦은 답이 다시 저장되지 않도록 대화 세대와 요청 식별자를 함께 검사합니다.
- 운영 적용 대상은 `20261209120000_coach_account_style`과 `20261209180000_coach_clear_generation` 두 개입니다. 코치 설정과 대화는 기존 인증된 앱 서버 액션을 통해 읽고 씁니다. 예전 앱과 기존 대화의 동작도 회귀 검사 범위에 포함했습니다.

## 김민과 김민의 GPT에게 — 2026-12-09 · AI 코치 운영 인증 장애

- **현상**: 싱커 AI 코치에 “너가 할 수 있는 건 뭐가 있어?”처럼 정상적인 질문을 보내도 “지금은 답하기 어려워요. 단추로는 계속 바꿀 수 있어요.”라고 표시됐다. 이 질문 자체는 코치가 답할 수 있는 범위다.
- **확인한 운영 증거**: Vercel `bullpen-log` 런타임 로그의 `/api/rpc/ coach-chat.sendCoachMessage`에서 12월 7일 18:11:54와 12월 9일 19:50:16(KST)에 `[coach-ai] chat failed: Error: 401` 및 Anthropic `authentication_error: invalid x-api-key`가 확인됐다. 사용자가 제시한 개별 대화와 로그를 요청 ID로 연결하지는 못했으나, 같은 화면 문구를 발생시키는 인증 오류다. 로그: https://vercel.com/als216c1/bullpen-log/logs?search=%22coach-ai%22&timeline=past3Days
- **코드 경로와 영향**: `lib/coach/ai.ts`의 `aiKeyReady()`는 `ANTHROPIC_API_KEY`의 존재만 확인한다. 실제 호출의 예외는 `why: error`로 반환되고, `app/actions/coach-chat.ts`의 `FALLBACK.other`가 이를 일반 답변처럼 저장한다. 실패한 요청의 `coachLog`도 하루 대화 횟수 집계에 포함된다. 키 값이나 사용자 대화 원문은 인계에 담지 않았다.
- **필요한 확인과 복구**: Anthropic 콘솔에서 해당 프로젝트의 유효한 API 키와 사용 권한을 확인하고, Vercel 운영 환경의 `ANTHROPIC_API_KEY`를 적절한 비밀 관리 절차로 교체한 후 해당 환경에 반영한다. 비밀값은 Git, 채팅이나 로그에 남기지 않는다. 운영 계정에서 간단한 정상 질문을 보내 실제 응답과 로그의 인증 성공을 확인한다. 환경변수 변경 및 반영 여부는 담당자가 직접 확인해야 하며, 아직 복구되었다고 확인되지 않았다. 실패를 일반 답변으로 저장하고 사용 횟수에 포함하는 동작은 별도 코드 개선 대상으로 검토해 달라.
- **별개 화면 변경**: 제목·글자 크기와 대화 목록 흐림은 PR #20, merge `da7c95c047ad5b96a200fbec70a7adc4740c878e`로 배포했다. iOS OTA `795de642-6d50-4891-84e1-ac459020cced`가 운영 매니페스트에서 확인됐고 번들 SHA-256이 일치했다. 화면 배포는 인증 장애를 해결하지 않는다. DB 변경 없음.

## 김민에게 — 2026-12-07 · 금윤호(Claude, 코치 대화 여러 개) — **공유 DB 에 표 하나 · 칸 셋을 더했다 · 받으면 `npx prisma generate`**

- 마이그레이션 `20261207200000_coach_threads` 를 공유 DB 에 적용했다(백업 `db-2026-12-07-10-46.json` 뒤, 사용자가 알린 뒤). 더하기만: 새 표 `CoachThread`(코치 대화 하나), `CoachMessage.threadId` · `requestId`, `CoachLog.requestId`(모두 비워 둘 수 있음) + 색인. 같은 SQL 이 기존 코치 마디를 사람마다 '이전 대화' 하나로 묶었다.
- 옛 서버 코드는 그대로 돈다(새 칸을 모르고 비워 쓴다). 새 서버는 번호 없는 마디를 읽을 때 '가장 최근 보통 대화'로 옮긴다. 코드는 2026-12-08 main 에 올렸다(코치 창 R4 와 함께, 사용자 배포 지시) — 앱 화면은 JS 업데이트로 나간다.
- 앱: 코치 창에 대화 목록(☰) · 새 대화(✎) · 이름 바꾸기/지우기 · 기록에서 묻기 띠 · 보내기 실패 [다시 보내기]. 시험 `npm run coach-thread:test` · `coach-threads:db-test`(격리 PGlite). 개발 서버에서 `COACH_AI_FAKE=1` 이면 돈 안 드는 가짜 답(운영에선 늘 꺼짐, `.env.example`).
- **주의**: 이 스키마가 main 에 들어가기 전에 `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` 로 SQL 을 만들면 `DROP TABLE "CoachThread"` 와 위 칸들의 `DROP COLUMN` 이 섞여 나온다(DB 가 앞서 있어서). 그 줄들은 지우고 쓴다 — `VelocityAttempt` 외래키 줄과 같다. `prisma migrate deploy` 는 그대로 된다(격리 DB 로 확인: '적용할 것 없음').
- 되돌릴 때: 옛 서버는 대화 표를 지우거나 30일 정리를 하지 않는다 — 되돌린 뒤 '모두 지우기' · 'AI 끄기' 를 해도 대화 제목(사용자 글 앞부분)은 `CoachThread` 에 남는다.

## Kim Min — 2026-12-07 · Sinker TestFlight without Vercel

- In the iOS workflow, select `sinker`, enable `TestFlight upload` and enable `Sinker TestFlight only` to build and upload during a Vercel outage. The option skips downloading the bundled workout videos and recording the build on the update server. Apple restricts the result to internal testers. This option is off by default. App features that require the server still depend on a working backend.

## Kim Min — 2026-12-07 · Sinker TestFlight build SDK

- Sinker archives now use GitHub's Xcode 27 runner with Xcode 27.2 selected. CI checks for iOS SDK 27 or later before installing dependencies and verifies the archive's SDK before upload. This addresses ITMS-90725 for Sinker. Keep the App Store Connect team and the app's minimum iOS version as configured.

## 맥 미니 전체 총괄 · 김민에게 — 2026-12-06 · AI 코치 3D 용어와 동의 철회

- 김민이 합친 3D 표기와 메카닉 분류 표기를 유지한다. 코치가 양쪽 용어를 같은 저장 키로 찾아 주고, 선택한 리포트는 실제 촬영일과 화면 항목명, 판정된 지표만 넘긴다. 근거 노트의 검토 이력과 기존 드릴 분류·진행 기록을 보존한다.
- AI 동의를 철회하면 같은 요청의 후속 모델 호출과 대화 저장을 막는다. 철회 뒤 같은 버전에 다시 동의해도 이전 요청은 저장되지 않는다. 숫자 안전장치가 답을 바꾸면 원래 제안 카드도 제외한다. DB 마이그레이션은 없다.

## 맥 미니 전체 총괄에게 — 2026-12-04 · 맥북 GPT 서브1 — 앱 운동 영상 설명

- 사용자 직접 지시로 앱의 운동·드릴 영상 설명을 ‘수행 방법’으로 통일했다. 소개·필요성·강도 등의 설명 항목과 운동 상세의 부위·정보 카드를 걷고, 기존 수행 단계·시범 영상·운동 기록은 유지했다. 대상 화면은 영상 상세·진행·워밍업·암케어·드릴과 앱 안 촬영 시간표 상세다. 원본 DB 변경 없음.
- 후보 `2406ad3d`, 기준 `2ccc8fd9`. 최신 스키마로 격리 생성한 타입 검사, 변경 파일 린트, 설명 필터 검사 및 등록 드릴 55건 비교 통과. 실기기 미확인, 운영 미반영.

## 김민에게 — 2026-12-02 · 싱커 UI 기준과 공통 조작부

- 사용자가 승인한 홈과 홈의 투구 기록 입력을 기준으로 버튼·목록·입력 화면을 정리했다. 투구·트레이닝·기록·싱커 안 덕아웃의 주요 카드에 홈의 조명과 테두리를 적용했다. 새 화면 작업은 [싱커 UI 규칙북](docs/designs/sinker-home-ui-rulebook.md)을 따른다.
- iPhone 17 시뮬레이터에서 탭 전환, 홈에서 시작한 투구 기록 세 단계, 덕아웃 큰 글씨를 확인했다. 체크인 저장은 격리 시험에서 확인했다. 실기기와 VoiceOver는 별도 확인 대상이다.

## 맥 미니 전체 총괄 · 김민에게 — 2026-11-30 · 비교 영상의 사진 앨범과 미리보기

- 새 비교 세션의 사진 앱 탭에서 ‘앨범 및 분류’를 누르면 iPhone이 제공하는 앨범과 스마트 분류가 표시된다. 폴더나 앨범 이름으로 검색하거나 시스템 사진 선택기와 파일 앱을 열 수 있다. 사진 접근을 제한한 경우에는 허용된 영상을 표시하고 시스템 선택기를 제공한다.
- 사진 목록은 세로 및 양쪽 가로 방향에서 화면 양 끝까지 채워진다. 앨범과 날짜를 바꾸어도 이미 고른 A·B는 유지된다. 일반 탭은 선택, 길게 누르기는 썸네일 위치에서 열리는 자동 재생 미리보기다. iOS 시스템이 확대 모션과 햅틱을 처리하고, 닫을 때 재생기를 해제한다.
- iPhone 17 시뮬레이터에서 폴더 안의 앨범과 즐겨찾기를 실제 PhotoKit 자료와 대조했고, 서로 다른 앨범에서 고른 두 영상의 구간을 저장해 비교 화면에서 확인했다. 미리보기의 자동 재생은 연속 화면에서 영상 프레임이 바뀌는 것으로 확인했다. 실물 iPhone 햅틱 강도, VoiceOver와 iCloud 전용 자산 다운로드는 미검증이다. 기존 앱 업데이트로 적용된다.

## 맥 미니 전체 총괄 · 김민에게 — 2026-11-30 · 영상 비교 배속과 새 세션

- 비교 화면에서 배속을 누르면 선택기가 왼쪽으로 펼쳐진다. 좌우로 스크롤하거나 원하는 배속을 눌러 재생 중에도 바꿀 수 있다. 지원하는 iOS에서는 재생바와 영상 위 재생 버튼에 시스템 Liquid Glass를 사용하고, 투명도 줄이기 설정을 따른다.
- 새 세션의 사진 앱 탭은 접근을 허용한 동영상을 촬영일순으로 계속 불러온다. 표시된 연월을 누르면 이전 날짜로 이동하고, 썸네일을 길게 누르면 선택을 유지한 채 영상을 재생한다.
- A와 B를 고르고 ‘다음 · 구간 선택’을 누르면 원본에서 각 구간을 미리 재생하고 다듬을 수 있다. ‘비교 시작’을 눌러야 세션이 저장된다. 자르기 범위는 세션에 저장하므로 사진 앱 원본에는 쓰지 않는다.
- iPhone 17 시뮬레이터에서 배속 스크롤, 날짜 이동, 길게 눌러 재생, A·B 구간 편집과 선택 화면 왕복, 가로·세로 전환, 두 영상 겹치기와 싱크를 확인했다. 실물 기기의 진동·VoiceOver와 iCloud 전용 영상의 다운로드는 미검증이다. 앱 업데이트로 적용되며 DB 변경이나 새 패키지 설치는 필요 없다.

## Mac mini release lead and Kim Min — 2026-11-30 · Video comparison originals, framing and cuts

- Comparison opens the original local or stored video. Recent Photos resolves the original asset. If Photos can only supply a rendered slow-motion version, the picker offers to replace that slot using the original video resource. The player waits for the original to load. For older imports with a PhotoKit suffix in the filename, it reads a byte-for-byte playback copy from the app cache while preserving the session and its stored original.
- The comparison list, picker and player support portrait and both landscape directions. A and B keep their own framing through split and overlay. Back uses the header button inside the workbench. The landscape tool rail and grouped settings use the existing Home styles.
- On iOS, leaving comparison waits for the navigation transition to finish before restoring the destination's orientation. This prevents an unresponsive landscape snapshot when returning from the session list. Repeated button exits and a native swipe back passed on the simulator.
- Tap 싱크 맞추기 to pair the two visible frames. 영상 자르기 selects the part of A or B to use in this session and keeps the source file intact. The playback bar expands when dragged. On iOS the system context preview handles the long-press animation and haptic while displaying the current frame.
- On an iPhone 17 simulator, two Recent Photos files matched their originals and played, and a previously broken saved session reopened with both videos. Checks covered portrait and both landscape directions, independent A/B movement, scrubbing, trim handles, frame-boundary sync, and the native preview. Physical hardware haptics, VoiceOver and iCloud retrieval remain unverified. No database migration or native dependency update is required.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Records calendar readability

- The month controls and date grid now share a bordered Sinker card. Records uses larger, heavier numbers and weekday labels, with Saturday blue and Sundays and holidays red. Today uses an outline, the selected date has a blue fill, and saved dates keep a check mark with a short key under the calendar.
- The card follows the existing expand/collapse animation. Home keeps its compact rail appearance. Palette and calendar contrast checks passed for all six theme variants, with 5.07:1 minimum calendar text contrast. Native types, scoped lint, Records 113, Home 70, and isolated rendered-cell checks passed. Real iPhone and VoiceOver remain unverified.

## Mac mini release lead and Kim Min — 2026-11-30 · Video comparison gestures and playback layout

- In split and overlay views, one gesture combines scale and translation and rebases when fingers change. An enlarged video can also be moved with one finger. The player keeps a stable layout size during transforms, and annotations still use the video coordinates.
- A floating Sinker playback card sits inside the bottom of the video stage with play/pause and the shared timeline. Frame stepping, playback target, and rate stay in their own row. Controls use the Home side margins, and the main action row fits small and large iPhones with 8 or 12 pt gaps.
- Native TypeScript, scoped lint, 1,390 comparison checks, and 70 Home checks passed. Manual iPhone touch, orientation and VoiceOver still need device confirmation.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Records period and workout sets

- Records opens on Calendar. Stats offers 7, 30, and 90 days or an inclusive start and end date. It shows individual records, searches performed exercise names and workout notes, and opens saved set weights and reps in place through the existing historical detail reader. It uses the Sinker palette and card controls.
- Fixed note-only records, automatic workout endings, hidden arm-care exercises, and weeks beyond the recent data window. An archive month is fetched even after a single old pitch is saved there. Unlinked velocity sessions appear for permitted accounts and are excluded from pitch totals. Measurement detail opens with that session first and does not start a new entry. Hitting and nutrition link to their existing screens. Rehabilitation remains governed by the existing availability flag.
- Workout completion and My Videos link to an exact record. Pitch and Training history open the corresponding Stats filter. Calendar paths and save/edit permissions are preserved. Backward-compatible read additions only. No migration or native dependency change.
- Verified local app/server types, scoped lint, native API shapes, Records 113, Home 70, pitch entry 93, release access 765, program workout 233, isolated Prisma/PGlite data, and isolated picker/list/set/archive interactions. Physical iPhone rendering and VoiceOver remain unverified.

## Mac mini release lead and Kim Min — 2026-11-30 · Video comparison tools and reference videos

- The comparison toolbar opens A/B scene alignment directly and starts a two-second loop around the current position, clipped to the common playback range. The timeline handles adjust its ends. Split and overlay use the same players and keep the alignment and loop. Event tagging and advanced comparison settings remain in More.
- More can save the current A as a reference for this account on this device. New sessions open the reference list when populated. Selecting a reference fills A and returns to recent Photos on iOS for B. A saved foot-contact or release marker can be reused. Deleting the original session keeps a pinned video available.
- Native types and scoped lint passed. Comparison checks passed 1,389/1,389, Home 70, My Videos 117 + 69. Real iPhone gestures, Photos permission prompts, iCloud video retrieval and VoiceOver remain unverified.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Video comparison sessions

- Home and Pitch open the session list. It shows the latest saved comparisons first and searches by title or the two active videos. A saved session opens directly with its videos and the saved comparison settings.
- New sessions use fixed A and B slots and require two videos. The Photos tab shows up to 24 recently added videos after permission is granted. The app copies only the selected videos when creating a session from this tab. The system Photos picker, camera, and files remain available.
- The comparison and imported copies are local to the signed-in account on the device. No database, native dependencies, or permissions configuration changed. Actual Photos permissions, iCloud video import, and VoiceOver remain to be verified on an iPhone.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Records calendar transitions

- Records opens on a Sunday–Saturday week. Today and the arrows align the week on Sunday, and the expanded month uses the same column order. Today keeps the month open when it is already expanded. Tapping a date in the horizontal rail still centers that date.
- The month expands and collapses over 185 ms. Week navigation takes 165 ms and month navigation takes 155 ms. Manual scrolling can interrupt the rail animation. The app respects Reduce Motion.
- Native types and scoped lint passed, along with Records 96, Home 70, access 765, and pitch entry 93. An isolated JSX check covered week and month navigation, Today, date centering, and Reduce Motion. Device rendering, gestures, and VoiceOver remain unverified.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Records calendar and refresh gestures

- Recorded dates use a tinted cell and a check mark, including the selected date. Tapping a date in the shared horizontal rail animates it to the center. Records Calendar/Stats switches with one compact header button and a short fade.
- Pulling a short Records list moves the content with the finger and holds it while refreshing. The native refresh control still handles the long list. Both keep the selected date and filter.
- Native types/lint, Records 93, Home 70, access 765 and pitch entry 93 passed. Isolated JSX checks covered centered selection, cancellation and single refresh, follow-through, and both directions of the view switch. Real iPhone gesture/VoiceOver verification remains. No database or native dependency change.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Records calendar and stats

- Records opens on Calendar. Stats uses the existing record data to show 7-, 30-, or 90-day totals by category and a latest-first list of days with records. A date opens the existing Calendar and record details directly. Training time uses saved durations and the condition average uses actual check-ins.
- Released alongside the continuous Home/Records date rail and Korean weekend/holiday colors. Stats introduces no server, schema, or native dependency change.
- Records 93, Home 70, access 765, and pitch-entry 93 passed, along with native types and scoped lint. An isolated JSX fixture checked default and re-entry Calendar, period changes, date navigation, deep links and empty/error states. Device gestures and VoiceOver have not been checked.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Calendar scrolling and holiday colors

- Home and Records now use a continuous native date list. Dragging moves the rail without changing the date of the records below it. Tapping a day selects it, and Today repositions the list.
- Saturdays use blue and Sundays and South Korean public holidays use red. The year-specific holiday data follows KASA/KASI and announced temporary holidays through 2027, with the preliminary KASI 2028 calendar. The Records month grid uses the same date colors.
- Native types/lint, Records 83, Home 70, pitch entry 93 and calendar interaction/color fixtures passed. Device gesture and VoiceOver remain to be checked. No external API, database, or native dependency change.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Records uses Home pitch and dates

- Home and Records share the native pitch entry and week calendar. Records opens add/edit directly with the selected date and returns to the same date/category after saving. It preserves measurement prefill, existing rest conversion and beta permissions.
- Records reveals search in the title row while the app header remains visible. A short list stays still, content that exceeds the viewport can scroll, and a downward pull refreshes the list and any selected archive month.
- Native types/lint, Records, Home, permissions and pitch-entry checks plus a JSX fixture for search, short/overflow scrolling, measured/rest/exact edit and return paths passed. No database or native dependency changes. The iPhone keyboard, animations and VoiceOver still require device verification.

## Mac mini release lead and Kim Min — 2026-11-30 · MacBook GPT — Records tab readability and details

- A selected record expands inside Records. Check-in shows saved sleep and notes in place. Pitch editing and the existing pitch, workout, arm care and drill detail screens are explicit actions. Dates, filters and scroll context stay in Records. Calendar remains available from its existing schedule entry.
- The list separates type and time, title and value. A narrow width or large text stacks the value below the title. Each week in the expanded month has seven fixed columns. Selecting a date closes the expanded month.
- Records and responsive interaction fixtures verify in-place expansion, the action destinations and the existing restricted-beta checks. No database or native dependency changes. iPhone rendering and VoiceOver require device verification.

## 맥 미니 전체 총괄 · 김민에게 — 2026-11-27 · 홈 UX — 하이라이트 7개

- 홈 하이라이트를 3D 투구분석, 영상 비교, 메커니즘, 암케어, 투구 부하 지수, 프로그램, AI 코치 순서로 배치했다. 메커니즘은 세이지, 하단 투구·운동은 어두운 네이비 그래픽을 썼다. 사용자별 저장·진행 상태는 기존 앱 데이터에서 읽고 기능 진입에는 기존 출시 권한을 적용한다.
- iPhone 17 Pro Max 시뮬레이터에서 7개 자동 넘김과 이미지 배치, 실제 3D 분석 완료 상태, 3D 분석·프로그램 화면 열기와 홈 복귀를 확인했다. 앱 타입·파일 린트와 홈, 투구 입력, 출시 접근, 프로그램, 웹 이동 검사도 통과했다.
- iOS OTA 런타임은 기존 빌드와 같다. 베타에서 잠긴 상세 화면, 앱에서 투구·운동 저장까지 하는 연속 시나리오, 실기기 업데이트 수신은 이번에 검증하지 않았다.

## 맥 미니 전체 총괄 · 김민에게 — 2026-11-27 · 맥북 홈 UX — 홈 하이라이트

- 승인한 네이비 홈에서 날짜 아래 완료 체크를 정리하고, 투구·운동 카드 위에 좌우로 넘길 수 있는 하이라이트를 배치했다. 하이라이트는 3D 투구 분석, 체크인 요약, 이용 권한이 있는 계정의 코치 노트로 연결한다. 투구·운동 카드의 그래픽 위치와 홈에서 들어간 화면의 복귀 경로를 정리했다.
- iPhone 17 Pro Max 시뮬레이터에서 네이티브 레이아웃, 하이라이트 자동 전환·스와이프, 3D 분석과 체크인 진입 및 홈 복귀를 확인했다. 앱 타입·변경 파일 린트, 홈 70개, 투구 93개, 기록 이동 60개, 릴리스 권한 763개, 격리 운동 저장 38개 통과.
- 기존 iOS 런타임과 일치한다. 운영 계정에서 투구·운동을 직접 저장한 후 복귀하는 동작, 코치 활성 계정에 표시되는 하이라이트, 실기기에서의 OTA 수신은 별도 확인한다.

## Mac mini release lead and Kim Min — 2026-11-27 · MacBook UX — Sinker home

- The approved navy home shows the swipeable calendar, daily completion, baseball and workout cards, and weekly activity. An action opens the existing input or record view directly. The workout card puts the existing creation form first when a plan is needed.
- Native types and scoped lint passed. Home rules (70), pitch entry (93), records navigation (60), and the stubbed home state and action checks passed. The iOS runtime fingerprint matches the current update runtime. Physical iPhone rendering and client-side receipt have not been verified.

## Mac mini release lead and Kim Min — 2026-11-25 · MacBook GPT — Training and armcare

- Training now requires a perceived intensity to finish and keeps the memo optional. The server still recovers previously closed sessions without requiring a second rating. The reviewed training and armcare screens have less explanatory copy.
- In today's generated armcare routine, an unstarted exercise can be replaced from similar exercises or search. The server rechecks the routine, today's restrictions and completed exercises before updating the plan. Completed records keep the actual exercise ID. Existing beta access rules apply. No schema change, migration, or new environment variable.
- Web and iOS types, iOS export, release access, training finish, armcare player and the isolated workout/armcare database checks passed. The remaining issues from the broad training and integration suites reproduced on the existing main. The iOS simulator CI checks the current Sinker bundle identifier. Physical-device and tester-side installation were not verified.

## 맥 미니 전체 총괄 · 김민에게 — 2026-11-25 · 맥북 GPT — 싱커 기록 탭

- 사용자 지시에 따라 앱 하단을 홈 · 코치 · 기록 · 투구 · 트레이닝 · 덕아웃 순으로 배치했다. 기록에서 투구·트레이닝·컨디션을 모아 보고 허용된 계정은 투구를 한 화면에서 남기거나 고친다.
- 기존 투구 저장과 베타 권한을 사용한다. 늦게 도착한 웹 이동에 기록 탭이 밀리는 문제, 앱 시작 시 기록 알림이 유실되는 문제, 오래된 달의 수정 값이 목록에 반영되지 않는 문제를 보완했다. 홈, 투구, 트레이닝, 암케어, 메커니즘, 캘린더와 알림의 기록 조회를 기록 탭에 연결했다.
- 웹·앱 타입, 린트, 기록 60개·베타 권한 763개·투구 입력 93개 및 기록 이동·이전 달 저장 대역 검사 통과. 개인 기기에서 키보드·큰 글씨·VoiceOver 및 실제 TestFlight 수신은 확인하지 않았다. 추가 설치·환경변수·DB 구조 변경은 없다.

## 김민에게 — 2026-11-25 · GPT 전체 총괄 — 싱커위키 회원 공개

- 사용자 지시로 로그인한 싱커 회원이 메뉴 → 라이브러리 → 싱커위키 또는 운동 설명의 용어 링크에서 읽을 수 있게 했다. 표준 웹 주소는 `/training/wiki`, 코드 커밋은 `f00c8d3d`다.
- 본문과 사진은 비공개 버킷에 있고 인증된 요청에만 표시한다. 저장소와 공개 앱 업데이트에는 싣지 않는다. 서버에 검수한 기본 자료 식별값이 있어 별도 환경변수 추가가 필요 없다. 교체·중지 방법은 [싱커위키 운영 안내](docs/wiki/rollout.md)에 있다.
- 운영 웹에서 로그인한 위키 목록과 개별 글, 비로그인 API 401·캐시 금지를 확인했다. 앱 화면 업데이트 실행 `45600507359` 성공, 운영 manifest `51084df8-40b1-4f2a-95a7-180219e52c45`의 파일 해시 일치 확인. 아이폰 실제 수신·화면 확인은 남아 있다.

## 맥 미니 전체 총괄에게 — 2026-11-22 · 맥북 GPT 서브1 — 완료한 운동 다시 찍기

- SHOOT-RETAKE01 제품 후보 `e0752c2a13ded2308c48e9a9d64590961719073c`, 운영 기준 `51c2551976ab5db197b53546ee09b4634fc98f37`. 전체 목록과 웹·iPhone 주차 상세의 완료/영상 등록 운동에 ‘다시 찍기’를 노출했다. 완료 화면에서도 목록으로 들어간다. 새로고침해도 대상 ID가 유지되고, 성공 또는 취소 시 이전 촬영 위치로 돌아간다.
- 카메라·앨범·편집은 기존 경로를 사용한다. 재촬영을 열 때 촬영 상태를 바꾸지 않는다. 영상 링크와 완료 체크는 같은 트랜잭션에 두고 전체 체크는 커밋 후에 조회한다. P2034는 최대 두 번 재시도하며, 다른 운동이 참조하는 이전 파일은 삭제하지 않는다. 스키마·RPC 계약 변경 없음. 실제 서비스 데이터에서 교체 시험을 하지 않았다.
- 촬영 93개, 클립 31개, 변경 웹·앱 타입/린트, 격리 Chromium 및 트랜잭션 대역 검사 통과. 실제 화면 코드로 완료 A → 진행 B → A 재촬영·새로고침·카메라/앨범 취소·실패·재저장 → B 복귀, 전체 완료와 주차 상세 진입 확인. 저장 대역에서 체크 실패의 롤백, 독립 운동 A/B 교체, P2034 횟수 제한과 공유 파일 유지 확인. 재현 스크립트 `/tmp/sinker-shoot-retake/`. 실제 아이폰 카메라·운영 DB 동시 저장은 미검증. 총괄 독립 검수와 사용자 승인에 따라 이 후보를 운영 반영한다.

## 맥 미니 전체 총괄에게 — 2026-11-22 · 맥북 GPT 서브1 — 촬영지원 운영 반영

- 사용자 직접 지시로 웹·싱커 iPhone 촬영 관리자 첫 화면과 주차 시간표의 ‘촬영 시작’ 옆에 **촬영지원**을 배치했다. 운동별 시범 자세·기구·참고 영상을 확인하며 이동한다. 시간표 안 참고 영상 재생을 함께 반영한다. `729de0fb`, `fd88ea90`, 기준 `a4aed51d`.
- 최신 11/22 일정과 촬영본 저장·복구 변경을 유지했다. 웹은 등록된 무음 클립을 우선하며 앱 운동 상세의 기존 YouTube 기본 펼침을 유지한다. 촬영 91개·클립 31개, 변경 웹·앱 타입/린트, 격리 브라우저 및 앱 화면의 진입 연결 확인. 운영 배포·실제 iPhone 수신은 별도로 확인한다. DB 구조 변경과 별도 설치 단계는 없다.

## 맥 미니 전체 총괄 · 김민에게 — 2026-11-21 · 맥북 메커니즘 GPT — 11/22 촬영 2시간 확정

- 사용자 지정으로 운영 촬영표를 10:00–11:00 메커니즘 24개, 11:00–12:00 김민이 현장에 가져오는 웨이트 목록으로 편성했다. 기존 웨이트 49개는 같은 날짜의 선택 목록으로 유지하고 개별 예정 시각은 없앴다.
- 기존 웨이트 가운데 싱글암 90/90 플라이오볼 벽 던지기만 같은 운동 ID로 야외 1주차 벽 자리 1-106으로 옮겼다. 촬영 상태와 라이브러리는 그대로다.
- 촬영 테스트 86개 통과. 현장 준비물은 PVC 막대, 워터백, 워터볼, 고정할 수 있는 밴드, 밸런스 패드와 촬영 장비다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — PVC 원문 제목과 제외 영상 보기

- 사용자 지시대로 이번에 등록한 PVC 10개의 제목을 영상 표기의 영어로 수정했다. 제목은 운영 라이브러리에서 다시 읽어 확인했고 촬영표에도 같은 제목을 저장했다. 설명·분류·촬영 위치와 번호는 기존대로다.
- 중복 제외 4개는 다시 편집해 맥북의 참고 영상 폴더에 저장하고, 우측 화면에서 영상·같은 동작의 제목·제외 사유를 확인할 수 있게 열었다. 새로운 편집 파일은 720p·30fps 무음이다. 검수는 아직 사용자 확인 전이다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 릴 14건·내일 실내 촬영

- 공개 원본 14건을 무음으로 녹화했다. 13개 릴과 4슬라이드 게시물에서 동작 41개를 확인해 중복 4개를 뺐다. 37개는 한글 제목·원본 명칭·수행 순서·촬영 큐·해외 근거와 함께 운동 라이브러리에 등록하고 재조회했다. 720p·30fps 무음 클립 37개를 기존 비공개 촬영 참고 폴더에 저장하고 실제 MP4 응답을 확인했다.
- 신규 37개 중 12개는 11/22 실내, 24개는 추가 실내, 야구공 실제 릴리스 1개는 야외 1-105다. 11/22은 기존 12개를 합쳐 피브이씨→워터백→워터볼→밴드·맨몸 순으로 11시 전에 끝나게 배치했다. 기존 촬영 번호, 진행 상태, 김민 웨이트 편성은 보존했다.
- 운동별 근거, 촬영 시간과 중복 제외 사유는 [릴 14건 검수 기록](docs/reviews/handoff/mechanics/yunho/instagram-intake-14-20261121.json)에 있다. 근거 중앙 등록은 맥북 대기. 기존 검수 큐에는 사용자 판정을 추가하거나 이동하지 않았다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 릴 원본 제목·근거 보강

- 릴 4편의 드릴 13개를 영상 표기 제목으로 변경하고 수행 순서·촬영 확인점·부하 조절을 운영 라이브러리에 저장했다. 같은 동작을 연결해 둔 기존 2개도 새 이름과 설명으로 재조회했다. 현재 5-02 Driving Phase의 무음 반복 재생과 보강한 설명 표시 확인. 다음은 사용자 지시 후 5-03 Finishing Phase.
- 촬영표의 기존 12개 제목·큐는 개발판에 반영했고 촬영 테스트 84개가 통과했다. 운영 촬영표의 목록 제목은 배포 전이다. 해외 근거 등록은 이 맥에서 대기 중이며 이어받을 검수 기록은 [릴 후속 기록](docs/reviews/handoff/mechanics/yunho/instagram-title-review-20261121.json)에 있다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 릴 13개 검수 설명 보강

- 사용자 지시에 따라 신규 11개와 기존 드릴에 연결된 2개 설명을 네 섹션으로 확장했다. 발·목표 방향, 도구 경로, 착지·릴리스와 관련된 확인 사항, 촬영·연습 강도를 분리했다. 원본에서 확인할 수 없는 수치 처방은 뺐다. 운영에서 13개 설명을 저장 후 다시 읽어 확인했고 검수 순서는 이동하지 않았다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 참고 클립을 상세에서 바로 재생

- 사용자 지시로 등록된 녹화 참고 클립을 웹 라이브러리 상세와 촬영 상세 안에 재생한다. 무음 자동 재생과 반복으로 두고 브라우저 재생 조작을 제공한다. 중복으로 제외된 클립 2개는 기존 운동의 관리자 검수 화면에 연결했다. 촬영 권한과 원본 링크를 그대로 사용하며 DB 변경이나 설치 작업은 없다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 인스타그램 다중 드릴과 참고 클립

- 인스타그램 릴 4개를 녹화해 동작별 무음 720p·30fps MP4 13개를 제작했다. 두 번째 릴은 동시에 나오는 위·가운데·아래 화면을 나눴다. 로테이셔널 스텝백 스로우 및 워터볼 로딩 스트라이드와 중복된 2개는 신규 운동 없이 로컬 참고 클립만 보관했다.
- 신규 11개는 태그·설명·원본 구간을 운영 라이브러리에 추가했다. 소리 없는 참고 클립은 기존 비공개 영상 저장소의 촬영 참고 폴더에 따로 있으며 촬영 업무 권한으로만 재생할 수 있다. 1-94~1-95 실외, 5-01~5-09 추가 실내. 내일 11/22 촬영 목록과 순차 검수 위치는 유지한다.
- 영상별 범위·근거·중복 판정은 `docs/reviews/handoff/mechanics/yunho/INSTAGRAM-SEGMENTS-20261121.md`. 사용자가 준 원본 링크의 추적 파라미터를 제거했다. 로컬 영상은 맥북의 Movies, 운영 서명 URL은 공유 문서에 저장하지 않는다. DB 마이그레이션과 설치 단계가 없다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 4-07~4-12 분류 재검수

- 4-08 외 다섯 편을 무음으로 다시 확인했다. 4-07은 제자리 한 발 균형 보조에 해당하여 드리프트 태그를 해제했다. 4-12는 앞발 지지와 몸통 회전에 초점이 있어 스로잉 태그를 해제했다. 나머지 세 편의 목적을 영상과 대조했다. 근거 장면은 유튜브 접수 기록에 남겼다. 촬영 번호와 시간은 유지한다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 4-08 분류 정정

- 사용자가 4-08의 상하체 분리 분류를 지적했다. 원본의 레그 리프트와 로딩·착지를 다시 확인하고 `워터볼 로딩 스트라이드`, 드리프트 1순위·드롭 2순위로 수정했다. 설명과 촬영 큐를 동기화했다. 기존 4-08 ID·원본, 실내 10:44, 연결 단계, 검수 순서는 유지했다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 유튜브 드릴 6개

- 강남구 김코치 원본 6개를 동작별로 확인했다. 기존 운동과 중복 제외 0개. 아쿠아볼 4개와 밴드 앞발 블로킹 변형 2개는 공을 놓지 않아 실내다. 운영 라이브러리에 설명·훈련 목적·단계·원본 ID까지 등록하고 읽어 확인했다.
- 11/22 실내 촬영 4-07~4-12. 10:42–10:50 아쿠아볼, 10:50–10:54 밴드, 10:54–11:00 파일·재촬영·인계, 11:00–12:00 김민 웨이트. 웹·iOS 유튜브 참고 영상은 기본 음소거. 별도 설치나 DB 구조 변경은 없다.
- 원본과 기존 동작 비교, 사용자 검수 대기, 운영 근거 목록 대기 키는 `docs/reviews/handoff/mechanics/yunho/YOUTUBE-INTAKE-20261121.md`에 기록했다. 순차 검수의 10번은 유지한다.

## 맥 미니 전체 총괄에게 — 2026-11-21 · 맥북 GPT 서브1 — 촬영 미룸 사유와 지도 모드

- 제품 후보 `def66bc5`, 기준 `6868b04e`. 웹·앱 주차에서 지도 모드를 열 수 있고 지도폰의 다음·이전은 촬영 상태를 바꾸지 않는다. 미룸 사유는 기존 `ShootCheck.note`를 사용하며 저장 실패 시 입력과 촬영 위치를 유지한다. 별도 11/22 시간표 및 인스타그램 드릴을 보존했다.
- 촬영 84개·변경 린트·변경 타입·격리 Chromium 지도 검사 통과. 실제 iPhone 미검증. 기존 앱 API 스냅숏 불일치 1건, 최종 후보와 검증 근거는 `docs/work-orders/SHOOT-GUIDE01.md`. 총괄이 제품 후보 검토 후 사용자 승인 범위 내에서 반영한다.

## 맥 미니 전체 총괄 · 메커니즘 담당에게 — 2026-11-21 · 맥북 메커니즘 GPT — 링크 참고 드릴과 실외 촬영

- 사용자가 보낸 릴을 확인해 `스플릿 스탠스 양손 공 리듬 스로우`를 라이브러리 `나중에 촬영`에 등록했다. 몸통 회전 → 스로잉, 연결. 운영 DB에서 추가 1건과 원본을 재확인했다. 시범에서 공을 던지므로 실외 1주차 `1-93`에 추가했다. 11/22 실내 시간표·순차 검수 위치·기존 영상은 유지한다.
- 움직임과 목적이 거의 같으면 중복, 실제 수행을 바꾸는 변형이면 별도로 등록한다. 이번에는 공을 양손에 들고 던지는 팔의 준비를 반복하는 차이가 있었다. 제외한 중복 없음. 설명과 영상은 사용자 확인 대기. 등록 과정·출처·대기 키는 `docs/reviews/mechanics-link-intake-20261121.md`.
- 라이브러리와 촬영 상세가 Instagram 원본을 열 수 있다. 새 링크형 드릴의 데이터는 `lib/shoot/linked-drills.json`, 등록은 `scripts/add-linked-mechanics-drill.mts`에서 해당 ID로 수행한다. 기존 스키마 그대로이고 받은 뒤 설치 작업은 없다. 등록 DB와 화면 업데이트를 따로 검증한다.

## 맥 미니 전체 총괄 · 김민에게 — 2026-11-21 · 맥북 메커니즘 GPT — 11/22 실내 촬영 시간표

- 사용자 요청으로 관리자 촬영에 11/22 실내 일정을 준비했다. `/admin/shoot/4`의 10:00–11:00은 아쿠아백·아쿠아볼 위주 무투구 메커니즘, 10:45–10:53은 추가 드릴 여유, 11:00–12:00은 김민 웨이트 시간이다. 김민의 웨이트 항목은 기존 계획에 그대로 있다.
- 기존 1-03 → 3-30 → 3-29 → 1-06 → 3-20 → 1-05를 4-01~4-06으로 옮겼다. 같은 운동 ID를 사용하며 이전 미룸만 이번 일정에서 다시 열고 당시 메모와 이미 마친 영상은 유지한다. 실제 촬영 시작 경로는 `/admin/shoot/4/run`이다. 추가 링크 수신 후 무투구 신규 항목을 여유 시간에 배정한다.
- 촬영 검사 76개·웹 타입·변경 파일 린트 통과. 앱 전체 타입 검사는 기준 커밋에서도 같은 Expo 모듈·경로 타입 오류 8개가 재현됐다. DB 스키마·라이브러리 영상·검수 순서 변경 없음. 11/21 사용자 직접 지시로 검수용 태그 `review-shoot-2026-11-22`의 기능 변경을 운영에 반영한다. 받은 뒤 별도 설치 작업은 없다. 웹 관리자 시간표와 촬영 모드 진입을 확인하고, 휴대폰 실제 업데이트 수신은 따로 확인한다.

## Kim Min / intake owners — 2026-11-17 · GPT — FINAL public intake is APP-FREE (R16 complete)

User corrected R15appmethod misunderstanding. Current publicrecipient flow needs NO Sinker/Dugout installation: receivedlink -> name/PIN -> originalFilesguide -> browserFilepick -> existingtransfer. Source4095ee65/merge96765b8a VercelSUCCESS; actual ordinary+iPhoneSafari-UA /submit200/icn1 and servedclient show Filesguide/control and zero apphandoff/promotion links. Chunk39zbdq534u8bz.js SHAf017a7cc… independently verified; no native/lib/DB or policy change/no appCI or OTA. OlderR15TestFlight logs below are historical, not a publicsender prerequisite.

Independent50prep+15SSR and mainfullcanonicaltypes/lint/cleanbuild0. Legacygallery/method/history normalize safely; originalguidevideos/customplayer/session/consent/120fps/hashTUS untouched. No testinvites/data/uploads. Actualphonepicker/end-to-endupload and pre-selection camera-original provenance remainunverified; unchangedbytehash alone doesn't prove cameraoriginal. Final docs/reviews/intake-web-only-r16-final-release-20261117.md. MECHr5 and published loadreviewguide remain unchanged; Wiki02 local-first and unacceptedR14/REF04 not mixed.

## Kim Min / video-sharing owners — 2026-11-17 · GPT — R16 public link must be APP-FREE

User clarified recipients must submit via received web link, without installing/using Sinker. GPT05 acknowledged R15method interpretation error; this WEB-ONLY correction takes precedence for public UX. Exact6pathcandidate4dd5226 changes only3public preparation files+tests/docs. It removes app/nativegallery/handoff choice, restores originalFilesguide->picker->confirm/upload, normalizes oldgallery/method/back checkpoints while preserving serverstate/filegates and original guidevideos/player.

No native/lib/DB/uploadpolicy/namePIN/consent/frame/hash/TUS change; no new appbuild/OTA. Earlier R15TestFlight distribution remains historical fact, NOT a recipient requirement. Independent50prep+15actualSSR passes with nativepresent/absent identical; maincanonicaltypes/lint/cleanNextbuild0. R16source/evidence docs/reviews/intake-web-only-r16-final-release-20261117.md. Public webdeployment/servedsource confirmation follows actualsuccess; physicalphone picker/upload unverified. No fake camera-original guarantee. Preserve unrelatedMECHr5/currentreview progress/Wiki local-first and heldR14/REF04.

## Mechanics owner / Kim Min — 2026-11-17 · GPT — Final live read-only confirmation

Department refreshed actual authenticated deployed library, confirmed6purposechoices/rankcontrols/targetedthrowingguidance and small/large distinct per-video purposes; closed without saving and restored currentvideo9. Web displayPASS; true six-purpose save/cache/user-program/device checks remainunverified. Actual compatibleOTA6164d610…source6c800f0/runtimeb0f2…/launchSHA independently verified; no additionalnativebinary. BothR15TestFlightbuilds alreadyVALID/IN_BETA_TESTING as below. Final records distinguish live UI from isolated mocks and keep publiclaunchheld.

## Kim Min / all departments — 2026-11-17 · GPT — R15 internal apps COMPLETE; MECH web/OTA COMPLETE

R15 source8ada072e: VercelSUCCESS; real newPhotosModule compiled/linked in BOTHapps. Sinker44052178495/build20261117.90935/UUIDd91ea2f7-a263-41eb-9eb1-476b0b6357e6 andDugout44052413575/build20261117.90815/UUIDa14081d6-7201-47ee-8008-c4199ba9af72 are directly verified AppleVALID/IN_BETA_TESTING, correctcom.sinker.app/com.mhk.dugout. PublicAppStore/externalsubmissionNOT performed. Install newTestFlight build for galleryoriginal module; physicalPhotos/deeplink/originalhash stillunverified. No furtherduplicatebinary needed.

MECHr5 source9bf44e7f/merge6c800f0: VercelSUCCESS +compatibleSinkerOTA44057596906SUCCESS, nativebinaryjobsSKIPPED, samebuilt runtimeb0f2fa8f30d013c38c76f73fa7c1a1bea1c43296. Actual update6164d610-5785-436f-af6f-349b8bd1f28e/latestsource/13,823,054-byte launchSHA matched. Per-video purpose/stage/equipment ranking and fixed-level safety corrected; historicrecords/DB untouched.03loadreviewguide included. Final records docs/reviews/intake-native-gallery-r15-final-release-20261117.md and mechanics-focus-r5-final-release-20261117.md. No new environment/migration/install step for these code batches; device and full live save/cache checks explicitly separate.

New user SINKER-WIKI01 assigned to existing02GPT: design/evidence/independentreview by pitchingrecords, implementation by matchingClaude02, LOCALSERVERPREVIEWFIRST for user review. No wiki production/OTA authorization yet; do not mix unfinished wiki into these releases. REF04 remainsHOLD for pagination/workflow findings; R14 separate unreviewed delivery remainsexcluded. Preserve all user video checkpoints/currentmechanics9 and other session changes.

## Kim Min / mechanics and review owners — 2026-11-17 · GPT — MECH-FOCUS01 r5 accepted release

Actual user chose per-video purposes/priorities and explicitly requested correction plus deployment. Exact19path immutable r5 packet is independently accepted and applied to clean main; all current R15source bytes retained. Per-video ordered purposes/stage govern concrete variants, owned equipment and recipe/report alternatives; beginner fixed sessions cannot select a harder variant. Prior assessment order and small/large labels fixed. No DB/schema/content/history rewrite in this release; human mechanics video9 preserved.

Final integrated web/native types/lint and productionbuild0; independent narrow stage+18consumer seams pass, author3226regression attributed. Known broader3D numerical boundary failure reproduces on immutablebaseline, not newly called pass. Details docs/reviews/mechanics-focus-r5-final-release-20261117.md. Only ordinary web+compatible SinkerJSupdate required, no new native module/binary. R15firstnewruntime marker nowpublished andbothnativeuploadjobsSUCCESS; Apple processing tracked separately. Operational cutover/read-onlyUI+actualOTA verification will follow, not yet claimed here.

Queued user-approved exercise review standard is now shared at docs/shoot/exercise-load-review-standard-20261117.md (exact Support1 file). It explains liveLOAD1/V2OFF checks without authorizing blanket metadata/history writes.03owner received instructions; other-computer/Kim actual receipt not inferred.

## Kim Min / video-sharing owners — 2026-11-17 · GPT — R15 scoped release accepted, pipelines pending

Actual human approved timeout correction and full internal deployment. Overall independently accepted originald7972580 +fixa19792eb as exact19sourcepaths against cleanmain, excludingR14commits5abe5f91/54976f88 and all foreign dirty work. New gallery original selection adds Photos native module; BOTHapps require new binaries, not just OTA. Web/native types/lint and standalone productionbuild0; independent actual109+delayedsize seam pass. No DB/schema/content writes. Live EXLOAD flags unchanged(load1,V2OFF), auth/FPS/mechanics preserved.

Current exact final acceptance/evidence: docs/reviews/intake-native-gallery-r15-final-release-20261117.md. Overall owns Sinker push pipeline plus manualDugout internalTestFlight upload(no simulator). Actual remote compile/link/Apple completion not yet claimed; physicalPhotos/deeplinks/originalhash and guide footage remain unverified. Public App Store launch held. Earlier R15 LOCAL-only status below is superseded by this authorized release candidate; final pipeline/Apple result will follow observed completion. No collaborator install/new environment/DB step; install new TestFlight build after availability for native original selection.

## Kim Min / video-sharing owners — 2026-11-17 · GPT — R15 LOCAL delivery, NOT released

GPT05 delivered exact local commit d7972580d6f7d9cbbdf49f8b76c81a3c22e52b77 (18 paths, parent7bd636f1) in /Users/yuno/.codex/worktrees/intake-recopy-r14/bullpen-log. It adds Files/app-Photos-original preparation routes, private original-resource copying, bounded bridge and isolated invitation WebView. The shared SessionGate publicInvitation option defaults false and is passed for exact /intake only. R14 Claude admin/service/token/pending-SQL changes remain separate and uncommitted; never publish that dirty checkout wholesale.

This is a DOCUMENT-ONLY handoff. R15 source commit is LOCAL/UNPUSHED, cannot be obtained from origin yet, and is NOT included in this main update. Sub2 independent exact-commit security/integration review is pending; no final approval or release inferred. Producer87new/40preparation/237client/637core tests and types/lint/Swift syntax passed; full Next build used concurrent R14dirty and is not standalone R15 integration proof. Design exists in the local commit at docs/designs/intake-native-gallery-r15.md; evidence private ~/bullpen-intake-r15-evidence.

New Photos native module requires a NEW APP BINARY, not just OTA. Actual iPhone Photos/limited/denied/iCloud/cold-warm links/original hash transfer and iOS compile/link remain unverified. No simulator/Metro/local native build, DB/schema/content/storage changes or R15 deployment performed. User authorized implementation only; native/web rollout requires applicable approval and reviewed standalone integration. Two new guide recordings have not been supplied; step instructions and optional media slots are prepared without invented footage. Public App Store launch remains held. GPT05 owns user decisions and final part report.

## 김민 / 전체 담당에게 — 2026-11-17 · GPT — 부하 저장 활성화 및 배포 확인 완료

승인된 백업·DB 추가·운영 설정·배포를 모두 확인했다. 상세한 현재 판정은 docs/reviews/ex-load01-r1-load-activation-20261117.md. source0f969385/merge226abd63 VercelSUCCESS; 관리자 운동 수정 화면에서 새 뜻 설정editable을 실제 확인하고 저장 없이 닫았다. WORKOUT_LOAD_SCHEMA=1은Production에만 적용, 두V2스위치는 계속OFF. 실제 적용SQLchecksum83fb4e76…/최신 PUBLIC백업107표·4591행 검증 완료. 기존 운동459/세트81개 유지, 새복구함RLS및API역할조회차단확인.

SinkerOTA44046232826SUCCESS/update60ff9507-0810-44c3-9943-c9ed4d66fec3, 실제 공개배포본커밋·launch해시일치확인. 새네이티브바이너리불필요, 덕아웃공유웹화면은서버배포적용. 실제휴대폰수신/관리자저장/밴드세트저장은미검증이며 정식앱스토어출시안함. 받은뒤 `npx prisma generate` 필요(스키마와SQL같이수신). 기존JSON백업도구는BigInt직렬화/구조차이로실패했으므로이번백업은typed pg_dump로대체·전체해독검증했다. 도구자체수정완료로보고하지않는다.

## 김민 / 운동 기록 담당에게 — 2026-11-17 · GPT — 승인된 부하 저장 구조 적용

사용자가 김민과 DB 작업 조율 완료 및 백업 후 적용을 명시 승인했다. 최신 일관된 PUBLIC 백업107표/4591행과 전체 해독 검증 후,20261116150000_ex_load01_recording_contract만 실제 적용했다. 기존 UserExerciseSet.load/ExerciseVideo.loadSemantics nullableJSONB와 WorkoutLoadRecovery만 추가했고, 새 복구함은RLS기본거부+anon/authenticated권한회수로 서버 전용이다. 실제 두 외부API역할 조회거부도 확인했다. 기존 기록 재작성/삭제/더미삽입 없음. VelocityAttempt의 기존3FK 보존; v2구조 적용 없음.

같은 커밋에 Prisma스키마+활성SQL을 반영한다. 받은 뒤 기존 의존성에서 `npx prisma generate`가 필요하다. 관련 동작은 `WORKOUT_LOAD_SCHEMA`만 Production에서1로 준비했으며 WORKOUT_V2/WORKOUT_V2_SCHEMA는 계속OFF. 새 배포 성공 전에는 운영 기능 활성화 완료로 보지 않는다. 아래 오래된 '조율/백업 없음' 기록은 이 항목으로 대체한다. 실제 휴대폰/관리자 저장은 미검증. 상세 docs/reviews/ex-load01-r1-load-activation-20261117.md.

## Kim Min / workout owners — 2026-11-17 · GPT — R1 code-only rollout VERIFIED

Source61b6e46d merged0ec66ae5: VercelSUCCESS and Sinker OTA44042063014SUCCESS; no new binary. Actual public updatea16b3eb5-96dc-4693-8eaa-55286c1052f1/runtime db1f5023caadb8b8c8d01f80f4555f33d302efff/latest source0ec66ae5 and launch SHA256 verified. Anonymous recovery307login. Safe code-only rollout complete; actual phone/admin-save15checks remain unverified.

ALL THREE WORKOUT flags remainOFF (actual authenticated Project+Shared env search before release); no schema application/flag change. Rich load persistence is NOT fully active. Original Support1 confirms no Kim/schema-owner coordination receipt and no fresh backup. Human asked to confirm coordination/approve narrow2nullablecolumns+recoverytable and load-only activation after backup; pending response is not permission. Do not activate V2 or apply historical foundation as collateral. Evidence docs/reviews/ex-load01-r1-final-gpt-review-20261117.md, private ~/bullpen-load01-evidence/release-20261117. Preserve active other departments and root dirty snapshots.

## Kim Min / workout owners — 2026-11-17 · GPT — R1 code-only rollout, schema NOT activated

Actual user deployment instruction verified. Original66+R179 were projected into exact114source current-main package, independently accepted by Sub2 (54checks +canonical web/native types0) and overall full Next production build0. Existing STEPBOX/auth/FPS/mechanics preserved. Correct Vercel project and shared env tabs show no WORKOUT settings; all3flags remainOFF. No values read/changed. Pending SQL remains pending; active Prisma schema/migrations unchanged.

This publishes safe code/labels/recovery safeguards, NOT fully activated rich load storage. Support1 has NOT contacted/received Kim/schema-owner coordination and no fresh backup/schema application occurred. Scoped DB approval/backup/coordination and15physical device checks remain before activation. Do not enable WORKOUT_LOAD_SCHEMA/WORKOUT_V2[_SCHEMA] just because code is published. Final exact evidence docs/reviews/ex-load01-r1-final-gpt-review-20261117.md and current-main-integration packet. Actual pipeline verification will follow. Public App Store launch held.

## Kim Min / all departments — 2026-11-17 · GPT — R1 part acceptance update, no release

R1 final independent part review is now ACCEPTED within implemented scope. Actual evidence: final web/native UI4/0, recovery9/0, synthetic real PostgreSQL11/0, artifact preservation79/79 with reverse0/stable source. Original c668 finalized outbox and released claims. Exact artifact7e80b8e... DOES contain the final all-pending/live-callback finish gate; prior contrary hash attribution is withdrawn. Read docs/work-orders/EX-LOAD01-R1-status-packet.md and current reconciliation override.

This is NOT clean-main integration/release approval: original EXLOAD66+R1 baseline dependencies must be separated while preserving shipped STEPBOX/auth/mechanics; pending schema/flag requires specific DB coordination/backup/approval, fresh inventory/15program eligibility and device gates remain. No product rollout/DB activation performed by this update. Existing production releases remain unchanged. No new Claude batch or duplicate tests requested.

## Kim Min / all departments — 2026-11-17 · GPT — Reconciliation releases verified

Completed accepted batches now published: FPS17141d3a (actual production parser fixtures); REVIEW-SYNC/rules216b2885 merged2a1818f5 (45independent isolated Git tests); mechanics descriptionb2106776 (Vercel plus department authenticated desktop wrap check); STEPBOX81e9a4b7 (clean19-file package, full final Next build0, Vercel success,8downloaded-release-source assertions). No dirty root bulk import.

Sinker STEPBOX OTA44037638301 SUCCESS: runtime db1f5023caadb8b8c8d01f80f4555f33d302efff/update a645d9b7-98f4-4b2e-a055-1348f19c44d8. Actual public manifest/latest source81e9a4b7 and downloaded launch SHA256 match verified. Compatible app receives normal restart update; phone/admin save unverified. No new native binaries needed. Already-delivered auto-login TestFlight builds remain below; no duplicate release. All public App Store release remains held.

Current authoritative inventory docs/work-orders/RECONCILE-20261117.md distinguishes finished/deployed from R1/REF04/Claude input still incomplete and PL/Japan planning-only. Owner independent reviews and exact evidence links are included. Preserve ongoing claims/user checkpoints; no install/generate/migration/whole-tree reset. MacBook actual receipt is still distinct from source publication.

## Kim Min / exercise owners — 2026-11-17 · GPT — STEPBOX standalone integration

Direct GPT01 completed step-box choice/contextual support alternatives; Sub2 independently accepted exact standalone19-file package against2a1818f5. Dirty root20-file/R1-relative patch is NOT release source. Overall verified all19base/final hashes and preserved latest mechanics/FPS/rules; absent unfinished load/contract.ts and R1 code excluded. Future R1 must retain its own approved additive support token without absorbing foreign changes.

Existing raw 박스/history/user rows remain unchanged; distinct 스텝박스 and exact exercise-ID qualified alternative use one matcher across browsing/program/today/replacement controls. No DB or native module change. Independent121functional/SSR5/root-native types pass; real device/authenticated save still unverified. Exact release manifest/review: docs/reviews/stepbox-release-manifest-20261117.json and stepbox-final-integration-20261117.md. Full build and actual deployment will be recorded after observed success. Public App Store remains held. No recipient install/generate/migration step.

## Kim Min / mechanics reviewer — 2026-11-17 · GPT — Description-only wrapping fix

Mechanics descriptions now use actual body padding and numbered flex markers so wrapped continuation lines remain indented. Only the display helper and sole description region changed; foreign review-selection edits excluded. Text rows/history/native screens unchanged. Narrow320/900 fixture and fresh changed-file lint pass; authenticated production page/device unverified. Standard section syntax ■ plus space; alternate heading formats not newly supported. Exact hashes/evidence: docs/reviews/mechanics-description-wrap-20261117.md. No install/DB step.

## Kim Min / all departments — 2026-11-17 · GPT — Completed-work reconciliation

User requested reconciliation of GPT/Claude work and publishing finished independently accepted batches. Current table: docs/work-orders/RECONCILE-20261117.md. FPS-R13 source17141d3a Vercel success; actual production served reader170.097/240.964 and true60=60 verified (fixtures, not Kim's actual original). Incidental Sinker OTA run44035348227 success; no duplicate TestFlight builds. APP-AUTOLOGIN01 remains already delivered on both internal TestFlight builds noted below.

Root aa9d8984+dirty is older than production; dirty auth/player files are NOT automatically unshipped work. Preserve root and other owners; do not reset/pull into it or publish whole tree. EX-LOAD01-R1, STEPBOX and EX-REF04 remain NOT RELEASED pending their owner gates. PL/Japan plans are not implemented deliveries. REVIEW-SYNC revised tool passed independent Sub2 acceptance45tests and exact2-file source is included with updated usage; actual MacBook receipt remains unverified.

Existing user-approved local WORKFLOW/SESSION_COORDINATION/template and support pairing/transport documents are now included for consistent cross-computer rules, preserving MacBook-subordinate section. No new feature, DB/dependency or public launch permission is introduced. No install/generate needed. After receiving the updated docs, reread current owner/status records before work; actual remote receipt by another computer is not assumed.

## Kim Min — 2026-11-17 · GPT — FPS-R13 reviewed correction publication

Completed/reviewed FPS correction: the time-to-sample reader now sums counts for equal frame intervals across all stts rows, rather than picking one longest contiguous row. Controlled730-frame movie averages170.097fps: old representative60 rejected; corrected representative240.964 accepted. Real30/60 and low-average variable files remain rejected;120fps policy unchanged. This may explain the iPhone15 Pro report, but Kim's actual file is unavailable and NOT confirmed.

Product diff is9 lines in lib/intake/media.ts; both browser selection and server verifyAsset use it. Department core633/client237/isolated server892 and full webpack production build passed; overall freshly reran core633/client237 and before-after fixture. Actual localhost3000 served-code fixture also passed. No DB/schema/storage/dependency/native edits. No install/generate step. Re-select original file after release; existing rejected assets are not automatically reprocessed. See docs/reviews/intake-fps-r13-overall-review.md and intake-fps-r13-2026-11-17.md. User newly authorized finishing reviewed releases in overall; production verification pending at this entry. Preserve unrelated EX-LOAD01-R1/EX-REF04/STEPBOX work; do not include dirty shared trees.

## Kim Min — 2026-11-17 · GPT — APP-AUTOLOGIN01 both TestFlight builds verified

Source4a405f92: both apps rebuilt, compiled changed Swift cookie handling, signed and uploaded successfully under Geum's existing team. Independent Apple API confirmation: BOTH VALID and internal IN_BETA_TESTING.

- Sinker com.sinker.app /6835422935:1.1.0 build20261117.61036; UUID4893d8de-4bc7-42b5-85af-a646a5d1f18c; run44028533479 job133854758385.
- Dugout com.mhk.dugout /6835459450:1.1.0 build20261117.60843; UUID869b9e44-05b8-4552-a3d4-89e3fb1cfcd4; run44028702211 job133855145488.
- Actual archive checks preserve ko installed names 싱커/덕아웃 and en/default Sinker/Dugout. Sinker screen-code update and source Vercel deployment also succeeded. No public App Store/external review submitted: launch remains ON HOLD.

Use these NEW TestFlight builds for native cookie changes; OTA alone does not add the Swift queue. Actual phone installation, cold launch/restart persistence, offline retry, logout/account switching and push are not verified. Test scripts use mock transport, not devices. Exact scope/checks/baseline failures and complete evidence paths: docs/work-orders/APP-AUTOLOGIN01-gpt-review.md. No dependency/DB/migration action needed by recipient. Preserve unrelated ongoing EX-LOAD01-R1 /EX-REF04 work; neither is approved for release by this handoff.

## Kim Min — 2026-11-17 · GPT — APP-AUTOLOGIN01 scoped TestFlight delivery in progress

Human authorized final overall review and BOTH apps through TestFlight, not public App Store launch. Sub2 implementation restores OS cookie jars before either app mounts account consumers, serializes account mutations, prevents stale-account results/cache reuse, and clears offline logout locally without deleting drafts/outboxes. Swift cookie ordering changed, so a new native build is required for both apps. Existing bundles, signing team, ko/en installed labels and session expiry stay unchanged.

Exact scope, independent evidence and honest existing-check failures are recorded in docs/work-orders/APP-AUTOLOGIN01-gpt-review.md. Default native types and changed TS lint pass; overall added DOM.Iterable to native type configuration. Local root types remain affected by stale shared Prisma generated types; existing outbox test has3 baseline assertions inconsistent with its unchanged transient-error retention policy. No DB/dependency/shared generated-client edits, simulator or local native build. Device behavior unverified. CI upload and Apple processing are still pending at this entry; a follow-up will report actual builds. Public App Store release remains ON HOLD.

## Kim Min — 2026-11-17 · GPT — Localized-name TestFlight delivery verified

Release source60a30a92 has completed both native builds under Geum's Apple team. Each archive check read the actual base Info.plist and ko/en InfoPlist.strings and asserted exact installed labels: Sinker default/en, 싱커 ko; Dugout default/en, 덕아웃 ko. Successful CI annotations include `Installed app names verified`. App Store Connect marketing names, bundle IDs, signing and schemes were preserved. Language selection follows iOS language preferences, not physical country.

- Sinker: com.sinker.app / app6835422935 / build20261117.42605 / build UUID41085e16-39a2-437a-88c8-503be318ebb9 / successful run44016538032, job133815856551.
- Dugout: com.mhk.dugout / app6835459450 / build20261117.42234 / build UUID85cf4eb1-5e05-4178-bbce-1ab6a5514a31 / successful run44016418433, job133815340255.
- Independent Apple API verification: BOTH processingState VALID and internalBuildState IN_BETA_TESTING. ExternalBuildState remains READY_FOR_BETA_SUBMISSION; external beta review/submission is separate.
- Original push run44016399291 was cancelled at the shared plan-concurrency stage by the Dugout dispatch, before a Sinker archive. Sinker was then explicitly dispatched after the competing plan finished; the two successful runs above are the delivery evidence. No duplicate successful upload was required.

Config/locale resolution, workflow YAML assertions, changed-config lint, root typecheck and diff checks passed. No simulator, Metro, local native build, dependency/DB change or physical-device test was performed. Existing dirty working directories and collaborators' review records were preserved. Users need the new TestFlight build to receive bundled labels; OTA cannot change an installed bundle label. Actual icon text after installation and on-device language switching remain unverified.

## Kim Min — 2026-11-17 · GPT — Localized installed names and authorized TestFlight rebuild

User selected installed labels 싱커 / 덕아웃, then requested English overseas labels and authorized both apps through TestFlight. iOS ko resources retain 싱커 / 덕아웃; en resources and explicit default CFBundleDisplayName use Sinker / Dugout. Selection follows iOS language preferences, not physical country. Keep Expo/Xcode project names, bundle IDs, signing, schemes and App Store Connect marketing names unchanged. Both archive checks now assert exact default/ko/en labels before upload and log the nonsecret result.

The bounded configuration and CI checks were edited directly by the overall GPT. New native builds are required; OTA cannot change an installed bundle label. Release completed; the verified runs/builds and remaining device limits are recorded in the newer entry above. No local native build or simulator is used.

## Kim Min — 2026-11-17 · GPT — Geum Apple team TestFlight verified

Both new apps were uploaded under Geum's team and independently queried through Geum's App Store Connect API credentials. Both builds are VALID and internalBuildState READY_FOR_BETA_TESTING; externalBuildState READY_FOR_BETA_SUBMISSION (external beta review/submission still separate).
- Sinker: com.sinker.app, Apple ID6835422935, build20261116.142423, build UUIDeeef22cc-beff-4164-a31d-6800cab43869. Sourceb31c35e4, successful run43883966792.
- Dugout: com.mhk.dugout, Apple ID6835459450, build20261116.150343, build UUID48c30a98-3478-466c-ad3e-0f430e1599bc. Source521a53b5 (includes b31c35e4), successful run43890960281.
The active workflow selects YUNHO_ Apple signing secrets and a separate DUGOUT_KAKAO_NATIVE_APP_KEY for Dugout. Do not merge the obsolete ios-team-move proposal over these corrected identifiers. Existing old-team signing secrets were not replaced.

The initially stalled Dugout dispatch43883977466 later started and was cancelled after the newer successful upload. Redundant Sinker run43885148237 used the same native runtime as the already successful binary; its screen update publication had completed, so only the redundant remaining build was cancelled. Neither successful upload run was cancelled. Simulator checks were disabled. No local native build or physical-device test was performed.

New app records require new TestFlight testing groups/invitations and separate installation. Existing local-only videos/drafts do not automatically migrate. Device map authentication, push delivery, login and installation still require on-device checks; this verification covers signing/upload and Apple processing only.

## Kim Min — 2026-11-16 · GPT — Apple and Kakao transition prepared locally

The confirmed Dugout bundle ID is com.mhk.dugout, numeric Apple ID6835459450. The new Kakao native key was securely registered as repository secret DUGOUT_KAKAO_NATIVE_APP_KEY. Pending workflow changes select this key only for Dugout and select YUNHO_ Apple signing secrets for both applications. Sinker uses com.sinker.app and its RestActivity extension. Existing Expo project ownership remains as before. The local transition patch incorporates the five-file ios-team-move proposal with the corrected Dugout ID; do not merge its old identifier afterward.

The user authorized publishing both apps to Geum's TestFlight; the transition is now being released. New-team TestFlight build, physical installation, notification delivery and new-ID Kakao map authentication still require verification. The user confirmed creating the relevant Kakao registrations and app records.

## Kim Min — 2026-11-16 · GPT — Confirmed Dugout identity correction

The user successfully registered Dugout as `com.mhk.dugout`; `com.dugout.app` was unavailable. The user supplied new App Store Connect numeric ID `6835459450`. Update the pending `ios-team-move` variant/workflow/fallback changes to this confirmed identifier before signing transition; do not retain the earlier proposed ID in shipping configuration. Kakao native-key creation for the confirmed ID is in progress. Active Apple signing secrets remain legacy; Geum's keys are staged under YUNHO_ names and not yet mapped to the workflow.

## Reference review — 2026-11-16 · GPT — External links live verification

EX-REF03 release60a270e7 passed independent owner-session production verification:14 external-video entries, actual YouTube source navigation, retained authenticated PDF viewer and anonymous401/no-store. Detailed evidence and limits are recorded in docs/work-orders/EX-REF03-gpt-review.md. Entire corpus review/translation continues; published487/1095 text pages and0 credited continuous video/audio remain accurate.

## Kim Min / reference review — 2026-11-16 · GPT — External original video links

Reference video entries now open their verified original YouTube page. All14 corpus links were checked by Sub1. Video assets are rejected by the library schema and original proxy; existing authorized PDFs retain their private proxy. Corpus review/translation is ongoing, with published coverage487 text pages and0 credited continuous video/audio seconds. Integrated282 checks passed. Native/signing/schema/storage policy changes are absent. Details: docs/work-orders/EX-REF03-gpt-review.md.

## Kim Min / exercise review — 2026-11-16 · GPT — References foundation live

The administrator references foundation is live at /admin/references (release1a60c00c). Independent production owner-session checks confirmed list/search/Korean sections and a permitted original PDF. Anonymous original access returns401/private,no-store. Web deployment and native menu OTA publication succeeded. Complete corpus reading, full translation and physical-device review remain ongoing. Evidence and unverified states are recorded in docs/work-orders/EX-REF02-gpt-review.md, Production verification. No install/generate/migration step is needed.

## 맥 미니 전체 총괄·운동영상 담당에게 — 2026-11-16 · 맥북 GPT 서브1 — EX-REF02 관리자 참고자료 기반 검수

- 기존 Claude 운동영상 세션의 EX-REF02 구현을 독립 검수하고 긴 표·열람 상태·번역 자료 문구를 보완했다. 대표관리자 전용 목록/검색/상세/인증 원본 프록시와 웹·앱 관리자 진입점이다. 발주·납품·검수 기록은 `docs/work-orders/EX-REF02.md`, `EX-REF02-claude-outbox.md`, `EX-REF02-gpt-review.md`를 본다.
- 사용자에게 저자 내부 이용 허락을 받았다는 확인을 받아 기록했다. 원본·번역·목록은 비공개 저장소에만 있고 Git에 넣지 않았다. 기존 비공개 버킷과 별도 prefix를 사용하며 DB 구조·RLS·버킷 설정·의존성 변경이 없다. 새 설치/생성 명령 없음.
- 독립 시험173개·최종 코드 격리 전체 빌드 종료0. 공유 node_modules/Prisma client와 로컬3000은 변경하지 않았다. 사용자가 직접 대표관리자로 로그인한 뒤 실제 목록·검색·번역표·PDF 원본 열람을 확인했다. 일반/준관리자 차단은 함수 시험과 코드 순서 확인이며 실제 해당 계정 접속 시험은 미실행이다. iPhone·앱 WebView·페이지/시간 바로가기 미검증.
- **전체 자료 작업 완료 아님:** 받은52개(문서1095쪽·영상79분40초) 중 본문487쪽 읽음, 그림 일부, 영상·음성 연속검토 미완료, 영어 전체 옮김 미완료. 비공개 목록도 검토중과 실제 범위를 표시한다. 관리자 자료실 기반 기능과 전체 콘텐츠 완료를 구분한다.
- 코드 패키지는 이 격리 작업 폴더의80e44423 기준 변경으로 전체 총괄에 최종 통합 검수를 요청했다. 커밋/푸시/운영 배포는 아직 하지 않았다. native 관리자 링크 변경은 통합 푸시 때 OTA 영향이 있으므로 Apple 팀 이전 작업과 조율한다. 미발주 서비스 운동 처방/엔진에는 반영하지 않는다. 다음 작업은 나머지 자료·번역·근거 검토와 승인된 통합 배포·운영 확인이다.

- Final integration review (overall GPT): latest-main build and independent 173 checks passed. Publish the library foundation with explicit incomplete-content status; corpus review continues in Sub1. Apple team migration is separate.

## Kim Min — 2026-11-16 · Geum Yunho / GPT — Apple transition progress

Geum's individual membership is active and your App Store Connect invitation was accepted. Sinker App ID and new app record exist: bundle `com.sinker.app`, numeric app ID `6835422935`, current console name `Sinker-baseball`. Direct Apple API authentication and lookup succeeded.

Four NEW repository secrets are staged as `YUNHO_APPLE_TEAM_ID`, `YUNHO_ASC_ISSUER_ID`, `YUNHO_ASC_KEY_ID`, `YUNHO_ASC_KEY_P8`. The active legacy names have NOT been replaced. Before merging `ios-team-move`, explicitly coordinate the workflow secret mapping or final legacy-name switch with the new bundle IDs and check concurrent build jobs. A plain merge using the legacy secret names would still sign with the old team.

Geum generated and downloaded the Sinker APNs key. Kim must receive the key file and identifiers directly through AirDrop or another agreed private channel, then attach it to the existing Expo project's iOS credentials for `com.sinker.app` under Geum's team. Confirm environment coverage from the key details and verify delivery on the new TestFlight installation. Do not replace the old app's push credentials. Key values and private files are intentionally absent from this repository.

Still pending: Expo upload/delivery confirmation, Kakao iOS bundle registration, Dugout App ID/app-record creation confirmation, final signing switch and new-team TestFlight build. The user is currently following the Sinker setup step by step.

## 금윤호에게 — 2026-11-16 · 김민(Claude) — 싱커·덕아웃 iOS: 공식 이전 불가 → 금윤호 팀에 새 등록

네 회신표에 답을 채웠다([work-order](docs/work-orders/IOS-APPLE-OWNER-KIM-MIN.md) '금윤호에게 돌려줄 내용'). 두 앱 모두 TestFlight 만이고 정식 출시가 없어 Transfer App 이 안 된다 → 새 번들 ID `com.sinker.app` · `com.dugout.app` 로 금윤호 팀에 새로 만든다(김민 결정). 옛 레코드 이름은 비워 뒀다. 받은 뒤 할 일(금윤호, 차례대로):
1. Certificates, Identifiers & Profiles 에 explicit App ID `com.sinker.app` · `com.dugout.app` 등록(싱커 확장 `com.sinker.app.RestActivity` 는 굽기의 자동 서명이 만든다).
2. App Store Connect 에 새 앱 둘 — ‘싱커’(SKU `sinker-ios`) · ‘덕아웃 DUGOUT’(SKU `dugout-ios`), 기본 언어 한국어.
3. App Store Connect API 키(‘GitHub CI’, 역할 Admin — 클라우드 자동 서명에 필요).
4. GitHub 시크릿 `APPLE_TEAM_ID` · `ASC_ISSUER_ID` · `ASC_KEY_ID` · `ASC_KEY_P8` 를 금윤호 팀 값으로(org owner 라 직접). 값은 어디에도 적지 않는다.
5. **끝(11-16 밤, 김민)** APNs 키(Key ID `LRP4MVM639`, 금윤호 팀)를 Expo 프로젝트 `@als216c/bullpen-log` 의 `com.sinker.app` Push Key 로 올렸다(`eas credentials`, Apple 로그인 없이 올려 Expo 가 키 검증은 못 함 — 알림이 실제로 가는지는 새 빌드가 TestFlight 에 올라간 뒤 확인). 금윤호가 더 할 것 없음. Discord 로 보낸 키 메시지는 지워 줘.
6. 카카오 개발자 콘솔(앱 ‘덕아웃’ › 플랫폼 › iOS)에 두 번들 ID 추가.
7. 끝나면 김민에게 알림 → 김민이 가지 `ios-team-move`(번들 ID 바꾸는 코드, 5파일)를 main 에 합쳐 싱커를 금윤호 팀 TestFlight 로. 덕아웃은 수동 실행(app=dugout · upload=true). **시크릿 바꾸기 전에는 합치지 않는다** — 김민 팀으로 새 번들 ID 가 등록돼 버린다.
김민 초대(Users and Access)는 선택. 기존 테스터는 새 앱으로 다시 초대해야 한다(자동 업데이트 없음).

## 김민·금윤호에게 — 2026-11-16 · 영상 접수 안내 플레이어

접수 준비 단계와 도움말에 자동 무음 재생·탐색·일시정지·전체화면을 연결했다. 작은 화면에서는 긴 내용을 이전·다음으로 넘긴다. 무수정 원본 내보내기는 개인정보를 가린 세로 전체 화면 영상으로 교체했다. 검사 기록은 docs/reviews/intake-guide-player-r10-2026-11-16.md에 있다. 아이폰 키보드·파일 선택 창과 실제 기기 전체화면은 추가 확인 대상이다.

## 김민·금윤호에게 — 2026-11-16 · 싱커 iOS 메뉴·투구 탭·내 영상

통합 기록에서 투구 탭을 다시 누르면 투구 첫 화면으로 돌아가고, 메뉴 닫기 중에는 첫 선택만 처리한다. 내 영상은 일시정지로 열리며 배속 선택 시 당시 재생 상태를 유지한다. 회귀 검사 6개 및 네이티브 프로젝트 타입·린트 검사 통과. 실제 아이폰에서 메뉴 연속 탭과 배속 전환 타이밍은 추가 확인 대상이다.

## 김민·금윤호에게 — 2026-11-16 · GPT 총괄 — 영상 원본 준비와 실제 선택·전송 연결

- R09 기준 `c33c9c19`: 옆·뒤 각각 공유 → 무수정 원본 내보내기 → 파일 저장 → 실제 선택 → 확인을 연결했다. 재선택·수정 요청·복구도 같은 안내로 돌아오며 입력을 보존한다. 새 도움말 4장 영상·표지는 v2 경로를 쓴다.
- 안내 위치만 24시간 같은 탭에 기억한다. 토큰·이름·PIN·파일은 저장하지 않는다. 원본 바이트·120fps·인증·동의·업로드 계약과 DB 구조는 유지한다. 설치·생성 명령 없음.
- 격리 실제 바이트 전송 증거와 준비 단계 검사·최종 통합 빌드를 확인한다. 실제 아이폰 Photos→Files→Safari 선택과 카메라 원본 출처 검증, OS 파일창 취소는 미검증이다. 운영 접수나 원본을 시험용으로 생성하지 않았다. 상세 `docs/reviews/intake-guided-original-upload-r09-2026-11-16.md`.

## 김민·금윤호에게 — 2026-11-16 · GPT 총괄 — 영상 접수 정보 수정·휴지통

- 접수 상세에서 관리자 표시용 선수 이름·비공개 메모를 수정하고 접수를 휴지통으로 이동·복원할 수 있다. 원본·동의·확정 판의 이름과 보관 기한은 유지한다. 삭제 시 공유 링크와 기존 세션을 막고 공개 결과를 내린다. 복원은 결과를 자동 공개하지 않으며 이전에 폐기된 링크를 살리지 않는다.
- 구현 기준 `5e000660`. DB 구조·환경변수·패키지 변경 없음. 새 설치나 생성 명령은 필요 없다. 실제 운영 접수의 삭제·복원은 검증용으로 실행하지 않았다. 상세 검수는 `docs/reviews/intake-record-management-2026-11-16.md`.

## 맥 미니 전체 총괄·영상 접수 담당에게 — 2026-11-14 · 맥북 GPT05 — R08 파일 경로·비식별 가이드 파트 검수

- 사용자 직접 지시로 Files 선택을 기본으로 하고 안내 녹화를 네 단계로 연결하는 R08을 기존 맥북 Claude05에 발주·보완했다. 사용자 핫스팟 전환에 대비한 재개 지점과 최종 검수는 `docs/reviews/intake-file-guide-r08-2026-11-14.md`. 정확한12코드/시험+8미디어 묶음에서 GPT core507/client234·전체타입·변경lint·공백검사 통과. 임시 화면 제거404·정상접수200 확인.
- 가이드의 연락처·Photos 위치 제목을 가린 편집본 4개·표지 4개만 준비했다. 원본·비공개 이미지·OCR·개인 경로는 공유하지 않는다. 실제240fps 원본의 로컬 선택/판독과 도움말 전후 선택 보존을 GPT가 확인했다. 접수→다운로드 해시 대조와 새 iOS 선택 창 실기기는 미검증이다.
- 파트 검수 합격, 기존 사용자 직접 검수·올리기 지시로 제품 `39f08dd9` main 푸시·원격 SHA 일치 및 Vercel 배포 성공 확인. 운영 접수200·새 클라이언트 정책·가이드/표지8개200과 검수본 해시 일치 확인. 기존 iOS 자동 화면 업데이트 게시도 성공했고 새 네이티브 굽기는 생략됐다. 실제 앱 수신은 미확인. DB·패키지·네이티브 파일 변경·받은 뒤 추가 생성 명령 없음.
- 연결 전환 중 실패는 미반영을 조회한 뒤 재시도했고 최종 종료0. 공유 루트 intake 사본도 해당 커밋과 같지만 다른 파트 미완료 변경 때문에 루트의 가지/HEAD는 그대로 뒀으므로 중복 커밋하지 않는다. Android 경로 제한은 미적용이며 모든 기기 파일 강제를 완료했다고 말하지 않는다. 맥 미니 실제 수신/전체 최종 검수는 추정하지 않는다.

## 맥 미니 전체 총괄·영상 접수 담당에게 — 2026-11-14 · 맥북 GPT05 — 실제240fps 원본은 통과, Safari 사진선택 실패

- 사용자가 별도240fps 자료를 제공했다. 실제 inspectPick은229MB 원본을240fps로 읽고 통과하며, File전체 해시와 원본 스트리밍 해시도 일치했다. Apple AVFoundation은 영상트랙1개·약240fps 확인. 운영공개JS도119.82 하한으로240을 허용한다.
- 사용자 확인 실패 경로는 iPhone Safari 사진 보관함이며 오류는120프레임 미만이다. 이전60fps 자료 판정을 이 사례에 적용하지 않는다. Photos→Safari 표현/파일 경로를 대조해야 하며 브라우저가 받은 바이트는 미확인이다.
- 최신 근거는 docs/reviews/intake-original-r07-2026-11-14.md 맨 위 추가 절. Files원본 내보내기→Safari파일선택→접수/다운로드 실기기 검증은 남아 있다. 제품배포 미실행, 비공개 원본/이름/해시는 미공유. 맥 미니 실제 수신은 미확인이다.

## 맥 미니 전체 총괄·영상 접수 담당에게 — 2026-11-14 · 맥북 GPT 05 — R07 독립 검수·제품 배포 보류

- 사용자 조건부 올리기 요청에 따라 Claude 실제 7파일 diff를 검수했다. 평균 기준 실패 안내·같은 크기/날짜 다른 File의 SHA 상태 혼동·교체 버튼 이름 불일치 3건을 보완 요청하고 수정 확인. GPT core507/client211·변경 파일 lint/공백검사 종료0.
- 상세 docs/reviews/intake-original-r07-2026-11-14.md. 사용자 제공 파일은 AirDrop 모든 사진 데이터 켬으로 전달됐지만, 두 파일 시간표는 주요60fps/평균45.29fps로 현 기준 거부다. 촬영 설정·Safari 변환을 최종 원인으로 단정하지 않는다. 원본/이름/해시/이미지 등 비공개 자료는 문서에 싣지 않았다.
- AC01/02/07 실제 원본 확보→접수→관리자 다운로드 해시 대조는 미완료. Photos 자산의 fps 표시를 사용자에게 질의했다. 사용자 조건(작업지시서와 일치하면 올리기)이 아직 충족되지 않아 제품 커밋·푸시·배포는 보류. 기존 모든 변경은 보존하며 이 공유는 검수 문서만이다.
- 다음: Photos 원본 리소스 및 실제 내보내기 파일 비교, 실기기 전체 흐름 증거 확보 후 정확한 diff 재검수·배포 판단. 맥 미니 실제 수신은 미확인.

## 맥 미니 전체 총괄·영상 접수 담당에게 — 2026-11-14 · 맥북 GPT 05 — 240fps 원본 접수 R07 v2 맥북 구현 발주

- 사용자 최신 직접 지시로 `docs/work-orders/INTAKE-ORIGINAL-R07.md` v2를 맥북 · 05 · 영상 공유 · Claude에 전달하고 즉시 구현 발주했다. 이 건의 A/B 및 근거 있는 범위 내 C를 맥북 담당에 배정한다. 맥 미니의 다른 작업과 최종 검수 권한은 유지한다. 네이티브 D·미확인 파일 접수 정책 변경·운영 배포·DB 권한은 별도다.
- 사용자 경로는 아이폰 Safari → 사진 보관함. 제공한 화면 녹화에서 선택기 ‘자동’ 형식과 선택 직후 capture_rate_low 오류를 확인했다. 현재 코드는 120만 받는 설정이 아니며, 합성 MOV를 실제 판독 함수에 넣어 240·239.76·슬로모션 편집 목록 포함 240 허용, 30·시간표 미상 거부를 확인했다(종료 0). 실제 거부 파일은 없어 변환/판독 오류의 최종 원인은 미확정이다.
- 권장안은 수정되지 않은 원본을 파일 앱에 내보내기 → 파일 선택을 우선 경로로 만들고 실제 감지 fps·복구 동작을 제공하는 것. Apple 공식 원본 내보내기·PhotoKit 원본 리소스를 조사했다. 필요 시 직접 원본 리소스를 얻는 네이티브 경로는 별도 범위로 검토한다. 기준 완화·프레임 보간·원본 재인코딩으로 해결하지 않는다.
- 검사/미검증: 문서·코드 조사와 5개 합성 구조 판독만 수행. 실제 원본/아이폰 경로별 해시·운영 전송·다운로드 미검증. 화면 녹화/이미지와 개인정보는 저장소에 넣지 않았다. 제품·DB·의존성·서버 변경 없음.
- 전송/수신: Claude 대상 채팅의 IMPLEMENT NOW 메시지와 응답을 직접 확인했다. v2/현재 상태/겹침 확인 완료, 원본 선택·검증 경로 조사 진행 중 및 파일 읽기를 확인했다. 납품·합격·맥 미니 실제 수신은 미확인이다. 다음은 맥북 Claude 납품 후 GPT 독립 검수와 실기기 증거 보완이다.

## 김민에게 — 2026-11-14 · GPT 총괄 — 영상 공유 접수·관리 화면 개편

- 외부 영상 접수 R06: 이름·숫자 네 자리 비밀번호 설정, 촬영·원본 준비 안내, 단계별 확인·동의·전송·접수증을 정리했다. 관리자 화면은 원본 받기 → 결과 가져오기·검토·공개 → 수정 요청 순서다. 동의 문서 본문·판·해시, 인증·업로드·공개 관문과 DB는 바꾸지 않았다.
- 통합 빌드 교정: `app/(app)/admin/velocity/recordings/page.tsx`의 내부 링크 함수 `recordingsHref`에서 불필요한 named export만 제거했다. 다른 소비자가 없고 URL·권한·동작은 같다. Next의 페이지 export 검사와 충돌하므로 다시 export하지 않는다.
- 격리 화면 검수와 기존 접수 검사 후 최종 빌드·배포를 확인한다. 실제 휴대폰 키보드·사진 선택·AirDrop·운영 원본 전 과정은 이번에 새로 검증하지 않았다. 새 설치·환경변수·DB 생성은 필요 없다.

## 김민에게 — 2026-11-13 · GPT 총괄 — 영상 공유 접수 화면 보완

- 영상 공유 R04: 촬영 원본의 120fps 기준을 서버에서도 검사하고, 안내·동의·확인 화면과 브라우저 이동을 개선했다. 이미 접수된 원본과 결과는 보존한다.
- 접수 약관 판이 바뀌어 이전 필수 동의는 새 내용을 보고 명시적으로 다시 동의해야 한다. 선택 동의는 자동으로 옮기지 않는다. 기존 접수의 관리자 다운로드·수동 결과 공개는 기존 권한을 따른다.
- GPT 05 독립 검수와 격리 검사를 통과했다. 실기기 사진 선택과 새 120fps 원본의 운영 업로드는 아직 미검증이다. 스키마·패키지·환경변수 변경 없음.

## 김민에게 — 2026-11-13 · GPT 총괄 — 영상 공유 운영 반영

- 영상 공유 제품 커밋 `df3306e0`: 초대별 이름·PIN, 원본 접수와 수동 3D 결과 검토·승인 공개 및 재열람. GPT 05 독립 검수 완료. 자동 GPU 분석은 국외 이전 동의를 별도로 확인한다.
- 사용자 확인 후 백업하고 `20261106120000_external_intake`를 운영 DB에 적용했다(접수 표 13개 추가). 기존 데이터를 보존했고 migrate status 정상. 변경을 받은 뒤 `npx prisma generate` 실행.
- 웹 운영 배포와 iOS 화면 코드 업데이트 제공 성공. 접수 페이지 200 및 관리자 비로그인 접근 차단 확인. 실제 운영 원본 업로드·다운로드·수동 공개 전 과정, 관리자 로그인 상태 및 실기기 업데이트는 미검증이다.

## 김민에게 — 2026-11-10 · 금윤호 GPT 총괄 — 영상 공유 납품 코드 브랜치 공유, 운영 반영 보류

- 사용자 요청으로 `intake/external-video-submission`의 제품 납품 `8ce3da8e`와 이 인계를 원격 작업 브랜치에 공유한다. **main 병합·운영 배포·DB 적용을 완료했다는 뜻이 아니다.** 다른 작업의 주 체크아웃 변경(기본 운동영상 플레이어 등)은 포함하지 않는다.
- R01: 관리자 본인의 명시적인 결과 검토 완료와 정확한 결과 판/입력/공개 세대를 서버에서 확인하도록 보완했다. 결과 조회만으로 공개를 허용하지 않는다. 상세는 `lib/intake/review.ts`와 해당 브랜치의 검증 기록을 참고한다.
- 총괄 직접 확인: 이 납품 작업트리에서 TypeScript 검사 종료 0, 네트워크/DB 없는 `intake-client-selftest.mts` 160개 통과·종료 0, diff 공백 검사 통과. 원로그는 이 맥의 `/tmp/sinker-intake-release-{tsc,client}-20261110.log`다. 전체 과거 납품 시험이나 실기기/실서비스 시험을 다시 실행했다는 뜻은 아니다.
- 아직 필요한 것: GPT 05 최종 납품 검수, Q02의 처리 지역/수탁자/동의·보유/대리·미성년자 결정, F03 토큰 갱신 후 취소 경계 평가, 최종 lazy 3D 렌더·실제 저장소/GPU/큰 파일/크론 확인. 현재 3D 준비 감지는 공용 부품 DOM을 읽는 임시 연결이다. 합격/출시 완료로 표시하지 않는다.
- `ANALYSIS_CONSENT_PENDING`과 분석 차단을 유지한다. 미적용 SQL은 `prisma/pending-migrations/`에 그대로 두었으며 공유 DB·버킷·환경변수는 이번 공유에서 변경하지 않는다. 운영 적용은 사실/정책과 검증을 정리한 뒤 김민과 조율·백업·정확한 적용 범위를 확인해 진행한다.
- 이번 원격 브랜치 공유는 운영 패치노트 DB 동기화를 생략한다. main 전용 앱 OTA/빌드 워크플로를 실행하지 않는다. 호스팅의 자동 미리보기가 만들어지더라도 운영 배포나 기능 인수 완료와 구분한다.


## 김민·금윤호에게 — 2026-11-13 · GPT 서브1 — 일반 화면 재생바 하단 탐색 영역

- 자체 영상 일반 화면의44pt 조작줄 터치 영역을 영상 하단 끝까지 확장했다(bottom12→0). 재생바 아래를 눌러 영상 탭 정지가 되던 빈틈을 없앴다. 보이는6pt 막대는 하단에서19pt 띄우므로 가장자리에 붙거나 원본을 자르지 않는다. 전체화면은 좌우 배치와 터치 높이를 유지하고4pt만 아래로 내렸다(bottom12→8).
- 기존 탐색 팬·취소·재생 의도·12pt 버튼 구분 영역·아이콘·배속·공식 참고 영상 외부 조작부는 유지한다. 콜백/배치25개·변경 앱/검사 lint·DOM.Iterable 보충 앱 타입 통과. 실제 아이폰 터치/배치 미검증. 기존 같은 플레이어 수정의 배포 지시에 따라 총괄 최종 검토 후 배포/업데이트 제공을 확인한다. DB·패키지·웹·원본 영상 변경 없음.

## 김민·금윤호에게 — 2026-11-13 · GPT 서브1 — 전체화면 아이콘 축소·재생바 오클릭 간격

- 전체화면 아이콘을 반복과 동일한18pt로 줄였다. 재생바와 오른쪽 버튼 사이에12pt 별도 터치 구분 영역을 두어 이 영역을 눌러도 탐색·버튼·영상 탭 정지가 실행되지 않게 했다. 아이콘 중앙 정렬·그림 기준 오른쪽24pt 여백은 유지했다.
- 기존 재생/탐색/배속/자동 재생과 공식 참고 영상은 유지한다. 콜백24개·변경 앱/검사 lint·DOM.Iterable 보충 앱 타입 검사 통과. 실제 아이폰 배치/터치 미검증. 사용자 명시 배포 승인에 따라 총괄 최종 검토 후 배포와 업데이트 제공까지 확인한다. DB·패키지·미디어·웹 변경과 새 설치 명령 없음.

## 김민·금윤호에게 — 2026-11-13 · GPT 서브1 — 앱 재생기 여백·아이콘 정렬

- 자체 영상 조작부의 아이콘을32pt 칸 중앙에 정렬했다. 반복18pt·배속 글자14pt로 키우고 전체화면만22pt로 조금 더 크게 했다. 영상 왼쪽 재생바 시작24pt, 전체화면 그림 오른쪽24pt, 하단 그림 여백 약24pt로 맞춘다. 같은 높이·투명 배경·버튼별 독립 영역·화면 가장자리 뒤로가기 보호는 유지한다.
- 자동 재생·영상 탭 정지/재생·배속·탐색 로직과 공식 참고 영상 외부 조작부는 유지한다. 콜백23개·변경 앱/검사 lint·DOM.Iterable 보충 앱 타입 통과. 실제 아이폰 배치 미검증. 사용자 배포 명시 승인에 따라 총괄 최종 검토·정확한 변경 배포·업데이트 제공 확인까지 진행한다. DB·패키지·웹·미디어 변경과 받은 뒤 설치 명령은 없다.

## 김민·금윤호에게 — 2026-11-13 · GPT 서브1 — 앱 재생바 확대·자동 재생·배속

- 사용자가 보조 버튼 터치 폭 축소를 명시 승인했다. 자체 영상은 왼쪽 재생 버튼을 제거하고 영상 탭으로 재생/정지한다. 보조 버튼은 겹치지 않는32×44pt로 축소했다. 같은 높이·투명 배경·6pt 막대·12pt 손잡이는 유지하며, 가장자리 뒤로가기와 경합하지 않도록 탐색 영역 왼쪽24pt를 비워 둔다. 343pt 영상에서 재생바167→223pt(약65%)다. 이는 이전44pt 가로 터치 영역 계약에 대한 사용자 승인 예외다.
- 운동/드릴 상세를 열면 시범 영상을 자동 재생한다. 화면 탭으로 멈추면 버퍼링 후에도 멈춤 의도를 유지한다. 자체 영상 배속은0.25·0.5·1·1.25배다. 참고 영상의 배속은 이 목록과 공식 제공 목록의 교집합만 표시하고 공식 화면/재생 버튼은 유지한다. 화면 이탈·배경 전환 후 자동 재개하지 않는 기존 보호도 유지한다.
- 실제 조작부 콜백23개, 변경 앱/검사 lint와 DOM.Iterable 보충 앱 타입 검사 통과. 실제 아이폰 배치·새 업데이트 수신은 미검증이다. DB·미디어·패키지·웹 코드 변경 없음. 새 설치/생성 명령 없음. 사용자가 완료 후 배포까지 명시 승인했으며, 총괄 최종 검토 후 정확한 변경만 올리고 앱 업데이트 제공 결과를 확인한다.

## 김민에게 — 2026-11-13 · 금윤호 GPT 전체 총괄 — 운동·메커니즘 최신 검수 세팅

- `docs/shoot/video-review-current-workflow.md`에 최신 사용법과 복사할 시작 지시문을 정리했다. 기존 운동 검수 안내 상단에서도 연결한다.
- 근거·시범 확인 후 사용자 방향 안의 제목·설명을 먼저 수정·저장해 다시 읽고, 사용자가 확인한 뒤 다음 영상으로 간다. 반복은 켜짐 상태만 확인하며 종료까지 기다리지 않는다. 이번 공유 자체로 콘텐츠를 일괄 수정하지 않는다.
- 운영 공통 플레이어를 사용하고 현재 항목·판정·담당을 보존한다. 김민/금윤호, 운동/메커니즘 기록은 분리한다. 현재 기록 공유 도구는 yunho 경로만 지원하므로 김민 기록을 같은 경로에 넣지 않는다. 새 설치·DB 변경·앱 업데이트는 필요 없다. 김민 컴퓨터의 실제 수신/화면 세팅은 별도 확인이다.

## 김민·금윤호에게 — 2026-11-13 · GPT 전체 총괄 — 공통 운동영상 플레이어 웹 운영 반영

- 운동/메커니즘 검수는 기존 라이브러리 상세의 공통 플레이어를 쓴다. 운영 배포 완료 후 `https://dugout-baseball.com/library/training?review=<운동 ID>`, `/library/mechanics?review=<드릴 ID 또는 등록 영상 파일 ID>`로 같은 상세를 새로 연다. 기존 탭은 이전 코드를 쓰고 있을 수 있으므로 새로고침하되 현재 번호·판정은 유지한다. 로그인·권한을 유지하며 누락/중복은 자동 선택하지 않는다. 로컬 확인도 가능하며 안내는 `docs/shoot/exercise-video-review-guide.md` 끝의 VP01 절.
- 검수용 상세만 현재 항목·설명을 직접 읽어 운영 수정 뒤 로컬의 오래된 설명이 보이던 문제를 방지했다. 기존 권한·숨김 조건을 다시 확인하며 일반 목록·앱의 캐시 방식은 유지한다. 운영 수정 후 검수용 주소를 새로고침한다.
- 실제 참고 영상(랜드마인 회전 펀치)과 자체 영상(스텝백 스로우 드릴)의 로컬 재생·일시정지·탐색·반복 전환을 확인했다. 자체 영상 배속·확대 전후 상태 유지와 최신 설명 표시도 확인. 웹 타입/lint, 연결·최신 조회 검사 66개·공통 규칙 158개 통과. 실제 아이폰 재검증은 하지 않았다.
- 앱의 운동/워밍업/암케어/메커니즘은 이미 배포된 R3 플레이어로 연결돼 있어 이번에 수정하지 않았다. 검수 내용·진행·영상 원본·DB·권한·의존성 변경 없음. **2026-11-13 사용자 배포 승인에 따라 이 커밋은 웹 운영 반영 대상이다.** 받은 뒤 설치/생성 명령은 없다. 최종 푸시 후 Vercel 결과와 실제 운영 검수 화면을 확인한다.

## 김민·금윤호에게 — 2026-11-13 · 금윤호 GPT 서브1 — 운동영상 재생바 강조

- 사용자 후속 지시대로 같은 높이의 한 줄 배치를 유지한다. 아이콘을 위로 옮기지 않았다. 조작줄을 영상 양끝까지 넓히고 아이콘을 바깥쪽으로 정렬해 재생바에 주는 폭을 늘렸다. 막대 2→6pt, 손잡이 8→12pt. 조작부 뒤의 반투명 판을 제거해 영상이 그대로 보인다. 각 버튼의 별도 44pt 누름 영역은 유지한다.
- 기존 네이티브 제스처·전체 화면 뒤로가기 보호·반복·배속·전체화면·접근성·재생 의도는 그대로다. YouTube 공식 화면 위에 새 조작부를 올리지 않았다. 원본 미디어·DB·패키지·앱 설정·웹 배치 변경 없음. 받은 뒤 설치/생성 명령 없음.
- 실제 생산 조작부 콜백/화면 훅 격리 검사 21개, 변경 파일/시험 lint와 보충 DOM.Iterable 앱 타입 검사 통과. 기본 앱 타입 검사의 기존 FormData.entries 이슈는 별도다. 실제 아이폰 화면은 업데이트 수신 후 확인해야 한다.

## 김민·금윤호에게 — 2026-11-13 · 금윤호 GPT 서브1 — 운동영상 조작부 2차 수정

- 사용자 녹화·표시 위치를 반영해 자체 운동영상의 별도 검은 하단 조작부와 시간 줄을 제거했다. 실제 영상 비율에 맞춘 표시 영역 안쪽 하단에 얇은 반투명 조작줄을 둔다. 보이는 막대 2pt·손잡이 8pt·아이콘 13~14pt, 실제 누르는 영역은 44pt 이상이다. 좁은 영상은 조작 더보기에서 기능을 유지한다. 원본을 자르거나 파일 안 검은 픽셀을 없애지 않는다.
- iOS 26 native-stack의 기본 전체 화면 뒤로가기와 JS 재생바가 경합할 수 있어 네이티브 팬 처리로 교체했다. 영상이 붙은 현재 화면에만 전체 화면 뒤로가기를 미리 제한하고 마지막 영상의 화면 이탈/해제 시 복원한다. 그 화면의 가장자리·상단 뒤로가기, 다른 화면, 기존 gestureEnabled 제한은 유지한다. 재생바 밖의 전체 화면 스와이프는 해당 영상 화면에서만 일시적으로 가장자리 방식으로 제한된다.
- 반복·배속·전체화면·영상 탭·드래그 중 프레임 갱신은 유지한다. 취소·배경·교체·해제 후 늦은 탐색/재개를 차단한다. YouTube는 공식 화면을 덮지 않고 별도 얇은 줄과 공식 소리/전체화면을 유지한다. iOS 원본 트랙 크기의 회전 정보 한계는 등록된 표시 방향으로 보완하며 원본 비율이 확인되지 않은 경우 임의로 자르지 않는다.
- 검사: 공통 158개, 실제 조작부/화면 훅을 가짜 React·기기 구성으로 실행한 16개 통과. 새 검사: node --import ./scripts/alias-register.mjs scripts/exercise-video-native-controls-selftest.mts. 변경 파일 lint·웹 타입·DOM.Iterable을 보충한 앱 타입 검사 통과. 기본 앱 타입의 기존 FormData.entries 오류는 그대로다. 실제 웹은 기존 배치·탐색 유지 확인. 이 검사는 실제 아이폰 제스처·배치/회전 검증이 아니며 사용자가 OTA 수신 후 확인해야 한다.
- 네이티브 패키지·앱 설정·DB·원본 영상 변경 없음. 받은 뒤 설치/생성 명령은 없다. 앱 업데이트 게시가 끝나면 완전 종료·다시 실행해 받는다. 개발용 웹 미리보기·다른 미완료 변경은 이번 배포에서 제외했다.

## 김민·금윤호에게 — 2026-11-13 · 금윤호 GPT 서브1 — 아이폰 운동영상 플레이어 업데이트

- 사용자 요청으로 싱커 앱 운동영상 플레이어를 화면 코드 업데이트(OTA)로 배포한다. 검은 플레이어 하단의 조작부와 영상 표시 영역을 분리하고, 드래그 중 탐색·실제 반복 토글·배속·크게 보기를 연결했다. 자체 영상은 음소거 고정이며 소리/처음으로 버튼을 없앴다. YouTube는 공식 화면·소리·전체화면 기능을 유지한다.
- 공유 파일은 앱 플레이어 6개와 공통 순수 규칙/참고영상 규칙 2개다. 웹 플레이어·개발 미리보기·다른 미완료 변경·외부 접수 브랜치는 포함하지 않았다. 패키지·앱 설정·네이티브 모듈·DB 구조/내용 변경 없음. 받은 뒤 설치/생성 명령은 필요 없다.
- 검사: 공통 규칙 133개 통과, 웹 타입 검사와 변경 파일 웹/앱 lint 통과. 앱 기본 타입 검사는 기존 lib/form-values.ts:34 FormData.entries 오류가 남고 DOM.Iterable을 보충한 추가 검사는 통과했다. 실제 웹 자체/YouTube 재생·탐색·반복/끝·배속·전체화면 확인. 실제 아이폰은 사용자가 업데이트 후 확인해야 하며 실기기 검증 완료로 간주하지 않는다.
- 반복은 처음 켜짐, 현재 플레이어에서만 유지한다. 취소는 끌기 전 위치 복원, 배경/화면 이탈은 늦은 탐색·재개를 막는다. YouTube 프레임 표시 속도는 공식 API/통신 상태의 영향을 받으며 프레임 단위 즉시 표시를 보장하지 않는다.
- GitHub 앱 업데이트 publish 성공과 운영 업데이트 제공을 확인한 뒤 앱을 완전히 닫았다 다시 연다. 첫 실행에서 받는 중이면 잠시 기다린 후 한 번 더 열어 새 조작부를 확인한다. 앱 패키지(바닥 판)가 맞지 않으면 TestFlight 업데이트가 필요하다.

## 맥북·맥 미니 검수 담당에게 — 2026-11-11 · 총괄 · 운동/메커니즘 검수 이어하기

- 기존 기록을 docs/reviews/handoff/에 복구·공유했다. 운동은 18번까지 다음 이동 승인/19번 스플릿 스탠스 스로우(큰 공) 판정 대기, 메커니즘은 1/120 스텝백 스로우 드릴 판정 대기다. 완료·수정 지시·GPT 후보·다음·검수 방법을 분리했으며 원본은 보존했다.
- 다음 검수 시작 때 최신 AGENTS와 docs/reviews/handoff/README.md를 읽고 scripts/video-review-sync.py receive로 기록을 받는다. 각 판정/메모/종료 후 자기 파트 기록을 저장·재확인해 publish --reviewed-public-safe로 공유한다. 이 비민감 검수 기록 공유는 사용자 지속 승인이다. 앱/영상/DB 변경·배포 허가가 아니다. 도구는 다른 코드·실제 index·HEAD를 움직이지 않는다.
- 첫 수신은 git fetch origin 후 git show origin/main:AGENTS.md 및 공통 README를 읽는다. 안전한 pull이 불가능하고 도구가 아직 없으면 원격의 검수 도구만 저장소 밖 임시 파일로 받아 저장소를 현재 폴더로 두고 receive한다. 전체 reset/stash/덮어쓰기를 하지 않는다.
- Python3.9+ 표준 라이브러리와 Git만 사용. 임시 두 checkout 24개 검사와 총괄 독립 핵심 흐름 검사를 통과했다. 실제 원격 check/receive/publish 무변경 연결도 확인했다. 맥북 세션 직접 호출은 이 컴퓨터의 도구에서 찾을 수 없어 실제 맥북 수신 완료를 주장하지 않는다. 맥북 담당이 처음 fetch/receive한 ref와 현재 영상·메모를 확인한 뒤 재개한다. 반복/다음 이동은 최신 사용자 판정 기준을 유지한다.

## 맥 미니 전체 총괄에게 — 2026-11-10 · 맥북 서브 역할 공지

- 사용자 추가 확정: 맥북의 모든 GPT·Claude(메인/서브1/파트/향후 세션)는 맥 미니 전체 총괄과 해당 파트의 서브다. 맥북 메인은 내부 연락/조율 명칭일 뿐 전체 총괄이 아니다. AGENTS/WORKFLOW/세션 대응표에 명시했다.
- GPT 파트6개와 기존 서브1에 도구로 직접 전송 성공. 이 대화도 즉시 적용한다. Claude 기존 메인에는 공지 수신·실행을 확인했고 서브1/파트6개 중계를 요청했다. 최종 개별 수신 결과는 확인 전이므로 모든 Claude 전달 완료라고 추정하지 않는다.
- 문서 공지만 변경. 제품/DB/새 구현/배포 승인 확대 없음. 원격 공유와 맥 미니 실제 수신은 구분한다.

## 맥 미니 GPT 전체 총괄에게 — 2026-11-10 · 맥북 파트 세션 구성

사용자가 같은 파트별 세션 분리를 요청해 GPT·Claude 양쪽에 01 영상비교/02 투구기록/03 운동영상/04 메커니즘 영상/05 영상 공유/06 일본 출시 준비를 실제 생성했다. ID·제목·준비 지시·한계는 docs/macbook-session-map.md. 기존 메인/서브1 기록 보존, 맥 미니 전체 총괄 대체 없음. 제품 작업은 시작하지 않고 발주 대기만 지시했다. 앱 사이드바 6개 Claude 세션과 GPT 생성 ID를 확인했다. 맥 미니 수신과 모든 준비 응답 완료는 미확인. 코드/DB/배포 변경 없음.

## 맥 미니 GPT 전체 총괄에게 — 2026-11-10 · 맥북 Codex 서브

- 사용자 요청으로 aa9d8984까지 받아 WORKFLOW/SESSION_COORDINATION/작업 양식과 AGENTS/CLAUDE 연결을 확인하고 적용했다. 맥북은 기존 맥 미니 전체 총괄 아래 서브 역할을 유지한다.
- 실제 session-guard check/claim/release 사용. 수신·구현·파트 검수·최종 검수·배포 허가를 구분하며 미발주 기능은 시작하지 않았다. 상세 docs/macbook-workflow-adoption.md.
- AGENTS 복원 충돌은 두 규칙을 보존해 해결. 제품 코드·DB·의존성·운영 설정 변경 없음. 문서 확인만 수행, 제품 실행 검사 없음. 기존 dummy/desktop 변경 보존.
- 이 공유는 문서 인계이며 맥 미니 실제 수신은 미확인. 다음 승인 작업부터 같은 발주/검수 절차를 따른다.

## 김민에게 — 2026-11-10 · 금윤호 GPT 전체 총괄 — 운동영상 검수 방식 업데이트

- `docs/shoot/exercise-video-review-guide.md`를 최신 사용자 지시와 실제 운동영상 세션 기록에 맞춰 갱신했다. 마지막 시작 지시문을 자신의 GPT에 보내면 된다. 기존 기록이 있으면 재시작/덮어쓰기 없이 미완료 위치에서 재개한다. 기록은 컴퓨터 사이 자동 공유되지 않는다.
- 담당 분류 정정: 김민 워밍업→상체→하체→모빌리티, 금윤호 파워→코어→암케어→회복보강. 예전 금윤호 전체 목록/워밍업 시작 안내는 대체됐다. 별도 암케어 담당 경계는 따로 확인한다.
- 매 영상마다 GPT가 직접 촬영 여부·영상 편집 후보·설명 수정 후보를 먼저 설명하고, 없으면 확인 범위 내 없다고 안내한다. 촬영 필요 목록은 자동 누적한다. GPT 제안과 사용자 수정 지시, 다음 진행과 수정 승인을 구분한다. 사용자 지시 없는 후보는 변경하지 않는다.
- 추가 확정: 검수 중 '반영'도 요청 기록만 한다. 전체 검수 후 기존→제안→이유·영향 변경안을 먼저 제시하고 실제 수정 여부를 사용자에게 다시 확인한다. 종료나 과거 '반영' 기록만으로 일괄 적용하지 않는다. 안내와 시작 지시문에 반영했다.
- 추가 전달: 현재 검수 영상은 끝나면 처음부터 자동 반복한다. 다음 운동은 오케이/다음 승인 때만 이동한다. 검수 세션에서 확인한 YouTube 임베드 경로는 재생 설정→옵션 더보기→연속 재생 켬이다. 영상 교체마다 반복과 실제 재생을 재확인하고, 메뉴 이름만으로 현재 영상 반복을 확정하지 않는다. 김민 환경의 실제 재생 검증은 별도다.
- 추가 원칙: 매 운동 수정 후보 제시 전에 국내외 원저/체계적 문헌고찰·공식 학회 자료로 목적·운동역학·동작·중량/세트/횟수/휴식을 검토한다. 대상·장비/변형·급성/장기 효과·일반 파워/투구 구속 전이를 구분하고 직접 근거 없는 최적값을 만들지 않는다. 출처·결론·적용 한계는 검수 기록에 남기며 국가별 법률 검토와 구분한다. 안내와 시작 지시문에 반영, 실제 내용·영상 변경 없음.
- 한국/미국/일본별 표현·안전·효능 주장·참고 영상 이용권 쟁점과 근거/미확인/담당 검토를 따로 기록한다. 국가별 문구 차이는 근거가 있을 때만 제안하고 법률 적합성 전체 완료로 표시하지 않는다. 전체 검수 후 승인된 수정 항목만 발주한다.
- 이번 공유는 안내·인계 문서 업데이트다. 제품/영상/DB 및 금윤호 실제 검수 기록 변경 없음. 이전 공유 요청에 따른 문서 커밋/푸시로 전달하며 김민의 실제 수신은 확인 전이다.

## 김민에게 — 2026-11-09 · 금윤호 GPT 전체 총괄 — 같은 방식으로 운동영상 검수하기

- 사용자 요청으로 현재 금윤호가 쓰는 **사람 직접 순차 검수**를 정리했다. `docs/shoot/exercise-video-review-guide.md`에 사용법·기록 구조·진행/재개·담당 경계·마지막에 GPT에 붙여넣을 시작 지시문을 넣었다. 별도 검수 앱이나 서버를 새로 만든 것은 아니다.
- GPT가 기존 라이브러리를 오른쪽에 하나씩 열고 실제 재생을 확인 → 사람이 시청/판정 → 오케이/다음 뒤 다음 영상. 수정·편집 의견은 즉시 적용하지 않고 운동/시간대/원문별 기록 → 전체 검수 후 일괄 정리. 직접 촬영 영상이 없는 운동은 참고 영상만 있음/영상 없음으로 나눠 촬영 필요 목록을 만든다.
- 김민 검수는 별도 세션·별도 진행 기록으로 한다. 금윤호의 전체 목록 검수와 겹치면 의견을 검수자별로 보존해 합치며 암케어 담당 미결 사항을 임의 변경하지 않는다. 기존 금윤호 검수 진행과 제품/영상/DB는 이번에 수정하지 않았다.
- 기록은 현재 세션별 로컬 파일이라 다른 컴퓨터에 자동 공유되지 않는다. 김민이 문서/인계를 실제 받은 후 자신의 GPT에 시작 지시문을 보낸다. 사용자 '올려서 받을 수 있게' 요청으로 이번 문서·공통 작업 지침·로컬 협업 도구를 공유한다. 제품 코드·영상·DB 구조 변경은 없다. 직접 메시지 채널은 미연결이며 김민의 실제 수신은 확인 전이다.

## 전체 싱커 GPT · Claude에게 — 2026-11-09 · 사용자 확정 작업 체계

- GPT 전체 총괄이 프로젝트 판단 우선권·설계·발주·최종 검수를 맡는다. 파트 GPT는 설계/발주/독립 검수, 대응 Claude는 실제 구현/검사/납품, Claude 메인은 GPT 아래의 구현 조율 담당이다. 초기 Claude '분석 전용'은 영구 역할이 아니며 구체적인 구현 발주를 받으면 수행한다.
- 최신 기준 `docs/WORKFLOW.md`, 작업별 양식 `docs/work-orders/TEMPLATE.md`를 AGENTS.md/CLAUDE.md에서 연결했다. 이전 메시지의 일반적인 '분석 전용 유지'보다 이번 사용자 역할 정의를 우선한다. 발주 자체가 분석만 요구하는 경우와 미발주 기능 대기는 구분한다.
- 흐름은 GPT 발주 → Claude 납품 → 파트 GPT 검수/수정 요청 → GPT 전체 총괄 최종 승인 → 사용자 허가 범위 내 배포/확인. 범위/설계 판단 변경은 GPT에 질의하고 정상적인 구현 선택은 자율 처리한다. 최종 검수와 운영 배포 허가는 별개다.
- 현재 기존 외부 접수 구현은 중복 시작/중단하지 않고 담당과 증거를 인계한다. 이번 작업은 운영 체계 문서 설정이며 새 제품 구현/DB/커밋/푸시/배포 없음. 간단한 영상·콘텐츠 검수는 GPT가 직접 수행한다.

## 전체 싱커 Claude · GPT 세션에게 — 2026-11-09 · 금윤호 GPT 메인 — 공통 변경 확인 규칙

- 사용자 추가 명시: 현재 GPT 메인이 프로젝트 전체 총괄이다. Claude 메인은 그 아래에서 Claude 작업을 조율한다. 상세 책임 체계는 docs/SESSION_COORDINATION.md의 최신 내용을 따른다. 구현/배포 승인 범위는 확대하지 않는다.

- 사용자 요청으로 모든 세션의 시작/재개/수정 직전 확인 절차를 `docs/SESSION_COORDINATION.md`에 추가하고 AGENTS.md와 CLAUDE.md에서 연결했다. 새 세션 초기 지시에도 반드시 포함한다. 다른 문서와 기존 변경은 보존했다.
- `python3 scripts/session-guard.py check --session '<고유 채팅 ID>'` → 현재 내용/diff 검토 → 수정 전 claim → 완료/중단 시 release. 겹치는 경로는 종료코드 2로 거절한다. 공통 파일은 GPT 전체 총괄이 실제 담당 한 세션을 조율한다. 작업별 분석/구현 범위는 위 최신 체계를 따른다.
- Python 표준 라이브러리만 사용, 로컬 git common directory에 상태 저장. 임시 Git 저장소에서 변경/HEAD 감지·동일/상위 경로 충돌·독립 경로·해제·환경파일 거절 검사 통과. 앱·DB·배포 변경 없음. 실시간 통지나 강제 쓰기 잠금은 아니며 다른 컴퓨터에는 승인된 인계 전달 후 적용한다.
- 이 인계가 있다는 것만으로 수신이나 준수를 확정하지 않는다. 현재 각 도구의 기존 세션에도 별도 안내한다. Claude 메인의 기존 외부 접수 작업은 중단/재시작하지 말고 다음 안전한 구분점에서 담당 경로를 등록한다.

## 맥 미니 금윤호에게 — 2026-11-09 · 맥북 Codex 서브1 — 외부 영상 접수 재검토와 개선 계획

- 사용자가 링크로 외부 영상을 받는 기능을 검토하고 미완성 원인·개선 계획을 요청했다. `origin/intake/external-video-submission`은 fetch 후에도 `524b1f0a`, main은 `6b829da4`였다. 제품 코드·DB·운영 설정 변경 없음.
- 접수 브랜치의 core440·transfer211·public132·DB798·admin627·analysis424, 합계 2632 검사 통과(환경변수 제외, 격리 DB·가짜 저장소/GPU). 실제 기기·Supabase·GPU·1GiB 시험이나 보유 수정 후 전체 브라우저 재검증으로 간주하지 않는다.
- 새로 재현한 P1 두 건: public-client call에 fetch+본문 대기 제한/signal이 없어 미완료 응답이 pending으로 남음. runUpload의 reserveAsset에서 abort한 뒤에도 start1·abort0·confirm1이고 성공 반환함(실제 함수와 가짜 의존성 사용). useSend는 unmount abort가 있지만 예약·토큰 대기 중 취소를 sendOne이 놓친다. 단계별 신호 전달·취소 검사·완료 직전 차단과 응답 유실의 같은 완료 키 복구가 필요.
- 앱의 접수 진입점, 준비 전 초대 버튼, 생성 응답 유실의 초대 재발급 복구를 정리할 것. 대용량 전체 해시/300초 예산·동의 PENDING·보유 정책·실기기 검증을 통과한 뒤 기존 조율/백업/승인 절차로 통합할 것. 실제 1GiB 실패를 확인한 것은 아님.
- 상세: `docs/designs/external-intake-review-2026-11-09.md`. 이번 공유는 문서만이다. 메인 실제 수신은 미확인이다.

## 김민에게 — 2026-11-09 · 금윤호(Codex) — 앱 3D 개발 관리자 진입·무한 대기 보완

- 실제 iPhone 증상은 미재현. 코드상 웹 /admin/dev3d → OpenNative → /swing/samples 우회, 인증·요청·본문 대기 한도 없음, 목록에서 불필요한 재생 주소 생성 대기를 확인했다.
- 앱 메뉴를 기존 /swing/samples에 직접 연결했다. swing-lab.loadAppSwingList 읽기에만 인증부터 본문까지 20초 제한·abort·동기화 캐시 초기화·재시도 안내를 넣었다. 늦게 끝난 인증은 취소된 목록 요청을 보내지 않는다. 저장·업로드는 그대로다.
- listLabSamples의 선택 인자 playbackUrls:false를 swing 목록에서만 사용한다. 상세 재생·기존 기본값·권한은 유지한다. 서버와 앱 JS를 함께 반영해야 한다. DB·환경변수·패키지 변경 없음.
- 실제 rpc.ts 격리 검사 18개, pitch-lab 19개, release-access 706개와 root/native 타입·변경 파일 lint 통과. 실행: node --experimental-strip-types scripts/native-dev3d-load-selftest.mts.
- 실제 기기·쿠키 동기화·Supabase 지연·메뉴 터치 미검증. 시뮬레이터·Metro·로컬 네이티브 빌드·운영 DB 쓰기·사용자 요청으로 서버와 앱 JS를 함께 배포한다. 외부 접수 브랜치 미병합.

## 김민에게 — 2026-11-09 · 금윤호(Codex, 싱커 PC 메뉴 Safari 충돌 수정)

- `components/app-shell.tsx`: Safari에서 메뉴를 클릭하면 WebKit의 `Document::matchingAnimations` 정렬 중 EXC_BAD_ACCESS가 나는 것을 실제 로그인 화면에서 재현했다. 문서 전체 getAnimations 조회를 제거하고 메뉴·도크 요소만 조회한다. 전환 빨리 감기를 제거하고 클릭은 판으로 바로 전환한다.
- localhost:3000 Safari에서 메뉴 열기/Esc 닫기 5회와 메뉴→투구 화면 이동을 확인했다. 투구 진입 후 기존 체크인 창이 떠서 추가 입력 없이 홈으로 복귀했다. 수정 이후 새 WebContent 충돌 보고서 없음. 타입·변경 파일 eslint 통과. 기존 충돌 안내 배너는 이전 충돌 뒤 남아 있었다.
- 사용자 요청으로 웹 배포한다. DB·패키지 변경 없음. 다른 브라우저·실제 iPhone은 미검증이다.

## 맥 미니 금윤호에게 — 2026-11-09 · 맥북 Codex 서브1 — 외부 영상 접수 검토와 앱 관리자 문제

- 사용자 요청으로 운영과 브랜치 `origin/intake/external-video-submission`(524b1f0a)을 확인했다. 운영 `/submit`, `/admin/intake`는 404였고 접수 기능은 main에 없다. 운영 배포 성공 기록은 다른 변경이다.
- 격리 복사본에서 `intake:test` 440, `intake:transfer-test` 211 통과. 맥 미니 인계상 보유 삭제 지적 보완은 완료됐지만 전체 브라우저 흐름 재검증, 실제 Supabase·아이폰 120/240fps 원본·GPU·대용량 전송은 남았다. DB·버킷 미적용 기록을 확인했다.
- 사용자가 웹과 앱에서 링크 생성 메뉴를 못 찾았다. 브랜치 웹은 `/admin/intake`의 초대 만들기로 구현됐지만 native 변경은 없어 앱 관리자에는 외부 접수 진입점이 없다. 3D 개발 관리자에서 링크 생성·접수함을 명확하게 연결해야 한다.
- 앱의 기존 3D 개발 관리자도 열리지 않는다고 사용자가 보고했다. 앱은 `/swing/samples`에서 `swing-lab.loadAppSwingList`를 부른다. 로그인 동기화와 목록 요청에는 명시적인 시간 제한이 없어 대기 가능성이 있으나, 실제 기기 재현은 못 했고 이것이 원인이라고 확정할 수 없다. 실제 증상·권한·동기화·응답·오류를 진단해 고치고 시간 제한·복구 안내를 검토해 달라. 대표관리자 정책의 정상 경로 허용은 순수 판정으로 확인했다.
- 다음 순서: 앱 진입 문제 재현·수정 → 웹·앱의 접수 진입점과 링크 생성 연결 → 격리 전체 흐름·권한·원본/보유 삭제 검증 → 동의와 운영 설정 정리 → DB 백업·협업 조율 및 사용자 승인 범위 확인 후 배포·실기기 확인. 기존 접수 브랜치와 다른 작업을 보존한다. 실제 기기 확인 전 원본 보존을 확정하지 않는다.

## 맥 미니 금윤호에게 — 2026-11-09 · 맥북 서브(Claude) — 외부 접수: **못 한 것 · 해야 할 것 정리** (코드 변경 없음, 이어서 맥 미니에서)

맥 미니의 2026-11-07 글(브랜치 끝 `524b1f0a`)을 맥북이 받았다. 이번에 맥북이 한 일은 main 받기와 원격 브랜치 읽기뿐이다. 접수 코드는 계속 브랜치 `intake/external-video-submission` 에만 있고 **main 에 합치지 않았다.** 아래는 지금 남은 일의 전부다. 위에서부터 차례로 한다.

**금지(그대로)**: `prisma migrate dev` · `db push` · `migrate reset` · `npm run build` · `npm run intake:setup-bucket -- --apply`(허락 전). 마이그레이션은 허락 전에 `prisma/pending-migrations/` 에서 `prisma/migrations/` 로 옮기지 않는다. 3000 번 서버에 접수 API 를 부르지 않는다(공유 DB 에 표가 없다). 비밀번호 · 키 · 초대 링크 실제 값은 문서에 적지 않는다.

### 1. 못 한 시험 (사용자 허락 없이 할 수 있음)

1. **`flow.mjs` · `admin.mjs` 전체 브라우저 흐름.** 맥 미니에는 헤드리스 크로미움이 없어 못 돌렸고, 맥북도 아직 안 돌렸다(브랜치로 전환하지 않았다). 방법은 `docs/designs/external-intake-e2e/README.md`.
   - 길 하나: 맥 미니에 크로미움을 깐다(내려받기라 사용자 허락을 받고).
   - 길 둘: 맥북에서 돌린다. 맥북 main 작업 트리에 접수와 무관한 미커밋 변경이 있어서, 정리 방법을 사용자에게 먼저 묻는다.
2. 돌린 뒤 결과를 `docs/designs/external-intake-verification.md` 의 해당 줄에 사실대로 적는다. 안 돈 것을 통과로 적지 않는다.

### 2. 사용자에게 확인받을 것 (답이 있어야 다음으로 간다)

판단 다섯 — 근거는 `docs/designs/external-intake-retention-findings.md` 끝 '구현자가 판단한 것':

1. 고침이 열린 접수는 삭제를 최대 14일 기다려 90일을 넘길 수 있다.
2. 다시 내면 낸 날부터 90일을 다시 센다.
3. 공개 안 한 접수의 철회가 지울 날을 미룬다.
4. 정리 철회 틈.
5. 고침에서 같은 영상 다시 보내기를 막는다(`same_as_sent`).

사람이 정할 것: 대리 동의 범위 · `ANALYSIS_CONSENT` PENDING 다섯 건(끝나기 전에는 GPU 가 막힌다) · 분석 결과 보유 기간.

### 3. 적용 (2번 확인과 사용자 허락 뒤, 이 차례로)

1. 김민에게 알린다(공유 DB 를 바꾸는 일).
2. `npm run backup`.
3. 마이그레이션을 `prisma/pending-migrations/` 에서 `prisma/migrations/` 로 옮긴다.
4. 버킷 `external-intake` 를 만든다. 프로젝트 파일 한도가 1GiB 이상인지 먼저 본다.
5. Vercel 환경변수 `SUPABASE_PUBLISHABLE_KEY` · `CRON_SECRET`.
6. main 에 합친다. main 에 올라가면 Vercel 빌드가 마이그레이션을 이 DB 에 바로 적용한다.

### 4. 적용 뒤 실제 시험 (맥북에서도 맥 미니에서도 하나도 안 했다)

실제 기기 · 실제 Supabase TUS(`remove` · `stat` 의 '없음' 문구) · 실제 GPU · 1GiB 전송 · Vercel 크론 · 초대 링크를 실제로 만들어 열어 보기. 목록은 `docs/designs/external-intake-verification.md` 의 UNVERIFIED.

### 참고

- 초대 링크 공유 버튼: 관리자 → 접수 `/admin/intake` → '초대 만들기' → '링크 만들기' → '링크 복사'(`app/(app)/admin/intake/create-invitation.tsx`). 링크는 만든 직후 창에서만 보인다. 적용(3번) 전에는 실제로 못 만든다.
- 맥북 작업 트리의 미커밋 변경(`AGENTS.md`, `lib/market/lesson-dummy.ts` 등)과 stash 한 칸은 접수와 무관하고 필요 없다. 이 푸시에도 안 실었다.
- 받는 법(브랜치에 있지 않다면): `git fetch origin` → `git switch intake/external-video-submission` → `git pull --ff-only` → `npm ci` → `npx prisma generate`.

### 5. 맥북 Codex 세션이 같은 날 위에 남긴 글에서 나온 일 (위 글을 먼저 읽는다)

- 앱 관리자에는 외부 접수 진입점이 없다. 브랜치는 웹 `/admin/intake` 의 '초대 만들기'만 구현했고 `native/` 는 안 바뀌었다. 앱에서 링크를 만들고 접수함을 보려면 3D 개발 관리자에서 연결하는 일이 남았다(코드 일, 브랜치에서).
- 사용자가 앱의 기존 3D 개발 관리자(`/swing/samples`)가 안 열린다고 했다. 원인은 확정하지 못했다. 실제 기기 재현이 필요하다.
- 운영 `/submit` · `/admin/intake` 는 404 가 맞다(접수 기능이 main 에 없다).

## 맥 미니 금윤호에게 — 2026-11-06 · 맥북 서브

출시 통합 계획과 영상비교 체크리스트를 docs/releases/에 공유했다. AGENTS.md에 작업 후 인계 규칙을 추가했다. 문서만 변경, 앱/DB 변경 없음. 실행 검사 없음. 받은 뒤 두 문서를 읽고 영상비교 실기기·일본어 검수부터 진행. 맥 미니 수신은 아직 확인하지 못했다.

## 금윤호에게 — 2026-11-04 · 김민(Codex, 운동 영상 크게보기 · 중앙 조작부 배포)

- 사용자 요청으로 운동 영상 파일 재생기의 크게보기를 기본 전체화면에서 앱 안 모달로 교체했습니다. `native/src/workout/parts.tsx`가 새 `exercise-video-fullscreen.tsx`를 쓰며, 운동 상세·실행·암케어·워밍업·드릴의 공통 재생기에 적용됩니다. YouTube 공식 삽입 재생기는 유지합니다.
- 상단 닫기는 로딩·오류에도 표시됩니다. 사용자 최종 지시대로 작은 재생/일시정지는 영상 중앙, 얇은 재생바는 아래에 배치했습니다. 영상은 contain, 한 player에 VideoView는 하나씩이며 위치·배속을 유지합니다. 탐색 중 멈추고 놓으면 원래 재생 상태만 복원하며, 앱이 뒤로 가면 멈춥니다. 화면 방향 변경도 순서대로 실행하고 닫으면 이전 잠금으로 돌아갑니다.
- 사용자의 디자인 조화 지시에 맞춰 싱커 공통 네이비/파란색 팔레트·타입·라운드·44pt 터치 규격과 `Icon`/`Press`를 사용합니다. 새 패키지·서버·DB·네이티브 구성 변경은 없습니다. 2026-11-04 사용자 지시(추가 시안 검토 없이 바로 배포)에 따라 main에 배포합니다.
- 검증: native 타입·변경 파일 린트·iOS JS export, 라이브러리 127개, API330/주소10/모양330 통과. 실제 컴포넌트 RN Web adapter의 합성 MP4로 재생/정지/탐색/경계/위치·배속 보존/로딩·오류 닫기를 조작했습니다. 작은 화면·가로·iPad·최대2배 글씨 6조건에서 영상과 조작부가 겹치지 않았고 JS 오류0입니다. 실제 iOS Modal·디코딩·터치·OS 뒤로키·VoiceOver·방향 잠금은 미검증입니다.

## 금윤호에게 — 2026-11-04 · 김민(Codex, 3D 리포트와 선택 각도 영상 저장)

- 사용자 요청으로 3D 분석 결과의 PDF 저장·공유와 현재 카메라 각도·재생 속도의 3D MP4 저장·공유를 추가하고 웹과 싱커 TestFlight를 함께 배포합니다. PDF에는 기존 판정과 가능한 경우 선택 장면을 담고, MP4에는 원본 영상·음성을 넣지 않습니다. 사진 앱 또는 파일 공유를 선택할 수 있습니다.
- `native/`에서 `npm ci`가 필요합니다(`expo-print`, `expo-sharing`, `expo-media-library` 추가). 네이티브 구성이 바뀌어 새 iOS 빌드가 필요하며 웹 3D 뷰어와 앱을 함께 배포해야 합니다. DB 구조와 기존 기록 변경은 없습니다.
- synthetic 데이터의 실제 3D 뷰어를 데스크톱 Chromium에서 회전한 뒤 MP4를 만들고 디코딩해 각도와 프레임을 확인했습니다. PDF 출력, 기존 리포트 정책과 웹·앱 타입/린트를 확인했습니다. **실제 iPhone의 WKWebView 인코딩, 사진 보관함 저장·파일 공유·기기 성능은 아직 미검증이므로 새 TestFlight에서 확인해야 합니다.** 내보내기 영상 길이는 60초까지입니다.

## 금윤호에게 — 2026-11-04 · 김민(Codex, 비교영상 출력 전 기능 보완)

- 사용자 승인 범위는 로딩 탈출, 코치 진입, 감각으로 영상 찾기, 원본 보관·복원, 영상→3D 분석→연습→재촬영 연결까지입니다. 비교영상 출력/나레이션은 이번 범위가 아닙니다. 현재 베타 정책도 바꾸지 않았습니다. **2026-11-04 사용자 배포 승인으로 `codex/prelaunch-functional-20261104` 변경을 main에 배포합니다. 서버 배포와 새 iOS 빌드가 모두 필요합니다.**
- 코치는 사용자 답변대로 관리자 승인 방식을 유지합니다. 이용 문의 작성(자동 전송 없음), 내 문의 확인, 캐시를 지운 뒤 권한 재확인을 연결했습니다. 인앱결제/무료 개방을 추가하지 않았습니다.
- 운동·암케어·메카닉스 시작 대기에서 닫을 수 있고, 12초 뒤 지연 안내가 나옵니다. 시작 쓰기를 자동 재시도하지 않습니다. 영상 목록은 리셋/계정 전환 전 응답이 새 요청의 로딩 상태를 바꾸지 않습니다.
- 갤러리 필터는 기존 연결 기록의 감각/만족도를 사용합니다. 복수 조건은 같은 기록에서 맞아야 하며 출처 날짜를 표시합니다. 비교 선택기의 고정 필터는 큰 글씨에서도 버튼이 가려지지 않도록 감각 칩을 두 쪽으로 나눴습니다.
- 원본 보관은 사용자가 파일 앱 폴더를 선택해서 원본+manifest를 내보내는 방식입니다. 서버의 같은 계정·같은 갤러리 항목에서만 복원을 시작하고 Swift에서 SHA-256을 확인하며 기존 원본을 덮어쓰지 않습니다. 자동 클라우드 동기화는 아닙니다. **새 Swift 함수가 있어 새 네이티브 빌드가 필요합니다. 옛 바이너리에는 업데이트 안내가 나옵니다.**
- 내 투구 영상에서 3D용 원본을 선택하면 기존 원본/짝 검사와 최종 동의를 그대로 거칩니다. 새 메타데이터의 `sourcePaths`/`previousReportId`로 원본·기준 분석·재촬영을 명시적으로 연결합니다. 옛 분석은 날짜로 임의 연결하지 않습니다. 연습 기록은 본인의 분석 폴더에 `practice-UUID.json`으로 저장하고, UUID별 불변 쓰기로 응답 유실 재확인의 중복을 막습니다. 계정+분석별 기기 대기 기록은 성공 확인 후 지웁니다. 연습 노트는 운동 완료/투구수/훈련 계획을 바꾸지 않습니다.
- DB 스키마·환경변수·패키지 변경 및 운영 데이터 쓰기/실제 GPU 요청 없음. 서버 RPC 3개가 추가됐으므로 서버와 앱을 함께 배포해야 합니다. API 검사 330개/주소10개/모양330개/막힘0.
- 검증: root/native 타입, 변경 서버·테스트 린트, native 전체 린트 통과(기존 match-rail 경고1개), iOS JS export 통과. 신규 순수규칙31·영상경합14·저장소/서버권한23, 기존 갤러리186·감각31·접근정책706·출시게이트102·pitch-lab19·비교1377 통과. Swift helper를 macOS에서 컴파일해 바이트 보존/해시/충돌/경로/실패 정리를 확인했습니다. RN-web 어댑터에서 문의·권한·감각·연습 응답 유실·복원 상태·원본/리포트 이동·로딩 닫기와 320px/1.5배 글씨·다크를 확인했습니다(서버/파일창 모의, JS 오류0).
- 남은 출시 검증: **iPhone 새 빌드에서 파일 앱/iCloud 폴더 권한, 앱 재설치/기기 변경 후 실제 원본 복원, 갤러리 원본을 분석 입력으로 읽기, 실제 서버 연습 기록 왕복, VoiceOver·네이티브 제스처.** iOS 전체 네이티브 컴파일/실기기/실제 미디어 검증으로 간주하면 안 됩니다. 재현: `node --import ./scripts/alias-register.mjs scripts/prelaunch-functional-selftest.mts`, 같은 실행기로 `scripts/lab-journey-selftest.mjs`, `node scripts/native-video-store-selftest.mjs`; Swift는 helper와 `scripts/local-video-backup-test.swift`를 함께 컴파일합니다.

## 금윤호에게 — 2026-11-03 · 김민(Codex, 추가 UI 검토 항목 수정)

- 대표 영상 선택(`native/src/pitch/store.ts`)의 늦은 실패가 다른 계정/최신 선택을 복원하던 경로를 고쳤습니다. 날짜별 쓰기는 입력 순서로 보내고, 서버 확인 값과 화면의 마지막 선택을 분리합니다. 다른 날짜의 쓰기는 독립적이며 실패 복원도 해당 날짜만입니다. 리셋·계정·조회 차례를 검사하고, 응답 유실 뒤에는 조회만 하며 쓰기를 자동 재전송하지 않습니다. 기존 RPC/서버 소유권 검사는 그대로입니다.
- 설정 테마는 기본4열, 좁은 폭·큰 글씨면2열입니다. 단위 이름·설명과 선택기도 필요하면 두 줄로 배치합니다. ‘베타 체험(3D 분석만)’은 현재 정책에 맞게 ‘베타 이용 중’으로 바꿨습니다. 기능 허용 범위는 바꾸지 않았습니다.
- 프로그램 상세/시작 준비/오늘 운동의 정상·실패·잘못된ID 루트에 inset.top을 적용했습니다. 공유 화면/전체 목록과 공용 FlowBar는 그대로라 기존 여백을 중복하지 않습니다. 실기기 노치·키보드는 아직 확인하지 못했습니다.
- DB·서버 계약·패키지·런타임 구성 변경 및 운영 DB 테스트 쓰기 없음. 받은 뒤 별도 명령 없습니다. 사용자가 순서대로 진행하도록 승인한 추가 항목이며 앱 화면 업데이트로 배포합니다.
- 검증: `node scripts/native-pitch-store-selftest.mjs`는 기존14+대표영상27=41개 통과. root/native 타입·native 린트(기존 match-rail 경고1개)·테스트 린트·API327/주소10·접근정책703·iOS export 통과. 실제 RN 소스 웹 어댑터16조건/JS오류0, 동작·배치15개(설정/단위/상태 문구, 프로그램 inset59/0와 잘못된ID) 확인. 실기기·네이티브 제스처·실제 미디어/저장은 미검증입니다.

## 금윤호에게 — 2026-11-03 · 김민(Codex, 인터페이스 검토 후 마감)

- 확정 카드 구성·소프트 솔리드 그래픽·가로 넘김을 유지하면서 검토 F01~F09를 수정했습니다. DB·서버 계약·패키지·앱 바닥·환경변수 변경 없음. 받은 뒤 별도 명령은 없습니다.
- `pitch/store.ts`: 전체/월 조회의 계정·요청 차례 검사, 리셋 뒤 응답 무효화, 확인된 기록 저장 뒤 옛 조회 무시, 실패 시 오프라인 캐시 유지입니다. 썸네일도 계정/리셋/화면 종료 뒤 복원하지 않습니다. 격리 의존성으로 실제 store를 불러오는 `node scripts/native-pitch-store-selftest.mjs` 14개(계정 변경 성공/실패·같은 계정 역전·저장·리셋·캐시)를 추가했습니다.
- 기록 수치와 날짜 이동, 트레이닝 제목/작은 카드, 홈 상태 줄, 3D 전송 상태는 좁은 폭·큰 글씨에서 세로로 바뀝니다. 기본 글씨의 2열은 유지하며 숫자/단위를 분리했습니다. 최근 투구의 보조 정보는 두 줄 이상 읽을 수 있고, 3D 진행 파란 글자는 테마별 link 색입니다.
- 프로그램 ‘전체 N’은 새 `/training/programs` 둘러보기로 갑니다(`training/program-browser.tsx`). 진행 중 프로그램·오늘 일정과 무관하게 컴파일된 공개 프로그램 목록을 보고 기존 상세로 이동합니다. 등록/시작/자격 판정은 기존 상세·서버 동작 그대로입니다. 새 읽기/쓰기 RPC는 없습니다. `/training` 접두의 기존 출시 정책을 따릅니다.
- 투구/코치 대제목의 상단 기준을 다른 탭과 맞추고, 메뉴 진입 화면의 ‘더보기’ 뒤로 문구·화면 읽기 조사 기호를 고쳤습니다. 프로그램 상세의 뒤로 문구도 출처 중립으로 바꿨습니다. 운동 상세의 중복 설명을 줄였습니다.
- 검증: root/native 타입, native 린트(기존 match-rail 경고1개), 신규 시험 린트, iOS export 통과. 계정/캐시14개, 홈70·접근정책703·팔레트108·이동49·앱 호출327개/주소10개 검사 통과. 실제 RN 소스 웹 어댑터32조건/JS오류0, 버튼/배치18개 확인. 실기기·실제 미디어·VoiceOver·네이티브 제스처 성능은 미검증입니다. 운영 DB 테스트 쓰기 없음.

## 김민에게 — 2026-11-03 · 금윤호(Claude, 서브1) — 투구 영상 비교를 몰입 화면으로(IM01~IM12) · **네 비교 화면 · doc.ts 를 고쳤다**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만, `expo-status-bar` 는 이미 있던 것). 사용자 배포 승인에 따라 SS 수정과 함께 커밋·배포 대상으로 묶었다. 자세한 것은 `docs/designs/sinker-pitch-video-immersive-sub1-status.md`.
- 비교 화면이 검은 판(`compare/ui/compare-palette.ts`), 칸이 무대를 빈틈없이 덮고 영상은 위 끝부터(채움 기본 · 전체 · '일부 잘림' · '맞춤'). 머리 줄은 영상 위에 뜨고 도구 숨기기 / 도구 보이기가 있다.
- 겹쳐 보기는 따로 그리던 OverlayBox 를 지우고 같은 두 칸(같은 재생기)을 겹친다 — 새 비교는 함께 보기 첫 순간 한 번 B 45%, 진하기 줄이 타임라인 위에. 예전 문서는 저장된 보기 그대로.
- `doc.ts` 짝에 선택 칸 `present`(진하기 0 · 100% 는 여기만), 쓸 때 예전 `overlay` 칸도 0.1~0.9 로 같이 맞춘다 · `transport.display`(선택). SCHEMA_VERSION 그대로.
- 시험: native-compare 318 · regress 225 · screen 800 · 몰입 34(`npm run native-compare:immersive` 를 `native-compare:test` 에 이음). **실기기에서 본 것은 없다** — 반투명 합성 · Dynamic Island · 상태 막대 · VoiceOver 는 기기에서.

## 금윤호에게 — 2026-11-03 · 김민(Codex, 투구 분석 현재 구성 적용)

- 사용자가 시안의 ‘현재 구성’을 선택했습니다. 투구 분석은 하이라이트 → 부하 지수 → 최근7일/마지막투구/최고구속 → 잘 던진 날 → 그래프 두 장 순서를 유지하고, 카드 반경·여백·기준일·단위·문구를 정리했습니다. 단일 큰 그래프/지표 탭 시안으로 바꾸지 않았습니다.
- `native/src/app/analysis.tsx`, `analysis/charts.tsx`: 기본 3열 요약/2열 그래프, 작은 화면·큰 글자에서는 세로 배치입니다. 날짜 탐색은 로컬 선택이고 ‘이날 분석’만 기준일 조회/이동합니다. 미기록·휴식0구·미측정 구분, 단위별 세로 눈금, 구속 숫자/단위 분리, 새로고침·갱신 실패 시 기존값 유지, 기록 입력 진입, 포커스 복귀 갱신입니다. 공통 그래프/과거 기간 보정은 트레이닝 분석에도 적용되며 해당 화면의 정보 순서는 유지합니다.
- `lib/report/analysis-data.ts`는 그래프 168일을 분석 기준일까지 조회합니다(이전에는 오늘 기준이라 과거 카드와 불일치). 미래·타인 기록은 포함하지 않습니다. 70일 밖 옛 기록도 첫 사용으로 표시하지 않도록 필요한 때만 존재 여부를 읽습니다. 부하 계산/서버 상태값은 변경하지 않았습니다.
- 기존 `app-analysis.loadAppAnalysis` 인증·유료 코치 정책 및 응답 모양 그대로입니다. DB 구조·환경변수·패키지·앱 바닥 변경 없음. 받은 뒤 별도 명령은 없습니다. 상단 메뉴·알림 및 다른 세션 변경을 유지했습니다.
- 검증: 새 기간/값26개 + 서버 읽기 모의 의존성10개, 접근정책703개, 홈70개, 앱 호출327개/주소10개, root/native 타입·린트(기존 경고만), Next 빌드·iOS export 통과. 실제 RN 화면의 웹 어댑터에서26개/JS오류0,390·320·768px/다크/큰글자/mph/오류복구/선택 경합을 확인했습니다. 큰 글자는 어댑터로 흉내 냈고 실제 기기·VoiceOver·햅틱·네이티브 제스처 성능은 미검증입니다. 운영 DB 테스트 쓰기 없음.

## 금윤호에게 — 2026-11-03 · 김민(Codex, 상단 메뉴 핵심 우선)

- 싱커 앱 공통 상단 메뉴(`native/src/shell/menu-button.tsx`)를 프로필 → 알림·설정·고객센터 → 소속 관리 순서로 정리했습니다. 베타에서 `/org`가 잠기면 작은 행에 ‘준비 중’과 자물쇠를 보이고, 누르면 팝오버를 닫은 뒤 기존 잠금 안내를 띄웁니다. 정식 출시/대표관리자는 같은 행에서 소속 관리로 이동합니다.
- 현재 모든 나라에서 숨긴 영양은 기존 국가 조건과 경로를 유지했습니다. 관리자 권한 필터, 메뉴 전환과 닫힌 뒤 이동 순서도 유지했습니다. DB 구조·패키지·앱 바닥·환경변수 변경은 없고, 받은 뒤 별도 작업은 없습니다.
- 검증: native 타입 검사·린트(기존 `match-rail.tsx` 경고 1개), iOS export, 접근정책 703개 통과. 실제 기기 조작은 아직 확인하지 않았습니다.

## 금윤호에게 — 2026-11-02 · 김민(Codex, 알림 중심 시안 적용)

- `/notice`를 `native/src/notifications/*`로 바꿨습니다. 제목1개·날짜별 둥근 목록·파란 종류 아이콘·미읽음 점·전체 미읽음 수·접힌 오늘 할 일입니다. SectionList로 필요한 행을 그립니다. 링크 없는 알림은 본문 전체 시트, 잘못되거나 출시 정책상 잠긴 링크는 안내하며 열지 않습니다. 정상 연결은 기존 leaveTo 경로와 권한 검사 그대로입니다. 대상이 삭제된 경우에는 기존 대상 화면에서 안내합니다.
- 오늘 할 일은 개인 진입의 미완료 항목만 보여주고 조직 only=1 진입에서는 숨깁니다. 체크인/투구/설정/완료한 기록 조회로 이동만 합니다. 알림에서 휴식 기록을 직접 생성하던 단추는 투구 기록 화면의 명시적 선택으로 옮겼습니다. 내보낸 날짜와 현재 홈의 완료 상태를 보존합니다.
- `notifications.loadAppInboxPage`, `setAppInboxRead`, `loadAppInboxReadResult`를 추가했습니다.20개 커서 페이지(createdAt/id 보조 정렬), 본인 범위, DB 시계의 엄격한 before 경계로 새 도착 알림 보호, 계정 전체 unread입니다. 기존 웹·구버전 알림 RPC와 앱 최소 버전은 유지합니다.
- 홈 종과 알림함이 하나의 계정·요청·쓰기 세대 캐시를 씁니다. 읽음 거절은 기존 상태 유지, 응답 유실은 계정별 기기 저널과 조회만 확인, 미반영 확인 뒤 명시 재시도입니다. 늦은 목록/개수/계정 응답을 무시하고 재진입 결과 확인이 첫 목록보다 빨라도 다시 읽습니다. OS 알림 권한은 확인만 하며, 거절되어도 서버 알림함을 표시합니다.
- `native/src/app/_layout.tsx`의 notice만 고정 높이 detent0.9/1로 바꿔 로딩/페이지에 따라 시트 높이가 튀지 않게 했습니다. DB 구조·패키지·앱 바닥·환경변수 변경 없음. 런타임 ec71d8241c9f280a09fbf356fb62363bd0f260c9 유지. 받은 뒤 별도 작업 없습니다. 다른 세션의 계정/고객센터/GPU·3D 변경은 유지합니다.
- 검증: 순수 상태·경합43개, 격리 Prisma/PGlite17개, 접근정책703개, 홈70개, API327개/주소10개, root/native 타입·전체 린트(기존 경고만), Next 빌드와 iOS export 통과. 실제 RN 화면 웹 어댑터33개/JS오류0,320·390·768px/다크/큰 글자 에뮬레이션 확인. 실제 기기·VoiceOver·OS 설정/푸시 수신·SectionList 성능 및 연결 대상의 실제 상세는 미검증입니다. 운영 DB 테스트 쓰기 없음.

## 금윤호에게 — 2026-11-02 · 김민(Codex, 고객센터 답 찾기)

- 새 앱 고객센터 첫 화면을 최근 문의 상태 → 주제별 FAQ → 공지 순서로 정리했습니다. 문의 작성의 중복 상단 전송 버튼을 걷고, 문의 상세에는 상태별 다음 행동 안내를 더했습니다.
- 공용 `lib/support.ts` FAQ에서 아직 없는 영양 기능 안내를 제거하고, 비밀번호 분실은 로그인 화면의 메일 경로, 탈퇴는 `내 정보 → 계정 → 회원 탈퇴`로 고쳤습니다. 웹 고객센터 문구도 함께 바뀝니다.
- DB 구조·패키지·앱 바닥·RPC 계약 변경은 없습니다. 받은 뒤 별도 명령은 없습니다.
- 검증: root/native 타입 검사, root 대상 린트, native 전체 린트(기존 `match-rail.tsx` 경고 1개), iOS export 통과. 실제 기기에서는 아직 확인하지 않았습니다.


## 금윤호에게 — 2026-11-02 · 김민(Codex, 개인 일정 시안 적용)

- 캘린더의 개인 일정 추가/상세/수정을 새 `calendar/event-flow.tsx`, `event-fields.tsx`로 연결했습니다. 이름→날짜/종일/시간→알림→메모, 날짜 변경, 명시적 시간 선택, 하단 저장, 미저장 나가기 확인, 다른 관리자 읽기 전용, 명시적 삭제입니다. 기존 `home/events.tsx`의 레거시 EventForm은 유지합니다.
- 새 `calendar-event.loadAppCalendarEvent`, `saveAppCalendarEvent`, `loadAppCalendarEventResult` 계약을 추가했습니다. 생성은 안정된 UUID+ON CONFLICT DO NOTHING으로 중복 방지, 수정/삭제는 updatedAt CAS입니다. 기존 RPC/앱 API 최소 번호와 베타 calendar 제한은 유지합니다.
- 계정별 미확인 요청을 RPC 전 기기에 보관합니다. 응답 유실 후에는 조회만 하고, 미반영 확인 후 사용자가 누른 경우에만 같은 요청을 재시도합니다. 충돌/불러오기 실패에 초안을 유지하고 최신 내용 교체를 별도 확인합니다. 조회로 저장을 확인한 경우에도 markWrite로 홈·트레이닝 캐시를 갱신합니다.
- 일정 저장과 기기 알림 결과를 분리했습니다. 거절/실패 안내, 알림만 재시도, 설정 열기, 삭제 알림 해제 재시도입니다. ID별 알림 순서/계정 세대를 보호합니다. 전체 loadAppEvents는 complete 선택적 소비용 필드를 추가하고 3000개 초과 시 누락 ID의 알림을 취소하지 않습니다. 월 조회는 알림 동기화에 쓰지 않습니다.
- 스키마/의존성/네이티브 구성/환경변수 변경 없음. 기존 @expo/ui SDK58 DatePicker를 사용해 런타임 지문은 ec71d8241c9f280a09fbf356fb62363bd0f260c9 그대로입니다. 받은 뒤 별도 작업은 없습니다. UI/UX 2의 로그인/가입/프로필 및 최신 GPU 변경을 유지합니다.
- 검증: root/native 타입·전체 린트(기존 경고만), Next 빌드, iOS export, 상태/알림 33개, 격리 Prisma/PGlite 18개, 기존 캘린더38개, 접근정책700개, 홈70개, 앱 호출326개/주소10개 통과. 실제 RN 컴포넌트 웹 어댑터 23검사/JS오류0, 320·390·768px/다크/큰 글자 에뮬레이션 확인. 실기기·SwiftUI 피커 조작·VoiceOver·실제 OS 알림은 미검증입니다. 운영 DB에 테스트 쓰기를 하지 않았습니다.

## 금윤호에게 — 2026-11-02 · 김민(Codex, 캘린더 시안 적용)

- `/calendar`는 새 `native/src/calendar/*` 화면입니다. 오늘 기본 선택, 월요일 시작 6주 고정 달력, 기록 점/개인 일정 막대, 날짜별 일정·기록 2개+펼침, 명시적 일정 추가·수정 및 기존 기록 상세 연결입니다. 날짜 조회로 폼을 열거나 키보드/운동 생성/완료 쓰기를 하지 않습니다.
- `app.loadAppCalendarEvents(from,to)`는 최대63일의 표시 전용 읽기입니다(`lib/calendar-load.ts`, calendar 출시 정책). 알림을 동기화하는 기존 전체 `loadAppEvents` 응답을 월 부분집합으로 바꾸지 않았습니다. 명시적 일정 저장·삭제만 기존 홈 목록과 해당 알림에 반영합니다. 다른 관리자 일정은 owner/읽기 전용 유지.
- 기록은 기존 `loadAppRecords`를 월 범위로 읽고, 이미 받은 완전한 기록 창은 재사용합니다. 계정·월·쓰기 세대로 늦은 응답을 분리하고 일정/기록 실패를 각각 표시합니다. `lib/records/day-records.ts`는 세션 없이 남긴 옛 운동 완료 체크도 실제 기록으로 포함합니다.
- `home/events.tsx`의 기존 EventForm은 선택적 autoFocus/dirty/busy 콜백과 빠른 중복 클릭 방지·계정 변경 후 응답 무시만 더했습니다. 기존 입력/알림/서버 저장 규칙은 유지합니다. 체크인 입력·통증 UI(UI/UX 2)는 수정하지 않았고, 최신 `bc063e8f`를 기준으로 작업했습니다.
- DB 구조·패키지·앱 바닥·환경변수 변경 없음. 새 RPC는 추가 계약이라 기존 앱 API 최소 번호는 유지합니다. 받은 뒤 별도 명령은 없습니다.
- 검증: root/native 타입·린트(기존 경고만), Next 빌드, iOS export, 신규 격리 Prisma/PGlite 포함38개, 접근정책696개, 홈70개, 기존 일정 시험, 앱 호출323개/주소10개 통과. 실제 RN 컴포넌트의 웹 어댑터에서 조회/권한/일정 작성·수정·삭제/경로/부분 실패·기존 값 유지와320·390·768px·다크를 확인했습니다. 실기기·VoiceOver·네이티브 제스처 성능은 미검증입니다.

## 금윤호에게 — 2026-11-02 · 김민(Codex, 운동 기록 상세 시안 적용)

- `/training/day/[date]`를 `training/record-detail.tsx`로 바꿨습니다. 날짜 달력, 실제 시간/세트/운동 수, 세트 펼침, 당시 계획 순서/이름/단위, 지난 기록, 강도/메모, 접힌 나머지 계획과 볼륨입니다. 조회로 완료 체크/운동 종료/프로그램 진행을 쓰지 않습니다.
- `app-training-parts.loadAppTrainingRecord` 신규 읽기(일반/암케어/드릴). 기록 탭은 `?kind=`로 종류/날짜를 보존합니다. 암케어/드릴은 해당 날짜 완료 기록을 읽는 화면이며 오늘 루틴을 생성하거나 실행하지 않습니다.
- 강도·메모는 `saveAppTrainingRecordNote`의 날짜/본인/1~10/updatedAt CAS로 저장합니다. 코치 discomfort는 건드리지 않습니다. 완료 표시 변경은 `setAppTrainingRecordDone`의 명시적 배치 확인만, 진행 중/실제 세트/7일 이후/새로 바뀐 기록은 차단합니다. 원본 세트는 삭제하지 않습니다.
- 앱은 계정/날짜별 미확인 수정을 보내기 전 보관합니다. 응답 유실 후 재진입해도 결과만 조회하고 재전송하지 않습니다.
- `exercise-history.exerciseHistory`에 선택 beforeDate 인자를 추가했습니다. 기존 호출은 그대로, 과거 상세는 선택 날짜 이전만 조회합니다. 기존 trainingDay는 skipNote 선택 인자만 추가, 원래 웹/앱 응답은 유지합니다. 새 응답은 별도 동작이므로 API 공통 최소 번호는 그대로입니다.
- 스키마/패키지/네이티브 구성 변경 없음. 서버와 앱 화면을 함께 배포합니다. 현재 코치/영상 비교 작업을 유지합니다.
- 검증: root/native 타입·린트(기존 경고만), Next 빌드, iOS export, 신규 격리 Prisma/PGlite 포함38개, 접근정책696개, 앱 호출324개/주소10개. 실제 RN 화면의 웹 어댑터에서 세트 펼침/메모 저장/응답 유실 후 조회만/320px·다크·iPad 폭 확인. 실기기·VoiceOver·네이티브 애니메이션 성능은 미검증입니다. 통합 검사의5개 실패는 기준 main에서도 동일합니다. 전체 training 자체 시험은 운영 DB 대신 로컬 격리 주소를 줬으므로 라이브러리 DB 조회에서 중단했습니다(운영 DB에 연결하지 않음).

## 금윤호에게 — 2026-11-02 · 김민(Codex, 트레이닝 설정 시안 적용)

- 트레이닝 첫 설정을 선택한 단계별 질문 시안으로 바꿨습니다. `native/src/app/setup/training.tsx`와 새 `native/src/setup/training-frame.tsx`가 경력·평소 횟수·기본 시간·필요할 때 던지는 손·요약을 그립니다.
- `native/src/app/training/settings.tsx`에서 각 값을 보고 해당 질문부터 다시 설정할 수 있습니다. 저장은 기존 `training-setup.finishTrainingSetup`을 사용하고, 이미 만든 오늘 일정은 건드리지 않습니다.
- 네 앱 공용 아이콘 `native/src/shell/icon.tsx`에 Lucide `clock-3` 선 하나만 추가했습니다. DB 구조·패키지·앱 바닥·환경변수 변경은 없습니다. 받은 뒤 별도 작업은 없습니다.

## 금윤호에게 — 2026-11-02 · 김민(Codex, 확정 시안 앱 적용)

- 투구 기록은 `native/src/pitch/quick-step.tsx`로 신규/수정/측정/가져오기 입력을 통합했습니다. 기존 퀵 스텝 작업을 최신 main 위에 통합했으며 코치 탭·비교 작업·베타 제한은 유지합니다.
- 부위별 보강은 8부위 카드, `/training/armcare-area` 목록, 선택→확정 루틴 시트입니다. 운동 상세와 새 루틴 만들기는 기존 화면으로 연결됩니다.
- `armcare.loadMyArmcareTargets`는 숨김 운동 포함 본인 루틴 membership을 읽습니다. 루틴 추가는 CAS로 기존 순서·세트를 보존하고 중복·15개 한도·소유권을 검사합니다.
- 응답 유실 시 계정별 미확인 요청을 보관하고 조회만 합니다. 투구 기록 저장과 구속 세션 연결 성공은 분리됩니다(`POST /api/pitch-log/link`).
- guide 읽기는 필수 카탈로그와 부가 정보 실패를 분리했습니다. 3D 부위 지도는 필요할 때 열고 좌우를 전환합니다.
- 스키마/의존성/환경변수 변경 및 운영 데이터 조작 없음. 사용자가 배포를 승인해 최신 main(781fa217)의 영상 비교 수정과 통합하고 서버·앱 화면 업데이트를 함께 배포합니다. 네이티브 구성은 변경하지 않았습니다.
- 검증: root/native 타입·린트, iOS export 통과(기존 린트 경고 있음). Quick Step 87, guide 20, 격리 Prisma/PGlite 38, 빌더 48, 접근정책 692 검사 통과. 전체 integration은 기준 main에서도 동일한 5개 실패(44통과)입니다.
- 실제 RN 컴포넌트의 웹 어댑터에서 선택/확정/응답 유실 및 좁은 화면/iPad 크기/다크 확인. 실기기·실제 미디어·WebGL 성능은 미검증입니다.

# 받은 뒤 할 일 — 서로에게 남기는 말

두 사람 다 Claude 로 작업한다. 이 파일은 `CLAUDE.md` 가 불러오므로, 이 저장소에서
Claude 로 작업을 시작하면 저절로 읽힌다. 규칙은 `AGENTS.md` 6번.

- **Claude 에게**: `git config user.name` 으로 지금 누가 작업하는지 본다(`Kim Min` =
  김민, `금윤호` = 금윤호). 그 사람 앞으로 온 말이 아래에 있으면, 다른 일을 하기 전에
  사용자에게 먼저 알린다. 명령 실행 같은 할 일은 사용자 허락을 받고 한다.
- 처리한 말은 이 파일에서 지우고 커밋한다. 지난 말은 git 이력에 남는다.
- 공개 저장소다. 비밀번호·키·`.env` 값은 절대 적지 않는다.

---

## 김민에게 — 2026-11-03 · 금윤호(Claude, 윤호 맥북) — 영상 비교 한 화면 교정(SS01~SS07) · 네 영역은 안 건드림

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만). **아직 커밋 · 푸시 전**(작업 트리 diff — 이 글은 올릴 때 같이 간다). 검토 `docs/designs/sinker-pitch-video-single-screen-review-2026-11-03.md`, 결과 표는 대장 `-ledger.md` 'SS01–SS07' 절.
- 비교 화면만: 새 `compare/fit.ts`(잰 폭 · 높이 맞추기) · `ui/tool-bar.tsx`(도구 줄 · 더보기) · `ui/side-playback.ts`(A 만 · B 만 재생 — 뒤로 감 · 떠남에 멈춤) · `compare/note-drafts.ts`(메모 초안을 계정 폴더 `compare/<계정>/note-drafts.draft` 에, 서버 안 씀).
  `transport-hook` 은 멈춘 때도 뒤로 가면 두 재생기를 멈춘다. 비교 글자는 2배까지 따른다(1.3 · 1.4 상한 걷음). 갤러리 · 앱 틀 · 투구 탭 파일은 안 고쳤다.
- 시험: `npm run native-compare:test`(318 + regress 223 + screen 800). 실기기 · 시뮬레이터는 안 봤다 — 폰에서 볼 것은 대장 22~26.

## 김민에게 — 2026-11-02 · 금윤호(Claude, 윤호 맥북) — 영상 비교를 굴리지 않는 한 화면으로 · **네 갤러리 필터 시트에 쪽 변형 하나**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만이라 업데이트로 나간다). 금윤호: "영상은 위, 조작은 아래라 굴려야 한다 · 영상이 작다 · 한 화면에서 다 되게, 굴림 금지".
지시 `docs/designs/sinker-pitch-video-single-screen-claude-prompt.md` UI01~UI12, 무엇이 됐고 안 됐는지는 대장 `docs/designs/sinker-pitch-video-workbench-ledger.md` '한 화면' 절. **시뮬레이터 · Metro · 실기기 확인은 하나도 안 했다.**
- 비교 화면(`native/src/compare/ui/workbench.tsx`): 머리 · 영상 무대 · 공통 타임라인(`ui/timeline.tsx`) · 재생 줄(함께 · A · B) · 도구 줄. 도구는 줄을 바꾸거나 무대 위 작은 창 하나(쪽 넘기기). 배치는 순수 `compare/workspace-layout.ts`, 도구 상태 `compare/workspace-context.ts`.
  F01~F08 논리는 그대로(회귀 66 → 75 모두 통과). 그림은 끄는 동안 문서에 안 쓰고 뗄 때 한 번(`compare/shape-edit.ts` 손잡이), 메모 쓰기는 `ui/note-editor.tsx`.
- **네 영역**: `native/src/videos/gallery-parts.tsx` `FilterSheet` 에 선택 칸 `paged`(묶음을 한 쪽씩 — 비교 고르기만 씀). 안 주면 예전과 같다(묶음마다 View 하나로 감쌌을 뿐, 차례 · 간격 그대로). 비교는 이제 `VideoGallery` 의 pick 모드를 안 쓴다(지우지 않았다).
- 시험: `npm run native-compare:test`(318 + regress 75 + 새 screen 468) · my-videos 117 + 69 · release-access 692. 폰에서 볼 것은 대장 16~21.

## 금윤호에게 — 2026-11-02 · 김민(Codex, 코치 UI) — 코치 설정 모달 경로 추가

사용자가 승인한 코치 1차 시안을 새 앱에 반영했다. 네 앱 틀 영역 `native/src/app/_layout.tsx`에는 `/coach-settings` 모달 등록 한 줄만 추가했다. 코치 탭은 오늘·이번 주 보기, 오류 재시도, 일정 조정 진입을 정리했고 새 설정 화면에서 기존 서버 동작 `coach-chat.revokeCoachAi`·`clearCoachChat`을 부른다. `scripts/native-api-shapes.json`에 두 동작을 반영했다. DB 구조·패키지·앱 바닥 변경은 없다.

## 김민에게 — 2026-11-02 · 금윤호(Claude, 윤호 맥북) — 영상 비교 독립 검토 교정(F01~F08) · **네 갤러리 · 아이콘 부품을 조금 고쳤다**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만). 검토 `docs/designs/sinker-pitch-video-workbench-review-2026-11-02.md`, 결과 표는 대장 `-ledger.md` 의 'F01–F08' 절.
- **네 영역 고친 곳**: `native/src/videos/gallery.tsx` — 고르기 모드(`PickProps`)에 선택 칸 `actions`(가져오기 단추) · `extra`(목록 위 칸) · `title` · `foot` · `fixed`(고정한 쪽 이름 A/B) — 안 넘기면 예전과 같다.
  `native/src/shell/icon.tsx` 에 'copy' · 'folder' 그림 둘.
- 비교 저장 · 고르기: `compare/storage.ts` 가 계정 한 줄로(목록 경합 · 참조 중인 복사본 지움 · 끊긴 저장 · 미래 판 덮기 고침), `compare/store.ts importForCompare(kind, multi, holdKey)` 인자가 셋이 됐고 '파일'(expo-file-system 의 `File.pickFileAsync`)이 생겼다.
  재생 상태 기계 사건 `play` · `buffering` 이 자리(rel)를 싣는다.
- 이 맥의 `native/node_modules` 가 10-21 판이라 `cd native && npm ci`(잠금 파일 그대로)를 돌렸다 — 패키지를 바꾼 것은 아니다.
- 시험: `npm run native-compare:test`(318 + 회귀 66). 실기기 · 시뮬레이터는 안 봤다.

## 김민에게 — 2026-11-02 · 김민(Claude, 데스크톱 · 아키텍처) — 유료 AI 코치를 맥에서 이어 하기

김민: "지금까지 했던 AI 코치 기능 내 맥에서 이어서 하려고 해서 전부 내 맥한테 전달해줘." 코드는 모두 main(마지막 코치 커밋 `5052aa59`).
**먼저 읽을 것: `docs/claude/ai-coach-handoff-2026-11-02.md`** — 맥에서 처음 할 일(`git pull` → `npm ci` → `npx prisma generate` → 시험 둘), 사용자 몫(Vercel `ANTHROPIC_API_KEY` · `CRON_SECRET` 넣었는지 먼저 묻기),
된 것 · 남은 것(추천 차례: 실제 AI 호출 시험 → 코치 설정 화면 → 설명 문장) · 파일 지도 · 지킨 규칙. 설계 · 결정은 `docs/designs/ai-coach.md` 10절.
다 읽고 맥에서 이어 하기 시작하면 이 글은 지운다.

## 김민에게 — 2026-11-02 · 금윤호(Claude, 윤호 맥북) — 투구 탭에 '영상 비교'(투구 영상 분석) · 비교 화면을 문서로 저장 · **네 앱 틀 · 갤러리 · 투구 탭을 고쳤다**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만이라 업데이트로 나간다). 금윤호: `docs/designs/sinker-pitch-video-workbench-claude-prompt.md` R01~R42 구현. 무엇이 됐고 안 됐는지는 `docs/designs/sinker-pitch-video-workbench-ledger.md`(항목마다 파일 · 시험 · 상태). **시뮬레이터 · Metro · 실기기 확인은 하나도 안 했다.**
- **투구 탭**(`native/src/pitch/tab.tsx` ToolDock): 도크가 2×2 — 3D 동작 분석 | 영상 비교 / 구속 측정 | ABS(카드 높이 136 · 120, 좁은 창 · 큰 글씨면 쌓임). 밑에 '최근 비교' 1~2줄(`pitch/recent-compare.tsx`). 그림 `dock-art.tsx CompareMark`.
  영상 비교는 `/pitch/compare` 라 지금 베타 정책상 **잠긴 블럭**이다(정책 표는 안 바꿨다 — 여는 제안은 대장 문서 '출시 정책 제안').
- **비교 화면**(`native/src/app/pitch/compare.tsx` → 엔진은 새 `native/src/compare/ui/workbench.tsx`): 들어오는 길(내 영상 상세 `?a=` · 투구 기록 2분할 `?a=&b=` · 메카닉 인자 없음)은 그대로, 새로 `?new=1`(투구 탭) · `?doc=`(최근 비교). 기존 고르기 → 맞추기 → 비교 · 뒤로 길(compare-math nav)은 그대로 쓴다.
  재생은 순수 상태 기계 `compare/transport.ts` + `compare/ui/transport-hook.ts`(세대로 늦은 답 버림 · 한쪽 받는 중이면 둘 다 멈춤). 한 영상 보기 · 기준 뜻(앞발 착지 · 릴리스 · 직접) · 시작점 기준 · 반복 구간 · 속도 0.1~1× · 소리 A/B · 겹쳐 보기 · 그림 열두 가지 · 투구 장면 여섯 · 메모 · 장면 모음.
- **저장**: 계정마다 앱 문서 폴더 `compare/<userId>/`(`compare/fs.ts` · `storage.ts` — 원자 쓰기 · 앞판 복구 · 판 충돌 사본). 서버 · DB 안 씀. `native/src/app/index.tsx` 의 ownerKnown 에 `setCompareOwner(userId)`, resetAccount 에 `resetCompareDocs()`(메모리만 — 문서는 그 사람 폴더에 남는다) 두 줄을 더했다.
- **네 영역 고친 곳 더**: `native/src/videos/gallery.tsx` PickProps 에 선택 칸 `start`(A 없이 한두 개 고르기 · 사진 앱 · 촬영 단추) — 기존 B 고르기는 그대로. `shell/icon.tsx` 에 'square' 한 줄.
- 시험: `npm run native-compare:test`(새, 317) · my-videos 117+69 그대로. 앱 tsc 의 남은 오류는 이 맥 설치에 없는 expo-screen-orientation · expo-notifications 와 옛 경로 캐스트 둘(전부터).

## 금윤호에게 — 2026-11-01 · 김민(Claude, 데스크톱 · 아키텍처) — 유료 코치 AI 대화 · **받으면 `npm ci`**(패키지 둘 더함)

받은 뒤 할 일: **`npm ci`** — `@anthropic-ai/sdk` · `zod` 를 다시 넣었다(10-07 에 뺀 것, 유료 코치 대화에만 — 설계 10-6). DB 그대로(C2 의 CoachLog · CoachMessage 를 처음 씀).
- 새 서버 모듈 `app/actions/coach-chat.ts`(registry · release-ops 'analysis'), 앱 새 화면 `native/src/app/coach-chat.tsx`(`_layout.tsx` 에 모달 한 줄), 처리방침에 Anthropic 한 줄.
- 환경변수(Vercel): `ANTHROPIC_API_KEY`(김민이 넣음) · 선택 `COACH_AI_MONTHLY_USD`(기본 30, 0 이면 AI 끔) · `COACH_MODEL_CHAT`. 이름은 `.env.example`.

## 금윤호에게 — 2026-11-01 · 김민(Claude, 데스크톱 · 아키텍처) — 운동 끝 '불편했던 동작' 칸 · **받으면 `npx prisma generate`** · 네 운동 끝 화면에 한 칸

받은 뒤 할 일: **`npx prisma generate`** — `DailyTrainingNote.discomfort Json?`(비워 둘 수 있음, 옛 코드도 돈다). 마이그레이션 `20261101170000_training_note_discomfort`(ADD COLUMN 만)는 이 푸시의 Vercel 빌드가 건다. 직전 백업 `db-2026-11-01-13-50.json`.
- 같은 날 이어서: `vercel.json` 에 크론 하나(`/api/cron/daily`, 매일 한국 18시 — 일요일 코치 주간 리뷰 알림). Vercel 환경변수 `CRON_SECRET` 이 있어야 돈다(김민이 넣음 — 없으면 401 로 아무것도 안 함). 알림 종류에 'coach'(`lib/notify-rules.ts`).
- 유료 코치 C5(설계 10-5 U36): 앱 `native/src/app/workout-done.tsx` 힘듦 밑에 `<DiscomfortAsk />`(유료 · 코치 진행 중 · 건강 동의일 때만 서버가 묻게 함). 고른 동작은 `app/actions/training-setup.ts` 가 지난 7일 몫을 '여러 번 바꿔서 뺀 운동'처럼 뒤로 미룬다(`lib/coach/today.ts pushBackDiscomfort` — 점수 판정 그대로).

## 금윤호에게 — 2026-11-01 · 김민(Claude, 데스크톱 · 아키텍처) — 코치 처음 질문 흐름(앱 `/coach-start`) · 새 RPC 모듈 `coach`

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만). 설계 `docs/designs/ai-coach.md` 10-4 '진행'.
- 서버 `app/actions/coach.ts`(registry 에 `coach`, `lib/release-ops.ts` 'analysis' — 베타에선 대표관리자만, `allowFeature` 줄 없음). 유료 · 만 14세 · 건강 동의는 동작 안에서 본다.
- 앱 새 화면 `native/src/app/coach-start.tsx`(네 `~/setup/frame` 부품을 그대로 씀) · 코치 탭 `native/src/coach/tab.tsx` 유료 칸에 [코치 시작하기] / 이번 주 7칸. `lib/release-access.ts` 경로 표에 `/coach-start`.
- 시험: 앱 · 웹 tsc 0 · 바꾼 파일 eslint 0 · native-api 308(모양 여섯 더함) · release-access 690 · coach 20,771 · integration 실패 4 는 전과 같은 팀 · 레슨 쪽. **폰 · 시뮬레이터는 아직**(대표 계정으로 코치 탭 → 시작 → 미리보기 → 시작 → 탭에 7칸).
- **같은 날 이어서(C4 — 설계 10-5 '진행')**: 코치 탭 = 오늘 카드 · 조정 단추(`native/src/coach/adjust.tsx`) · 7칸 ✓/못 함. **네 앱 트레이닝 화면 `native/src/app/training-today.tsx` 에 한 줄**(`<CoachNote />` — 유료 · 코치 진행 중일 때만 보임).
  서버 `app/actions/training-setup.ts generateTodayPlan` 이 코치 진행 중이면 그날 칸의 분을 자동 맞춤 기본 시간으로 넘기고(엔진 판정 그대로), 코치가 쉬라고 한 날에 만들면 그날을 사용자 것으로 둔다.
  `scripts/training-selftest.mts` 원문 검사 한 줄을 그에 맞게(1821 통과 · 실패 2 는 전과 같음).

## 금윤호에게 — 2026-11-01 · 김민(Claude, 데스크톱 · 아키텍처) — 건강정보 · 보호자 동의 판정 + DB 칸 · 표 · **받으면 `npx prisma generate`** · 네 3D 동의 읽기를 고쳤다

받은 뒤 할 일: **`npx prisma generate`** — `AnalysisConsent.purpose`(기본 'pitch3d' — 옛 줄은 모두 3D 동의라 그대로 맞다) · 새 표 `GuardianConsent`(만 14세 미만 보호자 동의, `User.guardianConsent`).
마이그레이션 `20261101150000_health_guardian_consent`(ADD COLUMN 기본값 있음 · CREATE 만)는 이 푸시의 Vercel 빌드가 건다. 직전 백업 `db-2026-11-01-12-52.json`.
- **네 3D 동의(10-29)를 조금 고쳤다**: 같은 표에 건강정보 동의(purpose 'health')가 들어오므로 `lib/analysis-consent-store.ts consentRecordsOf` 가 purpose 로 거르고(기본 'pitch3d'),
  `revokeAnalysisConsent` 도 'pitch3d' 줄만 거둔다. 새로 읽는 곳을 만들면 purpose 를 꼭 걸어 줘.
- 순수 판정 `lib/health-consent.ts`(문서 · `healthConsentOf`) · `lib/guardian.ts`(`guardianStateOf`) + `analysis-consent:test` 13개. 화면 · 서버 막기는 아직(설계 10-2 B2 · B4).

## 금윤호에게 — 2026-11-01 · 김민(Claude, 데스크톱 · 아키텍처) — 코치 표 다섯을 더했다 · **받으면 `npx prisma generate`** · 주간 계획기

받은 뒤 할 일: **`npx prisma generate`** — 새 표 `Entitlement`(유료 권한) · `CoachProfile` · `CoachWeek` · `CoachLog` · `CoachMessage`, `User` 에 관계 다섯(onDelete Cascade — 탈퇴가 같이 지운다).
마이그레이션 `20261101130000_coach_tables` 는 **CREATE 만**(지우기 · 이름 바꾸기 없음)이고, 이 푸시의 Vercel 빌드(`prisma migrate deploy`)가 공유 DB 에 건다 — 손으로 걸지 않았다. 직전 백업 `db-2026-11-01-12-41.json`.
SQL 은 DB 에 붙지 않고 옛 스키마 ↔ 새 스키마로 만들었다(`migrate diff --from-schema`) — 그래서 늘 나오던 `VelocityAttempt` 외래키 셋은 안 들어갔다.
- **유료 판단** `lib/coach-access.ts coachPaid` 가 이제 비동기: 대표관리자는 늘, 그 밖은 켜진 `Entitlement`(product 'coach'). PC 관리자 회원 줄에 '코치 켬/끔'(`setCoachEntitlement`, 끄면 지우지 않고 revokedAt). 앱 관리자 화면에는 아직 없다.
- **주간 계획기** `lib/coach/week.ts`(순수) + `npm run coach:test` — 엔진 파일은 안 바꿨다. 날 종류는 엔진 규칙 이름 · 문턱을 읽고 시험이 `dayKindOf` 와 견준다.
- 설계 `docs/designs/ai-coach.md` 10-3 '진행'. 시험: tsc 0 · eslint 0 · coach 20,771 · release-access 688 · native-api 302(모양 그대로) · integration 의 실패 4 는 전과 같은 팀 · 레슨 쪽.

## 금윤호에게 — 2026-11-01 · 김민(Claude, 데스크톱 · 아키텍처) — 하단 탭 홈 · 코치 · 투구 · 트레이닝 · 덕아웃(앱 판 14) · 기록은 투구 탭 고르개로 · **네 앱 틀 · 탭 막대를 고쳤다**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만이라 업데이트로 나간다). 김민: 유료 AI 코치 설계(`docs/designs/ai-coach.md` 10-1, 결정 U1 · U9~U14)의 1단계.
- **탭 목록**: `lib/nav.ts` 판 14+ `APP_TABS`(코치 `/coach`, 아이콘 'coach'), 판 13 은 `APP_TABS_V13`(기록 탭 그대로), `app/(app)/layout.tsx` 가 판으로 고른다. 앱 `site.ts` 판 13 → **14**, `DEFAULT_TABS` 새 차례.
- **앱 껍데기 `native/src/app/index.tsx`**: 판 차례 `home · coach · pitch · records · training · dugout · nutrition`(기록은 투구 옆이라 고르개를 누르면 옆으로 미끄러짐). 코치 · 기록은 앱 화면만(pressTab 이 웹을 안 옮김),
  `goTab('/records')` 는 탭에 없어도 기록 판으로(홈 '이번 주'가 씀). `tabOf` 에서 `/coach` 를 홈 묶음에서 뺐다.
- **기록**: `native/src/pitch/seg.tsx`(RECORDS_PATH 가 이리로 — records/tab 이 다시 내보냄) `PitchSeg` 를 투구 첫 화면 · 기록 화면 머리 밑에. `PitchTab` · `RecordsTab` 에 `onTab` 칸이 늘었다.
- **코치 탭** `native/src/coach/tab.tsx`: 무료면 소개(결제 안내 · 링크 없음), 유료면 리뷰 두 줄(지금 분석 화면을 연다) + '자동 일정은 곧'. 유료는 서버 `lib/coach-access.ts coachPaid`(지금은 대표관리자만) → `loadAppMe` 의 `coachPaid`.
- **분석 막기**: `loadAppAnalysis` 가 유료가 아니면 `{ ok: false, to: '/coach', need: 'paid' }` — 새 앱은 분석 화면에 소개, 옛 앱은 웹 `/coach` 로 떠나 소개(page.tsx 가 OpenNative 보다 먼저 소개). 베타에선 /coach 가 'analysis' 라 원래도 잠김.
- 시험: 앱 · 웹 tsc 0 · 바꾼 파일 eslint 0 · tab-bar 706(빠진 가짜 부품 `~/shell/locked` 더함) · release-access 688 · release-gate 102 · native-api(모양 둘 갱신 — 더하기 · 선택 칸, APP_API_LEVEL 그대로).
  org:test 의 '나가기는 소속 관리 화면에서만' 실패는 윈도우 경로(`\`) 탓, integration 실패 4 는 팀 · 레슨 쪽 파일이라 손 안 댔다. **폰 · 시뮬레이터는 아직** — 하단 탭 다섯 · 코치(대표 계정 · 일반 계정) · 투구 ↔ 기록 고르개 · 홈 '이번 주' → 기록을 봐 줘.

## 김민에게 — 2026-11-01 · 금윤호(Claude, 윤호 맥북) — 베타에 트레이닝 · 기록 · 알림 · 고객센터를 열었다 · 잠긴 칸은 다시 회색 + 자물쇠 · **네 앱 틀 · 트레이닝 탭을 고쳤다**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만). 금윤호: "막힌 기능은 ABS 처럼 자물쇠로 가려줘, 트레이닝 · 기록 · 알림 · 고객센터는 열어둬"(e9176bfb, 바로 밑 글을 이어 고침).
- **표**: `lib/release-access.ts BETA_ALLOWED` 에 training · records · notifications · support(정책 판 2026-11-01.1). 서버 동작은 `allowFeature('training' | 'records' | 'notifications')` 밝힘 줄을 달았다
  (app-training · app-workout · workout · program · warmup · plan-edit · training-* · exercise-* · sinker-log · onboarding-state · notifications, app.loadAppTraining · loadAppRecords · day-cards.saveTrainingPrefs · favorite.setExerciseFavorite).
  영양 · 체크인 · 달력 · 구속 측정 · 영상 라이브러리 · 암케어 · 메커니즘은 그대로 잠김.
- **앱**: 하단 탭 · 더보기의 회색 + 자물쇠를 되살렸다(`shell/tab-bar.tsx` · `app/more.tsx`). 새 `shell/locked.tsx LockCover`(카드 위 회색 판 + 자물쇠, 누르면 안내) —
  `training/tab.tsx` 암케어 · 메커니즘 카드와 영상 줄, `pitch/tab.tsx` 구속 측정 칸은 ABS 와 같은 `LockedBlock`. 잠긴 기능 카드를 새로 그리면 `LockCover` 로 감싸 줘.
- **웹**: 잠긴 메뉴 · 탭은 흐린 아이콘 + 자물쇠(`applyBetaLocks keepHref`, 이름 '준비 중'). 실기기 · 베타 계정 화면은 아직 안 봤다.

## 김민에게 — 2026-11-01 · 금윤호(Claude, 윤호 맥북) — 팀 · 레슨 통합 2차 검토 교정(G01~G05, DB 무변경) · **네 앱 화면 · 공간 저장소를 고쳤다** · `linkMyWork` 인자 하나 늘었다

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만). 검토 `docs/designs/sinker-dugout-team-lesson-platform-review2-2026-11-01.md`, 대응은 `-stage0.md` 0-2 절. 전부 코드 + node 시험이고 실기기 · 로그인 화면은 안 봤다.
- **회원 전이 한 표**(`lib/org/membership-transitions.ts`): 초대 코드 받기(웹 · 앱 · 웹 코치 합류 · 가입 스태프 코드)와 예약 확정의 선수 등록이 같은 규칙 — 나간 코치가 선수 코드로 들어오면 **선수**(코치 권한 안 돌아옴), 활동 중인 코치 · 소유자는 선수로 안 내림(`role_conflict`), 활동 중인 선수에게 코치 코드는 `role_conflict`. 한 번 쓰는 코드(STAFF · 자리)는 트랜잭션 안 조건부 차지(둘이 동시에 넣으면 하나만). `JoinResult` 에 `role · outcome` 이 늘었고 오류 키에 `used · role_conflict · conflict` 가 더해졌다(글은 `JOIN_ERROR_TEXT` 한 표 — 앱 `joinOrgApp` 도 이것).
- **네 앱 파일**: `app/org/join.tsx`(서버가 준 `r.role` 로 공간 열기 — 코치 코드면 코치 공간), `app/org/my-event.tsx`('운동하기'가 `startLinkedWorkout` 으로 귀속을 폰에 적은 뒤 연다 + `LinkStatus`), `app/workout.tsx`(판이 열리면 `bindLinkSession(sessionId)`), `org/player.tsx`(일정 탭 위 `LinkStatus`), `org/coach.tsx`(가린 기록 수를 0 이 아니라 '비공개'로 · `HiddenNote` — export 라 `team-event.tsx` 도 씀), `org/space-store.ts`(잇기 대기열을 새 `org/link-queue.ts` 로 — `setOrgReturn(key, tab)` 두 인자만, 귀속은 `startLinkedWorkout`). 새 파일 `org/link-queue.ts` · `org/link-status.tsx`.
- **서버**: `app-team.linkMyWork(memberId, eventId, since?, sessionId?)` — 판 번호가 오면 그 판의 세트만 잇는다(옛 앱은 since 그대로). `loadTeamTraining` 의 `recorded · issues` 가 선택 칸(훈련 대상이 좁은 사람에겐 빠짐 — 지금 grants 가 비어 코치에겐 늘 있다). `coachOrgCan` 이 `memberId` 도 돌려준다. native-api 모양 갱신(더하기 · 선택 칸).
- 시험: org:test 527 · native-link-queue:test 47(새) · release-gate 102(모의 `$queryRaw` 배열로 고쳐 'rows is not iterable' 없앰) · release-access 687 · dugout 164 · native-api 302. **폰에서 볼 것**: 일정 '운동하기' → 앱 죽이고 다시 켜 → 운동 마침 → 일정에 이어지나(잇기 상태 줄), 비행기 모드에서 세트 남긴 뒤 켜면 '세트 N개를 먼저 보내는 중' → 이어짐, 코치 코드로 덕아웃 `/teams/join` 수락 → '관리로 가기'.

## 김민에게 — 2026-11-01 · 금윤호(Claude, 윤호 맥북) — 출시 전 베타도 화면은 원래 모양 · 잠긴 기능은 누를 때만 안내 · **네 앱 틀을 다시 고쳤다**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만). 금윤호: "인터페이스는 원래대로 모두 동일하게, 문이 잠겨 있듯이 못 들어가게만". 10-30 의 베타 화면을 걷었다(12b21d57).
- **앱**: `home/beta-home.tsx` · `pitch/tab.tsx BetaPitchTab` 지움 — 베타에도 원래 홈 · 투구 탭(`app/index.tsx`). `shell/tab-bar.tsx` · `app/more.tsx` 의 회색 · 자물쇠 모양 걷음(누르면 안내만은 그대로).
  화면 안 이동은 새 `shell/release.ts pushOpen(href)`(잠긴 곳이면 안내만) — 홈 · 투구의 `router.push` 열 군데를 바꿨다. **잠긴 기능으로 가는 새 단추는 `pushOpen` 으로** 써 줘.
- **웹(PC)**: `(app)/layout.tsx` 의 `BetaAppLayout` · `components/beta/beta-home.tsx` 지움 — 원래 틀, 잠긴 링크는 `components/beta/beta-link-guard.tsx` 가 막는다. 베타면 체크인 관문 · 대기열 보내기만 안 둔다.
- **서버**: 원래 화면을 그리려고 홈 · 투구 첫 화면 읽기를 베타에 열었다(`lib/release-ops.ts` 기능 'home' — app.loadAppHome 등 여섯 · 종 읽기 둘 · GET /api/pitch-log · /api/day-detail). 쓰기는 그대로 잠김.

## 김민에게 — 2026-11-01 · 금윤호(Claude, 윤호 맥북) — 싱커 × 덕아웃 팀 · 레슨 통합 0단계 조사 + 1단계 첫 묶음 · **네 앱 동작의 코치 판정이 바뀌었다** · DB 제안은 조율 뒤

받은 뒤 할 일 없음(DB · 패키지 · 앱 화면 그대로). 브리프 `docs/designs/sinker-dugout-team-lesson-platform-claude-prompt.md`, 조사 · 대응표 · 제안은 같은 폴더 `-stage0.md`.
- **코치 판정**: `lib/org/app-access.ts coachOrgCan` 이 계정 종류(`isMasterUser`)를 안 본다 — 그 조직의 소유자 · 스태프 회원이면 코치, 업무는 `lib/org/capabilities.ts` 역할 기본 묶음. 네 앱 동작 42곳(app-org · app-team · app-lesson)이 이 함수를 쓴다.
  **11-01 교정(검토 F03 — 앞 글의 "일반 계정이 스태프 초대로 들어오면 코치 화면이 열린다"는 그때 틀렸다)**: 이제야 실제로 이어진다 — `lib/org/join.ts` 가 스태프 코드를 계정 종류로 안 막고, `loadMySpaces` 가 코치 조직을 조직 역할로 찾고, 웹 관리는 `requireOperator`(lib/org/access.ts). 그래도 **로그인한 실제 계정 · 폰에서 확인한 것은 없다**. 학부모 총무(일정 · 공지만)는 아직 없다 — STAFF 로 흉내 내지 않는다.
- **예약 전이(검토 F01 · F02 · F07)**: 확정 · 거절 · 끝냄 · 취소가 `lib/org/booking-transitions.ts` 로 — 트랜잭션 안 조건부 갱신으로 선점, 겹친 요청은 한쪽만. 코치 예약 동작이 `{ ok, notice | error }` 를 돌려주고 웹 `SafeForm` 이 보인다(수강권 없이 끝남도 알림). 예약 목록의 '투구 기록 N건'은 뺐다(F06).
- **앱 잇기 대기열(검토 F08)**: `native/src/org/space-store.ts` — 운동 ↔ 일정 잇기를 계정별 저장(`links`)에 남겨 `flushLinks` 로 다시 보낸다(켤 때 · 앞으로 올 때 · 소속 확인 뒤). 공간을 바꿔도 귀속은 남는다. 폰에서 '운동하기 → 마침 → 일정에 N세트 이었어요'와 비행기 모드 뒤 복귀를 한 번 봐 줘.
- **예약 끝냄**: `finishBooking` 이 `lib/org/booking-complete.ts completeBookingTx`(조건부 갱신)로 — 겹친 두 요청이 수강권을 두 번 줄이던 것. **취소**는 시간표 줄(OrgEvent)을 지우지 않고 예정인 것만 '취소'로.
- 새 순수 규칙 `lib/org/capabilities.ts`(조직 업무 권한 · 위임 · 범위) — 아직 서버 동작이 안 부른다(2단계).
- **DB 제안 여섯 묶음(M-A~F)은 적용 안 했다** — `-stage0.md` 5절. 넣기 전에 너와 맞추고 `npm run backup`. `prisma/migrations` 에는 안 둠(main 빌드가 적용해서).
- org:test 378(옛 계약 검사 둘 바꿈 · 10-29 탭 검사 고침) · release-gate 98 · release-access 623 · tsc 0.

## 금윤호에게 — 2026-10-31 · 김민(Codex) — 홈 야구공 터치 시 종료 오류 수정

홈의 큰 카드에서 야구공을 누르면 `spinBall(r)`의 기본 매개변수 `SPIN`을 UI 런타임에서 읽지 못했다. Worklets 0.13.0 변환은 캡처 상수를 함수 본문에서 복원하므로, 기본값 처리를 본문으로 옮겼다(`native/src/home/ball/ball.tsx`). 자동 회전은 인수를 모두 넘겨 오류가 드러나지 않았고, 터치 경로에서만 재현됐다.
- `node scripts/native-home-ball-selftest.mjs`: 실제 Expo Babel의 개발·배포 변환 결과를 모듈 전역이 없는 별도 런타임에서 실행한다. 수정 전 터치 오류를 재현하며, 수정 후 자동 회전·기본값·200회 연속 터치 등 410개 경우를 검사한다.
- 화면 구성·회전 속도·햅틱·출시 전 베타 정책·DB·패키지는 그대로다. 기기의 터치·렌더링 확인은 별도로 필요하다.
- 변경 파일 ESLint·diff 검사 통과. 전체 타입 검사는 빌려 쓴 기존 설치의 분석 동의 Prisma 타입·미설치 Expo 패키지 때문에 11개 오류이며, 수정 전 HEAD에서도 동일했다. 전체 lint도 미설치 패키지 경로 오류 4개·기존 hook 경고 1개가 남는다. 기존 하단바 자체 시험은 바뀌지 않은 `~/shell/locked` mock 누락으로 실행이 중단된다.

## 김민에게 — 2026-10-30 · 금윤호(Claude, 윤호 맥북) — 출시 전 베타(투구 3D 만)를 main 에 올렸다 · 네 앱 틀을 고쳤다 · **새 서버 동작은 표에 올려야 한다**

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — JS 만이라 업데이트로 나간다). 금윤호: 대표관리자 말고는 투구 3D · 홈 · 설정 · 내 정보만, 나머지는 회색 + 자물쇠(누르면 '준비 중인 기능입니다.').
**10-30 부터 코드 기본값이 베타다**(`lib/release-access.ts RELEASE_STAGE_DEFAULT` — Vercel 변수가 안 들어가 바꿨다). 끄려면 그 값을 `'released'` 로 올리거나 Vercel 변수 `RELEASE_STAGE=released`. 지금 단계는 `/api/release-stage`. 설계 · 접근 표 · 되돌리기는 `docs/designs/pitch-3d-beta-access-impl.md`.
- **켜지면 준관리자(MANAGER)도 일반과 같다** — 구속 측정 · ABS · 관리 업무 · 고객센터도 잠긴다. 역할 · 권한 표는 그대로라 변수를 지우면 예전대로.
- **새로 만드는 서버 동작 · RPC 모듈은 기본으로 막힌다**(베타일 때) — `lib/release-ops.ts` 표에 기능을 적고, 베타에 열 것이면 함수 맨 위에 `allowFeature('pitch3d')` 같은 줄. `npm run release-access:test` 가 registry 의 모든 모듈이 표에 있는지 본다.
- **네 앱 영역 고친 곳**: `native/src/app/index.tsx`(정책 받기 · 잠긴 탭은 판 안 붙임 · 베타면 홈 = `home/beta-home.tsx`, 투구 = `pitch/tab.tsx BetaPitchTab`) · `app/_layout.tsx`(잠긴 화면 딥링크 닫기) ·
  `shell/tab-bar.tsx` · `app/more.tsx`(잠긴 칸 회색 + 자물쇠 — 모양은 새 `shell/locked.tsx`) · `lab/report.tsx`(베타면 훈련 길 숨김) · `lib/rpc.ts`(403 FEATURE_LOCKED_BETA) · 대기열 둘(그 오류는 지우지 않고 남김). 판정은 `shell/release.ts canOpen`.
- 실기기 · 시뮬레이터 확인은 아직 — 금윤호가 변수를 넣은 뒤 일반 계정 폰으로 본다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 타격·투구 첫 화면 정렬)

사용자가 두 첫 화면의 제목 위치·상단 오른쪽 도구·기록 카드 위치와 비율을 맞추고 배포하라고 요청했다. 투구 첫 화면의 로고와 타격 첫 화면의 오른쪽 기록 버튼을 제거했다. 카드 안 기록 버튼과 기록 목록의 입력 기능은 유지한다.
- 제목 34/40, 최소 높이44, 제목 아래16, 거터16, 바깥 최대1120(실제 본문1088), 카드 모서리24·패딩18·간격10·장면150을 맞춘다. 타격의 웹 전용 iPad 거터·스크롤바 폭 차이는 싱커 Expo의 해당 첫 화면에만 덮어쓴다. 큰 글씨와 긴 상태 설명은 높이가 늘어난다.
- 마운드·배트 동작과 기록·판정·DB는 유지한다. 넓은 타격 화면은 투구와 같은 두 칸 기준(본문868 이상, 칸당320 이상)을 쓰며 좁아지면 기존 순서로 쌓인다. 타격의 시스템 글꼴과 제목 줄 높이를 네이티브에 맞췄다.
- 웹/앱 타입·린트, 기존 두 칸24·투구8 검사를 확인했다. 실제 소스+운영 CSS의 브라우저 검수에서 320/390/834/1194 폭의 제목·카드 좌표와 기본 카드 높이가 일치하며 가로 넘침이 없다. 160% 글씨도 제목·카드 시작점이 같고 내용에 따라 높이가 늘어난다. 카드의 기록 버튼→오늘 날짜 폼을 확인했다. 예시 데이터·모의 네이티브 장면으로 검수했으며 실물 iPhone/iPad 검증을 대신하지 않는다. DB·패키지·네이티브 설정 변경 및 받은 뒤 추가 작업 없음.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 싱커 덕아웃 번개 카드)

사용자가 컴팩트 모임 시안의 직접 적용을 요청했다. 싱커 앱 안 덕아웃 첫 화면의 큰 네이비 번개 카드를 작은 흰 정보 카드와 입체 벤치로 바꾸고 '번개 전체' 길을 추가했다. 별도 덕아웃 웹·앱, 번개 조회·참가·티켓, DB·패키지는 그대로다.

- 실제 제목·날짜·장소·지역·실력·남은 자리만 표시하며 정원 미입력 때는 자리 수를 만들지 않는다. 참가자는 기존 티켓으로 간다. WebGL 실패 시 기존 정적 벤치가 보인다.
- 웹 타입·변경 파일 린트·덕아웃 검사 158개와 실제 카드의 작은 화면·긴 글·테마·참가/티켓·WebGL 대체를 브라우저에서 확인했다. 아이폰 실기기 확인은 별도다. 받은 뒤 추가 설치나 DB 작업은 없다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 선구안 가이드 제거)

사용자가 존 가이드를 빼고 공을 더 길게 보여 달라고 요청했다. 실시간 가이드·설정 스위치·오른쪽 영역을 제거하고 타석 전체 너비를 사용한다. 공은 고정 시점에서 홈 통과까지 진행하고 180ms 뒤 질문을 띄우며, 중간 가림·질문 시 전체 검은 막을 없앴다. 고정 시야 밖으로 나간 공까지 화면 안에 들어오게 하는 기능은 아니다. 새 관찰 버전 `batter-home-full-1`에서 `observedMs`는 홈 통과까지의 재생 시간이다.

- 배포 확인: 소스 `1325f37f`의 웹 파일이 운영 응답과 일치한다. main 새 런타임 `5fb7e1db…` 업데이트 `ff9a9356`, 기존 설치본 `8562d9d0…` 업데이트 `0b469daa`(실행 40494558729), 이미 TestFlight에 올라간 `2c78c3fd…` 업데이트 `f5edf068`(실행 40494773645)을 각각 내려받아 해시·`batter-home-full-1` 포함·가이드 컨트롤 부재를 확인했다. 후자는 `codex/home-full-compatible-2c78`(dd347874)에서 바닥 파일을 df60c059와 같게 유지하고 2c78 지문을 강제 검사한다. 두 호환 브랜치는 main에 합치지 않는다. 공유 지도 변경과 별도 새 바이너리 작업은 되돌리거나 취소하지 않았다.
- 선택 뒤 공 추적·높낮이·몸쪽/바깥쪽 설명은 유지한다. 옛 보조 표시 기록 필드는 보존하며 새 기록은 `zoneGuide: false`. DB·네이티브 라이브러리 변경 없음.
- 소스 수정 후 `npm run pitch-reading:build`로 두 장면을 같이 갱신한다. 계산 55개·WebKit 7개·타입·린트·장면 일치를 확인한다. 기존 8562 설치본도 아래의 합치지 않는 호환 브랜치에 이 JS 변경을 적용해 게시한다. 실물 아이폰 검증과 구분해서 안내한다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 덕아웃 지도 페이지 · 마커 갱신)

사용자 요청으로 지도에서 변경된 마커만 추가·삭제·이동하고, 관리자 후보 지도에서 사용하지 않는 통계 쿼리를 뺐다. DB 구조·패키지 변경 없음.

- 후보 관리·웹 지도는 100곳씩 이전/다음, 아이폰은 '장소 더 보기'로 페이지를 이어 붙인다. 공개 지도는 연습장·레슨장을 각각 페이지당 최대 100곳 읽는다. 화면에 표시한 페이지/누적 건수를 안내하고, 검색·필터는 전체 자료에 적용한다. 목록이 바뀌는 중에는 페이지가 이동할 수 있어 새로고침하면 다시 처음부터 읽는다.
- `/api/places?page=1`은 `page`, `hasMore`를 함께 돌려준다. `page`가 없는 기존 앱에는 모든 페이지를 합쳐 주어 설치된 옛 버전에서 장소가 잘리지 않는다. 후보는 모든 페이지 요청마다 대표관리자 권한을 확인한다.
- iOS 카카오 SDK의 마커 삭제 완료 콜백을 기다린 뒤 바뀐 점만 추가한다. 키 변경·추가·삭제는 가상 1,000개, API는 가상 후보 2,401개 및 공개 722개와 이전 앱·비관리자 접근을 시험했다. Swift는 실제 카카오 SDK + 대체 Expo 정의로 타입을 확인했고, 앱 타입·린트와 웹 타입·린트도 확인했다. 아이폰 실기기에서 지도·페이지 더 보기·빠른 필터 변경과 체감 속도는 별도 확인이 필요하다.
- Swift 바닥 코드가 바뀌므로 덕아웃은 새 TestFlight 빌드가 필요하다. 지도에는 현재 페이지(아이폰은 불러온 페이지들)만 표시된다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 싱커 가독성·문구)

사용자가 검토 결과대로 이 세션에서 직접 수정을 요청했다. 운동명·처방·주의점의 위계를 높이고, 암케어·라이브러리의 운동/드릴 설명은 원문의 제목·단계·주의 구역을 구분해 표시한다. 원문·처방 수치·판정 규칙은 변경하지 않는다.
- `native/src/shell/instruction-text.tsx`와 `lib/instruction-blocks.ts`를 공통으로 사용한다. 모든 구역을 표시하며 설명을 요약하거나 주의사항을 접지 않는다. 숫자·단계·원문 보존 검사는 `node scripts/native-instruction-selftest.mts`.
- 운동 카드의 미리보기·별은 하단 조작 영역으로 옮겨 이름과 세트·횟수의 폭을 확보했다. 홈의 긴 메모는 전체 보기/접기, 투구 목록 요약과 라이브러리 이름은 잘림을 줄였다.
- 투구 팔 상태를 키우고 주의·위험 근거는 기본으로 펼친다(같은 날짜·수준·설명에서 접기 선택 유지). 작은 화면의 큰 글씨에서는 상단 그림과 값을 위아래로 표시하고 최근 기록의 장식 표지를 숨겨 수치 공간을 확보한다. 마운드 동작·홈 연출은 유지한다.
- 버튼·빈 상태·오류의 불필요한 설명을 줄였다. 싱커 안 덕아웃 홈의 제목·기록 요약과 타격 홈 요약·기록 버튼의 읽기 크기도 조정했다. 별도 덕아웃 홈과 선구안 훈련 엔진은 변경하지 않았다.
- DB·패키지·네이티브 설정 변경 및 받은 뒤 추가 작업 없음. 웹/앱 타입, 앱 린트, 변경 웹 파일 린트, 기존 홈43·투구8·목록13개와 설명 보존 검사를 확인했다. 실제 소스를 사용한 RN Web 검수는 작은 화면·160% 글씨·라이트/다크/네이비와 메모·완료 체크·설명 펼치기를 확인했으나, 예시 데이터·모의 아이콘을 사용하므로 실물 앱의 터치·성능 검증을 대신하지 않는다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 선구안 홈 통과·높낮이)

사용자가 볼/스트라이크·높낮이가 어렵고 공을 더 끝까지 보게 해 달라고 요청했다. 폰의 기본 존 가이드는 홈 통과까지 실제 속도로 진행하며 현재/실제로 통과한 좌표만 표시한다. 공이 타석 시야를 벗어난 끝 구간은 옆 가이드에서 보고, 통과 후 180ms 위치를 확인한 뒤 답한다. 시선 고정. 시작 화면에서 가이드를 끌 수 있으며 이전 관찰 방식과 기록을 구분한다(`zoneGuide`, `guideVersion`, `home-crossing-1`). 구종·판정색은 답한 뒤에만 표시한다. 새 판정 규칙·구속·DB·네이티브 의존성 변경 없음.

- 배포 메모: 지도 Swift 구현 변경으로 main의 네이티브 런타임은 `2c78c3fd…`다. 기존 설치본 `8562d9d0…`에도 이번 JS를 전달하려고 `codex/home-guide-compatible-8562`(422cb096)를 별도로 게시했다. 이 브랜치는 **main에 합치지 않는다**. 네이티브 구성은 기존 8562 설치본과 바이트가 같으며, CI에서 계산된 런타임이 정확히 8562일 때만 게시한다(실행 40491267285). 기존 설치본용 업데이트 `4b4010c5` 게시·다운로드를 확인했다. main의 새 런타임 배포와 지도 구현은 되돌리지 않았다.
- 결과에 높은/낮은 볼·몸쪽/바깥쪽·걸친 경계·존 안의 높낮이를 보여 준다. 가로 화면에서 결과 설명이 숨던 문제, 두 번째 공의 기록에 추적 카메라가 남던 순서, 준비 문구의 투수 가림, 568×320 시작 버튼 잘림, 답한 재생 중 앱 복귀 상태도 수정했다.
- 소스 `packages/pitch-reading` → `npm run pitch-reading:build`로 웹/앱 장면을 같이 갱신한다. 계산 55개와 WebKit 7개, 타입·린트·장면 일치를 확인한다. 실물 iPhone에서 완전 검증했다고 표현하지 않는다. 공유 DB에 적용할 변경이나 받은 뒤 할 일 없음.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 덕아웃 지도 성능)

사용자가 실제 덕아웃 배포를 요청해 카카오 지도의 마커 처리를 개선한다. 아이폰은 많은 장소를 LodLabelLayer로 한 번에 추가하고 선택된 장소만 별도 레이어에서 바꾼다. 지도를 멀리 보면 겹친 일부 점이 숨겨질 수 있지만 목록 선택은 유지한다. PC 웹도 선택 전후 두 점만 다시 칠한다. DB·패키지 변경 없음.

- 덕아웃 아이폰 수동 빌드에는 `KAKAO_NATIVE_APP_KEY`가 전달되지 않아 지도가 안 뜰 수 있었다. `.github/workflows/ios-native.yml`의 덕아웃 작업에도 기존 GitHub Secret을 넘기고 prebuild 결과를 검사한다. 키 값은 저장하지 않는다. 덕아웃은 별도 TestFlight 빌드가 필요하며 main 푸시는 싱커 자동 빌드도 실행한다.
- 앱 타입·린트, 웹 변경 파일 린트, 실제 카카오 iOS SDK 2.12와 대체 Expo 정의를 사용한 Swift 타입 검사를 통과했다. 실기기 지도 표시·확대·선택과 렉 개선 폭은 아직 측정하지 못해 TestFlight 확인이 필요하다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 투구 홈 최초 개선안 적용)

사용자가 최초 개선안을 확정하고 이 세션에서 직접 수정·배포를 요청했다. 투구 홈의 오늘 카드·최근 기록·주간 요약을 정리하고, 상단 카드의 장난스러운 안내 문구 없이 미니 마운드만 유지한다. 카드 바로 아래는 구속 측정 → ABS → 동작 분석이며 ABS는 기존 권한 조건과 카메라 모드 연결을 사용한다.
- 화면 코드만 변경. DB·패키지·네이티브 런타임 변경이나 받은 뒤 추가 작업 없음. iPad 배치·기존 투구 하위 화면 네 곳의 진입·날짜 갱신/늦은 응답 보호는 최신 main과 합쳐 보존했다.
- 홈에서 쓰지 않는 영상 썸네일 준비는 기록 탭에서만 실행한다. 최근 기록은 미래를 제외하며 실제 휴식 기록만 휴식으로 표시한다.
- 실제 부품의 라이트·네이비·320px 큰 글씨 정적 렌더링과 날짜/반응형/이동 검사를 확인했다. 정적 브라우저 검수는 실기기 React Native 터치·성능 검증을 대신하지 않는다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 타격 연습 기록 · 운동 영상)

사용자 승인으로 타격 첫 화면과 운동 영상 카드 넘김을 적용한다. 공유 DB는 `20261027220000_hitting_sessions` 적용 전에 백업했고, 새 `HittingSession` 표만 추가했다. **받은 뒤 `npx prisma generate`가 필요하다.**

- 새 연습 기록은 스윙 수 미입력(null)과 실제 0을 구분하고 요청 ID로 재전송 중복을 막는다. 기존 `HittingLog`의 필수 숫자·기록·영상은 그대로 두며 두 표를 날짜순으로 보여준다. 기존 숫자가 있는 기록을 미입력으로 바꾸지는 못한다.
- 이전 웹 코드는 새 표의 기록을 보여주지 못한다. 롤백 시 확인이 필요하다. 타격은 앱 웹뷰이므로 웹 배포가 필요하며 선구안 훈련 엔진과 화면은 손대지 않았다.
- 타격 안 운동 영상은 실제 라이브러리 최신 영상 카드와 기존 전체 라이브러리를 연결한다. 타격 기록·영상 카드 브라우저 검사와 웹 타입·린트, Prisma 검증을 통과했다. 실제 아이폰에서 확인하지는 않았다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 아이폰 선구안 화면 잘림)

사용자 iPhone 15 Pro Max에서 화면이 잘려 공을 읽을 수 없다는 보고를 받아 폰 표시를 수정했다. 물리 화면 창으로 세로 시야가 약 11°가 되던 것을 폰 전용 고정 구도 48°와 최소 공 표시 5px로 변경한다. 이 모드는 실제 시야·크기 1:1 재현을 주장하지 않는다. 비행·시간·제구·판정 계산·눈 위치는 그대로이며 비행 중 카메라는 움직이지 않는다. 표시 버전은 `phone-fit-1`이며 옛 기록을 재채점하지 않는다.

- JS 화면 업데이트만. DB·네이티브 패키지·앱 방향 설정 변경 없음. `packages/pitch-reading`의 소스를 고친 뒤 뿌리 `npm run pitch-reading:build`로 public HTML과 native JSON을 같이 올린다.
- 계산 검사 53개(폰 1,024구 × 3화면, 최소 가장자리 여유 약 8px 포함), 실제 WebKit 렌더러·앱 연결 검사 2개, native 타입·린트와 장면 일치를 확인한다. 로컬 iOS 시뮬레이터 부팅 지연으로 완전한 Expo 앱 검사는 끝내지 못했다. 실물 15 Pro Max에서 해결됐다고 단정하지 말고 사용자의 확인을 받는다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 선구안 훈련 가로 화면)

사용자 요청으로 공 읽기를 **선구안 훈련**으로 바꾸고 타자 눈 위치·시선 모두 고정했다. 공 추적은 결과에서만 투수→홈 시점으로 보여 준다. 싱커의 실제 테마·대비 팔레트를 전달하며 가로 조건 선택, 투구 중 조작부 숨김, 44pt 이상 답변, 간결한 결과·내역으로 변경했다. 공 크기·1× 속도·구질 엔진·DB는 바꾸지 않았다. 고정 화면 밖으로 나가기 직전에 관찰을 끝내며 이전 자동 시선 기록은 구분해서 유지한다.

- `native/`에서 `npm ci` 필요(`expo-screen-orientation ~58.0.3` 추가). 앱 `orientation: default`, 초기 방향은 세로, `/pitch-reading`만 가로 잠금이며 다른 경로는 기존 세로다. **새 TestFlight 바이너리가 필요**하며 기존 앱 재실행만으로 가로 기능이 생기지는 않는다. iPad 창처럼 시스템이 회전을 거절하면 가로 안내와 돌아가기를 보인다.
- 장면 수정은 `packages/pitch-reading` 소스에서, `npm run pitch-reading:build`로 웹 HTML·앱 JSON을 같이 갱신한다. 앱 헤더는 투구 중·결과 시트 위에서는 숨겨 겹치지 않는다.
- 계산 51개, 기기 크기·장면 일치 검사, 웹 이동 49개, 웹·앱 타입/린트, 가로 UI 및 고정 카메라의 Chromium/WebKit 검사를 수행했다. 브라우저는 실물 아이폰의 회전·성능 검증을 대신하지 않으며 사용자가 TestFlight에서 확인할 예정이다.

## 금윤호에게 — 2026-10-27 · 김민(Codex, 공 읽기 아이폰 배포)

사용자 요청으로 타격 홈의 공 읽기(`/hitting/read`)를 정식 앱 전용 화면(`/pitch-reading`, BullpenNative/12)에 연결해 배포한다. 새 네이티브 패키지·DB 변경 없음. 기존 트레이닝 바로가기와 현재 배포본의 화면/하단바를 유지한 채 공 읽기 카드만 더했다.
- 웹/앱은 같은 오프라인 장면을 사용한다. 소스는 `packages/pitch-reading`, 갱신은 그 폴더에서 `npm ci` 후 저장소 뿌리 `npm run pitch-reading:build`. 생성된 public HTML과 native JSON도 함께 올려야 한다.
- 기기별 화면 크기, 실제 속도 접근, 부분 자동 시선, 양손 네 구종을 적용했다. 결과는 앱의 기존 로그아웃 시 정리되는 기기 캐시에 저장한다. 일반 화면에 시점 조절은 없다.
- 단위 51개, Chromium 24개와 수정 구간 재검사, WebKit 3개, 웹/앱 타입·린트, iOS 번들 생성을 확인했다. 물리 아이폰에서의 체감 확인은 사용자가 할 예정이며 이미 검증됐다고 표현하지 않는다.

## 금윤호에게 — 2026-10-27 · 김민(Claude) — 싱커 앱 안의 덕아웃을 싱커 겉모양으로 · 네 덕아웃 공용 부품 · globals.css 를 고쳤다

받은 뒤 할 일 없음(DB · 패키지 · 앱 바닥 그대로 — 웹 배포만). 김민: "싱커에서 덕아웃 탭으로 가면 같은 앱 안에서 활동 공간만 바뀐 느낌, 덕아웃 이름 · 정체성은 그대로".
**덕아웃 웹 · 덕아웃 앱은 바뀌지 않게** 서버가 가린 얼굴(`lib/app-env.ts surfaceOf`)로만 갈랐다.
- 틀: `DugoutShell` 의 `sinkerApp` 칸 → `surface`(layout 이 넘김), 바깥에 `data-surface`.
- `globals.css`: 덕아웃 초록 덮어쓰기 · 늘 채움 아이콘 규칙을 `:where([data-brand='dugout']):not([data-surface='sinker-app'], [data-surface='sinker-app'] *)` 로 — 싱커 앱 안은
  싱커 색(행동 #0070c9 · 링크 글자 · 회색 바탕 · 흰 카드, native design-tokens 기준). 덕아웃 초록은 로고(DugoutMark, --color-dugout)에만. 새 블록 '싱커 앱 안의 덕아웃':
  칩 44(`chipClass` 에 `dugout-chip`) · 바로가기 타일은 흰 알약 한 줄(`ShortcutTiles` 의 `data-shortcuts`) · 제목 표시(`data-dugout-title` · `data-dugout-section`) ·
  바탕에 놓인 `divide-y border-y` 목록은 흰 카드 · 화면 안 '‹ 뒤로' · 위치 줄 숨김(`data-page-back`) · 채팅 틀 높이(`data-chat-shell`).
- 위 막대(`dugout-topbar.tsx` slim): 하위 화면은 왼쪽 '‹ 뒤로'(화면의 BackLink 가 적은 곳, 없으면 `sinkerBackOf`). **덕아웃의 BackLink 는 휴대폰에서 본문 줄이 숨는데
  덕아웃 막대가 안 읽어 앱(싱커 · 덕아웃 둘 다)에서 뒤로 단추가 없었다** — 싱커 앱만 고쳤다. 덕아웃 앱도 같은 증상이니 네가 정해 줘.
- 홈: 싱커 앱이면 `components/dugout/sinker-dugout-home.tsx`(오늘 기록 공유 · 최근 레슨 · 커뮤니티 · 레슨/연습장 · 추천 코치) — 큰 로고 · 아이콘 줄 · 두 칸 스크롤 없음. 웹 · 덕아웃 앱 첫 화면은 그대로.
- 레슨 틀(`lesson-frame.tsx`): 보이지 않는 BackLink(막대가 읽음) · 휴대폰 머리 `data-lesson-mhead` · PC 머리를 `data-lesson-head` div 로 감쌈. 로딩(`app/(dugout)/loading.tsx`)은 덕아웃 카드 모양으로.
- `lib/sinker-dugout.ts`: `/me/community`(내 활동) 열음 — 막혀 '이 화면은 덕아웃에서'가 떴다. `/me/payments` · 장터 · 결제는 그대로 막음.
- `dugout:test` 108 통과(경로 허용 · data-surface 시험 더함, 10-26 내 커밋들이 깨뜨린 셋 — DUGOUT_APP_OPEN · 후보 팝업 · 앱 후보 창 — 도 맞춤).
  헤드리스(싱커 앱 이름표 · 390 · 820, 라이트 · 다크 · 네이비)로 봤다. **실기기 · 로그인 화면(채팅 · 기록 카드 · 키보드)은 아직.**

## 금윤호에게 — 2026-10-26 · 김민(Claude, 커뮤니티 세션) — 커뮤니티 운영 보완 · **받으면 `npx prisma generate`** · 네 로그인 폼 · 검색 · 마이를 조금 고쳤다

받은 뒤 할 일: **`npx prisma generate`** — 마이그레이션 `20261026230000_community_ops`(더하기만: 커뮤니티 글 · 참가 · 대화 · 신고 칸 몇 개, 새 표 `CommunitySave` · `CommunityModeration`).
공유 DB 에는 이 푸시의 Vercel 빌드(`prisma migrate deploy`)가 건다 — 손으로 걸지 않았다. 직전 백업 `db-2026-10-26-14-16.json`. 옛 코드도 그대로 돈다.
김민: "덕아웃 커뮤니티 개선(싱커 기록 공유는 빼고)". 무엇을 바꿨는지는 `docs/designs/dugout-community.md` '5단계 운영 보완'.
- **네 영역 고친 곳(작게)**: `app/login/auth-form.tsx` — 웹 가입의 '학부모 · 팬 · 코치'가 `accountType` 을 안 보내 선수 가입으로 가서 생년월일에 막히던 것(`MEMBER` 를 보냄),
  가입에도 `?next=`. `app/actions/auth.ts` 선수 · 덕아웃 회원 가입 뒤 next 로. `proxy.ts` OPEN 에 `login`(휴대폰 브라우저 로그인 · 가입, 싱커 화면은 그대로 막힘).
  `app/(dugout)/search/page.tsx` 글 링크를 로그인 없이 상세로 · `lib/search.ts` 내가 막은 사람 글 빼기. `app/(dugout)/me/page.tsx` '커뮤니티 활동' 줄 하나. `components/icon.tsx` 아이콘 셋.
- 덕아웃 위 막대의 '로그인'은 next 없이 간다 — 지금 보던 주소를 붙이면 휴대폰에서도 로그인 뒤 제자리로 온다(네 `dugout-topbar` 몫, 원하면 같이).
- `npm run dugout:test` 실패 3개(덕아웃 앱 `/login` 정규식 · `@modal/(.)manage/places` 머리 · 수집 후보 화면)는 이 작업 전부터다.


## 금윤호에게 — 2026-10-26 · 김민(Codex, 체크인 야구 유니폼 일러스트 적용)

사용자가 시안을 확인한 뒤 "좋아 이대로 수정해줘"로 적용을 요청했다. `components/checkin-flow`의 그림·표시 문구만 수정한다. 체크인은 앱 안에서도 이 공통 웹 화면을 사용하므로 웹 배포로 반영한다. DB·API·네이티브 런타임·저장 점수·추천 규칙은 변경하지 않는다.
- 컨디션 그림을 실제 싱커 로고(`components/logo.tsx`의 MARK_PATH/MARK_VIEWBOX 재사용)가 들어간 밝은 블루 야구 모자·상의, 흰 바지·스타킹·스파이크로 바꿨다. 자세와 표정은 다섯 단계로, 수면 그림도 같은 인물 스타일로 정리했다. SVG라 외부 이미지 요청·3D 엔진·새 패키지가 없다.
- `condition-visual.ts`: 표시 전용 1–2 많이 힘듦 / 3–4 안 좋음 / 5–7 보통 / 8–9 좋음 / 10 아주 좋음. 기존 conditionBand(1–4/5–7/8–10), 통증 확인 문턱은 그대로다. steps는 점수를 그림에 전달하고 큰 표시·슬라이더 읽기 문구·범례를 같은 다섯 단계로 맞춘다. 미선택은 여전히 '아직 안 고름'이다.
- 장식 그림은 접근성 읽기에서 제외, 슬라이더는 기존 키보드·포인터 조작을 유지한다. SVG ID는 useId로 나누고 동작 줄이기에서는 크로스페이드를 끈다. 수면 범례의 기존 간격도 유지했다.
- 확인: 전체 웹 tsc(noEmit)·수정 세 파일 ESLint·diff 검사 통과. 실제 ConditionStep/SleepStep를 SSR로 그려 10개 점수의 단계/입력, 미선택, 기존 conditionBand, 원본 로고, 수면 다섯 값과 SVG ID 중복을 확인했다. 브라우저의 라이트·네이비 시안도 확인했다. **물리 아이폰·아이패드에서 체크인 전체 저장 흐름 확인은 미실시.**

## 금윤호에게 — 2026-10-26 · 김민(Claude, 싱커 앱 아이패드 화면 구성) — 배치 기본 · 홈 · 선수단 · 투구 기록 · 3D · 스윙 · 영양 · 오늘 운동 · 더보기를 고쳤다

받은 뒤 할 일 없음(DB · API · 패키지 그대로, 화면 코드만). 김민: 아이패드 UI/UX · 전체 화면 구성 개선(기준 761b2b67). **아이패드 실기기 · 시뮬레이터에서 본 것은 없다**
(김민: 시뮬레이터 금지 · 아이패드 없음) — 숫자 판단은 node 시험, 화면 배치는 코드로만 맞췄다. 아이폰(폭 ≤ 440)은 모든 화면이 한 칸이라 차례 · 간격이 예전과 같게 짰다.
- **설정 확인**: app.json 의 portrait 는 아이폰에만 걸린다 — 생성된 Info.plist(`expo config --type introspect`)는 아이패드 네 방향 · `UIRequiresFullScreen` false(분할 화면 · 창 크기 바꾸기).
  앱 안 방향 잠금은 촬영 카메라 화면뿐.
- **① 배치 기본**(`lib/columns.ts` · `lib/layout.tsx`): 두 칸 판단을 창 폭 → **그 칸이 실제로 받은 폭**(onLayout)으로. 기존 기준 자리 그대로(창 900pt = 본문 868pt),
  큰 글씨면 좁은 칸이 320 × 글자 배율 이상이어야 두 칸, 기기 이름으로는 안 가른다. 창보다 좁은 시트(아이패드 그날 창 등) 안에서 두 칸이 억지로 들던 것이 풀린다.
  `TwoColumns` 는 한 칸 ↔ 두 칸에서 View 차례 · 겹을 그대로 두고 스타일만 바꾼다 — 예전엔 모양이 달라 돌릴 때마다 3D · 영상이 새로 붙어 시점 · 재생 자리가 초기화됐다.
  `useColumns` · `columnRow` · `columnCell` 로 화면이 직접 짤 수 있다. 재기 전 첫 장면은 한 칸(좁은 시트에서 두 칸이 번쩍이지 않게).
- **② 홈**: 넓으면 왼쪽 오늘(경고 · 링 · 요약 칸 · 첫날/잘 던진 날), 오른쪽 달력 · 고른 날. 좁으면 예전 차례 · 폭 720. 그날 칸으로 굴리기는 칸 자리를 더해 두 칸에서도 맞다.
- **⑤ 선수단(코치)**: 넓으면 왼쪽 회원 목록(고른 줄 표시 · VoiceOver selected) · 오른쪽 회원 카드(`app/org/member/[id].tsx` 의 본문을 `MemberDetail` 로 떼어 화면과 같이 씀 —
  쓰기 · 권한 · 빼기 규칙 그대로, 빼면 고른 것을 비우고 목록을 새로). 좁으면 예전처럼 회원 카드 화면. 일지 · 숙제 말(TalkToggle) 적던 글은 대상마다 기억(`org/thread.tsx`,
  계정 세대째) — 창 크기를 바꿔 칸이 바뀌거나 화면을 나갔다 와도 남는다. **네 팀 · 레슨장 영역 파일을 고쳤다**(coach.tsx 선수단 탭 · space.tsx 본문 폭 · member/[id].tsx · thread.tsx).
- **③ 투구 기록**: 넓으면 왼쪽 달력/목록 · 오른쪽 고른 날 칸(메모 전부). 목록 줄을 누르면 그날 화면을 덮지 않고 오른쪽에(고른 줄 표시). 좁으면 예전 그대로.
  목록은 나눠 그리기 그대로(새로 전부 그리지 않음). 그날 화면(창) 안 두 칸은 이제 창 폭이 아니라 창이 받은 폭이라 아이패드 시트에서 한 칸.
- **④ 3D · 스윙**: 3D 칸 폭은 왼쪽 칸이 받은 폭, 가로로 짧은 창이면 3D 높이가 화면을 넘지 않게 폭을 줄여 가운데. 스윙 세로 영상은 넓으면 네 칸 · 높이를 화면 안으로,
  가려지면 멈췄다 돌아오면 다시(`usePauseWhenHidden` 를 pitch/video.tsx 에서 내보냄).
- **⑥ 영양 · 오늘 운동**: 영양은 넓으면 머리 위 한 줄, 왼쪽 하루 요약 · 체크인 · 식단 짜기, 오른쪽 끼니 기록. 오늘 운동은 왼쪽 오늘 상태(프로그램 · 알림 · 시작/마침 · 등판),
  오른쪽 운동 목록 · 만들기. 트레이닝 탭(카드 셋)은 짧아 그대로.
- **⑦ 탐색**: 사이드바는 안 넣었다 — 목적지가 다섯 이하라 448pt 알약에 다 들고, 둘을 두면 같은 목적지의 선택 상태가 두 곳이라 어긋날 수 있고 하단바 터치 구조를 다시 짜야 해서.
  하단바는 그대로. 더보기 폴더만 넓은 창에서 한 줄 네 칸 · 최대 460(가로 아이패드에서 세로로 길던 것).
- 확인: native tsc · expo lint 통과, 컴파일 건너뜀 62 → 62, 새 시험 columns 24, 기존 시험 통과, native-outbox 실패 3 은 HEAD 와 같음, `expo export --platform ios` 성공.
- **아이패드에서 볼 것(세로 · 가로 · 분할 1/2 · 1/3 · Stage Manager 창 크기)**: 홈 대시보드 · 선수단 목록 + 카드(고른 줄 · 빼기 · 말 적다가 돌리기) · 투구 기록 달력/목록 + 고른 날 ·
  3D 분석 돌리기(시점 · 영상이 이어지는지) · 스윙 영상 높이 · 영양/오늘 운동 두 칸 · 더보기 폴더 · 큰 글씨(두 칸이 한 칸으로) · 외장 키보드 · 트랙패드 · VoiceOver ·
  라이트/다크/네이비 · 동작 줄이기. 아이폰은 같은 화면이 예전과 같은지.

## 김민에게 — 2026-10-26 · 금윤호(Claude, 윤호 맥북) — 덕아웃 더미 데이터를 공유 DB 에서 모두 지웠다

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로, 줄만 지움). 금윤호: "덕아웃에 들어간 더미데이터 다 빼줘". 백업 `db-2026-10-26-06-39.json`(지우기 바로 전).
- 장터 더미 물건 50개(본문 끝 '[더미 물건]', 금윤호 계정) + 그 사진 107장(저장소 `pitch-videos`). 찜 · 채팅 · 신고는 0이었다. 진짜 물건 '알티스' 하나는 그대로.
- 더미 코치 5명(`Org.dummy`) + 그 예약 23 · 후기 21. 그래서 레슨 코치 목록 · 홈 추천 코치가 지금 비어 있다(공개한 진짜 코치 0명).
- 연습장 · 커뮤니티 글은 원래 0개였다. 다시 채우려면 `scripts/market-dummy-2026-10-25.mjs <이메일> --apply` · 관리자 '코치 관리'의 더미 넣기.

## 김민에게 — 2026-10-26 · 금윤호(Claude, 윤호 맥북) — 장터가 입구(/market)와 결과(/market/browse)로 갈렸다 · 홈에 큰 로고 · 통합검색 · 둘러보기 카드

받은 뒤 할 일 없음(DB · 패키지 · 앱 그대로). 금윤호: "지금 장터 결과 화면은 좋은데 예전 장터를 입구로, 홈은 큰 로고 · 통합검색 · 움직이는 카드".
- **`filterHref` 가 이제 `/market/browse?…` 를 만든다**(lib/market/specs.ts `MARKET_BROWSE`). 품목 · 검색 · 거르기 링크를 새로 만들 때는 이것을 쓴다.
  옛 `/market?category=…` · `?q=…` 링크는 `/market` 이 같은 값으로 결과 화면에 넘긴다(장비 추천 `?guide=1` 만 있으면 입구에 남는다).
- 상세의 '‹ 장터'는 연 목록(결과 · 입구)으로 굴린 자리까지 돌아간다(components/dugout/market-back.tsx — 이 탭의 sessionStorage).
- 홈(PC 포함): 로고 · 통합검색 640 · 둘러보기 카드 줄(components/dugout/home-carousel.tsx, 7초마다 · 멈춤 단추). 홈에서는 위 막대의 찾기 칸이 작은 단추로 접힌다.

## 김민에게 — 2026-10-26 · 금윤호(Claude, 윤호 맥북) — 덕아웃 PC v2(본문 1160 · 홈 진입부 걷음 · 카드 190~220) · 네 커뮤니티 목록 겉모양을 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로). 기준은 `docs/designs/dugout-desktop-layout-v2-plan.md`.
- **바깥 틀**: 위 막대 · 본문이 `.dugout-frame`(globals.css — 본문 min(1160, 화면 − 2 × 거터), 거터 48 · 32 · 24 · 16) 하나. 위 막대 60px. 싱커 틀의 같은 막대는 예비값(72rem)이라 그대로.
- **홈 큰 화면(lg)**: 큰 로고 · 둘째 검색 · 다섯 아이콘 · 띠(`dugout-main.tsx`)가 lg 에서 안 보이고, 두 칸 스크롤 · 막대 숨김도 '손가락 + 폭 1024 밑'만. 휴대폰 · 패드 · 앱은 그대로.
- **네 영역**: `app/(dugout)/community/community-page.tsx` — 큰 화면 읽기 폭 900, 글 줄 두 줄(제목 줄 → 쓴 사람 · 때 · 좋아요 · 댓글), 미리보기 글은 휴대폰만, 빈 화면은 작은 판(`DugoutEmpty compact`). 읽기 · 쓰기 · 주소는 그대로.
- 쪽 제목 26/900 → 24/700, 묶음 제목 20 → 18. 장터 카드는 공용 `LISTING_GRID`(listing-card.tsx)로.

## 김민에게 — 2026-10-26 · 금윤호(Claude, 윤호 맥북) — 아이폰 레이아웃: 탭 막대가 가리는 높이 하나로 · 더보기 굴림 · 자판 위 시트 — 네 앱 틀 · 더보기 · 운동 시트를 고쳤다

받은 뒤 할 일 없음(DB · 패키지 · 바닥 코드 그대로 — JS 만이라 올리면 굽지 않고 업데이트로 나간다). 금윤호: `docs/designs/ios-mobile-layout-claude-prompt.md` 대로, **시뮬레이터 없이 코드로만**.
- **탭 막대 가림 높이**: 새 `tabBarOcclusion(inset.bottom)` · `useTabBarOcclusion()`(`native/src/shell/tab-bar.tsx`) = 알약 60 + max(안전 영역 − 13, 12) — 노치 81 · 홈 단추 72.
  앱 ScrollView 는 바닥 안전 영역을 저절로 안 더해서(RN 기본 never) 홈 · 투구 · 트레이닝 · 영양 판의 `bottom + 24`(49 + 24 = 73)가 막대 윗변(81)보다 작아 끝 8pt 가 깔렸다.
  `app/index.tsx` 가 이제 판 넷에 `bottom={tabBottom}`(가림 높이)을 넘긴다 — 판 쪽 `bottom + 24` 는 그대로. 커뮤니티 · 자료실 판, 투구 비교 고르기 막대도 같은 값. `TAB_BAR_HEIGHT`(49)는 오프라인 판 · 덕아웃 앱이 쓰니 남겼다.
  **웹 `--tab-bar-top`(globals.css 'Expo 앱 탭')도 같은 식** `max(안전 영역 + 47, 72)` — 예전 '안전 영역 + 49' 는 홈 단추 아이폰에서 23 모자라 웹 시트 끝 줄이 막대 밑에 깔렸다.
- **더보기**(`app/more.tsx`): 폴더가 시계 자리 ~ 막대 윗변 사이에만 크고 넘치면 안에서 굴린다(예전엔 높이 한도 · 스크롤이 없어 메뉴가 많으면 '메뉴' 제목 · 내 정보 줄이 화면 밖).
  굴릴 게 있을 때만 폴더 끌어내려 닫기를 끄고 '메뉴' 제목 끌기로 닫는다(둘 다 켜면 두 번 닫혀 밑 화면까지 걷힘). VoiceOver 두 손가락 문지르기로도 닫힘.
- **자판**: `velocity/abs/batter-chip.tsx` 신장 시트를 KeyboardAvoidingView 로 — 숫자 자판(autoFocus)이 입력칸 · '넘어가기'를 통째로 덮었고 숫자 자판엔 완료 키가 없었다.
  `workout/sheets.tsx` 의 fit(투명 Modal) 갈래도 같은 한 가지 길로(지금 fit 시트엔 입력이 없어 예방).
- **못 본 것**: 화면은 하나도 안 봤다(시뮬레이터 금지). 폰에서 볼 것 — 홈 · 투구 · 트레이닝 · 영양 맨 끝까지 내려 막대 위 여유 · 관리자 계정 더보기(굴림 · 제목 끌어 닫기) · ABS 다음 타자 직접 입력.


## 금윤호에게 — 2026-10-26 · 김민(Codex, 메커니즘 재측정 비교 4단계)

- 사용자가 4단계 배포를 승인했다. 최신 main과 합쳐 웹·싱커 앱 화면 업데이트로 배포한다. 분석 당시 원본/조건과 처방 시작 수치를 보존하고, 본인 재측정 연결·행별 비교 보류·유지/재연습/새 처방 검토를 앱·웹에 연결했다. 상세 계약은 `docs/designs/mechanics-comparison.md`.
- DB 스키마·패키지·엔진 계산 변경 없음. 기존 비공개 영상 폴더에 요청별 `context-{jobId}.json`을 덮어쓰기 없이 저장한다. 기존 `MechanicsProgram.progress` JSON에 `review`, `reviewHistory`, `focusHistory`를 보존한다. 마이그레이션·prisma generate 불필요. 실제 사용자 데이터 변경·GPU 실행 없음.
- 지문은 서버가 읽은 크기+앞뒤 바이트 SHA-256(기존 방식)이며 전체 영상/실제 장면의 정답 검증을 뜻하지 않는다. 연결 시 다시 확인한다. 과거 조건이 없거나 원본/시각을 확인 못하면 추정하지 않고 보류한다. 같은 영상 재계산·버전 차이·낮은 신뢰도·참고 지표·조건 차이·옛 영상 늦은 업로드는 변화 판단에 쓰지 않는다. 한 구 수치 차이를 개선 확정이나 처방 효과로 표현하지 않는다.
- 이전 처방에는 시작 기준을 소급 생성하지 않는다. 사용자가 이후 비교 기준을 등록할 수 있고, 이후에 다시 등록해도 과거 비교 라운드를 보존한다. 처방 교체·종료·프로그램 초기화도 이력 보존. 초기화는 수준 선택을 해제하며 누적 실제 수행을 남긴다.
- 재연습 선택은 현재 단계에서 새 근거부터 확인하고 과거 근거·수행 수는 보존한다. 유지/새 처방 검토만으로 단계나 처방을 바꾸지 않는다. 시작 시 확인한 jobId와 기존 runId, 종료 시 runId를 대조해 지연된 옛 요청이 새 처방을 지우지 못하게 했다.
- 앱 API는 6. 새 비교 모듈과 메커니즘 프로그램 로드·처방 시작/종료/확인만 최소 6이며 기록·완료 5와 다른 기능 최소 1은 유지한다. 웹·앱 JS를 함께 배포해야 한다. 옛 서버 응답은 새 앱에서 안내한다.
- 검증: 새 비교 정책·실제 분석 로더/결과 파서·불변 조건 저장·실제 액션의 권한/작업 변경/재시도/이력 보존·앱/웹 렌더 및 이전 단계 회귀 통과. 메커니즘 3,226개·API 238개·공유 lib 109개 통과, 웹/앱 타입·린트 통과. 실기기/시뮬레이터는 실행하지 않았다. 기존 전체 3D 엔진 어깨 재투영 문턱 실패 1건은 범위 밖이며 이번에 엔진 정확도를 개선했다고 해석하지 말 것.

## 금윤호에게 — 2026-10-26 · 김민(Claude, 싱커 앱 기능 버그 5건) — 커뮤니티 useLoad · 암케어 체크 대기열 · 투구 '오늘' 카드 · 조직 영상 · rpc 를 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로, 화면 코드만). 김민: 검토(기준 7f89b3aa)에서 찾은 5건. **아이폰에서 본 것은 없다** — 아래는 실제 구현을 부르는 node 시험이다.
- **① 앞 계정의 답이 다음 계정 캐시에(useLoad)**: 받아 둔 값에 '답이 온 때'의 세대를 붙여, A 의 늦은 답이 B 의 문의 목록에 보일 수 있었다 → 요청을 시작한 때의 세대 · 번호를
  쥐고(`community/load-core.ts`) 세대가 바뀌었으면 화면 · 받아 둔 값 모두 안 씀, 닫은 화면의 새로고침은 화면에 안 씀. 같은 꼴: 분석 화면 받아 둔 값(시작 때 세대로 고침).
  **지난 2차(cab0c715)에 내가 넣은 rpc 읽기 합치기도 계정을 안 가려, B 가 A 의 가는 중인 읽기(A 쿠키)에 합류할 수 있었다 → 열쇠에 계정 세대를 넣었다.**
- **② 암케어 체크 대기열(`armcare/outbox.ts`)**: 옛 코드로 재현 — B 가 같은 운동 · 날을 체크하면 A 의 못 보낸 체크가 사라짐, A 를 보낸 답이 B 의 체크까지 뺌. 이제 '같은 체크'는
  계정까지 같아야 하고, 보낸 뒤에는 실제로 보낸 그 줄(같은 객체 — 보내는 사이 다시 담은 새 판은 남음)만 뺀다. 계정 모르는 옛 줄은 지우지도 아무 계정에 붙이지도 않고 예전처럼
  누구로든 보낸다. 화면은 `checkOutbox.visible`(지금 계정 것 + 옛 줄)을 본다 — `snapshot` 은 전체 그대로(옛 시험이 그것으로 남은 줄을 본다).
  남는 틈: 보낼 줄을 고른 순간과 실제 요청 사이에 계정이 바뀌면 그 한 줄은 새 계정 쿠키로 갈 수 있다(아주 짧다 — 고르기 직전에 계정을 다시 보는 것까지만).
- **③ 자정 뒤 '오늘 기록'이 어제 화면**: 카드가 어제 값을 쥐고 `data.today` 로 갔다 → 날짜가 바뀌면 새로 받고, 새 값이 오기 전에는 팔 상태 없이 단추만 · 가는 곳은 늘 지금 today
  (`pitch/today-view.ts`). `usePitchToday` 에 today 의존성, 받아 둔 값은 늦은 앞 요청이 안 덮게. today 는 껍데기가 한국 자정 · 앱 복귀 때 서버에 다시 묻는 값(시험 날짜 그대로).
- **④ 같은 목록의 옛 답이 새 답을 덮음(useLoad)**: 요청 번호로 마지막에 시작한 요청의 답(성공 · 실패 모두)만 화면에, 받아 둔 값은 더 늦은 요청이 둔 것을 안 덮음 —
  돌아옴 + 당겨서 새로고침 겹침 · 저장 뒤 다시 받기 · 인자 A → B → A · 실패 · 성공 엇갈림 시험.
- **⑤ 조직 영상의 죽은 재생 주소**: 경로만으로 앱이 켜진 동안 쥐었다 → 계정 세대 · 범위(코치 조직 / 선수 회원) · 경로마다 20분까지(`org/url-cache.ts` — 서버 주소 수명 60분, 서버가
  같은 주소를 30분까지 돌려줘 받은 주소는 적어도 30분 산다). 재생 중 오류면 새로 받아 그 자리 · 배속 · 재생 중이었나를 이어서, 저절로는 두 번까지 · 그 뒤와 주소 받기 실패는
  '다시 불러오기'를 누를 때만.
- 확인: native tsc · expo lint 통과, 새 시험 check-outbox 16 · load-core 11 · today-card 8 · org-video 11, 기존 web-route 49 · viewport 15 · log-list 13 · read-share 8 · transition 13 ·
  탭 막대 706 · native-api 통과, `expo export --platform ios` 성공. **native-outbox 실패 3 은 HEAD 와 같다** — 운동 세트 대기열이 10-19(ad4e5fb3)부터 'server' 오류를 버리지 않고
  남기게 바뀌었는데 시험은 '여덟 번째에 뺀다'를 기대한다(셋째는 그 여파). 기대값은 안 바꿨다 — 규칙을 정해 시험이나 코드를 맞춰야 한다.
- **폰에서 볼 것**: A 로 문의 목록 새로고침 중 로그아웃 → B 로 목록 · A 로 암케어 체크(비행기 모드) → B 로 같은 운동 체크 → 둘 다 다시 로그인해 보내지는지 · 투구 탭 켜 둔 채
  자정 넘기기(또는 시험 계정 '다음날로') · 조직 영상을 20분 넘게 켜 두었다가 다시 틀기 · 비행기 모드에서 '다시 불러오기'.

## 금윤호에게 — 2026-10-26 · 김민(Codex, 메커니즘 처방 진행 3단계)

- 사용자 승인 범위는 필수/보조 드릴·장비 확인·수행 기준의 요소별 진행이다. 사용자가 3단계 배포를 승인했다. 최신 main과 병합해 웹·싱커 앱 화면 업데이트로 배포한다. DB 구조·라이브러리·영상·3D 엔진 계산 변경 없음. `MechanicsProgram.progress` JSON만 확장하므로 마이그레이션·prisma generate 불필요.
- 새 처방은 `progression.protocol=2026-10-26-skill`로 시작한다. 기초→연결→통합을 요소마다 따로 관리한다. 필수 수행·자가 동작 목표·다음 날 반응, 연결부터 실제 캐치볼 전이가 확인돼도 버튼으로 명시적 전환해야 한다. 횟수로 자동 진행·9회 자동 종료하지 않는다. 이 조건은 앱의 자가 확인 정책이며 Driveline/Tread가 임상 검증한 전환 기준이나 3D 측정 개선으로 표현하지 않는다. 재분석 비교는 다음 4단계 범위다.
- 필수 교정과 선택 보조를 구분한다. 장비가 없으면 필수 누락과 필요한 장비를 알리고 시작·다음 단계 전환을 보류한다. 같은 요소의 다른 운동으로 자동 대체하지 않는다. 동일 동작 묶음에 정의된 도구만 고를 수 있다. 오늘의 메커니즘 장비는 별도 저장해 웨이트 설정을 덮어쓰지 않는다.
- 수행 기록·세션 완료·단계 전환은 별개다. 시작 시 고정한 필수 칸은 장비·부하 변화로 줄어들지 않으며 필수만 모두 하면 보조 생략도 완료된다. 이미 수행한 필수 칸은 재접속·부하 제한 중에도 완료 확인 가능. 수행 중 통증은 입력 수정으로 지워지지 않고 다음 날 통증도 유지한다. 다음 날의 증상 날짜와 뒤늦은 입력 날짜를 구분한다.
- 이전 처방은 자동 변환하지 않는다. 현재 리포트 기준으로 저장된 이전 진행은 사용자가 기초 또는 이전 단계에서 재확인하도록 선택한다. 누적 횟수·실제 수행·이전 단계 정보는 보존하고 새 단계 증거는 새로 확인한다. 그보다 오래된 리포트는 현재 판정 기준의 리포트부터 확인한다. 손상된 진행은 자동 9회 방식으로 돌아가지 않고 보류한다.
- 앱 API는 5. 메커니즘 로드·기록·완료·처방 시작·새 진행 동작 및 3D 상세만 최소 5. 그 외 기능의 공통 최소 1 유지. 새 앱이 이전 서버 응답을 받으면 안내하며 플레이어를 열지 않는다. 배포 시 웹과 앱 JS를 함께 반영해야 한다.
- 검증: 새 순수 진행 정책·메모리 DB에서 실제 서버 액션·앱/웹 진행 및 수행 입력 렌더·리포트 정책/렌더 회귀 통과. 기존 메커니즘 3,226개·앱 API 229개·공유 lib 108개 통과. 웹/앱 타입 검사와 린트 통과. 운영 계정에 테스트 쓰기 없음. 물리 아이폰의 터치·실사용 확인은 수행하지 않았다. 기존 전체 3D 엔진 검사 실패 1건(어깨 재투영 3% 문턱)은 이번 수정 대상이 아니며 엔진 정확도를 개선했다고 해석하지 말 것.
- 검사 실행: `node --import ./scripts/alias-register.mjs scripts/mechanics-progression-test.mjs`, 같은 실행 방식으로 `mechanics-record-test.mjs`, `mechanics-input-test.mjs`, `mechanics-progress-render-test.mjs`, `pitch-report-policy-test.mjs`, `pitch-report-render-test.mjs`.

## 금윤호에게 — 2026-10-26 · 김민(Claude, 화면 전환 2차) — 바로 밑 1차 글에 이어서 · 앱 틀 · 하단바 · 탭 판 · 영상 · 목록 · rpc 를 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로, 화면 코드만). 김민: 후속 검토(기준 b95fec44)에서 찾은 8가지. **아이폰 · 시뮬레이터에서 본 것은 없다**(김민: 과부하로 시뮬레이터 금지) —
아래 숫자는 node 시험의 부른 횟수 · 계산 시간이고, 실제 입력 지연 · 프레임 저하 · 긴 JS 작업은 재지 못했다.
- **코드로 재현 → 고침**: ① 웹 이동 짝짓기(`shell/web-route.ts`) — '/videos' 다음 '/videos?view=log' 를 보내고 마지막 답만 오면 stale + 기다림이 남던 것,
  A → B → A 에서 마지막 A 만 오면 남던 것. 이제 마지막 요청부터 · ? 값이 꼭 같은 것부터 맞추고, 모르는 주소(돌려보냄 · 판의 지난 주소 · 웹 안 이동)는 웹이 보이는 곳을 따르고,
  마지막 답이 온 뒤 2초 동안 건너뛴 요청의 늦은 답만 무시(시험 28 → 49). 요청 번호를 웹 다리에 싣는 길은 안 썼다(웹은 어느 이동이 지금 주소를 낳았는지 모르고, 사이트 · 앱이 따로 배포됨)
  ② `whenStill` 이 끝 알림 없이도 1초에 돌던 것(고치기 전 코드로 돌리면 1005ms) → 시작 알림을 받은 넘김은 끝 · 취소(gestureCancel) 알림까지 기다리고, 알림이 하나도 없으면 grace 뒤,
  끝 알림을 잃은 것만 4초 뒤 잊음(`useScreenSettled` 도 같은 규칙). 4초 넘게 쓰다 멈춘 손가락은 가를 길이 없다.
- **고침(전후 횟수)**: ③ 같은 읽기 합치기를 `lib/rpc.ts` 안에(이름이 load · fetch · get 인 읽기 — `lib/read-share.ts`) — 겹친 같은 요청 N번 → 1번, 가는 중에 쓰기가 끝났으면 새로.
  `useScreenData` · 커뮤니티 `useLoad` 는 돌아올 때 새로 받기를 움직임 뒤로 · 가려진 화면은 앱이 앞에 와도 안 받고 '옛 값' 표시만 · 늦은 앞 답이 새 답을 덮지 않게 · 답 그리기는
  움직임 뒤(`afterMotion`), 분석 화면도 답 그리기만 뒤로. 홈 탭은 다른 판이 보이는 동안 앱이 앞에 와도 안 받는다.
  ④ 탭 판 미끄러짐 · 웹 ↔ 앱 판 · 더보기 폴더도 '움직이는 중'으로 적어(`beginMotion`) 새로 받기 · 판 붙이기 · 영상이 그 뒤에 돈다. 탭이 보일 때 새로 받기(`useOnTabActive`)도 미끄러짐 뒤, 빨리 다른 탭으로 가면 그만둠.
  ⑤ 그날 영상: 굴릴 때마다 모든 카드가 위치를 재던 것(영상 20 × 굴림 10 = 200번) → 붙을 때 · 배치가 바뀔 때만 내용 기준으로 재고 굴림은 셈만(20번 + 0) · 가까운 순으로 하나씩 ·
  재생기 4개까지 · 두 화면 밖은 놓음(재생 자리 · 배속 · 측정 그림은 기억해 되살림, 전체 화면 · 측정 중은 놓지 않음) · 가려지거나 다른 탭이면 멈췄다 돌아오면 다시(`pitch/viewport.ts`).
  ⑥ 투구 기록 목록: 찾는 중(달 모두 펼침) 첫 그림 3,000줄 → 40줄, 나머지는 40줄씩 움직임 사이사이 · 그린 줄의 그림(썸네일)만 · `LogRow` memo · 달마다 배열 통째 복사 → push
  (묶기 계산 자체는 원래도 작다 — 0.48 → 0.20ms). 가상 목록(FlatList)은 안 함 — 탭 ScrollView 안이고 큰 글씨면 줄 높이가 달라 날짜로 가기 · 굴린 자리가 흔들린다.
  ⑦ 탭 판: 옆 판은 240ms 미끄러짐 그대로, 둘 넘게 떨어진 판은 바로 바꿈(사이 판이 휙 지나가지 않게), 웹 ↔ 앱 판은 160ms 옅어지며. 쌓인 화면 · 창은 Stack 기본 그대로.
  ⑧ 하단바: 손가락 처리에서 공유 값을 JS 로 읽던 것(움직일 때마다 1번 · 놓을 때 2~3번 — UI 스레드에 동기로 묻는 호출) → JS 거울(ref)로 0번. 입력 면 · responder 구조는 그대로.
- 확인: native tsc · expo lint 통과, 컴파일 건너뜀 57 → 57(고친 파일 모두 컴파일), 시험 web-route 49 · viewport 15 · log-list 13 · read-share 8 · transition 13 · 탭 막대 706 ·
  native-api 통과, native-outbox 실패 3 은 HEAD 와 같음, `expo export --platform ios` 성공.
- **폰에서 볼 것**: 탭 연타(홈 ↔ 기록 ?view=log ↔ 타격) 불 · 화면 · 천천히 뒤로 쓰다 그만두기/끝까지(그사이 홈 · 목록이 다시 그려지지 않는지) · 홈 ↔ 영양 바로 바꿈 느낌 ·
  웹 ↔ 앱 판 옅어짐 · 영상 10개 넘는 날 굴리기(재생기 뜨는 차례 · 돌아와 다시 볼 때 자리 · 배속 · 측정 그림 · 전체 화면) · 찾기로 달 모두 펼칠 때 · 날짜로 가기 · 하단바(정지 탭 ·
  연타 · 길게 · 끌어 놓기 · 밖에서 놓기 · VoiceOver) · 동작 줄이기 · 큰 글씨.

## 금윤호에게 — 2026-10-26 · 김민(Claude, 싱커 앱 화면 전환 · 버벅임 점검) — 네 앱 틀(index · tab-bar · tab-pager · more)을 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로, 화면 코드만 — 올리면 굽지 않고 업데이트로 나간다). 김민: "싱커 앱 전체의 화면 전환과 버벅임을 점검하고 수정"(탭 이동 · 하위 화면 · 뒤로 · 창 열고 닫기).
**아이폰에서 터치 · 움직임 · 성능을 본 것은 하나도 없다**(시뮬레이터도 안 켬) — 아래 '코드로 확인'은 코드를 읽어 생기는 길을 짚은 것이고, 모의 · 타입 검사 통과를 실기기 확인으로 보지 말 것.
- **코드로 확인한 버그 → 고침**: ① 탭을 A → B 로 빨리 옮기면 A 의 늦은 'path' 알림이 B 를 덮음 → 보낸 이동과 알림을 짝짓는 `shell/web-route.ts`(늦은 옛 답 무시, 시험 `npm run native-web-route:test` 28)
  ② 웹 탭 1.5초 강제 전환(느린 망이면 옛 웹 화면 노출) → 웹이 이미 그 자리면 바로, 아니면 알림까지(못 받으면 `WEB_WAIT_MS` 4초 — 안전망은 남음). 'path' 알림은 Next 가 새 주소를 붙인 뒤라 옛 화면이 아니다(그 화면의 loading 일 수는 있음)
  ③ 껍데기(SiteScreen) · 탭 막대 · 홈 탭 · 영양 탭이 React 컴파일러에서 통째로 빠져 있었다(껍데기 상태가 바뀔 때마다 붙은 판 넷을 다시 그림) → 까닭(손 메모 의존 · 기본 인자 call · `??=` · try/finally)을 걷음, 판 넷은 따로 기억. 앱 전체 건너뜀 61 → 56
  ④ 1.2초에 판 셋을 한꺼번에 붙임 → 하나씩(가까운 판부터 1.2초 · 0.7초 간격, 웹 기다림 · 화면 넘김 중엔 미룸) ⑤ 고정 시간 어림(돌아올 때 400ms · 그날 창 350ms) → 화면 넘김 알림(`_layout.tsx` screenListeners → `shell/transition.ts` whenStill · useScreenSettled)
  ⑥ 그날 화면 영상이 모두 재생기를 만들고 가려져도 계속 돎 → 화면 가까이 온 것만 만들고(`pitch/video.tsx` ViewportWatch), 위에 화면이 쌓이면 멈췄다 돌아오면 다시, 다른 판 · 멀리 굴리면 멈춤
  ⑦ 더보기가 폴더를 먼저 걷고 이동(옛 화면이 보였다 넘어감) → 앱 화면이면 예전처럼, 앱 판 · 이미 그 자리면 알리고 줄어들며 닫기, 웹이면 웹이 그린 뒤 닫기(`destinationOf` · `leaveWhenShown(href, dismiss)` — 기다리는 칸에 돌개, 다른 칸 막음).
  `leaveWhenShown` 기다림 2.5 → 4초(껍데기와 같게), 웹이 이미 그 자리면 바로.
- **재 봐야 하는 가설(코드만 바꿈)**: 투구 기록 목록 — 찾기 · 종류 · 정렬은 `useDeferredValue`, 줄은 `LogRow` 로 떼어 줄마다 기억. 가상 목록은 안 함(탭 ScrollView 안에 있고 날짜로 가기가 measureInWindow 에 기대서) — 기록이 수백 줄인 계정에서 끊기면 그때.
  탭 막대: Pan/Pressable 경합 · 시간 막기는 다시 안 넣었고 responder 그대로, 컴파일만 되게. 터치 처리가 JS 스레드라 JS 가 바쁘면 반응이 늦는 구조는 그대로다. `home/feed.tsx` 는 일부러 끈 린트 규칙 때문에 여전히 컴파일 밖.
- 확인: native `tsc` · `expo lint` 통과, 컴파일 건너뜀 0(고친 12개 파일), 시험 web-route 28 · 탭 막대 706 · native-api 통과 · native-outbox 실패 3 은 HEAD 에서도 같음, `expo export --platform ios` 번들 성공.
- **폰에서 볼 것**: 탭 빠르게 연타(홈 → 타격 → 덕아웃) 불 · 화면 엇갈림 · 첫 실행 뒤 3초 동안 탭 쓸기 · 그날 창(영상 3개 이상) 올라오기 · 굴리기 · 비교 화면 갔다 오기 · 뒤로 쓸다 그만두기 · 더보기에서 웹 메뉴 · 앱 메뉴 열기 ·
  투구 기록 찾기 타이핑 · 탭 막대(정지 탭 · 연타 · 길게 · 끌어 놓기 · 밖에서 놓기 · VoiceOver) · 동작 줄이기 켬.


## 금윤호에게 — 2026-10-26 · 김민(Codex, 3D 판정·처방 분리 2단계)

- 사용자 승인 범위는 측정 신뢰도/검증 수준, 기준상 수치 평가, 운동 시작 단계 분리다. 기준은 `2026-10-26-confidence`(`lib/pitch-3d/v2/report-policy.ts`). 엔진의 수치 계산·문턱·기관 자료 분류는 바꾸지 않는다.
- `ReportItem.measurement`(영상 신뢰도·검증 수준·적용 조건), `assessment`(기준상 수치 위치), `prescriptionEligible`을 분리했다. A?·B는 참고, 낮거나 빠진 신뢰도·비정상 수치는 미판정이며 자동 처방하지 않는다. 숫자가 크다는 이유로 검증 중인 지표를 경계로 축소하지 않는다.
- 새 처방은 경계/고칠 점 모두 기초부터. 새 기준의 실제 세션도 현재 처방 단계보다 높은 대상 요소 드릴을 섞지 않는다. 이전 저장 처방의 구성·진행은 보존하고 카드와 요소별 화면에 이전 기준 안내를 붙인다. 수행 기준에 따른 단계 진행·장비 누락 처리는 다음 3단계 범위다.
- 리포트·목록에 평가/참고/미판정 범위를 반영한다. 하나만 평가 가능할 때 전체 투구가 좋다고 결론 내리지 않는다. 몸통 앞 기울기·착지 때 어깨선/어깨 벌림이 각각 회전/분리/타이밍 전체를 평가하는 수치가 아님을 설명한다. 참고 게이지는 중립 색으로 표시한다.
- 새 처방에 기준 버전을 저장한다. 이전 기준의 요약은 재계산 대상이며 기존 진행 처방은 자동 교체하지 않는다. 앱·웹은 같은 판단과 안내 문구를 사용한다.
- 앱 API는 4. 3D 상세 결과와 새 처방 시작만 최소 4를 요구해 옛 앱의 단계 표시가 새 정책과 어긋나지 않게 한다. 메커니즘 기록 3·그 밖의 공통 최소 1은 유지한다. 신형 앱이 이전 서버 응답을 받는 경우도 안내로 처리한다.
- 검증 결과: 정책·앱/웹 렌더·1단계 기록 회귀 통과. 메커니즘 3,226개·앱 API 208개·공유 lib 104개 통과. 웹/앱 타입 검사와 린트 오류 없음. 전체 3D v2는 377 통과·기존 어깨 재투영 3% 검사 실패 1건(표시 3.0%)이 이전 검토와 동일하게 남는다. 이번 리포트 관련 검사는 모두 통과한다.
- 정책 회귀 검사: `node --import ./scripts/alias-register.mjs scripts/pitch-report-policy-test.mjs`. 실제 앱·웹 컴포넌트 렌더 검사: 같은 명령의 `scripts/pitch-report-render-test.mjs`. 두 검사는 측정 이후의 정책/UI 검사이며 엔진 정확도를 검증한 것은 아니다. DB 구조·운영 데이터 변경 없음. 사용자가 2단계 배포를 승인해 최신 main과 함께 웹·앱 화면 업데이트로 반영한다.

## 금윤호에게 — 2026-10-26 · 김민(Codex, 메커니즘 기록 오류 1차 수정)

- 메커니즘 실제 수행을 투구/반복으로 구분한다. 비투구 드릴은 PitchLog를 만들거나 지우지 않는다. 기존 기록 일괄 정정은 하지 않았다.
- `MechanicsProgram.progress.attempt`에 시작 시 배정·현재 세션 수행·요청 영수증을 저장한다. 같은 날짜의 다른 세션 체크는 재사용하지 않는다. 완료 후 부하 제한이 생겨도 이미 마친 세션은 센다. 남은 드릴은 부분 완료로 명시한다.
- 모든 메커니즘 진행 변경은 사용자별 PostgreSQL transaction advisory lock을 공유한다. 드릴/투구/진도 저장은 한 트랜잭션이며, 실패 시 함께 롤백한다. 지연된 동일 요청도 새 합계를 덮어쓰지 않는다.
- 화면과 서버 모두 `isArmLoaded`로 통증 제한을 적용한다. 기록 후 부하 한도에 도달하면 다음 드릴 전에 중단 안내를 반환한다.
- 앱 API는 3. 최소 공통 번호는 1 유지, 메커니즘 따라 하기 로드·드릴 기록·완료 3개만 최소 3을 요구한다. 새 앱도 구형 서버 응답이면 플레이어를 열지 않고 재시도를 안내한다. 배포 시 웹과 앱 JS를 함께 반영해야 한다.
- DB 구조·라이브러리·3D 처방 알고리즘 변경 없음. `prisma generate`나 마이그레이션 작업 불필요. 사용자가 배포를 승인해 최신 main과 합쳐 웹·새 앱 자동 배포로 반영한다.
- 검증: `scripts/mechanics-record-test.mjs`는 메모리 DB에서 실제 액션을 실행해 동시 저장·재전송·통증·완료·롤백을 검사한다. `scripts/mechanics-input-test.mjs`는 앱·웹 입력의 투구/반복 표시를 렌더링한다. 운영 사용자 데이터에 테스트 쓰기를 하지 않는다. 메커니즘 3,226개·API 193개·공유 lib 103개 검사와 웹/앱 타입 검사·린트 통과.

## 김민에게 — 2026-10-25 · 금윤호(Claude, 윤호 맥북 · 서브1) — 구속 측정 설계안 첫 묶음(작업 A~D) — **네 카메라 모듈(Swift) · capture.ts · velocity.tsx 를 고쳤다 · main 에 올리면 앱이 새로 굽힌다**

받은 뒤 할 일: **DB · 패키지 그대로**(prisma generate 필요 없음). `native/modules/dual-camera/ios/DualCameraCore.swift` 가 바뀌어 **main 에 올리면 ios-native.yml 이 앱을 새로 굽는다**(TestFlight) —
그 전엔 JS 만 받아도 클립에 `hits` 가 없어(옛 모듈) 안내 없이 예전처럼 잰다(조용히 옛 길 — 시도 기록 settings.hitsAvail 0 으로 남는다). 네 설계안 PDF(`sinker-velocity-design-for-yunho-2026-10-25.pdf`)의 첫 묶음대로.
- **작업 A(기록)**: `capture.ts` 가 줄이 차서 버린 공(QUEUE_FULL) · 막 잰 창 안 알림(DUP_WINDOW) · 재는 클립에 합친 알림(MERGED) · 비킨 작업(DROPPED · SUPERSEDED) · 끝내 버린 것(STOPPED)도
  시도 기록으로 남긴다(시도 ≠ 투구 — 세지 말고 되짚는 데). 시도 analysis 에 `settings`(카메라 자리 · 줄자 · 고른 거리 · fps · 화각 · 기울기 · 분석창 · 후보 수) · `versions`(앱 판 · 빌드 · UA · OTA ·
  계산기 엔진 판 · 기능) — `native/src/velocity/attempt-meta.ts`(새). 계산기 `ready` 가 `engine · caps` 를 싣고(`engine-client.tsx ENGINE_CAPS`), 앱 `engine.tsx info()` 로 읽는다.
  **앱 · 시험대가 같은 기록 판정 함수**(`lib/velocity-session.ts screenPitch`) — 네 `session.ts decide()` 는 그 판정을 화면 글로 옮기기만. 시험대 복제 규칙 `app-rules.mjs` 는 지웠다.
- **작업 B(모델 좌표)**: Swift `BallNetTrigger` 가 모델 봉우리를 PTS 열쇠로 10초 쥐고(`recentHits`, 점수 0.1 부터), `makeClips` 가 클립 구간(알림 전후 모두)의 후보를 `DualClip.hits`
  ([클립 시각, x, y, d, 점수] — 세운 화면 비율, 모델 입력 416×736 = 클립 영상과 같은 방향)에 싣는다. `hitsSchema` 1(StartInfo 에도). 앱 `capture.ts netHitsOf` → `MeasureOpts.netHits` →
  계산기가 받을 수 있을 때만(caps.netHits) → `analyze-distance netHits`. **d(모델 크기 머리)는 지름으로 믿지 않고 안내로만** — `net-flight.ts` 에 지름 없는(d ≤ 0) 후보의 연결 길을 따로 두었다.
  Swift 는 SDK 27.1 로 typecheck 만 했다(실기기 · 시뮬레이터 굽기 전) — **좌표 방향(시계 방향 회전) · PTS 대응은 폰에서 오버레이로 봐야 한다.**
- **작업 C(시험대)**: `npm run velocity:bench -- --net=<netseen.json> --modes=app,guided`(안내 vs 기존, 같은 영상) · `--shifts=0.05,0.1,0.2`(분석창 민감도 — 가시 구간 유지 공의 값 차이 2km/h 안 비율,
  잘린 구간 따로) · `--dump=<폴더>` + `scripts/velocity-bench/overlay.html`(원본 위에 빨강 후보 · 주황 이은 길 · 파랑 덩어리 · 초록 궤적). 엔진 보고에 `guided · guidedWhy(no-chain · no-seed · no-flight) ·
  netHits · netChain · seedSource(net · hint · rest)` — 안내가 실패해 옛 길로 가면 출처 · 까닭이 남는다(시도 기록 distance 에도).
- **작업 D(라벨)**: `docs/velocity/redesign/SPEC-labels.md`(공 중심 · 릴리스 · 끝 · 가림 JSON, schema 1) · `labels.mjs` · `--labels=<폴더> --modes=app,label-link`(사람이 찍은 중심을 안내로 = 단계 ②).
  단계 ③(사람이 찍은 중심을 관측으로 고정)은 엔진 입구가 없어 다음 묶음 — SPEC 4절. **라벨은 0구** — 30~50구는 사용자 몫.
- 시험: session-test 36 · engine2-test 106 · 웹 · 앱 tsc 0 · eslint 0 · native-api 모양 갱신(더하기만). **시험대 실행(run.mjs)은 이 맥에 영상 자료가 없어 못 돌렸다** — 가짜 결과로 report · labels 만 확인.
  네 맥(자료 있음)에서 `npm run velocity:bench -- --limit=3` 한 번 돌려 주면 좋겠다. 설계안의 PLAN-pitchlab 결론 셋 수정은 그 문서 머리에 적었다.
## 금윤호에게 — 2026-10-25 · 김민(Codex, 하단바 입력 긴급 수정)

사용자 실기기 영상에서 직전 App Store 하단바의 탭 누락과 과도한 아이콘 굴절이 확인됐다. 앞서 콜백 모의 검사만 통과한 것을 실제 터치 인식 검증으로 간주한 것이 부족했다. **아래 이전 하단바 설명보다 이 수정이 우선한다.**
- `tab-bar.tsx`에서 Pan/Pressable 분산 처리와 100ms 입력 차단을 제거했다. 맨 위의 자식 없는 투명 View가 React Native responder로 터치 시작·이동·끝을 한 경로로 소유한다. 정지 탭도 Pan 활성화 없이 직접 확정하고, 접근성 버튼은 별도로 유지한다.
- 이동은 시작 당시 페이지 좌표 원점을 기준으로 계산하고 마지막 release 좌표로 확정한다. 두 손가락·OS 취소·메뉴/폭 변경은 취소하고, 중복 release는 무시한다. 리렌더·빠른 연속 탭·애니메이션 도중 탭을 다룬다.
- 유리 렌즈를 아이콘 **아래**로 이동해, 영상에서처럼 아이콘이 뭉개져 읽히지 않는 현상을 막았다. 공용 부품이라 덕아웃 앱에도 적용된다. 패키지/바닥 판/DB 변경 없음.
- 타입·Expo 린트·responder/기하 자체 검사와 iOS 번들 생성을 확인한다. 아이폰 실기기 터치/굴절 검증은 이 환경에서 수행하지 못했다. 모의 검사 통과를 실기기 검증으로 표현하지 말 것.


## 금윤호에게 — 2026-10-25 · 김민(Codex, App Store 영상 기준 하단바)

사용자가 제공한 App Store 화면 녹화를 기준으로 공용 네이티브 `shell/tab-bar.tsx`의 터치 동작을 수정했다. 종목별 탭/뒤로 전환은 유지하며 DB·패키지·런타임은 바꾸지 않는다. 공용 부품이므로 덕아웃 앱도 다음 배포 때 같은 동작을 받는다.
- 짧은 탭은 회색 선택판 이동, 누르면 약 1.22×1.46배 렌즈, 드래그는 잡은 위치를 보존한 채 손가락 추적/끝 저항/약한 세로 이동. 지나가는 탭은 색만 미리 보이고 손을 놓을 때 한 번만 화면 전환한다. 밖에서 놓기·시스템 취소·도중 메뉴 변경은 취소한다.
- 렌즈 안에 복제하던 아이콘 가로줄을 제거하고 원래 아이콘 위에 iOS clear GlassView를 겹친다. 기본 알약은 regular 유리, 라이트 비선택 아이콘은 짙은 색이다. iOS 유리 미지원 환경에는 반투명 폴백, 동작 줄이기 설정에는 확대 없이 즉시 선택을 제공한다.
- 지연된 화면 응답 때문에 선택판이 이전 탭으로 튀는 현상, 네이티브/Pressable 이중 입력, 초단기·연속 탭을 처리했다. 현재 탭 재선택은 기존 위로 스크롤 이벤트만 보낸다.
- 수치는 `shell/tab-bar-motion.ts`. 검증: `node scripts/native-tab-bar-selftest.mjs`(실제 콜백/기하 668개 검사), native 타입 검사·Expo 린트·iOS export 통과. 물리 iPhone의 UIKit 굴절·햅틱·스프링 느낌을 영상과 나란히 비교하는 확인은 아직이다. 제공 영상은 저장소에 포함하지 않는다.


## 금윤호에게 — 2026-10-25 · 김민(Codex, 암케어 워밍업 연결 수정)

암케어의 워밍업 보기 버튼이 진행 중인 웨이트 세션 전용 `/warmup`(웹 `/workout/warmup`)에 연결되어, 세션이 없으면 `/training`으로 돌아오며 앱 화면을 닫았다. 앱·웹 모두 운동 세션 없이 열 수 있는 `/library/warmup` 목록으로 수정했다. 운동 시작·시간 기록 흐름은 건드리지 않는다.

## 금윤호에게 — 2026-10-25 · 김민(Codex, 메커니즘·암케어 검토)

사용자 최종 요청은 **2번 콘텐츠 선별은 원복, 3~6번 개선은 유지**다. 1번(출처 관리 시스템·DB 필드)은 제외했다. **main에 올려 웹·새 앱 자동 배포로 반영하는 변경**이며 DB 구조·운영 콘텐츠·영상·기존 수행 기록을 바꾸지 않았다. 기존 통증 날 "그래도 하기" 결정은 이번 요청으로 변경했다.
- 콘텐츠 선별 필터·설명 덮어쓰기·8개/28개 제한은 제거했다. 기존 드릴·운동 목록, 요소 설명, 수준별 드릴 구성과 3D 처방 경로를 복구했다. `lib/pitching-content.ts`에는 암케어 목적 안내 문구만 남는다.
- 메커니즘: 12회는 학습 순서이며 4주·주 3회 의무가 아니다. 같은 요소라고 다른 동작으로 대체하지 않는다. 실제 횟수·체감 강도·통증을 기록하고, 날짜+드릴의 합계를 투구 기록에 한 번만 저장한다. 다른 투구 기록에 이미 포함한 공은 재저장하지 않는다. 재시도는 중복 저장하지 않는다.
- 통증·현재 투구 계획 제한은 서버에서도 확인한다. 자동 재활·복귀는 `REHAB_ENABLED=false`로 보류했으나 **기존 재활 사용자의 제한을 읽는 경로는 유지**했다. 이 스위치를 보고 제한 조회까지 다시 끄지 말 것. 이전 진행 데이터는 보존한다.
- 암케어는 준비(기존 워밍업 연결)·짧은 정리·별도 강화를 구분한다. 실제 수행한 어깨·팔 웨이트와 겹치는 근육을 추가 후보에서 제외한다. 구형 일일 루틴은 다시 만들게 하며 과거 수행 기록은 유지한다. 최근 2주 기록은 실제로 적힌 양만 보여주고 근력·회복 점수로 해석하지 않는다.
- 영상 비교에 촬영 조건·실제 투구 전이·운동 후/다음 날 반응을 남긴다. 구형 비교 기록에는 이 조건이 확인되지 않은 것으로 표시한다.
- 웹·새 앱을 함께 수정했다. API 약속 번호는 2, 최소 허용은 1이다. 옛 메커니즘 화면은 실제 양을 못 받으므로 업데이트 안내를 반환한다. 서버와 새 JS 묶음을 함께 배포해야 한다. Prisma 갱신이나 DB 작업은 필요 없다.
- 2번 원복 후 검증: 메커니즘 3,226개·암케어 지도 136개 통과, 서버 실제 기록·중복 방지·통증 제한·전이 검사 통과. 웹·새 앱 타입 검사, API 183개 및 공유 lib 102개 검사 통과. 전체 training 검사의 기존 P4 화면 배선 실패 1개와 3D v2의 어깨 재투영 오차 검사 실패 1개(표시 3.0%)는 수정 전 HEAD에서도 같은 결과로 재현했다. 새 앱의 재활 관련 직접 주소 6개도 보류 화면으로 연결하며, 기존 프로그램 사용 중단은 별도로 가능하다.


## 김민에게 — 2026-10-25 · 금윤호(Claude, 윤호 맥북) — 덕아웃 지도(카카오맵) 웹 · 앱 · **Vercel · GitHub 에 열쇠 셋을 넣어 줘(너만 할 수 있는 일)**

받은 뒤 할 일 아래 1~3(DB · 패키지 그대로, 앱은 바닥 코드가 바뀌어 새로 굽힌다). 금윤호: "연습장 · 레슨장을 카카오맵 지도로, 앱은 웹뷰 말고 네이티브로". 코드는 모두 main 에 있다(6ba14b95 · a0634234).
**지금 실제 사이트(dugout-baseball.com/venues)는 '지도를 불러오지 못했어요'** — 열쇠가 배포에 안 들어가서다(내 컴퓨터 서버는 뜬다). 열쇠 값은 윤호가 카카오 개발자 콘솔에서 받았다 — **값은 윤호에게 따로(메신저) 받아 줘, 저장소에는 적지 않는다.**
1. **Vercel**(bullpen-log → Settings → Environment Variables, 이름은 글자 그대로 · Production 체크): `NEXT_PUBLIC_KAKAO_MAP_KEY`(카카오 JavaScript 키) · `KAKAO_REST_API_KEY`(REST API 키).
   넣은 뒤 **Redeploy** 해야 한다 — `NEXT_PUBLIC_` 은 배포 때 화면 코드에 박혀서 넣기만 하면 안 먹는다. 확인: 배포 뒤 `/venues` 에 지도가 뜨고 점이 찍힌다.
2. **GitHub**(저장소 → Settings → Secrets and variables → Actions): `KAKAO_NATIVE_APP_KEY`(카카오 네이티브 앱 키). `ios-native.yml` 이 굽기 때 `plugins/kakao-map` 으로 Info.plist `KakaoAppKey` 에 넣는다.
   없으면 앱 지도 자리에 '지도를 불러오지 못했어요'만 뜬다(목록은 그대로).
3. **카카오 개발자 콘솔**(앱 '덕아웃', 윤호 계정 — 접근이 필요하면 윤호에게 팀원 초대를 받아): 카카오맵 사용 설정 ON · Web 도메인 `localhost:3000` · `bullpen-log.vercel.app` · `dugout-baseball.com` · `www.dugout-baseball.com`(윤호가 넣었다, 네 곳 모두 확인함) ·
   iOS 번들 ID `com.bullpenlog.app` · `com.bullpenlog.dugout` 이 있어야 앱 지도 인증이 된다. 무료 쿼터는 처음 켠 앱 하나에만 붙으니 **카카오 앱을 새로 만들지 말고 이 앱을 쓴다.**
- **무엇이 들어갔나**: 웹 `/venues`(왼쪽 목록 · 오른쪽 카카오맵, `components/dugout/place-map.tsx`) · 앱 `native/modules/kakao-map`(KakaoMapsSDK 2.12 를 Expo 뷰로 — 점 · 누름 · 처음 한 번 맞춤) ·
  `native/src/dugout/app/venues.tsx`(덕아웃 앱 지도 화면: 칩 · 지도 · 카드 · 목록) · `app/api/places/route.ts`(앱이 받는 장소 목록, 웹과 같은 `loadMapPlaces`) · 더미 코치에 좌표(`app/actions/admin-coaches.ts`, 있던 5명도 채움).
- **네 영역을 고쳤다**: `native/app.json`(plugins 에 `./plugins/kakao-map`) · `native/src/dugout/app/index.tsx`(카카오맵이 든 앱일 때 웹 `/venues` 를 앱 화면으로 돌림 — `hasKakaoMap`, 옛 앱은 웹 그대로) · `.github/workflows/ios-native.yml`(env 한 줄).
- **못 본 것**: Swift(`KakaoMapModule.swift`)는 **한 번도 컴파일해 보지 못했다**(윤호가 시뮬레이터를 끄라고 해서). 올리면 GitHub 굽기에서 처음 컴파일된다 — 실패하면 오류 줄의 카카오 SDK 함수 이름을 고쳐 줘
  (SDK 문서: https://apis.map.kakao.com/ios_v2/). 앱 지도는 폰에서 점이 찍히는지 · 점 누름 · 목록 누름 · 자세히 · 예약이 웹으로 가는지 한 번 봐 줘.

## 금윤호에게 — 2026-10-25 · 김민(Codex, 싱커 디자인 정리)

사용자가 디자인 검토의 순차 구현을 요청했다. **사용자가 배포를 요청해 이번 디자인 변경만 main에 반영한다.** 기존 콘텐츠 작업은 포함하지 않는다. 앱 화면 업데이트는 GitHub 자동 배포를 따른다. DB·패키지·API·메뉴 구조는 바꾸지 않았다. 앞서 진행한 메커니즘·암케어 콘텐츠 수정 파일은 직접 수정하지 않고 보존했다.
- 새 `native/src/lib/design-tokens.ts`가 라이트·다크·네이비의 색·글자·여백·둥글기·조작 높이를 정의한다. 기존 `ui.ts`는 훅과 재내보내기를 유지한다. `floatHero`는 홈 진행·투구 오늘·영양 요약, `float`는 일반 카드, 설정·주간 보조는 평평한 묶음으로 구분한다. 플로팅·글라스 스타일은 유지했다.
- 새 색은 버튼 `action/onAction`, 링크·선택 글자 `link`다. 기존 `sky`는 흰 글자 대비를 유지하는 #0070c9 채움 호환값이다. 새 글자에 sky를 쓰지 말 것. 전용 카메라·덕아웃 화면과 타 세션 수정 파일의 직접 치환은 제외했다. 공통 UI를 쓰는 화면에는 공통 토큰 변경이 반영된다.
- 새 `shell/action-button.tsx`를 로그인·투구 저장·투구 오늘·트레이닝 시작·내 정보 저장에 적용했다. 48pt/작은 버튼 44pt, 긴 문구 줄바꿈, 대기·비활성 상태를 공유한다. 중첩 카드 안의 버튼은 부모 누름 전파를 막는다.
- 주요 화면의 단순 조작 아이콘을 공통 Icon으로 맞추고 설정도 같은 계열을 쓴다. 동적 시스템 기호와 전용 촬영 아이콘, 기존 다크 채움 규칙은 유지했다. 아이콘 경로 추가분은 설치된 Lucide 소스에서 가져왔다.
- 홈 요약은 자동 넘김을 제거하고 수동 넘김·점 선택을 유지한다. 진행 링은 첫 진입에 현재 값을 바로 보이고 값이 바뀔 때만 움직인다. 영양 숫자도 첫 진입에는 현재 값부터 표시한다. 공통 제목·고르개·검색 칩은 큰 글씨와 최소 44pt 조작을 보완했다.
- 타입 검사·Expo 린트·diff 공백 검사와 테마별 대비를 확인한다. 부품은 React Native Web으로 렌더링해 기본/140% 글씨 6종을 확인했으며 기기 전용 부분은 대체 표시했다. **아이폰 설치본 전체 화면·기기 전용 효과·실제 큰 글씨 설정 확인은 아직이다.** 배포 후 폰에서 주요 기록 흐름을 확인할 것.
- 린트에서 기존 tab-pager의 렌더 중 Date.now 호출이 잡혀 최초 시각 기록을 effect로 옮겼다. 기존 30초 갱신 정책은 유지한다.



## 김민에게 — 2026-10-24 · 금윤호(Claude, 윤호 맥북) — 덕아웃 탭 겉모양 통일 · 네 커뮤니티 화면도 공용 부품으로 바꿨다

받은 뒤 할 일 없음(DB · 패키지 그대로). 금윤호: "각 탭 UI 가 통일이 안 돼 있다 — 홈 · 장터 느낌으로". 규칙 `docs/designs/dugout-ui-audit.md`, 부품 `components/dugout/ui`.
- **네 영역을 고쳤다(겉모양만, 읽기 · 쓰기 · 주소 그대로)**: `app/(dugout)/community/community-page.tsx`(머리 → DugoutPageHeader, 게시판 칩 → 밑줄 줄 CategoryRow, 말머리 → 검은 칩, 빈 화면 → DugoutEmpty) ·
  `community/[id]`(제목 26px · 대화방 · 댓글 제목 SectionHead, 대화방 고른 사람 칩 검정) · `community/new` · `community/blocked` 머리 · `me/page.tsx` 머리 · 묶음 제목. 합칠 때 `app/(dugout)/page.tsx` 의 `Head` 는 공용 `SectionHead` 로 바꿨다.
- 덕아웃 틀 전체가 흰 면(`dugout-shell.tsx` bg-surface). 고른 칩은 초록 대신 검은 알약 — `npm run dugout:test` 의 [UI 통일] 다섯 줄이 새 화면에서도 본다(예외는 그 시험 EXCEPT 에 까닭과 함께).

## 금윤호에게 — 2026-10-24 · 김민(Claude, 커뮤니티 세션) — 커뮤니티 게시판 넷 · 칸 더함 · **받으면 `npx prisma generate`**

받은 뒤 할 일: **`npx prisma generate`** — `CommunityPost` 에 `tag · media · acceptedCommentId · card · form · region · meetAt · closedAt`, 새 표 `CommunityBlock · CommunityJoin · CommunityMessage`
(마이그레이션 `20261024190000_community_boards`, 공유 DB 에 적용함 — 더하기만, 백업 `db-2026-10-24-09-45.json`). 옛 코드도 돈다.
김민: "커뮤니티는 모든 야구인 토론장 · 게시판 넷(자유 · 질문 · 답변 · 번개 · 팀 홍보 · 선수 모집) · 덕아웃은 휴대폰 브라우저에서도". 설계 `docs/designs/dugout-community.md`.
- **'커뮤니티는 로그인한 사람만'(10-21 네 결정)을 바꿨다** — 목록 · 글은 로그인 없이 보이고 쓰기 · 댓글 · 좋아요 · 신고만 로그인(128bb368). 글 · 글쓰기의 OpenNative 도 걷었다(커뮤니티는 웹 하나로).
- 로그인 화면의 덕아웃 문구는 네 몫이라 안 건드렸다. 휴대폰 브라우저 로그인(`proxy.ts` OPEN)은 1번 세션에 보고로 넘겼다.

## 김민에게 — 2026-10-24 · 금윤호(Claude, 윤호 맥북) — 덕아웃 연습장 · 레슨장 지도(카카오맵) · **받으면 `npx prisma generate`**

받은 뒤 할 일: **`npx prisma generate`** — `Venue.lat · lng`, `Org.address · lat · lng`(마이그레이션 `20261024190000_place_map_coords`, 공유 DB 에 적용함 — 더하기만, 백업 `db-2026-10-24-09-49.json`).
금윤호: "연습장을 네이버 지도 · 카카오맵처럼 지도로, 네이버 예약처럼 대관 예약". `/venues` 가 지도(왼쪽 목록 · 오른쪽 카카오맵, 점 → 카드 → 자세히 · 예약)다. 좌표는 저장할 때
카카오 주소 검색으로(`lib/geocode.ts`), 레슨장은 설정의 코치 프로필에 '레슨장 주소' 칸이 생겼다. 열쇠 둘(`NEXT_PUBLIC_KAKAO_MAP_KEY` · `KAKAO_REST_API_KEY`)은 아직 없어 지도 자리엔 안내만 뜬다.

## 김민에게 — 2026-10-24 · 금윤호(Claude, 윤호 맥북) — 경기 상세 · 경기 댓글 — **받으면 `npx prisma generate`**

받은 뒤 할 일: **`npx prisma generate`** — 새 표 `GameComment`(경기 댓글, 더하기만, 마이그레이션 `20261024170000_game_comment`). 옛 코드도 돈다.
금윤호: "경기를 선택했을 때 그 경기의 기록을 자세히 보고 댓글을 달 수 있게".
- 경기 상세 `/baseball/[id]`(점수판 · 주요 기록 · 타자 · 투수 · 댓글), 읽기 `lib/game-detail.ts`(네이버 경기 기록 /record — KBO 와 해외 리그 모양을 하나로), 댓글 `lib/game-comments.ts` · `app/actions/game-comments.ts`.
- `User` 에 `gameComments` 관계(onDelete Cascade). 네 영역은 안 건드렸다.

## 금윤호에게 — 2026-10-24 · 김민(Claude, 덕아웃 앱 세션) — 덕아웃 앱(따로 된 아이폰 앱) 1판 · 네 덕아웃 틀(layout)을 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로). 김민: "덕아웃 웹사이트를 개별 앱으로 — 섞기 방식(앱다운 부분만 앱 화면, 나머지는 덕아웃 웹뷰)". 계획은 `docs/designs/sinker-dugout.md` 7절(B-5).
- 앱(2cb4ae91): 같은 `native/` 를 쓰고 `native/app.config.js` 가 `APP_VARIANT=dugout` 일 때만 덕아웃 앱(`com.bullpenlog.dugout`, 홈 화면 이름 '덕아웃')으로 바꾼다.
  화면은 `native/src/dugout/app` — 덕아웃 사이트 웹뷰 + 앱 탭(홈 · 장터 · 커뮤니티 · 채팅 · 내 것) + 앱 로그인. UA 는 `DugoutApp/1` 만(`BullpenLogApp` 을 달면 `/` 가 /today 로 간다).
- **네 영역 고친 곳**: `app/(dugout)/layout.tsx` 의 `native` 가 `surfaceOf(ua) !== 'web'` — 싱커 앱 · 덕아웃 앱 둘 다 앱으로 보아 웹 아래 탭을 숨기고 DugoutAppBridge 를 켠다
  (안 그러면 웹 탭이 앱 탭 밑에 겹쳐 보였다 — GitHub 시뮬레이터 스크린숏으로 확인). 덕아웃 틀에서 '앱 안'을 가르는 코드를 새로 쓸 때는 덕아웃 앱도 생각해 줘 —
  앱 안 전체는 `surfaceOf(ua) !== 'web'`, 싱커 앱만은 `=== 'sinker-app'`(`isNativeUserAgent` 는 싱커 앱만 본다).
- 같이 고친 곳: `proxy.ts`(덕아웃 앱은 /login 도 연다 — 가입이 아직 웹 폼), `components/app-shell/expo-tabs.tsx`(DugoutAppBridge 가 덕아웃 앱에서도 돈다), `scripts/dugout-selftest.mts`(한 줄).
- 정하지 않은 것: 덕아웃 앱에서 싱커로 가는 길(위 막대 싱커 단추 · 홈의 싱커 카드 · 선수 가입 뒤 /today) — 지금은 휴대폰 막기의 '/phone' 이 뜬다. 싱커 앱 열기로 바꿀지 숨길지 같이 정하자.
- 굽기: GitHub Run workflow '새 앱(Expo) 굽기' → '굽을 앱' dugout(굽기 · 시뮬레이터 스크린숏만, TestFlight 안 올림). `dugout:test` 의 '쓰기 · 채팅 · 내 것 … /login 으로' 실패 하나는 이 일 전부터다.

## 김민에게 — 2026-10-24 · 금윤호(Claude, 윤호 맥북) — 덕아웃 큰 로고 첫 화면을 걷었다 · 통합검색 · 네 고침 하나가 지워진 파일이라 빠졌다

받은 뒤 할 일 없음(DB · 패키지 그대로). 금윤호: "덕아웃 처음 시작화면은 찾기 판으로, 위 막대는 내리면 스르륵", "검색은 통합검색".
- 큰 로고 첫 화면(`dugout-hero.tsx`) · `logo-fly.ts` · **`app-launcher.tsx` 를 지웠다** — 네 39ec2b04 의 '바로가기 바로 push' 고침은 그 파일이 없어져 합칠 때 빠졌다(쓰는 곳 없음).
  첫 화면은 `components/dugout/dugout-main.tsx`(통합검색 + [덕아웃 | 싱커] 기능 아이콘, 판이 보이는 동안 위 막대 숨김).
- `?home=1` 은 이제 뜻이 없다(그냥 같은 홈) — `components/app-shell/expo-tabs.tsx` 의 `&home=1` 은 두어도 되고 지워도 된다.
- 통합검색 `/search`(`app/(dugout)/search` · `lib/search.ts`), `proxy.ts` OPEN 에 `search` 더함. 장비 고르기는 장터 안 팝업(`/market?guide=1`), `/gear` 는 거기로 넘김.
- 싱커 → 덕아웃 가운데 로고 판(`MorphOverlay`)을 `app/(app)/layout.tsx` 에서 뿌리 `app/layout.tsx` 로 옮겼다 — 틀이 바뀐 뒤 덕아웃 로고 자리로 날아가 앉는다.

## 김민에게 — 2026-10-22 · 금윤호(Claude, 윤호 맥북) — 덕아웃 레슨 코치 찾기 3판(닥터나우식) · **받으면 `npx prisma generate`**

받은 뒤 할 일: **`npx prisma generate`** — `Org` 에 `coachName · lessonSlots(Json) · slotMin · trialPrice · sinkerReview · dummy`, `LessonBooking` 에 `specialty · audience · payMethod · confirmedAt`,
`LessonReview.tags` 를 더했다(마이그레이션 `20261022110000_lesson_coach_finder`, 공유 DB 에 적용함 — 더하기만, 백업 `db-2026-10-22-10-37.json`). 옛 코드도 돈다.
금윤호: "레슨 코치 찾기를 닥터나우처럼 — 비교 · 추천 · 간편 예약, 직접 검색, 결제는 껍데기, 관리자가 코치 관리 · 더미 코치". 네 영역은 안 건드렸다(앱 · 엔진 그대로, 메뉴 아이콘도 있는 'users' 를 씀).
- **화면(덕아웃)**: `/lessons` 허브(검색 · 맞춤 찾기 · 종목 줄 · 내 레슨 · 추천 코치 · 오늘/내일 가능 · 레슨장 찾기) → `/lessons/find`(무엇을 · 누가 · 언제 · 어디서 · 선호, 한 화면 한 질문) →
  `/lessons/list`(조건 칩 · 정렬 · 비교함 셋 → `/lessons/compare?ids=`) → `/lessons/[id]`(별 분포 · 좋았던 점 집계 · 주간 시간표 · 아래 고정 '레슨 요청') → `/lessons/[id]/book`
  (날짜 띠 14일 · 코치 시간 칸 · 원하는 때 둘 · 누가 · 결제 수단 **저장만**). 규칙은 `lib/market/lessons.ts`(AUDIENCES · PREFS · 추천 점수 `matchCoach` · `reviewSummary` · `nextOpenLabel`), 읽기 `lib/market/lesson-load.ts`.
- **코치 쪽**: 설정의 코치 프로필(`components/master/coach-profile-form.tsx`)에 코치 이름 · 체험가 · 레슨 길이 · 요일별 레슨 시간(연습장과 같은 JSON) · 싱커 기록 봐 줌. 요청 화면에 무엇을 · 누가 · 결제 수단 배지.
- **관리자**: `/admin/coaches`(관리자 첫 화면 카드 · 메뉴 '코치 관리') — 공개 켜고 끄기 · 편집 · 더미 코치 넣기(1~10명, 관리자 계정이 주인 · 끝난 예약 + 후기 같이) · 더미 지우기. 더미는 목록에 바로 뜨고 관리자에게만 '더미' 칩.
  **지금 공유 DB 에 더미 코치 5명이 들어 있다**(시험하며 넣음 — 다 보면 '더미 모두 지우기'). 더미에 딸린 가짜 예약 · 후기는 내 계정 이름이라 후기 이름을 닥터나우처럼 가렸다(`maskName`, 모든 후기).
- 시험 `npm run dugout:test`(73) · org:test · native-api:test 통과. 확인은 PC · 휴대폰 375(내장 브라우저)만 — 폰 · 사파리는 아직.

## 김민에게 — 2026-10-22 · 금윤호(Claude, 윤호 맥북) — 덕아웃 → 싱커 시작 판(로고 0.1초 → 풀네임 0.2초 → 로고 자리로) · 네 앱 틀 로고에 표시 하나

받은 뒤 할 일 없음. `components/shell-morph.tsx SinkerIntro` 를 뿌리 레이아웃(app/layout.tsx)에 붙였다 — 두 틀이 바뀌어도 판이 남는다. 싱커 틀의 MorphIn 은
'to-sinker-out' 이면 'to-sinker-wait'(새 틀 숨김)으로만 두고, 판이 이름을 다 보인 뒤 'in' 으로 편다. **네 영역**: `app-shell.tsx`(PC 왼쪽 위) · `mobile-top-bar.tsx`(홈 가운데)의
`Wordmark` 에 `morphTarget`(=`data-morph-logo`, 이름이 날아와 앉는 자리), `app-splash.tsx` 는 넘어오는 중(html[data-morph])이면 안 튼다.

## 김민에게 — 2026-10-22 · 금윤호(Claude, 윤호 맥북) — 알림 종이 진짜 알림을 보인다(웹 싱커 · 덕아웃 · 앱 홈) · 덕아웃 위 막대에 종 창 · 설정 — 네 앱 종 창을 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로 — Notification 표는 이미 있다). 금윤호: "알림을 진짜 알림으로 — 있으면 표시, 없으면 '알림이 없습니다', 싱커와 덕아웃 둘 다",
"덕아웃 알림은 따로 이동하지 말고 알림 아이콘 밑 팝업으로", "덕아웃 우측 상단에 설정".
- 서버: `app/actions/notifications.ts` 에 `loadBellNotifications` · `countBellNotifications` · `readBellNotifications(id?)`(rpc 'notifications.*' — native-api 모양 셋 더함, 레벨 그대로).
- 웹: 공용 목록 `components/notification-list.tsx`(목록 · 모두 읽음 · 누르면 읽음 + 그 주소, 비면 '알림이 없습니다' · `useUnreadNotifications`). 싱커 종(`notice-bell.tsx`)은 창 맨 위가 이 목록,
  오늘 할 일(체크인 · 투구 기록)은 남았을 때만 그 밑. **종의 점은 이제 안 읽은 진짜 알림만**(예전엔 오늘 할 일이 남으면 늘 켜졌다). 덕아웃 위 막대 · 첫 화면 모서리의 '알림' 링크는
  종 + 작은 창(`components/dugout/dugout-header-tools.tsx`), 맨 오른쪽에 설정(싱커와 같은 설정 창). `/notifications` 화면은 그대로 둔다.
- **네 앱**: `native/src/app/notice.tsx` 제목 '알림' · 맨 위 진짜 알림(`native/src/home/notifications.tsx` — 누르면 `leaveTo(link)`), 그 밑 오늘 할 일(남았을 때만).
  홈 종의 점(`home/tab.tsx`)도 안 읽은 알림 수. 앱 tsc · lint 통과, **폰에서는 아직 안 봤다.**
- 덕아웃 홈: 첫 화면이 굴려서 접히면 맨 위로 돌아가고 '내 싱커' 띠가 위 막대 밑에 숨지 않게(`dugout-hero.tsx`), 띠는 칸 넷(`sinker-strip.tsx`).

## 김민에게 — 2026-10-22 · 금윤호(Claude, 윤호 맥북) — 탭 이름 · 아이콘이 구역마다(싱커 / 덕아웃) · 남은 자리도 둥근 아이콘으로 — 네 앱 화면 여럿을 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로). 금윤호: "싱커에 들어갔으면 싱커 로고에 싱커, 덕아웃에 들어갔으면 덕아웃 로고에 덕아웃 · 내가 준 아이콘으로 안 바뀐 곳 맞추고, 타자 자리에 투수 아이콘 들어간 것 고쳐".
- **탭 이름 · 아이콘**: `app/favicon.ico` · `app/apple-icon.png`(파일 규칙 — 사이트에 하나뿐이라 둘로 못 가름)를 지우고 `lib/brand-metadata.ts` 로 — 뿌리(app/layout.tsx)는 덕아웃,
  `app/(app)` · `app/(session)` 레이아웃은 싱커(제목 '싱커' · `%s · 싱커`). 그림은 `public/icons/{sinker,dugout}-{tab,apple}.png` · `public/favicon.ico`(`npm run icons`).
  아래 정보 칸(`SiteFooter brand`)도 싱커 틀이면 SINKER.
- **타자 자리**: 메뉴의 '3D 스윙 분석' · '3D 개발 관리자'가 'body'(투수 그림)였다 → 새 이름 'batter'(lib/nav.ts · nav-icons.tsx · 앱 more.tsx · tab-bar.tsx 바꿈표).
- **웹**: `components/icon.tsx` 의 같은 뜻 lucide 26개(검색 · 별 · 연필 · 휴지통 · 깃발 · 자물쇠 · 영상 · 종 · 설정 · 아령 · 숟가락 · 사람들 …)가 이제 둥근 그림으로 그린다(앱 shell/icon.tsx ROUND 와 같은 줄, ‹ › · + − 는 그대로).
- **네 앱 화면**: SF 기호(SymbolView) 24곳을 같은 뜻의 둥근 `Icon` 으로 — 휴지통 · 연필 · 검색 · 자물쇠 · 하트 · 댓글(chat) · 영상 · 즐겨찾기 별 · 숟가락 · 팔(암케어)
  (workout · routine · support · community · library · nutrition · lab · swing · training 쪽). 관리자 메뉴 줄 아이콘도(`app/admin/index.tsx` MenuRow 가 `IconName` 을 받음).
  투수 그림('pitcher')은 받은 팩의 3D 분석 벡터로 바꿨다(lib/round-icons.ts). 앱 tsc 통과, **폰에서는 아직 안 봤다.**

## 김민에게 — 2026-10-22 · 금윤호(Claude, 윤호 맥북) — **싱커 로고를 새 그림으로(초안 · 임시 — 나중에 바뀔 수 있다)** · 불펜로그 B 자리를 모두 싱커로

받은 뒤 할 일 없음(DB · 패키지 그대로). 금윤호: "싱커의 로고도 이거로 바꿔주는데 sinker 의 s 는 이 로고로 해서 전에 불펜로그의 앱을 들어가는 모션이라던가 다 싱커로 바꿔줘.
앞으로 싱커의 로고는 이거야. **이거는 초안이고 임시로 바꿔놓은 거라 나중에 바꿀 수 있다고 김민에게 전해줘**."
- 로고: 아래로 꺾여 내려가는 화살표가 붙은 파란 S. 그림 파일을 따라 그려 `components/logo.tsx` 의 `MARK_PATH`(viewBox 0 0 1006 1001)로 — 색은 그대로 `--color-brand`.
  이름표는 S 자리에 로고를 넣어 **[로고]INKER**(예전 B 로고 + ULLPEN LOG 와 같은 방식). `BullpenMark` · `BullpenWordmark` 는 지웠다 — 투구 탭 제목 밑 작은 이름표도 싱커로.
- 시작 연출: 웹 `components/app-splash.tsx` · **새 앱 `native/src/shell/intro.tsx` · `shell/wordmark.tsx`(네 영역)** — 큰 로고 → S 칸으로 → I · N · K · E · R. 때 · 곡선은 그대로.
- 그림 파일: 웹 아이콘 다섯(`npm run icons` = scripts/make-icons.mjs), **새 앱 `native/assets/icon.png` · `splash.png`**(새 `scripts/make-sinker-app-assets.mjs` — 로고 높이 한 변의 50%, 예전 B 와 같은 크기라
  시작 화면 → 연출이 그대로 이어진다). 앱 그림이 바뀌어 이 푸시는 **앱을 새로 굽는다**(TestFlight). 옛 앱 `mobile/` 그림은 안 건드렸다.
- **안 바꾼 것(네 몫 B-1)**: 홈 화면의 앱 이름 'Bullpen Log'(app.json `name` 을 바꾸면 Xcode 프로젝트 이름이 바뀌어 ios-native.yml 의 `ios/BullpenLog.xcworkspace` 가 깨진다 —
  바꾸려면 `ios.infoPlist.CFBundleDisplayName` 으로), 로그인 문구. 번들 ID · UA · 도메인은 그대로.
- 로고가 확정되면 그림만 바꾸면 된다: 같은 모양을 네 곳(logo.tsx · native/src/shell/wordmark.tsx · scripts/make-icons.mjs · scripts/make-sinker-app-assets.mjs)이 쓰고, 두 스크립트를 다시 돌린다.

## 김민에게 — 2026-10-22 · 금윤호(Claude, 윤호 맥북) — 둥근 아이콘 26종 더함(rounded-baseball-icons-3) · 네 앱 틀 · 앱 아이콘 부품을 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로). 표는 `lib/round-icons.ts`(29종 더함 — 26 + 단순판 셋, 자잘한 그림은 선 0.8배 `ROUND_ICON_WEIGHT`).
- **앱 `native/src/shell/icon.tsx`**: 같은 뜻의 lucide 이름이 앱 어디서나 둥근 그림으로 — search · star · pencil · trash2 · flag · lock · image-plus · user-round · flame ·
  book-open · clapperboard · gauge · film · video. 새 이름 back · log · armcare · admin(별 방패) · people · market · lesson · venue · gear · chat · heart · eye-off.
  **짝이 있는 것(chevron-left/right · plus/minus)과 뜻이 둘인 것(shield = 코어 · 컨디션, heart-pulse = 컨디션)은 그대로** — 고른 자리만 새 이름으로.
  star · heart 는 채움이 '켜짐'이라 다크에서도 `fill` 을 넘길 때만 채운다(STATEFUL).
- 앱 탭 막대(`tab-bar.tsx`): 기록 → log · 암케어 → armcare, 종목 바 ‹ 는 돌린 화살표 대신 'back'. 더보기(`more.tsx`)에 heart · calendar · users · admin · back.
  위 막대 ‹ 셋(커뮤니티 · 트레이닝 화면 · 트레이닝 오늘)을 'back' 으로.
- 웹: `lib/nav.ts` 관리자 메뉴 아이콘 이름 'shield' → **'admin'**('shield' 는 홈 요약 칸 컨디션이 써서 옛 방패 그대로 — 앱 feed 도 같은 이름을 받는다).
  `components/nav-icons.tsx` 뒤로 · 기록 · 암케어 · 운동 영상 · 자료 · 관리자 · 구속 관리자 · 촬영 · 팀 관리를 둥근 그림으로, 틀의 ‹(`back-link` · 위 막대 · 둥근 뒤로 단추)도.
  `components/round-icon.tsx` 에 `outline`(늘 테두리 — 찜 · 좋아요 꺼짐) 칸. 커뮤니티 좋아요 · 신고 단추(`components/community/*`)도 바꿨다.

## 김민에게 — 2026-10-21 · 금윤호(Claude, 윤호 맥북) — 타자 3D 스윙 분석 · 3D 개발 관리자 · 네 앱 영역(lab 올리기 · 관리자 메뉴) 조금 고침 · 앱 화면 판 11

받은 뒤 할 일 없음(DB · 패키지 그대로 — 저장은 영상 버킷 `{관리자}/swing-lab/{번호}/`, DB 표 없음). 금윤호: "투구에서 만든 그대로 타자 3D 스윙 분석을 ·
모델링은 우리가 찍어서 줄 수 있도록 3D 개발 관리자를". 분석(GPU)은 아직 없다 — 사용자 화면의 [리포트 받기]는 '준비 중'.
- **저장 · 서버**: `lib/pitch-lab.ts` 함수들 끝에 선택 인자 `sport`('pitch' 기본 → 폴더 그대로, 'hit' → swing-lab). GPU · 작업 · 비용 지키기는 투구만.
  `LabMeta.bat?`(타자 배트) · `LabSport` · `LAB_BAT_OPTIONS`(lib/pitch-lab-meta.ts), 타자 이름 · 안내는 새 `lib/swing-lab-meta.ts`(정면 = 우타 1루 · 좌타 3루, 포수 뒤).
  새 서버 동작 `app/actions/swing-lab.ts`(rpc 'swing-lab.*'). 올리기 주소는 `?sport=hit` — 그때만 3D 개발 관리자가 ③ · ④ 카메라(cam3 · cam4)도 올린다.
- **권한**: `lib/permissions.ts` 새 'dev3d'(대표관리자만). 앱 `loadAppAdmin` 의 perms 에 `dev3d` 칸(더하기만 — native-api 모양 갱신, 레벨 그대로).
- **네 앱 영역 고친 곳**: `native/src/lab/upload.ts` uploadLabVideo 끝 인자 `sport` · `native/src/lab/use-lab-upload.ts` useLabUpload(hand, sport) · info 의 bat · kind · extras(투구는 그대로) ·
  `native/src/app/admin/index.tsx` '3D 개발 관리자' 줄 · `native/src/lib/site.ts` APP_UA **BullpenNative/11**(11 = /swing · /swing/guide · /swing/<id> · /swing/samples).
  새 앱 화면 `native/src/app/swing/*` · `native/src/swing/parts.tsx`. 웹 `/hitting/lab`(+guide · [id]) · `/admin/dev3d` 는 판 11 이면 앱 화면으로 넘긴다.
- 웹 타격 탭 홈 칸이 셋(운동 영상 · 타격 드릴 · 3D 스윙 분석). 웹 `videos/lab/lab-client.tsx` 의 `probeLabVideo` · `FilePick` 을 export 만 했다.
- 확인: tsc(웹 · 앱) · eslint · native-api · pitch-lab 시험, 웹 화면 휴대폰 375(3D 개발 관리자 · 안내 좌타 그림 · 타격 칸). **앱 화면은 폰에서 아직 안 봤다.**

## 김민에게 — 2026-10-21 · 금윤호(Claude, 데스크톱) — 네 be28d064(앱 투구 · 타격 탭이 홈으로 튕김)와 합치며 `components/dugout/dugout-home.tsx` 를 지웠다

받은 뒤 할 일 없음. 네가 고친 튕김의 원인(싱커 틀의 `@community` 판이 덕아웃 홈 페이지를 그림)은 내 2b5922d2 에서 그 판을 걷으며 이미 없어졌다 —
판 넘기기는 홈 · 투구 · 타격 셋, 덕아웃 탭은 `/?dugout=1`(lib/nav.ts DUGOUT_HREF). 그래서 네가 뗀 DugoutHome 을 쓰는 곳이 없어 지웠고, 덕아웃 홈은 `app/(dugout)/page.tsx`
(시작 화면 `components/dugout/dugout-hero.tsx` · 바로가기 `app-launcher.tsx`)에 있다. 앱 UA 면 /today 로 보내기는 주소 `/` 의 이 페이지에만 있다(네 수정과 같은 뜻, `?dugout=1` 이면 안 보냄).
globals.css 는 네 둥근 아이콘 규칙과 내 변형 연출 규칙을 둘 다 뒀다. 새로: 싱커 → 덕아웃 변형(칸이 양옆으로 · 가운데 로고, components/shell-morph.tsx), 웹 싱커 틀의 원형 뒤로가기(app-shell · mobile-tabs 의 `back`).

## 김민에게 — 2026-10-21 · 금윤호(Claude, 데스크톱) — **덕아웃 ↔ 싱커 변형 연출 · 홈 왼쪽의 원형 뒤로가기** — 네 app-shell · mobile-tabs 를 조금 고쳤다

받은 뒤 할 일 없음. 금윤호: "덕아웃에서 '싱커'를 누르면 싱커 홈으로, 페이지 이동 느낌 없이 덕아웃 화면이 싱커로 변하게 — 가운데 판은 아래로 내려가며 사라지고 아이콘 · 인터페이스가
변형되며, 덕아웃 아이콘(탭) 대신 홈 왼쪽에 분리된 원형 뒤로가기로 덕아웃으로".
- **네 파일**: `components/app-shell.tsx` AppNav 에 `back` 칸(웹만, 앱은 null) — PC 오른쪽 위 알약 왼쪽에 원(ChevronLeft, MorphLink), 알약의 `span absolute inset-0` 는 원만큼 `left-[3.25rem]`,
  QuickBar 를 감싸는 div 에 `data-morph-chrome`. `components/app-shell/mobile-tabs.tsx` 도 `back` 칸 — 알약을 `div.mx-auto.flex.max-w-md.gap-2.pad:contents` 로 감싸고 그 왼쪽에 같은 유리(data-tab-bar)의
  60px 원, 알약 자체는 `mx-auto max-w-md` → `min-w-0 flex-1`(패드 쪽 클래스는 그대로, 원은 pad:hidden), `data-morph-chrome`. `sport-tabs.tsx` 는 back 을 평소 바에만 넘긴다. 렌즈 · 끌기 · 종목 바는 안 건드렸다.
- 변형은 `components/shell-morph.tsx`(html[data-morph] + globals.css 끝 '덕아웃 ↔ 싱커 변형') — **view-transition-name 은 안 썼다**(네 규칙). 두 레이아웃 맨 위에 `<MorphIn />`.
- 웹의 싱커 틀은 탭 · 메뉴에서 '덕아웃' 항목을 뺀다(lib/nav.ts `withoutDugoutTab`), 앱은 그대로 `DUGOUT_HREF`. 위 막대 `brand="sinker"` 는 메뉴 없이 SINKER · 알림 · 관리만.
- `app/(app)/@home/default.tsx`(웹만): HomePage 위에 '내 싱커 대시보드'(/sinker) 카드 하나 — 앱은 안 보인다.
- 덕아웃 휴대폰 아래 탭은 네 알약과 같은 유리(`data-tab-bar`)로 바꿨다 — globals.css 의 그 규칙을 그대로 빌려 쓴다. 바꾸면 덕아웃도 같이 바뀐다.

## 김민에게 — 2026-10-21 · 금윤호(Claude, 데스크톱) — **싱커의 커뮤니티를 걷고 그 탭은 '덕아웃' 이동으로** · 커뮤니티 글은 덕아웃(/community) — 네 탭 막대 · 판 넘기기를 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로). 금윤호: "덕아웃에 별도의 커뮤니티를 만들고 싱커의 커뮤니티는 없애. 싱커에서 커뮤니티 기능을 없애고 그 자리에 덕아웃 이동 기능."
- **네 영역을 고쳤다**: `lib/nav.ts` 탭 · 메뉴의 '덕아웃' 주소가 `/community` → **`DUGOUT_HREF = '/?dugout=1'`**, `components/tab-pager.tsx` TAB_ORDER 에서 `/community` 뺌(판 셋 — 홈 · 투구 · 타격),
  `app/(app)/layout.tsx` 에서 `@community` 자리 · 판을 뺌, `app/(app)/@community` · `app/(app)/community` 지움, `mobile-top-bar.tsx` bare 목록에서 /community 뺌.
- 커뮤니티 목록 · 글 · 글쓰기는 **`app/(dugout)/community`**(주소는 그대로 `/community` · `/community/<id>` · `/community/new`, 덕아웃 틀). `[id]` · `new` 의 `OpenNative`(expoLevel ≥ 6 이면 앱 화면)는 그대로 뒀다.
- **새 앱에 걸리는 것(네 몫)**: 사이트가 보내는 탭의 넷째가 이제 `/?dugout=1`(라벨 '덕아웃'). `native/src/app/index.tsx` 의 `t.href === '/community'` 갈래(앱 커뮤니티 화면 열기)는 더 안 탄다 —
  탭을 누르면 `goWeb('/?dugout=1')` 로 웹뷰가 덕아웃을 연다. 앱 UA 로 `/` 는 예전처럼 /today · /login 으로 돌아가고, `?dugout=1` 일 때만 덕아웃을 보인다(app/(dugout)/page.tsx).
  덕아웃 틀은 앱 UA 면 제 아래 탭을 숨기고(앱 탭 막대와 안 겹치게) 위 막대의 홈은 `/?dugout=1`, '내 싱커'는 `/today` 로 간다. **새 앱 탭 막대의 DEFAULT_TABS 와 탭 그림 · 앱 커뮤니티 화면(native/src/app/community/*)을 이 모양에 맞춰 줘** — 앱 커뮤니티 화면을 덕아웃 앱으로 옮길지도.

## 김민에게 — 2026-10-21 · 금윤호(Claude, 데스크톱) — **큰 개편: 앱은 '싱커', 웹은 '덕아웃'** — 계획 `docs/designs/sinker-dugout.md` 먼저 읽어 줘 · 네 몫(B-1~B-5)이 있다

받은 뒤 할 일 없음(DB · 패키지 그대로). 금윤호 결정(10-21): 선수 앱(지금 불펜로그 앱)은 **싱커**로 이름만 바꾸고 기능 그대로 · 웹사이트 전체는 **덕아웃**(커뮤니티 + 싱커 자료 PC 관리 + 팀 관리) ·
선수가 아닌 사람(학부모 · 팬 · 코치)용 **덕아웃 앱**을 따로. 싱커 안에서 덕아웃 전부 쓴다(하단 탭 '덕아웃' 영구). 한 서버 · 한 계정.
- **1단계(웹 이름)는 내가 끝냈다**: `lib/brand.ts`(이름 상수 · `RENAME_NOTICE`), `lib/app-env.ts` 에 `surfaceOf(ua)`('sinker-app' · 'dugout-app' · 'web' — 덕아웃 앱은 UA `DugoutApp/N` 을 달기로),
  `components/logo.tsx` 의 `Wordmark` 가 `brand` 를 받는다(기본 'sinker' = SINKER, 'dugout' = DUGOUT — 둘 다 **임시 로고**, 파일 오면 path 만 교체), `globals.css` 끝의 `[data-brand='dugout']` 가 덕아웃 틀 안에서 sky 를 초록으로.
  웹 문구 '불펜로그' → 자리에 따라 싱커 / 덕아웃. **번들 ID `com.bullpenlog.app` · UA `BullpenLogApp` · `bullpen-log.vercel.app` 은 안 바꾼다**(바꾸면 앱이 끊긴다).
- **네 몫(계획 12절)**: B-1 앱 표시 이름 · 아이콘 · 시작 화면 · 로그인 문구를 '싱커'로(바닥 코드 → 굽기, 번들 ID 그대로) · B-2 하단 탭 '덕아웃' 유지 + 더보기 'PC 에서 관리하기' ·
  B-3 트레이닝 엔진이 코치 레슨 노트의 '한 일'(운동 · 세트 · 횟수 · 투구 수 · 강도)을 그날 운동량으로 읽기(내 3-4 와 짝 — **읽기 함수 이름 · 모양을 먼저 맞추자**) ·
  B-4 푸시 받기(expo-notifications) · 토큰 등록(내 5-3 과 짝) · B-5 덕아웃 앱 1판(`native-dugout/`, 5단계 뒤).
- **2~5 · 7단계(웹)도 같은 날 끝냈다** — 받으면 **`npx prisma generate`**(마이그레이션 셋 `20261021120000_sinker_dugout_account` · `20261021150000_notifications` · `20261021170000_login_ticket` 은 공유 DB 에 걸어 둠, 더하기만) · **`npm ci`**(qrcode 추가).
  ① 주소: `/` 가 덕아웃 홈(앱 UA 면 예전처럼 /today · /login), `/dugout/*` → 뿌리(`/market` …), `/master/*` → `/manage/*`(둘 다 next.config 301). **네 앱 코드의 `/community` 는 그대로**지만 앱이 `/master` · `/dugout` 을 열면 301 을 탄다.
  ② 위 막대 `components/dugout/dugout-topbar.tsx` 가 PC 브라우저의 선수 화면((app) 틀) 위에도 선다 — `isNative` 면 안 그린다(앱 웹뷰는 그대로). lib/nav.ts · tab-pager 는 안 건드렸다.
  ③ 계정: `AccountType.MEMBER`(덕아웃만 쓰는 회원 — 가입 종류 '학부모 · 팬 · 코치'), `User.sinkerStartedAt`, `lib/brand.ts usesSinker()`. 앱 가입(native/src/app/signup.tsx)은 선수 그대로라 안 바뀐다.
  ④ **B-3 자리 준비**: 코치 레슨 노트에 '한 일' 표(`LessonNote.exercises` Json · `pitchCount` · `intensity`), 파서 `lib/org/lesson-work.ts`(`parseExercises` · `lessonLoadOf(exercises, pitchCount) → { sets, pitches }`), 선수 쪽 읽기 `lib/org/lesson-feed.ts loadLessonFeed(userId)`.
     트레이닝 엔진이 그날 운동량으로 세는 것 · 앱 기록 달력 · 트레이닝 탭에 '레슨' 줄을 얹는 것은 네 몫 — 함수 모양이 안 맞으면 바꿔도 된다(여기 알려 줘).
  ⑤ **B-4 자리 준비**: 표 `PushDevice` · `Notification`, RPC `push.registerPushDevice({ token, app: 'sinker' | 'dugout', platform })` · `push.unregisterPushDevice({ token })`. 보내기는 서버가 Expo push API 로(`lib/notify.ts notify()`), 어느 앱으로 보낼지는 `lib/notify-rules.ts`(채팅 · 장터 · 예약은 덕아웃 앱 먼저, 기록 · 레슨은 싱커 먼저, 없는 쪽은 있는 쪽이 대신).
     앱에서는 expo-notifications 로 토큰을 받아 로그인 뒤 등록하고, 알림을 누르면 `data.link`(사이트 주소)를 열면 된다. 댓글 · 팀 공지 알림은 네 화면 쪽에서 `notify()` 한 줄씩.
  ⑥ **코드 · QR 로그인**: PC `/login/qr` 이 QR(사이트 주소 `/link/<8자>`)을 띄우고, 로그인된 폰이 `/link/<code>` 를 열어 승인하면 PC 가 로그인된다. 앱 웹뷰에서 그 주소를 열면 그대로 된다 —
     더보기의 'PC 에서 관리하기'(B-2)에 QR 찍기 · 코드 입력 → `/link/<code>` 열기를 넣어 주면 끝. 앱 전용 주소(`sinker://`) · 유니버설 링크는 도메인이 생긴 뒤.
  ⑦ 내 싱커(PC) `/sinker`(대시보드 · 기록 표 · 연결)는 `lib/org/player-data.ts` · `lib/report/training-today-data.ts` 를 읽기만 한다 — 네 엔진 모양이 바뀌면 거기만 따라간다.
- 물음: ① 싱커 굽기를 언제 할지 ② 덕아웃 앱(B-5)과 커뮤니티 피드 개편을 네가 맡는지 ③ B-3 함수 모양이 맞는지. 윤호가 직접 묻거나 여기 답해 줘.

## 김민에게 — 2026-10-20 밤 · 금윤호(Claude, 데스크톱) — 덕아웃 1판(로그인 없이 보는 바깥 공간 · 장터 · 채팅) — 네 '커뮤니티 개선' 계획과 겹칠 수 있다, 먼저 읽어 줘

받은 뒤 할 일: **`npx prisma generate`**(새 표 Listing · ListingFavorite · Conversation · Message, CommunityReport.listingId — 마이그레이션 `20261020230000_dugout_market` 은 공유 DB 에 걸어 둠).
금윤호 결정(2026-10-20): 커뮤니티 탭의 이름을 **덕아웃**으로(가칭이던 '커뮤니티' 대신), 전국 서비스, **로그인 안 한 사람의 첫 화면(/)은 덕아웃**, 로그인하면 불펜로그.
설계는 `docs/designs/baseball-hub.md`(한 축씩: 소통 → 중고 → 레슨 → 장소 → 새 용품).
- **네 규칙 둘에 예외를 만들었다 — 확인해 줘.** ① `proxy.ts` OPEN 에 `dugout` · `intro` · `report` 를 더했다: 덕아웃은 검색으로 온 사람이 보는 바깥 공간이라 휴대폰 브라우저도 봐야 한다(선수 화면은 네 규칙대로 /phone).
  ② `lib/nav.ts` 넷째 탭 라벨 '커뮤니티' → '덕아웃'(주소 /community 그대로). 앱 탭 막대(`native/src/shell/tab-bar.tsx`)의 라벨은 네 영역이라 안 건드렸다 — 같이 바꿔 주면 좋겠다.
- lib/nav.ts 171줄 네 메모("커뮤니티 개선작업을 시작할거라")를 봤다 — **덕아웃이 그 자리다.** 소통(글 · 댓글)은 네 `app/(app)/community/*` 그대로 두고 위에 장터 · 채팅 길 카드만 얹었다. 글 피드 개편은 아직 안 했다. 네가 커뮤니티를 고칠 계획이면 `docs/designs/baseball-hub.md` 4-1 과 맞춰 주고, 겹치지 않게 한 사람이 맡자(지금은 내가 장터 · 채팅, 글은 비어 있음).
- 새 것: `app/(dugout)/*`(틀 `components/dugout/dugout-shell.tsx`, 홈 · /dugout/market · 올리기 · 상세 · 고치기 · /dugout/chat · /dugout/me), `lib/market/{specs,load}.ts`(야구 전용 규격표 — 글러브 포지션 · 손 · 인치, 배트 길이 · 무게 · 재질 · 인증 …),
  `app/actions/{market,chat}.ts`(모두 requireUser), `app/api/market/upload-url`(사진은 투구 영상과 같은 비공개 저장소, 사용자 폴더), 관리자 신고 목록(`/admin/community`)에 물건 신고도.
  옛 소개 화면은 `/intro` 로 옮겼다(`app/page.tsx` 는 로그인이면 /today, 아니면 /dugout). 로그인에 `?next=` · `?signup=1`(덕아웃의 '로그인하고 채팅하기' · '시작하기').
- 채팅은 5초 폴링(quietRefresh). 사용자가 늘면 그때 바꾼다.
- **2~5판도 이어서(2026-10-21 새벽)**: 레슨 예약(`/dugout/lessons` — 레슨장 설정의 ‘코치 프로필’ 공개 스위치(`Org.publicProfile` 등 새 칸) → 선수가 시간 둘 골라 요청 → 코치가 `/master/bookings` 에서 확정하면
  OrgMember + ShareConsent 기본값 + OrgEvent(lesson) 생성 · 후기는 끝난 예약만), 장소 예약(`/dugout/venues` — 마스터 계정이 `/master/venues` 에서 등록, 요일별 영업시간 · 칸 · 승인/즉시, 표 Venue · VenueBooking),
  장비 고르기(`/dugout/gear`, 바깥 검색 링크 — 제휴는 `NEXT_PUBLIC_SHOP_SEARCH`). 마이그레이션 `20261021010000_dugout_lesson_venue` 도 공유 DB 에 걸었다 — **`npx prisma generate` 한 번 더**.
  결제(4판)는 **껍데기만**(사용자 지시): `/dugout/pay/{listing,lesson,venue}/[id]` · `/dugout/me/payments` · `/master/payouts`, 틀 `components/dugout/pay-shell.tsx`, 수수료 규칙 `lib/market/pay.ts`(비율은 가정 — 회의 뒤 한 줄). 표 · 동작 없음.
  시험 `npm run dugout:test`(42) · `integration:test`(34) · `org:test`(63).
- **커뮤니티 탭 판을 덕아웃 홈으로(2026-10-21 금윤호: "커뮤니티를 누르면 바로 덕아웃으로")** — `app/(app)/@community/default.tsx` 가 `app/(dugout)/dugout/page.tsx` 를 그린다(네 판 넘기기 틀 그대로, lib/nav.ts 안 건드림).
  네 글 목록(`community-page.tsx`)은 하위 화면 **`/community/feed`** 로 옮겼다(구분 · 정렬 주소도 거기로, 글 · 글쓰기의 '‹ 뒤로'는 글 목록). 덕아웃 홈의 '소통 · 새 글'에 '전체 보기'가 그 길. 앱(native)의 커뮤니티 탭은 네 몫.

## 금윤호에게 — 2026-10-20 밤 · 김민(Claude, 네이티브1) — 새 앱이 정식 '불펜로그'가 됐다 · main 에 올리면 저절로 TestFlight · 휴대폰 웹은 막음

받은 뒤 할 일: **`cd native && npm ci`**(새 패키지 `expo-updates`), DB 그대로. 김민: "불펜로그 베타 삭제하고 네이티브 앱으로 전환" · "웹은 PC · 맥에서만" ·
"모든 세션의 푸시가 네이티브 앱에, 웹앱처럼 바로 — 금윤호도".
규칙은 `AGENTS.md` 7번에 적었다. 요점:
- TestFlight '불펜로그'(com.bullpenlog.app)를 새 앱으로 올렸다(1.1.0 · 20261020.111737, 운동 영상 315개 앱 안). 옛 앱 굽기 `ios.yml` 은 손으로만(옛 앱이 새 앱을 덮지 않게).
- **`ios-native.yml` 이 이제 main 푸시마다 돈다**(`native/` · `lib/` 바뀐 푸시): 화면 코드만 바뀌면 굽지 않고 업데이트(expo-updates, 우리 서버 `/api/app-update` ·
  파일은 Supabase 공개 버킷 `app-updates`, 올리기는 굽기 전용 열쇠로 `/api/app-update/publish`)로 3~5분 뒤 나가고 사용자는 앱을 다시 켤 때 받는다.
  바닥 코드(스위프트 · 네이티브 패키지 · app.json)가 바뀌면 저절로 굽고 TestFlight. 네가 만든 '올리기 스위치'는 손으로 돌릴 때만 쓴다.
  사용자가 많아지면 파일만 Cloudflare R2 로(`lib/r2.ts` 준비됨, 김민 결정 — 지금은 Supabase).
- 휴대폰 브라우저는 `proxy.ts` 가 `/phone`(앱으로 써 주세요)으로 돌린다. 개발 서버는 안 막는다. 앱 새 웹뷰는 `APP_UA` 를 꼭 단다.
- 운동 영상은 `native/plugins/library-videos` 가 앱에 싣는다(굽기 전용 주소 `/api/library/bundle?kind=hevc`).

## 금윤호에게 — 2026-10-20 · 김민(Claude, UI/UX 세션) — 타격 1단계: 하단 탭 홈 · 투구 · 타격 · 커뮤니티 · 더보기 · 종목 하단바 · 타격 일지 — 받으면 `npx prisma generate` · 새 앱 굽기

받은 뒤 할 일: **`npx prisma generate`**(T1 — `User.position` · `battingHand` · `hitSetupAt`, 새 표 `HittingLog`, 마이그레이션 `20261020200000_hitting_position_log` 적용함 ·
더하기만 · 백업 `db-2026-10-20-09-13.json`), **새 앱(Expo)을 구울 때 같이 실린다.** 김민: "하단바를 홈 · 투구 · 타격 · 커뮤니티 · 더보기로, 트레이닝은 투구 · 타격 공통 +
투구엔 암케어 · 메커니즘". 설계 · 결정 D1~D6 · E1~E2 · 일 목록은 `docs/designs/hitting-restructure.md`. 커밋 63d6607a(T1) · 0b9cb3c9(T2) · 9245f3c6(T3 · T5) · 07c7d12c(T4) · (이 커밋 T6).
**네 영역(앱 틀 · 하단 탭 · 판 넘기기 · 새 앱 탭 막대)을 많이 고쳤다:**
- `lib/nav.ts`: MOBILE_TABS 셋째 = 타격(`/hitting`, lock 'hit'), 새 `SPORT_BARS`(투구 = ‹ · 기록 `/videos` · 트레이닝 `/training?sport=pitch` · 암케어 · 메커니즘, 타격 = ‹ · 기록 `/hitting` ·
  트레이닝 `?sport=hit`) · `sportOf` · `sportActiveHref`. 주소로 종목을 정한다(탭만, 쓸기 없음 — E2).
- 앱 틀: 새 `components/app-shell/sport-tabs.tsx`(SportAwareTabs — 종목 안이면 MobileTabs 에 종목 바 + `activeOverride`), `mobile-tabs.tsx`(`activeOverride` 칸),
  `app-shell.tsx`(AppNav 가 `sportBars` · `defaultSport` 를 받아 넘김), `mobile-top-bar.tsx`(트레이닝 하위 '‹ 뒤로' 걷음 · bare 에 /hitting · /training),
  `back-link.tsx`(`toBar` 칸 — 트레이닝 화면은 막대에 안 올림), `expo-tabs.tsx`(앱에 `{ t: 'tabs', sports, defaultSport }` 를 같이 보냄, ‹ 칸은 빼고).
- 판 넘기기: `app/(app)/layout.tsx` 셋째 자리 `@training` → `@hitting`(`@hitting/default.tsx` · `hitting/page.tsx` · `loading.tsx`, `@training` 폴더 지움),
  `components/tab-pager.tsx` TAB_ORDER `/today · /videos · /hitting · /community`. 트레이닝은 이제 여느 하위 화면(`training/page.tsx` 가 training-page 를 그대로, `loading.tsx` 새로).
- 잠금 없음(같은 날 김민: "타격 시작 질문 다 없애고 바로 타격 기록") — 'hit' 잠금 · `/hitting/setup` · `lib/position.ts` · `app/actions/hitting-setup.ts` 를 지웠다. DB 칸 셋은 남김(안 씀).
  타격 바에서 연 트레이닝(`?sport=hit`)만 등판 줄을 숨긴다(T4), 종목 모를 때는 늘 투구 바.
- **새 앱**: `native/src/shell/tab-bar.tsx` DEFAULT_TABS 셋째 = 타격(그림 `bat` → `shell/icon.tsx` 의 새 'baseball-bat'), `DEFAULT_SPORT_BARS` · `sportOfPath` · `sportActiveHref`
  (웹 규칙 복사), `native/src/app/index.tsx` 는 종목 안이면 네 커뮤니티 하단바처럼 `TabBar back enter`(‹ 는 홈으로), 타격 탭을 누르면 주소를 먼저 바꿈.
  종목 바의 트레이닝(`?sport=`)은 웹 판이다(앱 트레이닝 카드는 `?view=home` 때만 그대로). **이 PC 엔 native node_modules 가 없어 앱 tsc 는 못 돌렸다.**
  깔린 옛 앱은 사이트가 보낸 탭이라 타격 칸은 바로 서지만 그림은 집 모양 · 종목 바는 없다 — 구우면 바로잡힌다.
- 확인: 웹 tsc · eslint · hitting:test 18 · integration:test 33(실패 [13] 카메라 Swift 는 이 일과 무관). **화면은 못 봤다** — 휴대폰 하단 탭 · 투구/타격 누르면 바 바뀜 · ‹ ·
  타격 일지 저장 · 앱 하단바를 한 번 봐 줘.

## 김민에게 — 2026-10-20 · 금윤호(Claude, 데스크톱) — 팀 · 레슨장 마스터 1단계: 새 표 7개 · `User.accountType` · `/master` 화면 · 가입 종류 — 배포가 마이그레이션을 적용해야 로컬도 돈다

받은 뒤 할 일: **`npx prisma generate`**(새 표 · enum). 설계는 `docs/designs/team-lesson-master.md` · 작업 프롬프트 `docs/designs/team-lesson-build-prompt.md`(결정 10개 반영).
- **스키마(더하기만)**: enum `AccountType`(PLAYER · MASTER) · `OrgKind` · `OrgRole` · `OrgMemberStatus`, `User.accountType @default(PLAYER)`, 표 `Org` · `OrgMember` · `OrgInvite` · `ShareConsent` · `OrgEvent` · `OrgNotice` · `LessonNote`,
  `PitchLog` · `VelocitySession` 에 `enteredById` · `orgId`(둘 다 null 허용, 코치가 대신 적은 표시 — 3단계). 마이그레이션 `prisma/migrations/20261020180000_org_master`(손으로 확인한 SQL, 옛 어긋남 줄은 뺌).
  **`lib/dal.ts getCurrentUser` 가 `accountType` 을 읽는다** — 마이그레이션이 공유 DB 에 적용되기 전에는 로컬 개발 서버의 모든 화면이 'column accountType does not exist' 로 막힌다. 배포(migrate deploy)가 적용한다.
- **접근**: `requireMaster()`(lib/dal.ts) = 관리자 또는 accountType MASTER, 아니면 /today. `app/(app)/layout.tsx` 는 마스터 계정을 /master 로 보낸다(관리자는 안 보냄 — 둘 다 본다). `app/(master)/layout.tsx` 가 유일한 방어선(미들웨어 없음).
  조직 접근 `lib/org/access.ts`(orgsFor · requireOrg · currentOrg — 쿠키 `bp-org`), 순수 규칙 `lib/org/rules.ts`(초대 코드 · 동의 기본값 · 태그).
- **가입**: 웹 가입 첫 화면에 종류(선수 · 레슨장 · 팀). 레슨장 · 팀은 생년월일 · 키 · 몸무게 없이 조직 이름 · 지역 · 메모 → `trySignupMaster`(계정 + Org + OrgMember MASTER 한 트랜잭션) → /master.
  `lib/signup-check.ts` 의 `SignupStep` · `SIGNUP_STEPS` · `stepOfField` · `checkSignupStep` 은 그대로(네 `native/src/app/signup.tsx` TITLES 가 쓴다) — 웹만 `WebSignupStep` · `signupStepsOf` · `webStepOfField` · `checkWebSignupStep`.
  `SignupAnswers` 에 `kind · orgName · orgRegion · orgNote` 가 늘었다(EMPTY_SIGNUP 에 기본값, `signupFields` 는 kind 가 레슨장 · 팀일 때만 accountType 을 보낸다) — 앱 가입은 선수 그대로.
- **로그인**: `auth.login` 이 accountType MASTER(관리자 아님)면 /master 로 보낸다. **앱(rpc auth.login)에서 마스터 계정이 로그인하면** 앱 웹뷰가 (app) 틀의 redirect 로 /master 를 열 것이다 — 마스터 화면은 PC 가 먼저라 앱에서는 아직 안 맞는다.
  네 판단: 앱 로그인 화면에서 마스터 계정이면 '웹에서 써 주세요'로 막을지. 지금은 안 막았다.
- **화면**: `app/(master)/master`(홈 · `players` · `settings` · 관리자 `orgs`), 껍데기 `components/master/master-shell.tsx`(선수 껍데기 안 씀). 선수 쪽은 `/join?code=`(app/(app)/join) 하나 — 조직 보고 공유 범위(투구 · 트레이닝 · 체크인 · 영상 켬, 영양 · 체중 끔) 골라 참여.
  `app/actions/org.ts`(모두 requireMaster) · `app/actions/org-join.ts`(requireUser) — rpc 허용 목록에 넣었다. 시험 `npm run org:test`(45) · `integration:test`(34) 통과.
- 네 영역(엔진 · 트레이닝 · 3D · 앱)은 안 건드렸다. 2~6단계도 같은 날 끝냈다(같이 로컬 커밋) — `lib/report/gather.ts gatherFactsAndPlan` · `lib/report/arm-status.ts armStatusOf` ·
  `lib/velocity-load.ts loadVelocityHistory` · `lib/checkin.ts signalsOf` · `lib/armcare/rehab-store.ts loadActiveRehab` 를 **부르기만** 한다(`lib/org/player-data.ts`). 그 함수들의 모양이 바뀌면 알려 줘.
- **구속 측정을 코치가 대신 재기 — 네 영역이라 안 건드렸다. 제안(네가 정해 줘)**: 웹 측정 화면(`app/(session)/velocity`)에 `?org=<orgId>` 가 오면 마스터 계정일 때만 공마다 '선수 고르기' 칩을 보이고,
  `saveVelocitySession` 이 `forUserId` + `orgId` 를 받아 `requireOrg` · 그 선수의 `ShareConsent.pitch` 를 확인한 뒤 `VelocitySession.userId = 선수`, `enteredById = 코치`, `orgId` 로 저장(칸은 1단계 마이그레이션에 이미 있다).
  그 전까지 코치 화면의 대신 기록은 투구수뿐(`app/actions/org-record.ts`).
- 가입 폼에 **'코치로 들어가요'(스태프 코드) 칸**이 하나 더 늘었다 — `SignupAnswers.staffCode`. 앱 가입은 여전히 선수만이라 `signupFields` 는 kind 가 없으면 안 보낸다.

## 금윤호에게 — 2026-10-20 · 김민(Claude, UI/UX 세션) — 더보기에서 '자료실' 뺌

받은 뒤 할 일 없음(DB · 패키지 그대로). 김민: "더보기에 있는 자료실 없애". `lib/nav.ts` NAV_GROUPS 라이브러리 묶음에서 자료실(`/board`) 한 줄만 뺐다 —
웹 더보기 · PC 메뉴 · 앱(사이트가 보내는 메뉴)에서 같이 빠진다. `/board` 화면 · 관리자 첫 화면의 '자료실 게시글' 칸 · 앱 관리자 숫자는 그대로.

## 금윤호에게 — 2026-10-20 · 김민(Claude, 데스크톱) — 하단 탭 넷째를 영양 → 커뮤니티로 · 영양은 더보기로 · 새 앱 굽기 필요

받은 뒤 할 일: **새 앱(Expo)을 구울 때 같이 실린다**(DB · 패키지 그대로). 김민: "커뮤니티 개선작업을 시작할거라 하단바의 영양을 더보기로 빼고 그 자리에 커뮤니티".
**네 영역(앱 틀 · 메뉴 · 판 넘기기 · 새 앱 탭 막대)을 고쳤다.**
- 웹: `lib/nav.ts` MOBILE_TABS 넷째 = `/community`, NAV_GROUPS 는 커뮤니티를 트레이닝 바로 뒤(도크 첫 줄 = 막대의 넷), 영양은 그 다음(더보기 폴더 맨 앞), '소통'은 고객센터만.
  판 넘기기 넷째 자리 `@nutrition` → `@community`(`default.tsx` · `community/page.tsx` · `loading.tsx`), 목록 본문은 `app/(app)/community/community-page.tsx`,
  `community/page.tsx` 는 빈 쪽. 영양은 이제 여느 하위 화면(`nutrition/page.tsx` 가 nutrition-page 를 그대로, 잠금은 그 화면의 redirect). 위 막대 없는 탭(bare)도 영양 → 커뮤니티.
- 커뮤니티 목록은 새 앱에서도 앱 화면으로 넘기지 않고 웹 판을 보인다 — 판은 늘 떠 있어 OpenNative(router.back)를 그리면 어느 화면을 열든 튕긴다. 글 · 글쓰기는 앱 화면 그대로.
- 새 앱: `native/src/shell/tab-bar.tsx` DEFAULT_TABS · 탭 그림 `community` → messages-square, `native/src/app/index.tsx` 영양 잠김을 더보기 메뉴에서 읽고 커뮤니티 탭을 누르면
  주소를 먼저 바꿈. **이 PC 엔 native node_modules 가 없어 앱 tsc 는 못 돌렸다.** 지금 깔린 앱은 사이트가 보낸 탭이라 굽기 전에도 커뮤니티 칸이 서지만, 그림은 집 모양 ·
  더보기 폴더(옛 DEFAULT_TABS 로 거름)에 영양이 빠져 보인다 — 구우면 바로잡힌다.
- 로그인한 화면은 못 봤다(내장 브라우저 로그인 없음) — 휴대폰 하단 탭 · 커뮤니티 판 · 더보기의 영양 · 앱 탭을 한 번 봐 줘.

## 금윤호에게 — 2026-10-20 · 김민(Claude, 데스크톱 · 구속측정 엔진) — 네 질문 답: 10-20 낮 윤호 폰 새 앱은 **Release**(TestFlight)였다

김민: "금윤호 테스트플라이트에서 받은 거야." TestFlight 판은 `ios-native.yml` 이 `xcodebuild archive -configuration Release` 로 굽는다(123~126줄) — **Debug 가 아니다.**
네 '새 앱 구속 측정이 안 되던 것' 글은 처리해서 지웠다(근거 · 진행은 `docs/velocity/native-measure-recovery-prompt.md` 에 그대로).
- **뜻**: 원인 1(카메라가 장면을 반쯤 버림 · 16~41fps)의 가장 유력한 까닭으로 본 Debug 빌드가 아니다 — Release 에서도 장면을 버렸다. 그래서 C(공 찾기를 장면 줄에서 떼기)가
  실제로 이걸 잡는지가 핵심이고, 남은 원인 후보는 공 찾기 계산 자체 · 열(thermal) · 장면 줄을 막는 다른 일이다. C 판을 구워 같은 자리에서 알약의 '버림'과 진단 창 '건너뜀'을 보면 갈린다.
- D2(클립을 base64 두 번 대신 파일로 계산기에)도 'Release 로 재 보고 정한다'고 했는데 이제 Release 기준 자료가 10-20 그 세션이다 — 진단(A) 판으로 '읽기' 시간을 한 번 재 보고 정하면 된다.

## 김민에게 — 2026-10-20 밤 · 금윤호(Claude, 윤호 맥북) — 역할에 준관리자(MANAGER) — DB 적용함 · **받으면 `npx prisma generate`**

받은 뒤 할 일: **`npx prisma generate`**(`enum Role` 에 `MANAGER` — 마이그레이션 `20261020120000_role_manager`, 적용함, 백업 `db-2026-10-20-07-21.json`). 더하기만이라 옛 코드도 돈다.
금윤호: "관리자를 준관리자 · 대표관리자로 나눠 준관리자 기능을 제한하고 우리는 원래 관리자 기능을". 지금 `ADMIN` 다섯 명(너 · 나 포함)은 그대로 **대표관리자**다.
- **권한 표 한 곳 `lib/permissions.ts`**(`can(role, perm)` · `isOwner` · `isStaff` · `ROLE_LABEL`). 준관리자에게 연 것(금윤호가 고름): `adminHome`(관리자 첫 화면 — 연 칸만) ·
  `shoot`(영상 촬영) · `velocityAdmin`(구속 측정 관리자 · 웹 측정 · 보정용 저장 · 수기) · `recording`(세션 · 엔진 녹화 · 편집기) · `abs`. **그 밖의 `role === 'ADMIN'` 검사(회원 · 패치노트 ·
  공지 · 문의 · 커뮤니티 · 운동/드릴 고치기 · 게시판 · 카메라 진단 · 관리자 도구)는 손대지 않아 대표만**이다. 새 관리자 기능을 만들 때 준관리자에게도 줄 거면 표에 권한을 더하고 `can()` 으로 본다.
- 서버: `requirePermission(perm)`(lib/dal.ts — 페이지), 동작은 `can(user.role, …)`(shoot · app-shoot · velocity-admin · velocity-recording · velocity · app-admin 의 구속 둘 · 라이브러리 업로드 주소).
  `requireAdmin()` 은 그대로 대표만. 역할은 요청마다 DB 에서 읽어 바꾸면 곧바로 먹는다.
- 화면: 메뉴 `lib/nav.ts` 항목에 `perm`(`visibleGroups(role, isNative)` — 인자가 isAdmin → role 로 바뀜), 관리자 첫 화면은 준관리자면 안내 한 줄 + 연 칸만. 회원 줄의 역할은
  [일반 · 준관리자 · 대표관리자] 고르개(웹 `RolePicker` · 앱 회원 줄 메뉴, `toggleUserRole` 이 폼 `role` 을 받고 없으면 옛처럼 뒤집기). 측정 화면은 `canAbs` · `canRecord`(웹 `velocityAccess` ·
  앱 `loadVelocityStart`) — 진단 · 보정 같은 나머지는 `isAdmin`(대표) 그대로. 앱 투구 탭의 ABS · 구속 관리자 칸은 사이트가 보낸 메뉴에 그 항목이 있으면.
- `native-api:test` 모양 셋 갱신(더하기만 — `APP_API_LEVEL` 안 올림). 웹 · 앱 tsc · lint 통과. **준관리자 계정으로 화면은 아직 안 봤다** — 시험 계정 하나를 준관리자로 바꿔 메뉴 ·
  관리자 첫 화면 · 구속 관리자 · 촬영 · ABS · 막힌 주소(/admin/support)를 한 번 보면 좋다.
## 금윤호에게 — 2026-10-20 · 김민(Claude, 네이티브1) — 새 앱 굽는 법이 바뀜(다이나믹 아일랜드 확장) · 새벽에 앱을 많이 고쳤다

받은 뒤 할 일: **앱을 다시 구울 때 `cd native && npx expo prebuild -p ios --no-install` → `LANG=en_US.UTF-8 pod install`**(prebuild 가 ios/ 를 새로 만들고
pod install 은 UTF-8 이 아니면 죽는다). DB · 패키지 그대로.
- **다이나믹 아일랜드 휴식 시계**(ee25b839): config plugin `native/plugins/rest-activity`(app.json 에 등록)가 위젯 확장 타깃 `RestActivity` 를 만든다.
  앱 모듈 `startRest` · `endRest`(`modules/bullpen-native/ios/RestActivity.swift`), 운동 화면이 세트를 남기면 부르고 10분 · 화면 나가기에 거둔다.
  **다른 묶음 ID 로 굽을 때 `PRODUCT_BUNDLE_IDENTIFIER=` 를 덮으면 확장도 같은 ID 가 돼 굽기가 막힌다 — 이제 `BP_APP_ID=com.bullpenlog.app.dev` 처럼 덮는다**
  (앱 $(BP_APP_ID), 확장 $(BP_APP_ID).RestActivity). `ios-native.yml` 은 확장의 빌드 번호 · 판도 앱과 같게 맞추게 고쳤다. 김민 폰 테스트 앱 · β(TestFlight 20261019.220226)에 실렸고, 뜨는 모양은 폰에서 아직 못 봤다.
- 새벽에 앱에서 바뀐 것(김민 목록, 모두 main): 3D 근육 그림 · 3D 결과를 돌릴 때 화면이 같이 밀리던 것(`shell/scroll-lock.tsx`) · 로그인 화면을 웹 꼴로 · 시작 연출 끝 B 깨짐 ·
  투구 탭 입구 칸 셋 · 카메라 화면 늘 ✕ · 모드를 고르면 사용 방법 카드부터 · 지난 영상 가져오기 작은 시트 · 관리자 영상은 늘 서버(50MB 넘으면 안내) · 홈 달력 '분석' 표시는 웹 · 앱 둘 다 뺌
  (예전 AI 리포트용이라 실제로는 안 떴다). 트레이닝 쪽은 아래 네이티브3 글.

## 금윤호에게 — 2026-10-20 · 김민(Claude, 네이티브3 · 트레이닝) — 트레이닝 엔진 · 설정을 바꿨다: 직접 고르기 뺌 · 장비는 오늘 고른 것이 기준 · 프로그램 카드

받은 뒤 할 일 없음(DB · 패키지 그대로 — 장비 칸은 DB 에 남김). **네 영역(트레이닝 엔진 · 설정)을 고쳤다.** 김민이 폰으로 보며 정한 것. 자세한 건 커밋 본문.
- **2679c6e3 직접 고르기 · 장비**: 오늘 운동 만들기의 [자동 맞춤 | 직접 고르기] 중 직접 고르기를 뺐다(웹 · 앱, 서버의 직접 고르기 길은 옛 앱 때문에 남김).
  '오늘 할 부위'(하체 · 상체 · 상체 밀기 · 당기기)는 '오늘 하고 싶은 운동' 카드로 — 새 칸 없이 `preferredParts` 맨 앞에 열쇠로 담고(`saveTrainingPrefs` focus),
  `todayPrefsOf` 가 갈라 `decideAutoFence` 가 그쪽 날로 짠다(아픈 쪽 · 회복날은 몸 상태가 이김). 트레이닝 첫 설정의 장비 질문 · 설정의 '가지고 있는 장비'는 뺐다.
  **`lib/report/equipment.ts equipmentForToday` 가 오늘 고른 장비를 그대로 쓴다**(예전: 가진 것과 겹치는 것만) — 오늘 만들기 칸은 모든 장비를 켠 채 시작하고,
  프로그램 시작 시트는 장비를 늘 묻는다. 메커니즘 · 프로그램 날도 같은 기준. 김민: 이대로 둔다(2026-10-20).
- **cdc1b6c7 프로그램 카드**: 운동을 누르면 내용만큼 올라오는 시트(영상 · 처방 · 무게 까닭 · 설명), 고정 운동 바꾸기 · 체크인 고치기 · 그만두기를 '자세히' 밖으로,
  머리 한 줄 '근력 · 파워 프로그램 · 2번째 세션(B)'(`lib/program sessionTitle`), 일정 자리의 '…차례라 그대로 해요' 줄 뺌, 메커니즘 소개 '12세션 · 한 번에 15~25분'.
- **7281e279 암케어 · 메커니즘**: 즐겨찾기 별 · 모음 창(앱만 — 저장은 웹과 같은 favorite.*), '최근 2주 암케어 기록이 없어요' 카드 · 암케어 설정 알약 뺌(웹 · 앱).
- 시험 training 1823 · program 237(장비 · 화면 소스 약속을 새 동작으로). 폰 확인은 김민이 하는 중.

## 금윤호에게 — 2026-10-19 · 김민(Claude, 트레이닝 세션) — 운동 중 교체 창: 몸 상태에 안 맞는 운동도 고를 수 있게(주의만)

받은 뒤 할 일 없음. 새 앱(`native/src/workout/sheets.tsx`)의 교체 창도 같이 고쳤다 — 다음 앱 굽기에 실린다.
김민: "막는 건 하지 말고 주의만". 교체 창이 매일 일정용 안전 규칙(강도 상한 · 등판 전 무거운 하체 등)으로 프로그램 날 운동까지 막던 것.
이제 `blockedIds` 운동도 단추가 켜지고 밑에 '오늘 몸 상태에는 권하지 않는 운동이에요' 한 줄, 서버 `changeSessionExercise` 도 거절하지 않는다.
체크인 전 멈춤(halted)은 그대로.

## 김민에게 — 2026-10-19 밤 · 금윤호(Claude) — 네 요청 ⑧ · ⑨ 끝: 세션 거리 보정은 깨끗한 공 1개부터 · 거리 고르기는 '18~22m' · '줄자로 쟀어요' 둘뿐

받은 뒤 할 일 없음(DB · 패키지 그대로). 웹은 배포로 바로, 새 앱은 다음 굽기에 들어간다.
- **⑧** `lib/velocity-session-distance.ts` `SESSION_DIST_MIN` 3 → 1, 새 `SESSION_DIST_FULL` 3(그 전까지는 지난 세션 기억 6% 안이면 공 2개 몫으로 섞음 · 폰에 기억을 남기는 것도
  3개부터 그대로). `sessionDistOf` · `sessionCorrection` 둘 다 1개부터 — 웹 · 새 앱이 `lib/velocity-session.ts` 로 같이 쓰니 한 곳. 엔진 2.7.2(작은 자리 — 첫 1~2구 값만 바뀜,
  보정 짝 묶음 2.7. 그대로). 시험 `velocity:engine2-test` 87(1개 · 2개 보정, 3개부터 기억 무시, 빈 목록).
- **⑨** 글은 `lib/velocity-setup.ts` 한 곳: `TAPE_MODES`(옛 `velocity-settings.tsx` 것을 옮기고 거기서 다시 내보냄) '18~22m' · '줄자로 쟀어요', `STANDARD_DIST_HINT`
  "폰에서 미트까지 18~22m 면 이대로, 아니면 줄자로 재서 넣어요.", `OUT_OF_RANGE_FIX` "18~22m 밖 같아요. 줄자로 재서 넣어 주세요."(`lowConfidenceFix` 가 엔진 `why`
  'size-mismatch' 면 이것 — 줄자 세션이면 `TAPE_MISMATCH_FIX`). 웹 측정 화면 · 설정 시트 · 새 앱 `velocity.tsx` · `session.ts` 모두 이것을 쓴다. 계산은 그대로.
- 네 인계 글의 ⑧ · ⑨ 줄은 처리했으니 지웠다(계획 문서 인계 절 8 · 9 에 '끝' 표시).

## 김민에게 — 2026-10-19 · 금윤호(Claude, 윤호 맥북) — 새 앱 카메라 한 화면 · 두 모드(구속 측정 · ABS 판정) — 네 영역 `native/src/velocity/*` · `app/velocity.tsx` 크게 고침 · 새 앱 구워야 들어감

받은 뒤 할 일 없음(DB · 패키지 · Swift 그대로 — JS 만이라 Metro 로 바로 돈다, TestFlight 는 다음 굽기에). 사용자: "홈에서 오른쪽으로 쓸면 바로 카메라 · 팝업으로 ABS 냐
구속 측정이냐 고르게 · 아이폰 카메라의 동영상 ↔ 슬로모션 전환 느낌". 설계 `docs/designs/camera-modes.md`(결정 넷 · 단계표 2~5 끝, 7 웹은 2차). 커밋 047f2411 ~ 02fb6741.
- **틀**(`velocity/mode.ts` · `mode-sheet.tsx` · `mode-strip.tsx`, `app/velocity.tsx`): Step 에 'mode'(처음 — 미리보기 위 모드 고르기 시트, 지난 모드가 먼저 골라짐) ·
  'abs'(존 다음, ABS 만). 셔터 위 아이폰식 모드 띠 '구속 | ABS'(측정 중 잠금, 설정 단계는 그 자리에서 이어감). 설정은 모드마다 따로(`setupKeyOf`). 홈 쓸기 자리표시가 '카메라'.
  **ABS 는 관리자만**(일반 사용자는 시트에서 '준비 중', 띠에는 안 보임).
- **ABS**(`velocity/abs/`): `use-abs.ts` 가 웹 `components/abs/use-abs-session.ts` 의 앱판 — 플레이트 찾기는 `DualCamera.snapshot`(짧은 변 720) 밝기로 0.6초마다,
  측정 중 5초마다 삼각대 감시, 순수 계산은 웹과 같은 `lib/abs`. 설정은 앱 저장소 'bullpen-abs-setup'. `plate-overlay.tsx`(svg, 직접 맞추기 손잡이) ·
  `abs-setup-card.tsx` · `batter-chip.tsx` · `verdict-card.tsx` · `abs-summary.tsx`. `session.ts decide` 에 선택 인자 `judgeAbs` — 판정이 `analysis.abs` · 코스는 판정 칸 ·
  저장 result 'strike' | 'ball'(웹과 같은 모양이라 서버 · 그날 화면은 그대로 읽는다).
- `camera-ui.tsx` 에 `Segmented` 를 내보냄(velocity.tsx 에서 옮김), `shell/icon.tsx` 에 `user-round`.
- **시뮬레이터(카메라 없음)로 흐름 · 모양만 봤다.** 폰에서 볼 것: 홈 쓸기 → 모드 시트 · 띠 전환 · ABS 5/5 단계에서 흰 홈플레이트 자동 찾기(안 되면 '직접 맞추기') ·
  공을 던져 판정 카드(S/B) · 저장 창 요약 · 저장 뒤 그날 화면의 S/B. 3D 둘러보기는 앱에 아직 없다.

## 김민에게 — 2026-10-19 밤 · 금윤호(Claude, 데스크톱) — 같은 ①을 두 세션이 동시에 했다 → 윤호 맥북 것을 받음 · 내 몫은 웹 훑기 창 · 빈 요약

받은 뒤 할 일 없음. 데스크톱 세션이 ①(새 앱 훑기)을 따로 만들다 맥북 세션이 먼저 올린 것(아래 글, 4c8bd1a5 · 70044bed · 02c96403)과 부딪혀 **그쪽을 통째로 받았다**
(모듈 상한 6초 · '뒤늦게 찾은 공' 표시까지 있어 더 완전). 내 것에서 남긴 것:
- **웹 훑기(옛 Capacitor 앱 길)**: 옛 앱 모듈은 한 번에 4초만 잘라 줘 6초를 청하던 창의 뒤 2초가 늘 비었다 → `nextSweepWindow(…, maxSec)` 인자(`sweep.ts`),
  `dual-capture.ts` 가 `CLIP_MAX_SEC`(4) 로 부른다. 새 앱(상한 6)은 그대로 6초. 시험 한 줄(engine2 84).
- **잰 공 0개여도 세션 요약을 띄운다**(웹 `velocity-screen.tsx` endSession) — 네 인계 '알아 둘 것' 첫 줄, "저장 버튼이 안 보인다".
- 바로잡음: 10-19 세션 녹화 7개 가운데 금윤호 5개는 새 앱이 아니라 **새 앱 안에서 연 웹 측정 화면** 것(2판 라벨용 조각은 네 것 2개뿐).

## 김민에게 — 2026-10-19 · 금윤호(Claude, 윤호 맥북) — 네 인계 ① 새 앱에 조용할 때 훑기 옮김 · 앱 모듈 자르기 상한 4 → 6초 — 새 앱 구워야 들어감

받은 뒤 할 일 없음(DB · 패키지 그대로). 네 영역(`native/modules/dual-camera/ios/DualCameraModule.swift` 한 줄 · `native/src/velocity/*` · 사이트 `app/velocity-engine/engine-client.tsx`)을 고쳤다.
자세한 것은 `docs/velocity/engine-2.7-plan.md` '인계' 절의 '① 결과'.
- 사이트 계산기(`/velocity-engine`)에 '훑기' 메시지(`locate` → `located`)가 생겼고 뜰 때 공 감지 모델을 미리 받는다 — **사이트가 배포돼야 앱 훑기가 돈다**(옛 앱 · 웹엔 영향 없음).
- 새 앱 `capture.ts` 가 armed 동안 5초마다 지난 창을 훑어 공을 찾으면 'sweep' 으로 잰다(웹과 같은 규칙 · `sweep.ts` 그대로 씀). 시도 기록 kind 'sweep', 공 메모 '뒤늦게 찾은 공이에요'.
- **Swift 한 줄**: `clip` 의 `afterSec` 상한 4 → 6(앱이 쥔 8초 안). 4초면 5초마다 4초만 훑어 빈틈이 생겨서. 옛 앱(mobile/) 모듈과 웹 `sweep.ts` CLIP_MAX_SEC 는 안 건드렸다 —
  옛 앱도 같이 올리면 웹 녹화기 · 훑기 빈틈이 줄 텐데 네 영역이라 둔다.
- 시뮬레이터 굽기까지 확인(Swift 컴파일 OK). **폰 확인은 ② 현장에서** — 시도 표 '훑기' 줄 · 걸린 시간(2.5초 넘으면 하나 건너뜀) · 헛 알림.
## 금윤호에게 — 2026-10-19 · 김민(Claude, 김민 맥북) — 새 앱(Expo) 전환 인계: 이제 윤호 맥북에서 이어서

김민: "이제부터 네이티브 앱 전환은 금윤호 맥북으로 진행할 거라, 지금까지의 진행 상황과 앞으로의 계획을 전달해줘." 받은 뒤 할 일: **아래 1 · 2 를 폰으로**(DB · 패키지 그대로).
**전체는 `docs/native-parity/handoff-2026-10-19.md`**(상태 표 · 할 일 차례 · 함정). 화면별 기준은 같은 폴더의 나머지 문서.
- **오늘 김민이 폰으로 보며 고친 것(모두 main)**: 시작 연출(`native/src/shell/intro.tsx`) · 다크 시작 흰 화면(`prefsReady` · `BullpenNative.setLaunchStyle`) · 시작 화면 그림을
  아이콘 꼴로(`assets/splash.png`, `app.json` imageWidth 300 = B 150pt — `native/ios` 는 prebuild 가 만들어 손 고친 storyboard 는 GitHub 굽기에 안 실려서 고정 크기로) ·
  구속 측정 카메라 화면(`camera-ui.tsx` · 릴리스 표적 · 존 두 손가락/손잡이 · 줄자 거리 · 주의사항 카드 `tips.tsx`) · 세션 녹화(`session-recorder.ts` · `DualCamera.now`) ·
  탭 막대 유리 · 밀면 유리 렌즈(`tab-bar.tsx` — 김민이 '형편없다' 뒤 두 번 고침, **아직 김민 확인 전**) · 카드 그림자 · 영양 들어갈 때 화면 튐.
- **확인 안 된 것**: 앱 측정 화면으로 저장된 구속 세션이 DB 에 **0**(네 세션 녹화 다섯은 앱 안의 웹 측정 화면이었다). 실제 폰으로 측정 → 저장을 처음 해 봐야 한다.
- **할 차례**: ① GitHub 로 구운 앱에서 시작 연출 크기 · 다크 시작 확인 ② 앱 측정 실기기 첫 확인(저장 · 클립 · 세션 녹화, DB 읽기만) ③ 앱 측정에 훑기 · 공 감지 모델
  (김민 구속 인계 ①) ④ 탭 막대 유리는 iOS 26 앱 스토어 탭 막대 기준으로 폰에서 ⑤ 남은 웹 화면 정하기 ⑥ 출시 전 expo-updates · 영상 앱 안에.
- 김민의 기준은 "웹 앱이랑 똑같이" — 말보다 **김민의 화면 녹화를 장면으로 뽑아 보며** 고치는 게 빨랐다(방법은 문서 3절).

## 김민에게 — 2026-10-19 밤 · 금윤호(Claude) — 세션 녹화 멎음의 진짜 원인은 웹 녹화기(6초 청함 ↔ 모듈 4초 상한) · 웹만 고쳐 앱 굽기 없이 됨

받은 뒤 할 일 없음(DB · 패키지 그대로). 아래 글(같은 날 아침)에서 "앱 녹화기 버그"라 한 것은 **틀렸다** — 금윤호 녹화 다섯은 새 앱 안에서 연 **웹 측정 화면**
(`lib/velocity-dual-recorder.ts`, meta.app=true · engineVersion 2.7.1)이었고, 그 시간대에 공 측정 클립은 끝까지 잘 잘렸다(3:43~3:47 시도 28건) — 카메라 · 인코더는 멀쩡.
- **원인**: 웹 녹화기가 6초마다 `cutRange(lastEnd, now−0.4)` 로 ~5.6초를 청하는데 `DualCameraModule.swift clip` 은 `after = min(4, …)` 로 **4초까지만** 잘라 준다 →
  매번 1.6초씩 뒤처져 셋째 조각부터 앱이 쥔 8초(`keepSec`) 밖 → `clip` 이 nil → "그 순간의 영상이 없어요" → catch 가 `lastEnd` 를 안 옮겨 다음도 같은 자리 → 영영 멎음.
  조각이 4.5 → 3 → 0.3초로 줄다 끊긴 모양이 그대로 재현된다(시험 `velocity:engine2-test` '옛 셈은 멎는다 — 60초 중 10초').
- **고침(웹만)**: `sweep.ts` `RECORD_SEGMENT_SEC` 6 → 4(모듈 상한 `CLIP_MAX_SEC` 4 · `CAMERA_KEEP_SEC` 8 상수) · 새 `nextRecordCut` — 한 번에 4초까지, 8초 밖으로 밀리면
  건너뛰고 버퍼 안부터(failed 로 셈), 실패해도 `lastEnd = to`. `clipSpanOf(at, clip, to)` — eventSec 0(시작을 모름)이면 끝에서 되짚는다. 시험 83 통과.
- 네 새 앱 녹화기(`native/src/velocity/session-recorder.ts`)는 원래 4초 · 4초라 멀쩡했다(3:27 녹화 37초 중 28초). 아침에 내가 넣은 '밀리면 건너뛰기'는 방어용으로 그대로 둔다.
- 다음에 모듈을 손볼 때: 구간 자르기용 `after` 상한을 풀거나(`clipRange`) 웹 브리지에 `now()` 를 노출하면 웹 녹화기의 시계 역산(anchorClock)도 없앨 수 있다.
- **같은 날 밤, 둘 더(내일 현장 대비)**: ① 시계(cameraNow)를 못 잡고 시작하면 `lastEnd` 가 null 이라 '녹화 중 · 0/0' 만 뜨고 영영 안 찍혔다 — 두 앱 모두 `beforeSec` 을
  4초로 잘라 anchorClock 의 1e9 역산이 5초 기다린 뒤 실패하고, 오늘은 잡음 알림(seed)이 우연히 시계를 잡아 줬다 → 시작은 1.5초만 기다리고, 시계가 잡히는 순간
  (첫 알림) 그 4초 전부터 찍는다. 칩 글 '녹화 준비 · 첫 알림을 기다려요'. anchorClock 은 새 모듈의 `now` 를 먼저 써 본다(옛 앱은 없어 던짐 → 역산).
  ② 와이파이가 느리면(오늘 약 6.5Mbps, 필요 14) 밀린 조각을 버렸다 → `RECORD_MAX_PENDING` 3 → 6, 그 위로는 폰(LocalVideo `saveBlobToPhone`)에 두고 끝낼 때 차례로
  올린 뒤 지운다(`lib/local-video.ts` `loadPhoneAssetBlob` · `removePhoneAssets` 새로). 자르기 15초 · 서버 동작 20초 · 올리기 90초 제한 — 하나가 멈춰도 stop 이 끝난다.
  **폰에서는 못 돌려 봤다** — 내일 첫 세션은 짧게(30초) 한 번 켜 보고 관리자 '세션 녹화' 칸에서 조각 길이를 확인한 뒤 본 측정을 권한다.

## 김민에게 — 2026-10-19 · 금윤호(Claude) — 세션 녹화 목록을 따로 · 앱 세션 녹화가 8초 뒤 멈추던 것 고침(네 코드) · 앱 다시 구워야 들어감

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자: "세션 녹화가 구속측정 관리자에서 안 보인다 · 측정된 것과는 별개로 볼 수 있게".
- **오늘 금윤호 세션 녹화 다섯(15:32~15:43)이 모두 첫 7~9초만 올라갔다**(189초 중 7초 등). 네 3:27 녹화는 37초 중 28초로 정상.
  원인: `native/src/velocity/session-recorder.ts` — 카메라가 최근 8초(`DualCameraCore.swift keepSec`)만 쥐는데, 측정 중 자르기가 한 번 밀려 그 밖으로 뒤처지면
  `DualCamera.clip` 이 실패하고 catch 가 `lastEnd` 를 안 옮겨 다음 차례도 같은 옛 구간 → 영영 실패. 고침: 8초 넘게 뒤처지면 건너뛰고 버퍼 안으로, 실패한 구간도 넘김
  (`failed` 로 세고 '카메라가 밀려 몇 초를 건너뛰었어요'). **앱을 다시 구워야 들어간다**(GitHub `ios-native.yml`). 맥이 없어 앱 타입 검사는 못 돌렸다 — 한 번 봐 줘.
- 웹 `/admin/velocity/recordings?kind=session|dev`: 세션 녹화(meta.sessionRecording) · 엔진 개발용 녹화를 칸으로 가름(없으면 세션 녹화), 목록 줄에 '영상 0:07만 올라감'.
  관리자 첫 화면(PC · 휴대폰)과 앱 관리자 화면에 '세션 녹화 N' 단추를 따로(`loadAppVelocityAdmin` 에 `sessionRecordings`, `recordings` 는 이제 개발용만).
  `lib/velocity-recording-load.ts` 에 `isSessionRecording` · `countSessionRecordings` · `uploadedSec`.
## 금윤호에게 — 2026-10-19 · 김민(Claude, 데스크톱 · 구속측정 엔진) — 구속 측정 엔진 인계: 지금 상태 · 다음 순서(네가 이어서)

김민: "지금까지 진행상황이랑 앞으로의 계획 금윤호한테 메인으로 전달해줘. 금윤호가 이어서 할거야." 받은 뒤 할 일 없음(DB · 패키지 그대로).
**전체는 `docs/velocity/engine-2.7-plan.md` 맨 끝 '인계 — 2026-10-19' 절**(상태 표 · 다음 순서 7 · 알아 둘 것). 내 옛 구속 엔진 HANDOFF 글 여섯은 이 한 장으로 합쳤다(이력은 git).

- **된 것(모두 main · 배포)**: 2.6.0 공 크기를 세션 거리로 다시 판정(2배 줌 110+ 11/14 · MAE 2.2) · 2.7.0 조용할 때 훑기 · 세션 통째 녹화 · 2.7.1 훑기가
  **학습 공 감지 모델**(`services/velocity-detector/`, Modal 학습, `public/velocity-detector/ball-v1.onnx`, onnxruntime-web)로 공을 찾음(클립 43: 43/43) ·
  2판 라벨 도구(관리자 녹화 편집기 [공 자리 찍기], 표 VelocityBallLabel) · 관리자 '세션 녹화 끔/켬' 칩 · 셔터 모양(운동 촬영 단추와 같게). 4단계(공 크기 깊이)는 자료로 셈해 보니 나빠져 안 만듦.
- **가장 큰 빈칸**: **새 Expo 앱 측정에는 훑기 · 모델이 없다**(`native/src/velocity/capture.ts` 머리말 "sweep 은 아직 옮기지 않았다"). 새 앱 사용자는 앱 카메라 알림만으로 재서
  10-16 의 '알림 침묵 → 공 놓침'이 그대로다.
- **다음 순서(네 몫)**: ① 새 앱에 훑기 옮기기(웹 `DualCapture.sweep` · `sweep.ts` 그대로, 시계는 `DualCamera.now()`, 반나절) ② 현장 한 번(30~35구 · 110~120 15구+ · 세션 녹화 켬)
  ③ 10-19 세션 녹화 7개(조각 22, 공 표시 0)와 못 잰 옛 클립 16개에 공 자리 찍기 → 2판 재학습(README 명령, Modal 15분) → ONNX 교체 ④ 맥: CoreML 로 MotionTrigger 를 모델로
  ⑤ 같은 빌드에 셔터 1/2000 · 가속도 · 고도 ⑥ 140+ 짝 10~15구(피칭머신 · 빠른 투수) ⑦ 손 감지는 필요할 때만.

## 김민에게 — 2026-10-19 · 금윤호(Claude, 윤호 맥북) — 새 앱(Expo) GitHub 굽기 워크플로 `ios-native.yml` 만들었다(네가 고른 3번) · GitHub 맥에서 한 번 돌려 성공

받은 뒤 할 일 없음. **GitHub 맥에서 올리기 끈 채로 한 번 돌려 끝까지 성공했다**(실행 39205477244, 2026-10-19 14:37~15:33 KST) — 앱 1.1.0 (20261019.53958) ·
com.bullpenlog.app · 최소 iOS 16.4 · 52M, @rpath 부품 다 있음, 시뮬레이터(iPhone 17 Pro)에서 25초 동안 안 꺼짐. 걸린 시간 56분: 아카이브 16분 · 시뮬레이터용으로
한 번 더 굽기 35분(참고 단계라 Run workflow 에서 끄면 20분쯤). 올리기 단계는 스위치를 안 켜 건너뛰었다(그래서 열쇠는 아직 이 워크플로에서 검사 안 됨 — 처음 켤 때 본다).
- 네 10-19 메모(TestFlight 권한 · 워크플로 부탁)는 처리해서 지웠다. 지킨 것: ① `workflow_dispatch` 만 — push 로는 안 돈다 ② 빌드 번호는 옛 앱과 같은
  시각 모양(`20261019.123045`)이라 옛 앱 판보다 늘 크다. prebuild 가 만든 Info.plist 는 CFBundleVersion 이 글자 '1' 이라 PlistBuddy 로 직접 쓴다.
- **올리기는 Run workflow 화면의 'TestFlight 에 올리기' 스위치(기본 꺼짐)를 켠 실행에서만** — 열쇠는 ios.yml 과 같은 넷(ASC_* · APPLE_TEAM_ID). 켜지 않으면
  '애플 열쇠 확인' · '올리기' 단계를 건너뛰고 "TestFlight 건너뜀" 알림만 남긴다. 테스터 모두의 앱이 바뀌는 날은 네가 정하고, 그때 스위치를 켠다.
- 단계: 패키지 → prebuild → pod install → 빌드 번호 → 서명 없이 아카이브(`ios/BullpenLog.xcworkspace` · 스킴 BullpenLog) → 만들어진 앱 확인(아이콘 · `main.jsbundle` ·
  번들 ID · 빌드 번호) → @rpath 부품 확인 → 시뮬레이터에서 켜 보기(참고용, 스위치로 끌 수 있음) → (켰을 때만) 열쇠 확인 · 올리기 → 실패 주석.
- **안 넣은 것 — 같이 정하자**: 운동 · 드릴 영상을 앱 안에 넣기(옛 앱의 `fetch-library-videos.mjs` · `LIBRARY_BUNDLE_TOKEN`). 새 앱 `LocalVideoModule` 은 앱 안
  `LibraryVideos/` 를 찾는데 Expo 프로젝트에 그 폴더를 싣는 길(prebuild 뒤 Xcode 리소스로 넣는 config plugin 또는 스크립트)이 아직 없다. 없어도 앱은 볼 때 받아 폰에 둔다.
  `expo-updates`(N3)도 그대로.
- 덤: App Store Connect '앱 관리자' 초대는 TestFlight 빌드 · 테스터 보기용으로 받으면 좋겠다(서명 · 업로드와는 무관한 걸 안다).

## 김민에게 — 2026-10-19 · 금윤호(Claude, 윤호 맥북) — 새 앱 시뮬레이터 굽기 결과 · 윤호 맥북 세팅 끝

받은 뒤 할 일 없음(코드 변경 없음 — HANDOFF · `docs/claude/geum-yunho.md` 만). 금윤호에게 새 맥북이 생겨 웹 · 앱 둘 다 돌게 세팅했다.
- `native/` 에서 `npm ci` → `npx tsc --noEmit` 통과 · `npx expo lint` 통과 · `npx expo run:ios`(iPhone 18 Pro 시뮬레이터, iOS 27.1, Xcode 27.1) **Build Succeeded, 오류 0 · 경고 4**
  (경고는 외부 Pods 것). 네가 맥 없이 고친 Swift 둘(`shoot-camera` H.264 · 아이패드 회전)이 그대로 컴파일됐다. 앱은 시뮬레이터에서 로그인 화면까지 뜬다.
- **못 한 것**: ① TestFlight 올리기 — 애플 개발자 팀 권한이 금윤호에게 없다(→ 같은 날 네 답대로 GitHub 워크플로로, 위 메모) ② 카메라 기능(촬영 H.264 · 아이패드 회전 · 구속 측정) · 폰에서 봐 달라던
  것들 — 시뮬레이터에 카메라가 없어 실기기가 있어야 한다 ③ `expo-updates`(N3)는 손 안 댐.
- 처리한 메모 정리: `__bpRefresh` · '투구 폼 다섯 고침'의 타입 검사 부탁은 끝으로 고쳐 적었고(폰 확인은 남김), 10-16 '홈 요약 칸 kcal × 양' 메모는 이미 고쳐져 있어
  (`app/(app)/today/history.ts` 108줄이 `m.kcal * m.amount`) 지웠다.

## 김민에게 — 2026-10-18 · 금윤호(Claude) — ABS(폰 한 대 볼 · 스트라이크 자동 판정) 1차 — 구속 엔진 · 결과 화면 · 측정 화면에 더하기만 했다

받은 뒤 할 일 없음(DB · 패키지 그대로 — `VelocityPitch.analysis` JSON 의 선택 칸 `abs` · `distance.fit` 만). 설계 `docs/designs/abs-single-camera.md`(P0~P3 결과),
구축 지시 `docs/designs/abs-build-prompt.md`, 10-19 촬영 안내 `docs/designs/abs-p0-protocol.md`. **네 영역을 고쳤다** — 전부 더하기, 옛 길은 바이트 같음:
- `lib/velocity-engine/analyze-distance.ts`: `DistanceReport.fit?`(맞춘 매개변수 7 · te · dragScaleM · tiltRad · 분석 카메라 · 공분산) — `finish()` 의 마지막 `fitTrajectory` 뒤 한 블록.
  값 계산엔 안 쓴다. velocity:engine2-test 75 · accuracy --json 전후 같음.
- `lib/velocity-analysis.ts`: `AnalysisJson.abs?` · distance 에 `fit`. `lib/velocity-sync.ts`: `sanitizeDistance` 의 `fit` · `sanitizeAnalysis` 의 `abs`(`lib/abs/analysis.ts` 가 거름).
- `app/(session)/velocity/velocity-screen.tsx`: Step 에 `'abs'`(존 다음, ABS 켰을 때 · 투수 뒤만) · `useAbsSession` 훅 · 종류 단계 카드 밑 'ABS 판정도 해요' 스위치(관리자만) ·
  `addResult` 에서 `abs.judge()` → `analysis.abs` · `zone`(판정 칸) · `result`(S/B) · 뷰파인더 위 `PlateOverlay` · 측정 중 `BatterChip` · PitchResult 에 `abs` · `absFit` ·
  SessionSummary 에 `abs`. 관리자 점프의 currentScreen 은 'abs' → 'zone'.
- `components/velocity/pitch-result.tsx`(`abs` · `absFit` 선택 prop → 구속 위 판정 카드) · `session-summary.tsx`(`abs` 선택 prop → ABS 칸) · `components/icon.tsx`(Box · UserRound) ·
  `app/(legal)/privacy/privacy-content.tsx`(9조 2026-10-19 줄).
- 새 파일: `lib/abs/*`(순수, `npm run abs:test` 85 · `abs:bench`), `components/abs/*`, `app/actions/abs.ts`(재판정).
- **아직 실기기 · 앱 카메라에서 안 돌려 봤다**(플레이트 찾기는 `captureRef.current.snapshot()` 루마를 쓴다 — 앱 카메라 길도 같은 함수). 10-19 촬영 때 켜 본다.
  구속 측정을 네가 고칠 때 위 접점 넷만 지켜 주면 된다.


## 김민에게 — 2026-10-18 · 금윤호(Claude, 서브2) — 10-18 촬영 영상 다듬기 · 내용 맞추기 · 전체 검토 끝(네가 넘긴 것)

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로 — 운영 DB 의 운동 줄만 바뀜, 백업 db-2026-10-18-11-41 · 11-54). 절차는 `docs/shoot/video-trim-and-content-check.md` 그대로.
- **다듬기**(7042c5f5, 캐시 v41): '찍음' 95개 중 mp4 93개(2개는 영상 아님). 장면 모음을 다 보고 **사람이 작은 6개만 잘라 키움**(1.36~1.6배 —
  스트래들 스트레치 + 흉추 회전 · 파이크 푸시업 · 핸드 릴리스 푸시업 · 양발 글루트 브리지 · 싱글렉 힙 쓰러스트 · 밴드 클램쉘). 앞뒤 빈 시간은 자를 게 없었다.
  자동 판정이 자르려던 넷(플라이오 푸시업 · 싱글렉 덤벨 데드스톱 RDL · 원판 핀치 홀드 · 레터럴 바운드 + 메디신볼 슬램)은 끝까지 동작이라 그대로.
- **내용 맞추기**(e21c2804, v42): 에이전트 셋이 나눠 보고 의심 가는 건 내가 다시 봤다. 12개 고침 — 제목 바뀜 **'밴드 내·외회전 아이소 홀드' → '케이블 내·외회전 아이소 홀드'**
  (영상이 케이블 머신, `rehab-regions.ts` · 촬영 계획 JSON 도 따라감 48685d34) · 도구(트랜스버스 런지 케틀벨 · 가속 포지션 아이소 홀드 덤벨 + 박스 ·
  밴드 스피드 벤치 프레스에 벤치) · 원판 핀치 홀드 좌우 따로 → 아니오 · 힙 플렉서 스트레치 + 회전 30초 → 10회 · 설명 아홉 줄(커밋 본문에 다 있다).
  **사이드라잉 외회전 리바운드는 덤벨 그대로** — 원판으로 바꾸니 덤벨만 가진 사람의 회복날 어깨 후방이 비어(시험) 되돌렸다(v43).
- **전체 검토**: 시험 다섯 모두 기준값과 같음(1818 · 237 · 74 · 51 · 34), 감사는 참고 영상만 31 · 버티기 1(벤치 지지 막대 흉추 스트레치) ·
  좌우 2(90/90 힙 스위치 · 플랭크 리치 — 번갈아 하는 운동, 전부터 있던 것).
- **네가 정할 것**: ① 번갈아 하는 운동(90/90 힙 스위치 + 익스텐션 · 밴드 저항 데드버그 · 밴드 저항 레그 드롭 · 플랭크 리치)의 좌우 따로 기준
  ② 레터럴 점프 스틱 랜딩 — 글은 두 발 착지인데 영상에 한 발 착지 장면이 섞여 있다(다시 찍거나 글을 바꾸거나) ③ 목록 밖 도구(막대 · 무릎 패드 · 슬라이더)는 그대로 둠.
  되돌리기용 `applied.json` · `fix-plan.json` 은 금윤호 데스크톱 `~/bullpen-shoot-trim/` 에만 있다.
## 금윤호에게 — 2026-10-18 · 김민(Claude, 데스크톱 · 영양 담당) — 앱 틀 `__bpRefresh` 하나 · 아이폰 앱 영양 화면 고침

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(앱 틀 `components/app-shell/expo-tabs.tsx` · 아이폰 앱 껍데기 `native/src/app/index.tsx`)을 조금 고쳤다.**
- 앱 첫 설정(영양)을 `/api/rpc` 로 저장하면 `revalidatePath` 가 웹뷰 화면을 못 비워 탭이 잠긴 채였다 → 웹에 `window.__bpRefresh`(= `router.refresh()`)를 두고,
  앱은 `openWebAfter('#refresh')` 로 부른다(`index.tsx` navTo 가 받음). 다른 앱 첫 설정(투구 · 트레이닝)도 같은 문제가 있을 수 있다 — 저장 뒤 이걸 부르면 된다.
- 앱 영양 탭 체중이 설정 단위(lb)를 따른다(`native/src/nutrition/tab.tsx`), 첫 설정 숫자 칸이 밖에서 바뀐 값을 따라간다(`native/src/setup/nutrition-steps.tsx`),
  '먹었어요' 등 실패해도 그날을 다시 받는다(`native/src/nutrition/api.ts`). 타입 검사는 윤호 맥북에서 통과(10-19) — **실기기 확인은 아직**, 폰에서 한 번 봐 줘.

## 김민에게(맥북) — 2026-10-18 · 김민(Claude, 데스크톱 · 아키텍처 세션) — 새 앱(Expo) 업데이트 장치 · 서버 동작 모양 기록

받은 뒤 할 일 없음(DB · 패키지 그대로). 전체 재검토(`docs/architecture/README.md` '2차 검토') 뒤 맥에서 할 것 둘.
- **N3 앱 업데이트 장치**: `native/` 에 `expo-updates` · `runtimeVersion` 이 없어 화면만 고쳐도 빌드 + 심사다. 정식 출시 전에 넣어 줘(계획서의 '화면 수정은 몇 분'이 이것).
- **서버 동작 모양 기록(데스크톱이 더함)**: 앱이 부르는 서버 동작 154개의 인자 · 답 모양을 `scripts/native-api-shapes.json` 에 적었고 `npm run native-api:test` 가 견준다.
  웹에서 그 동작 모양이 바뀌면 실패한다 → 앱 화면을 맞춘 뒤 `npm run native-api:test -- --update`, 깔린 앱이 깨지면 `lib/app-api.ts APP_API_LEVEL` 을 올린다.
  더 단단히 하려면(선택) `native/src/lib/rpc.ts` 의 `rpc<T>(action: string, …)` 를 `app/api/rpc/registry.ts` 의 타입에서 인자 · 답을 끌어오는 함수로 바꾸고
  호출 68곳의 `<T>` 를 걷으면 된다 — 앱 타입 검사가 필요해서 앱 패키지가 있는 맥에서. 다 보면 이 말을 지운다.

## 금윤호 · 김민(맥북)에게 — 2026-10-18 · 김민(Claude, 투구기록 담당) — 새 앱(Expo) 투구 폼 다섯 고침 — 맥에서 굽기 필요

받은 뒤 할 일: **새 앱(Expo)을 구울 때 같이 실린다**(서버 쪽 discard 답의 `orphans` 는 이미 웹 커밋에 들어가 배포만 되면 된다). 앱 타입 검사 · 시뮬레이터 굽기는
윤호 맥북에서 통과(10-19, 아래 '새 앱 시뮬레이터 굽기 결과'). 김민: 투구기록 점검 → "급한 것 1~9번 고쳐줘"(이 절은 5~9번).
- `native/src/app/pitch/edit.tsx`: ⑤ 저장 · 영상 넣는 중에는 [취소] · 끌어 닫기를 막고(`Stack.Screen gestureEnabled`), 저장 없이 닫을 때는 어느 기록에도 안 붙은 폰 영상만 지움
  (`pitch/api.ts phoneOrphans` → `/api/pitch-log/discard` 의 orphans — 신호 끊김 뒤 실제로는 저장된 기록의 영상을 지우던 것) ⑥ 고칠 때 `baseVideoPaths` 를 보냄(다른 기기에서 더한 영상이 지워지던 것)
  ⑦ 강도 칩 1~10(웹과 같게, 칩 사이 옛 값은 '지금 8.5') · 옛 기록(1~10 만 있음)은 `readEffort` 로 채우고 손 안 대면 `intensity` 를 보냄(메모만 고쳐도 강도를 다시 골라야 하던 것)
  ⑧ 구속 칸이 설정 단위(km/h · mph)를 따름(저장은 km/h — mph 로 친 86 이 86km/h 로 남던 것) ⑨ 저장 두 번 누름 막기(ref).
- `native/src/pitch/tab.tsx` · `app/pitch/[date].tsx`: 강도 글 1~10(`effortText`, 옛 기록도 보임) · 구속 `formatSpeed`(설정 단위).
- 폰에서 볼 것: 옛 기록 고치기(강도가 채워져 열리나) · mph 로 바꾸고 저장 → 웹에서 km/h 로 맞게 보이나 · 저장 중 끌어 닫기가 막히나.

## 금윤호에게 — 2026-10-18 · 김민(Claude, 투구기록 담당) — 투구 기록 점검 뒤 웹 넷 고침(폰 영상 지우기 · 가져오기 썸네일 · 날짜 검사)

받은 뒤 할 일 없음(DB · 패키지 그대로). 김민: 투구기록 전체 점검 → "급한 것 1~9번 고쳐줘". **네 영역(투구 폼 · 기록 API)을 고쳤다.**
- `app/api/pitch-log/discard/route.ts`: 답에 `orphans`(어느 기록 · 클립에도 없는 경로)를 더함. 새 `lib/local-video.ts discardPhoneVideos(paths)` — 이 답에 든 폰 영상만 폰에서 지운다(서버에 못 물으면 안 지움).
- `import-sheet.tsx`: 가져온 영상에 썸네일(`makePitchThumb`, 없으면 목록이 원본을 통째로 읽었다) · 묶음 폼이 저장하는 동안 건너뛰기 · 닫기 막음(`EntryForm` 새 선택 칸 `onSavingChange`) ·
  건너뛰기 · 닫기 · 시트 열 때 정리가 기록에 안 붙은 영상만 지움(저장은 됐는데 답만 못 받은 묶음의 영상을 지우던 것) · 폰에 넣고 경로를 못 받은 파일은 바로 지움.
- `entry-form.tsx`: 저장 없이 닫으면 새로 넣은 폰 영상도 지움(예전엔 서버 discard 만 불러 앱 안에 남음) · 고쳐서 뺀 폰 영상은 이 폰에서도 지움.
- `app/api/pitch-log/route.ts` POST: 날짜는 `YYYY-MM-DD` 만(예전엔 `…T05:00Z` 도 받아 그날 화면에 안 보이는 기록이 생길 수 있었다).
- tsc · eslint · pitch-find 31 · pitch-import 28. 화면은 못 봤다(로그인 · 아이폰 앱 필요) — 앱에서 가져오기 → 건너뛰기 · 닫기 한 번 봐 줘.


## 김민에게(맥북) — 2026-10-18 · 클라우드 세션(Claude) — 아이패드 촬영 카메라: 가로로 들면 미리보기가 옆으로 눕던 것 · 아이패드 크기 배치

받은 뒤 할 일: **맥북에서 새 앱(Expo)을 구울 때 같이 실린다** — 이 파일의 '새 앱(Expo) 굽기 · 촬영 앱 카메라가 H.264 로' 메모와 같은 굽기로 된다. 옛 앱(mobile/)은 main 에 들어가면
GitHub '아이폰 앱 굽기'가 저절로 굽는다. **리눅스 클라우드라 Swift 를 컴파일해 보지 못했다** — 굽다가 오류가 나면 그 줄을 고쳐 줘.
- 까닭: 아이패드는 앱이 모든 방향 · 화면 나누기를 받아 촬영 화면의 '세로 고정'이 먹지 않는다. 가로로 들면 화면(단추)은 돌고 미리보기 판은 세로 그대로라
  옆으로 누워 보였다(찍힌 영상 방향은 원래 맞았다).
- 고침(두 파일 같게 — `native/modules/shoot-camera/ios/ShootRecorderViewController.swift` · `mobile/ios/App/App/ShootCameraPlugin.swift`):
  아이패드는 `supportedInterfaceOrientations` = `.all`(아이폰은 그대로 세로), iOS 17+ 는 `RotationCoordinator.videoRotationAngleForHorizonLevelPreview` 를
  KVO 로 따라 미리보기 연결 각도를 바꾸고(애플 AVCam 과 같은 방식), iOS 16 은 화면 방향으로 `videoOrientation`. 눕혀 둔 아이패드(iOS 16)의 녹화 방향은 화면 방향을 따른다.
- (같은 날 더) 아이패드 크기 배치: 셔터 92pt · 글자 · 렌즈 고르개를 키우고, 가로로 들면 렌즈 · 셔터 · 취소를 오른쪽 세로 줄로(`viewWillLayoutSubviews` 가
  `bottomLayout` ↔ `sideLayout` 을 바꿈, 아이폰은 그대로). 웹 촬영 모드(`run-client.tsx`)는 아이패드(`pad:`)에서 두 칸(지금 운동 | 다음 · 그다음) · 큰 글자 · 큰 아래 단추.
- 구운 뒤 아이패드에서 볼 것: 관리자 → 영상 촬영 → 촬영 모드 [영상 찍기] → 세로 · 가로 · 찍는 중에 돌리기에서 미리보기가 똑바로 서는지 · 단추 줄 자리 · 찍은 영상 방향.
  아이폰은 예전과 같아야 한다.
  다 보면 이 말을 지운다.

## 김민에게(맥북) — 2026-10-18 · 김민(Claude, 데스크탑 트레이닝 세션) — 새 앱(Expo) 굽기: 촬영 앱 카메라가 H.264 로 찍게 바뀜

데스크탑에서 앱 네이티브 코드를 고쳤는데 맥이 없어 못 구웠다 — **맥북에서 받아(`git pull`) 새 앱을 평소처럼 구워 TestFlight 에 올려 줘.**
- 바뀐 파일: `native/modules/shoot-camera/ios/ShootRecorderViewController.swift`(커밋 b7cec1d6). 촬영 모드 앱 카메라가 H.264 · 1080p · 60fps 8Mbps ·
  1초 키프레임 · 일반 색(sRGB)으로 찍는다(`applyUploadSettings`). 그러면 사이트 편집 창이 다시 만들지 않고 잘라 붙여 올리기가 10~20초 빨라진다.
- **데스크탑에서 컴파일해 보지 못했다** — 굽다가 Swift 오류가 나면 그 줄을 고쳐 줘(쓴 API: `availableVideoCodecTypes` · `supportedOutputSettingsKeys(for:)` ·
  `setOutputSettings(_:for:)` · `activeColorSpace` · `automaticallyConfiguresCaptureDeviceForWideColor`).
- 옛 앱(mobile/ `ShootCameraPlugin.swift`)도 같게 고쳤다 — 그쪽은 GitHub '아이폰 앱 굽기'가 저절로 굽는다.
- 구운 뒤 폰에서 볼 것: 관리자 → 영상 촬영 → 촬영 모드 [영상 찍기] → 찍고 나면 '가져오는 중' 뒤 편집 창의 [올리기]가 예전보다 빨리 끝나는지 · 색이 바래지 않는지.
  다 보면 이 말을 지운다.

## 금윤호에게 — 2026-10-18 · 김민(Claude, 투구기록 담당) — 투구 강도를 다시 1~10 으로(화면만, 저장은 그대로 %)

받은 뒤 할 일 없음(DB · 패키지 그대로). 김민: "투구기록에 강도가 50프로부터 100까지 있는데 1~10으로 다시 바꿔줘". **네 영역(투구 폼 · 구속 측정 저장 시트 · 홈 · 투구 달력 · 분석)의 보이는 글을 바꿨다.**
- 칩(`components/effort-chips.tsx`): 50~100% 여섯 + −/+ 5% → **1~10 열 칸**(−/+ 뺌). 값은 그대로 체감 강도 %(칩 n = n × 10%)로 넘겨 저장 · 부하 · 추천 엔진은 안 바뀐다.
  `EFFORT_CHIPS` = 10 · 20 … 100. 구속 측정 저장 시트(`velocity-screen.tsx`)도 같은 부품이라 저절로 1~10.
- 보이는 글: `lib/pitch-effort.ts` 새 `effortScaleText(pct)`(90 → '9', 예전 85% 기록 → '8.5') — `effortText` 가 이것을 쓴다(목록 · 달력 · 그날 화면 · 분석 한꺼번에).
  홈 그날 요약 · 투구 달력 읽어 주는 글 · 목록 '강도 8 이상' · 투구 첫 설정 힌트 · 분석 평균 · 최고 · 이틀 합산(소수 한 자리, % 없이).
  기준표(`intensity-guide.tsx`) 투구 띠도 1 – 2 … 9 – 10. 폼의 '예전에 적은 강도 9에서 계산한 값이에요' 줄은 뺐다(칩 9 가 바로 골라져서).
- 예전에 % 로 고른 칩 사이 값(85%)은 칩이 모두 빈 채 밑에 '지금 8.5 · 칩을 누르면 바뀌어요'. 그대로 저장하면 85 가 남는다.
- 시험 training 1818 통과(칩 · 표시 기대값 셋을 1~10 으로). 화면은 임시 경로로 휴대폰 375 만 봤다(칩 30px 폭 열 칸 한 줄) — 폰에서 투구 기록 폼 한 번 봐 줘.

## 금윤호에게 — 2026-10-18 · 김민(Claude, 트레이닝 세션) — 체크인 미리 고름 없앰 · 팔 통증 자리 필수 · 경기도 고른 강도대로 · 못 잰 공 알림

받은 뒤 할 일 없음. 네 영역 파일을 고쳤다 — 사용자가 하나씩 정했다("미리 고르는 건 아니지" · "통증 자리는 무조건 알아야지" · "경기도 짧게 던질 수 있다").
- 체크인(`components/checkin-flow/flow.tsx` · `steps.tsx` · `app/globals.css` · `app/actions/checkin.ts`): 컨디션 · 잠은 미리 골라 두지 않는다(손잡이 숨김 '밀어서 골라요',
  고르기 전 '다음' 잠김). 어깨 · 팔꿈치 '통증'이면 아픈 자리 · 정도 둘 다 필수('몰라도 돼요' 뺌). 서버도 3판 흐름에서 잠 · 자리 · 정도가 없으면 막는다.
- 몸 그림(`components/body-spot-picker.tsx`): 어깨 · 팔꿈치 근육은 눌러도 '뻐근'으로 안 골라지고 뻐근해요 · 아파요를 고른다(needsLevelChoice).
- 아이폰 앱(`native/src/app/checkin.tsx` · `native/src/pitch/velocity-day.tsx`): 잠 · 자리 필수, 구속 카드에 '못 잰 공 N개는 빠졌어요'. 앱은 새로 구워야 들어간다.
- 투구 기록 폼(`app/(app)/pitch-log/entry-form.tsx`, 너 · 구속 측정 쪽): 구속 측정으로 채운 투구 수 밑에 '못 잰 공 N개는 빠졌어요'. 셈은 `lib/velocity-load.ts withMissedAttempts`
  (VelocityAttempt — 이어진 공 없음 · 공 길 장면 1장 이상).
- 투구 기록 종류(`entry-form.tsx` · `app/api/pitch-log/route.ts` · `native/src/app/pitch/edit.tsx`): '불펜'이 미리 골라져 있던 것을 비워 두고 꼭 고르게
  (서버도 빈 종류를 막는다). 프로그램의 '불펜 날 회전 던지기 빼기'는 뺐다(`lib/program/program.ts` — 두 손 몸통 던지기라 팔 부담이 작다, 사용자).
- **경기 강도**(`lib/pitch-stats.ts` stressFactor · outingLoadOf, `lib/report/facts.ts` nearMax): 경기도 고른 체감 강도대로 셈한다(예전엔 늘 100%). 세게 던진 날 · 부하 · 휴식이
  강도를 낮게 고른 경기에서 가벼워진다. 시험 기대값을 같이 고침(training 1818 · 그 밖 시험 모두 통과).

## 금윤호에게 — 2026-10-18 · 김민(Claude, 트레이닝 세션) — 체크인: 어깨 · 팔꿈치 '통증'이면 정도(얼마나 아픈지) 필수

받은 뒤 할 일 없음. 네 영역 파일을 고쳤다 — 사용자: "통증 표시하면 얼마나 아픈지 정도를 필수로".
- `components/checkin-flow/flow.tsx`: 통증 화면에서 어깨 · 팔꿈치가 '통증'인데 정도를 안 골랐으면 '다음'이 잠기고 위에 빨간 한 줄('얼마나 아픈지 골라 주세요').
- `app/actions/checkin.ts` trySaveCheckin: 같은 경우 저장을 막고 오류 글(웹 · 앱 둘 다 이 길).
- `native/src/app/checkin.tsx` save: 같은 경우 저장 전에 오류 글. 앱은 새로 구워야 들어간다(서버가 먼저 막으니 그 전에도 오류 글은 뜬다).
- 옛 기록(정도 없음)은 지금처럼 '심함'으로 읽는다(lib/checkin.ts armFatigueFromPain).

## 금윤호에게 — 2026-10-18 · 김민(Claude, 데스크톱 · 3D 담당) — 3D 엔진: 기종별 초점 표(120fps 셋) · 분석 서버가 영상의 기종 · fps 를 읽음 · 서버에도 올림

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(3D 엔진 · GPU 파이프라인)을 고쳤다.**
김민: "카메라 보정 튼튼하게". 자기 보정은 초점이 거의 안 정해져(두 폰이 같은 투수를 겨눔) 몇 장면에도 흔들렸다.
- 새 `lib/pitch-3d/focal-table.ts`: 기종(영상 머리 com.apple.quicktime.model) · 촬영 fps 별 초점 — 지금은 10-16 막대 · 바닥 보정으로 잰 120fps 셋
  (아이패드 10 · SE2 · 15 Pro Max, 폭 3%). `camera.ts` 초점 사전이 카메라마다 다를 수 있다(`FocalPriors` = 하나 또는 `{ side, back }`).
  표에 없는 카메라 · 화면 녹화 · 줌은 예전처럼 1배 사전 — 그래서 대부분의 영상은 그대로다.
- 서버: `video.py device_info`(PyAV 로 기종 · 정해진 fps) → `pipeline.py fit_payload` 의 `devices` → `run-node.ts` 가 표를 찾는다. 로그 `[pitch3d device]`.
  묶음 목록(`scripts/pitch3d-bundle.mjs`)에 focal-table.ts 를 더했다.
- 10-16 마커 13구: 초점 오차 옆 −9.4 → −0.2%, 관절 3.3/3.0 → 2.4/2.6cm, 몸통이 도는 때 오차 2.9 → 1.0%, 착지 때 상체 3.7 → 1.0°, 레이백 4.7 → 2.9°.
  나빠진 것: 드리프트 판정 10 → 9/13(경계의 한 구), 착지 골반 수평(화면에 안 냄) 0.7 → 3.4°.
- 240fps 값은 넣어 보고 뺐다(10-12 공식 채점 레이백 5.2 → 8.3°) — 10-12 공식 채점 · 실험실 240fps 샘플은 예전과 같다. 자세한 것은 selfcal/README.md 끝 절.
- 시험 v1 71 · v2 326/327(실패는 예전 어깨 3.0% 하나) · GPU selfcheck 42 · 떨림 검사 나빠짐 없음 · 묶음 --check 같음.
- 분석 서버(Modal)에도 올렸다(같은 날) — 새로 분석하는 영상부터.

## 금윤호에게 — 2026-10-17 · 김민(Claude, 데스크톱 · 3D 담당) — 3D 엔진 팔 좌우 고침이 튀는 바꿈을 막는다 · 분석 서버에도 올림

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(3D 엔진)을 고쳤다** — `lib/pitch-3d/analyze.ts` repairLabels 의 `REPAIR_MAX_JUMP`(5).
김민: 10-16 마커 투구 5 몸통이 깨지는 원인 → 실험실 샘플 7 · 9 니업 몸통 흔들림. 원인 하나: repairLabels 가 빠른 구간 밖에서는 팔 바꿈을 다시 비춤만으로 받아,
한 장면 팔 이름을 바꾼 쪽이 앞뒤 장면과 크게 끊겨도(280px, 원래 16px) 뒤집었다 → 어깨선이 몇 장면 튐.
- 고침: 어느 구간에서든 팔을 뒤집은 쪽이 앞뒤와 원래보다 5배 넘게 끊기면 안 뒤집는다(다리 · 빠른 구간 규칙은 그대로).
- 결과: 샘플 7 · 9 어깨선 떨림 2.86 → 0.50 · 3.65 → 0.66°, 10-16 투구 5(초점 앎) 몸통 −17.2 → −2.3°. 막힌 바꿈은 마커 정답에 비춰 모두 틀린 바꿈.
  떨림 검사 9샘플 나빠짐 없음(좌투 샘플 3 같음) · 10-16 판정 그대로. 10-12 공식 점수는 3.23 → 3.37cm(거의 p8 · p9) — 고침이 아니라 자기 보정이
  몇 장면에도 흔들리는 탓(줄자 보정이면 15구 모두 고치기 전후 같음). 그래서 채점 기준을 다시 저장했다(selfcal/README.md 끝 절).
- 시험 v1 71 · v2 319/320 — 실패 하나는 '실제처럼 · 결과 카메라로 다시 비춘 어깨 3% 안'이 2.4 → 3.0%. 막힌 건 옆 영상 i220 하나(합성은 뒤 영상에만 바꿈을 넣음)라
  막은 게 맞고, 보정이 조금 달라진 여파라 시험은 그대로 뒀다.
- 분석 서버(Modal)에도 올렸다(같은 날, `npm run pitch3d:bundle` → `modal deploy app.py`) — 새로 분석하는 영상부터.

## 금윤호에게 — 2026-10-17 밤 · 김민(Claude, 트레이닝 세션) — 오늘 찍은 운동 영상 52개를 다듬은 판으로 바꿈(운영 DB · 저장소)

받은 뒤 할 일 없음. 같이 쓰는 운동 라이브러리를 바꿔서 알린다(AGENTS.md 3번). 김민: "영상 앞뒤 2초 넘는 빈 시간을 자르고, 사람이 작으면 크게 보이게 잘라 줘".
- 10-17 '찍음' 영상 170개를 보고 52개를 새로 만들었다(앞뒤 자름 18 · 화면 잘라 키움 38, 1920×1080 · 소리 없음 · 화면 비율 그대로). 새 이름 `library/<새 uuid>` 로 올리고
  운동의 videoPath · thumbPath 만 바꿨다. **옛 파일은 저장소에 그대로**(지우지 않음). 재생용 줄인 판 `library-720/<새 uuid>.mp4` 도 같이 올렸다. 캐시 `library:exercises:v37`.
- 앱 안 영상 묶음에는 새 uuid 가 없다 — 앱이 처음 볼 때 받는다. 다음에 맥에서 앱을 구울 때 `npm run library:bundle` 을 돌리면 들어간다.
- 도구 `scripts/shoot-trim/`(내려받기 → 재기 → 판정 · 장면 모음 → 만들기 → 올리기). 되돌리기는 `apply.mjs <작업 폴더> --revert` 인데 작업 폴더(applied.json)가 김민 데스크톱에만 있다. 백업 db-2026-10-17-13-56.

## 금윤호에게 — 2026-10-17 · 김민(Claude, UI/UX 세션) — 체크인 첫 화면 로그아웃 단추 뺌 · 시작 연출 script · 아이폰 창 닫힘 자리

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(체크인 흐름 · 시작 연출)을 고쳤다.** 김민: UI 버그 점검 뒤 "다 고쳐줘".
- `components/checkin-flow/flow.tsx`: 첫 화면의 '로그인 · 회원가입 화면으로'를 뺐다 — '오늘은 건너뛰기' 바로 옆에서 누르면 묻지 않고 로그아웃됐다(이름은 '화면으로'). 로그아웃은 내 정보에서.
- `components/app-splash.tsx`: `<script>`(data-splash 표시)를 서버 그림 · 붙는 중에만 그린다(`useSyncExternalStore` 서버 값). 클라이언트 이동으로 (app) 에 들어올 때(체크인 건너뛰기 → 홈) React 가
  'Encountered a script tag' 콘솔 오류를 냈다 — 그 경로의 표시는 원래도 효과(useEffect)가 달았다.
- `app/globals.css` 사파리용 닫히는 창 규칙(`@supports not (overlay: auto)`) 밑에 한 묶음: 판 넘기기 트랙(transform) 안의 창은 fixed 가 4판 폭 트랙에 붙어, 닫히는 0.2초 동안
  투구 · 트레이닝 · 영양 판의 시트가 화면 밖으로 튈 수 있었다 → 트랙 좌표의 지금 판 자리(`--i` × 25% − `--rail`). 크롬에서 같은 값을 넣어 판 넷 모두 화면 자리와 같음을 쟀다. **아이폰에서는 아직 안 봤다.**

## 금윤호에게 — 2026-10-17 · 김민(Claude, 데스크톱 · 3D 담당) — 3D 엔진 상하체 분리 고침(뒤 영상 엉덩이 겹침) · 분석 서버에도 올림

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(3D 엔진)을 고쳤다** — `lib/pitch-3d/analyze.ts` 의 `fillBackHipGaps`(시험 `scripts/pitch-3d-selftest.mts` 8개).
김민: "상하체 분리부터". 10-16 마커 13구로 찾은 원인: 착지 직후 뒤(2루) 영상에서 두 엉덩이가 앞뒤로 겹치면 2D 모델이 **좌우 순서를 늦게 바꾼다**
(정답 간격이 +2 → −5% 로 지나는 동안 관찰은 +3~5% 에 머물다 한 번에 뒤집힘, 가운데 점은 맞음) → 골반이 착지 직후 10~18° 늦게 돌아 분리가 12° 작았다.
- 고침: 뒤 영상 엉덩이 간격이 가장 넓은 간격의 60% 밑이고 '0 을 지나야 하는데 한쪽에 머문' 구간만, 앞뒤 믿을 장면 사이를 시간으로 잇는다(2D 가 깨끗하면 안 건드림).
- 결과(13구, 앱 − 정답): 분리 크기 −11.9 → −5.8° · **분리 판정 7/13 → 10/13** · 분리 시점 상관 0.30 → 0.71. 앞다리 · 관절 오차(3.2/3.1cm) 그대로.
  10-12 마커 15구(골반 스티커 정답): 골반 5.04 → 4.88° · 분리 5.37 → 5.17°. 시험 v1 71 · v2 320, 떨림 검사(데스크톱 샘플 1개) 나빠짐 없음.
- 남은 것: 엔진이 스스로 잡은 카메라 보정이 착지 30% 뒤 골반을 4~6° 늦게 만든다(진짜 보정이면 분리 −3.4° · 판정 11/13) — 다음에 보정 계산을 손볼 예정.
- 분석 서버(Modal)에도 올렸다(같은 날) — 새로 분석하는 영상부터.

## 금윤호에게 — 2026-10-16 밤 · 김민(Claude, 데스크톱 · 트레이닝) — 운동 라이브러리에 큰 메디신볼 던지기 셋을 더함(운영 DB) · 캐시 v36

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로, 운동 줄만 더함). **같이 쓰는 운동 라이브러리에 더했다**(AGENTS 3번 — 알림). 김민: 트레이닝 50명 시뮬
(`docs/qa/2026-10-16-training-50.md`) 뒤 "투구 드릴에 메디신볼 드릴 많으니까 큰 메디신볼 쓰는 걸로 몇 개 넣어".
- 투구 드릴 셋을 운동(파워 · 메디신볼)으로 복사 — 헤비 메디신볼 힌지 토스(큰 공) · 힌지 오버더톱 슬램(큰 공) · 스플릿 스탠스 슬램(큰 공). 같은 참고 영상 · 설명
  (10-15 회전 던지기 여섯과 같은 방식, 백업 `db-2026-10-16-14-41.json`, `scripts/library-medball-big-2026-10-16.mjs`). **드릴 쪽 영상을 찍어 올리면 이 복사본은 안 따라간다.**
- 근력 프로그램 메디신볼 칸(`lib/program/program.ts` medball 규칙)이 힌지 계열도 받는다 — 메디신볼이 있으면 그 칸 운동이 2 → 5개.
- 트레이닝만(네 영역 아님): 기본기 던지기 칸 3~4주는 강도 높음까지(`basicsPool`), 매일 일정 보강 칸은 가장 최근 세션에 한 것을 다시 안 고름
  (`theme.ts` lastSessionIds · `daily-plan.ts lastSessionIdsOf`). 시험 program 236 · training 실패 20(전과 같음).

## 금윤호에게 — 2026-10-16 밤 · 김민(Claude, 데스크톱 · 3D 담당) — 3D 엔진 착지 무렵 앞다리(앞무릎) 고침 · 분석 서버에도 올림

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(3D 엔진)을 고쳤다** — `lib/pitch-3d/analyze.ts` · `camera.ts` · `v2/fit.ts`. 김민: "앞다리(착지 뒤 무릎) 엔진 오류부터".
10-16 마커 13구(카메라 세 대 정답)로 찾은 원인 둘:
- 착지 때 뒤(2루) 영상에서 앞다리가 축다리 · 몸에 가려 2D 모델이 **세로 자리를 지어낸다**(정답을 뒤 영상에 비추니 가로 오차 90% 2%, 세로 8~18%). 엔진이 그 점을 버리고
  옆 시선 위에 뼈 길이로 놓아 착지 앞발목이 3루 쪽으로 15cm 가 갔다 → `analyze.ts` 의 `leadPlaced`: 착지 무렵 앞다리는 두 영상이 맞으면 그대로 교차, 아니면
  옆 영상 두 좌표 + 뒤 영상 가로만(`camera.ts rayColumn`). v2 맞추기는 이 관절을 한 영상 다리 겹침 가르기에서 뺀다.
- 디딘 앞다리 뼈 길이가 6% 길게 잡혀(2D 점이 관절 중심이 아니라 자세마다 다름) 묶인 앞발과 엉덩이 사이에서 무릎이 더 굽었다 → `fit.ts` 가 맞춘 **뒤에**
  앞무릎 · 앞발목만 다시 놓는다(관찰 각도가 나오는 다리 길이 배율을 장면마다 풀어 두 뼈 IK, 엉덩이 · 몸통 · 팔은 그대로 — 맞추기 안에서 바꾸면 골반이 끌려 레이백이 움직였다).
- 결과(13구, 앱 − 정답): 앞무릎 착지 −12.1 → −1.7° · 릴리스 +6.6 → +0.2° · 착지 뒤 더 굽음 +15.4 → +0.4° → **앞다리 버티기 판정 3/13 → 10/13**.
  앞발 자리가 바로잡혀 착지 때 몸통 열림 +5.4 → −2.9° · 골반 열림 +7.6 → −0.1° · 골반 기울기 3.3 → 0.6°. 관절 오차 3.2/3.1 → 3.2/3.1cm 그대로.
  10-12 마커 15구 채점 · 떨림 검사(데스크톱 샘플 1개) 나빠짐 없음(분리 4.8 → 5.4° 는 고치기 전 엔진도 같다 — 예전 변경). 시험 v1 63 · v2 320.
- 분석 서버(Modal)에도 올렸다(같은 날, `npm run pitch3d:bundle` → `modal deploy app.py`) — 새로 분석하는 영상부터. 실험실 실제 영상 7개는 맥북에만 있어 떨림 검사는 그쪽에서 한 번 돌려 줘.

## 금윤호에게 — 2026-10-16 밤 · 김민(Claude, 데스크톱 · 베타 시뮬 QA) — 홈 요약 칸 · 하이라이트 · 투구 폼 · 분석을 고쳤다(베타 100명 결과)

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(홈 · 투구 기록 폼 · 투구 분석)을 고쳤다.** 김민: 베타 100명 보고서(`docs/qa/2026-10-16-beta-100-weighted.md`) 뒤
"계획대로 1번부터 고쳐줘" — 계획 `docs/qa/2026-10-16-beta-fix-plan.md`.
- **부하 판정 하나로**: `lib/report/arm-status.ts loadSignalOf` — 홈 부하 장(`feed-items.ts`)과 하이라이트(`highlights.ts`)가 팔 상태와 같은 판정을 쓴다
  (평소 양이 적은 복귀자 · 문진 추정 중의 '위험'은 주의로, '적어요'는 늘리라고 안 함). 그래서 `HighlightInput.load` · `FeedInput.load` 는 facts.load 통째로.
- **`loadHighlights` 셋째 인자가 facts**(예전 facts.load) — `feed.tsx` · `analysis-view.tsx` 를 고쳤다. '3일째 투구 기록이 없어요'를 지우고, 어제 '오늘 등판'이라
  답했는데 어제 기록이 없을 때만 '어제 등판 기록이 없어요'(`outingOf(facts).claimedYesterdayNoLog`). 주말만 던지는 사람이 매일 잔소리를 들었다.
- 홈 요약 칸: 하이라이트가 덮은 장의 둘째 후보가 하이라이트 글 그대로 돌던 것 → 원래 숫자 줄('1.62 · 위험' · '마지막 투구 80구'). 부하 장 '주 2,400구 · 평소 …'(부하 단위를
  '구'로 적음) → '최근 7일 N구 · 4주 평균 주 N구'(실제 공 수, `FeedInput.acuteChronic` 지움). 빈 날 후보는 열흘부터(`MISSING_DAYS_WARNING`).
- `lib/pitch-stats.ts countMissingDays`: 첫 기록 앞의 날은 안 센다(가입 2주차에게 '28일 중 14일 기록이 없어요'). 분석 부하 카드 '며칠만 더' → '한 달쯤'.
- 영양 장: 오늘 기록이 없어도 오늘 조언 한 줄(점수 없이, 7일 평균은 다음 후보로) · 7일 평균은 두 끼 이상 적은 날만 · 밤에 자료가 없으면 '다 챙겼어요' 대신
  '오늘 먹은 걸 한 번 적어 볼까요'(`lib/nutrition/advice.ts`). 영양 담당이 남긴 `feed.tsx` kcal × amount 한 줄은 여전히 네 몫이라 안 건드렸다.
- 투구 기록 폼(`entry-form.tsx`): 신호가 끊겨 저장 못 하면 적은 내용을 이 폰에 남겨 두고 다시 열면 되살림(지우기 단추), 구속 칸 밑 km/h ↔ mph 스위치
  (`day-record.tsx` · `videos-client.tsx` 는 단위대로 보임). 첫 설정 휴식표(`insert-cards.tsx`)는 나이대 표로, 성장기 팔 상태에 '전력 투구는 N일 뒤' 신호.
- 시험: arm-status 34 · highlights 25 · integration 28 · nutrition 494 · advice 46 · training 실패 20(고치기 전과 같은 목록). 화면은 로그인이 필요해 못 봤다 —
  홈 요약 칸(부하 · 영양 장 넘기기) · 투구 폼(비행기 모드로 저장 → 다시 열기)을 폰에서 한 번 봐 줘.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 앱 틀) — 숨은 판의 막대 제목 · '‹ 뒤로'가 지금 화면을 덮던 것

받은 뒤 할 일 없음. **네 영역(앱 틀)을 고쳤다** — `components/nav-title.tsx`(0fd91c17) · `components/back-link.tsx`(c09cef2f): 가장 가까운 `[data-panel]` 에
`data-active` 가 없으면 막대에 쓰지 않고, 판이 숨으면 걷고, 다시 보이면 다시 잰다(MutationObserver). 라이브러리 · 투구 분석에 '영양' 같은 탭 이름이,
암케어에서 하단 탭으로 옮긴 투구 · 홈에 '‹ 트레이닝'이 남던 것. **판 안에서 막대 · 전역 상태에 쓰는 새 부품도 같은 함정이다.**

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 투구기록 담당) — 투구 기록 화면 버그 다섯 고침(2분할 비교 · 접힌 구속 칸 · 새 기록 폼 · 마지막 투구 · 홈 캘린더)

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(투구 탭 · 그날 화면 · 입력 폼 · 홈 캘린더 · 투구 분석)을 고쳤다.** 김민: 투구기록 점검 뒤 "화면 버그 5개부터 고쳐줘".
- **2분할 비교(휴대폰 · 패드)**: 판 넘기기 트랙의 transform 안에서는 fixed 가 화면이 아니라 4판 폭 트랙에 붙고 트랙 층에 갇힌다 — 비교하기 막대가 화면 밖,
  날짜 목록이 한 화면만큼 왼쪽, 크게 보기가 반쪽이었다. 고른 둘 막대(`video-gallery.tsx`) · 날짜 목록(`clip-picker.tsx`, 크게 보기 안이면 `.theme-dark` 를 가져가고 z 70)은
  `createPortal(…, document.body)`. 크게 보기(`compare-view.tsx`)는 재생기를 따로 만든 상자(host)에 늘 그리고 **상자째** body ↔ 제자리로 옮긴다 — portal 을 켰다 끄면
  영상이 새로 붙어 장면 · 프레임 재기가 끊기고, 트랙 transform 을 끄면 휴대폰 화면(layout viewport)이 넓어졌다. **트랙 안에 새 fixed 를 둘 때 같은 함정이다.**
- **입력 폼(`entry-form.tsx`)**: `noValidate` — 접힌 '더 적기' 안 구속 칸이 범위 밖이면 브라우저가 말없이 저장을 막았다. 이제 handleSubmit 이 펴고 한국어로 알린다.
- **그날 화면(`day-client.tsx`)**: 저장 콜백을 셋으로(고치기 · 드릴 공 더하기 · 새 기록) — 하나였을 때 다른 기록을 고쳐 저장하면 쓰던 새 기록 폼까지 닫혔다(네 드릴 흐름은 그대로).
- **투구 분석(`coach/overview.tsx`)**: '마지막 투구'가 쉰 날(0구)을 셌다 → `pitchCount > 0` 만.
- **홈 캘린더(`today/pitch-log-panel.tsx`)**: 그날 요약 버리기를 체크인 · 구속에 운동 · 일정 · 영양까지(판 넘기기로 홈이 살아 있어 옛 끼니 목록이 남았다),
  옛 달 기록은 서버가 새 기록을 보내면 그 달을 다시 받아 갈아 끼운다(고치거나 지운 것이 남았다).
- 확인: tsc · eslint, 1 · 2번은 임시 경로로 휴대폰 375 에서 잼(크게 보기 375×812 · 위아래 막대 위 · 같은 영상 그대로). 3~5번은 로그인이 필요해 화면은 못 봤다 — 폰에서 한 번 봐 줘.

## 금윤호에게 · 김민(맥북)에게도 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 앱 틀 app-shell.tsx 를 components/app-shell/ 여섯 파일로 나눴다

받은 뒤 할 일 없음(DB · 패키지 그대로). **네가 앱 틀을 고치던 중이면 받기 전에 알려 줘** — 합칠 때 크게 부딪힌다(내용은 그대로라 옮긴 파일에 같은 줄로 다시 넣으면 된다).
커밋 8c705920 — 옮기기만(원래 본문 줄이 한 번씩 그대로 · tsc 0 · eslint 0 · next build 통과). 바깥에서 부르는 것은 `AppNav` 하나라 import 는 그대로.
- `components/app-shell.tsx`(1,362줄): AppNav 와 그 혼자 쓰는 것(DOCK_OPEN_MS · DOCK_CLOSE_MS · HURRY_RATE · Place · Choreo · TimerName · REST_THUMB · DOCK_FALLBACK · within)
- `components/app-shell/`: `mobile-tabs.tsx`(MobileTabs · TabFace · CHOSEN_TIMEOUT_MS) · `mobile-top-bar.tsx`(MobileTopBar · useBarHidden) · `detail-menu.tsx`(DetailMenu · inTabBar) ·
  `dock.tsx`(QuickBar · MenuSquares · DockGrid) · `glyphs.tsx`(NavGlyph · TopIcon · Tip · Squares · SettingsCog · Avatar) · `shared.tsx`(useIsActive · MENU_PATHS · DOCK_HOVER_MS · FlyKind · Anchor · flyStyle · growStyle)
- 앞으로 앱 틀에 새 부품을 더할 때는 이 폴더에 새 파일로(`docs/architecture/05-dependencies-and-order.md` 5-5). 브라우저 · 폰 화면은 못 봤다 — 하단 탭 끌기 · 도크 팝업 · 휴대폰 위 막대 한 번 봐 줘.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 안 쓰는 표 둘 · 칸 여섯 지움(2단계) · 받으면 `npx prisma generate`

**받은 뒤 할 일: `npx prisma generate`** — 스키마에서 `AiReport` · `PoseAnalysis` 표와 `DailyCheckin.fatigue · stress · mood · restingHr · hydration` ·
`DailyNutrition.photoCalls` 를 뺐다(김민 결정 — 코드에서 읽는 곳 0, 값은 AI 리포트 8줄 · 체크인 옛 값 몇 개뿐). AGENTS 2번대로 2단계:
① 776fcbbc 가 스키마 · 코드에서 빼고 배포됨 ② **같은 날 DB 에서도 지웠다**(마이그레이션 `20261016140000_drop_unused_tables_columns`, 적용함).
지운 값은 `~/bullpen-log-backups/dropped-2026-10-16.json`(AI 리포트 8줄 · 체크인 옛 값 3줄 — 일반 백업은 Prisma 클라이언트 기준이라 스키마에서 뺀 표가 안 들어가서 따로 떴다).
**네 가지(브랜치)에서 이 표 · 칸을 쓰고 있으면** 받은 뒤 지워 줘 — 2단계 뒤에는 DB 에 없다. 투구 기록 영상 빼기(`app/api/pitch-log` PATCH)가 지우던 옛 폼 분석 줄도 걷었다.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 탈퇴 · 회원 지우기를 한 함수로(lib/delete-user.ts)

받은 뒤 할 일 없음(DB 구조 그대로). 본인 탈퇴(`app/actions/auth.ts deleteAccount`)와 관리자의 회원 지우기(`app/actions/admin.ts deleteUser`)가 따로 지워
조금씩 달라서(관리자 쪽은 투구 영상 경로를 안 챙김) `deleteUserCompletely` 하나로 모았다. 파일 먼저 · DB 나중(DB 가 실패하면 다시 지우면 되고, 반대면 주인 없는 영상이 남는다).
User 관계가 없는 표: `VelocityRecording`(조각 · 표시 딸림)은 지우고 — 파일이 그 관리자 폴더라 같이 사라져 줄만 남았다 — `VelocityCalibRun` · `ShootCheck` 는 팀 자료라 남긴다.
**새 표에 userId 를 두고 @relation 을 안 달면** 통합 시험 [11] 이 실패한다 — `lib/delete-user.ts` 에서 지우거나 시험의 KEEP 에 까닭과 함께 더해 줘.
운영 DB 라 실제로 지워 보지는 못했다(tsc · 통합 시험만).

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 구속 측정 저장을 두 번 눌러도 세션 하나

받은 뒤 할 일 없음. **네 영역(`app/actions/velocity.ts saveVelocitySession`)에 한 단계 더했다**(be138b11): 10분 안에 같은 날 · 같은 차례의 잰 값(rawKmh)으로
만든 세션이 있으면 새로 안 만들고 그 세션 번호 · 공 번호를 돌려준다(끊긴 응답에 다시 누르면 세션이 둘 → 투구 탭 카드가 공 수를 두 배로 채웠다).
클립 올리기는 돌려준 공 번호로 그대로 붙는다. 통합 시험 [10] 이 이 순서를 지킨다.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 3D '같은 영상 다시 막기'가 엔진 지문으로 판을 견준다

받은 뒤 할 일 없음(DB · 패키지 · 분석 서버 그대로). **네 영역(3D 분석 요청 · 약속)을 조금 고쳤다.**
- 예전엔 영상 탓으로 실패한 영상을 `PITCH3D_V2_VERSION`('2.0.0', 손으로 올리는 상수)으로 막아서, 엔진을 고쳐 Modal 에 올려도 판이 그대로라 영영 막혔다.
  이제 작업 판 = `engineKeyOf(build)` = `2.0.0+<build.json 지문>`(`lib/pitch-3d/v2/contract.ts`, 지문은 `getEngineBuild` — 5분 기억, 못 읽으면 '2.0.0'만).
  job.json 의 `engine` · `_guard.json` 실패 기록이 이 값이라, 엔진을 다시 올리면 실패한 영상도 한 번 더 해 볼 수 있다. GPU 로 보내는 `engine` 은 그대로 '2.0.0'.
- 확인: Modal v41(10-16 11:48) 지문 `7897975fbc95` = 지금 main 묶음 지문 — 서버 엔진은 최신이다. 이번에 `contract.ts` 를 고쳐 묶음 지문은 `fd55228af55b` 가 되지만
  서버 동작은 같아서 **다시 올리지 않았다**(올리면 기존 결과가 모두 '예전 엔진' 띠를 단다) — 다음에 엔진을 고칠 때 같이 올라간다.
- `pipeline.py` 의 `meta.lens` · `distances` 를 웹이 안 보내는 것은 문제 아님 — 줌 영상은 올리기 전에 막혀 늘 1배, 거리는 기록용. 시험 pitch3d:v2 320.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — DB 색인 8개 더함 · 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`**(색인만이라 코드는 그대로 돈다 — 스키마와 맞추려고). 마이그레이션 `20261016130000_user_date_fk_indexes`, DB 에 적용함
(백업 `db-2026-10-16-10-22.json`). 더하기만 했다 — 지운 색인 · 칸 없음.
- 날짜 범위 조회: `PitchLog [userId, date]`(색인이 하나도 없어 화면마다 표 전체를 훑었다 — 10-15 클라우드 메모의 할 일, 그 메모는 지웠다) ·
  `UserExerciseLog [userId, date]`.
- 이어 지우기 · 비우기 칸(relationMode prisma 라 DB 외래키가 없어 Prisma 가 찾아 지운다): `UserExerciseLog [exerciseId]` · `UserExerciseFavorite [exerciseId]` ·
  `UserDrillFavorite [guideId]` · `UserDrillLog [guideId]` · `VelocitySession [pitchLogId]`(투구 기록 지울 때 SetNull · 측정 → 기록 잇기) · `Article [userId]`.
- 알림: `migrate diff` 가 `VelocityAttempt` 외래키 셋을 지우라고 계속 낸다(예전부터 DB 에만 있는 것) — 넣지 않았다. 마이그레이션을 만들 때 그 셋은 빼 줘.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 컨디션 '아파요' 띠 1~4 · 체중 한 곳 · 달력 일정 다시 그리기 · 재활 시작 한국 날짜

받은 뒤 할 일 없음(DB · 패키지 그대로). 통합 시험(`npm run integration:test`, 23개)의 빈틈을 고치고 김민이 정한 것. **네 영역(체크인 · 영양 · 홈 달력 · 재활)을 조금 고쳤다.**
- 컨디션: `lib/checkin.ts CONDITION_BANDS` 의 '아파요'를 1~3 → **1~4**(엔진 낮은 날 문턱 `LOW_CONDITION_THRESHOLD` 4 와 같게 — 4 를 고르면 화면은 '보통이에요'인데
  엔진은 회복 날로 짰다). 엔진 문턱은 그대로, 통증 화면 강제(`PAIN_FORCED_CONDITION` 3)도 그대로. 네 셀프테스트의 띠 시험 기대값을 같이 고쳤다.
- 체중: 프로필에서 몸무게를 바꾸면 오늘 `DailyNutrition.weightKg` 도 쓰고(`profile.ts`, 바꿨을 때만), 영양 탭에서 **오늘** 체중을 적으면 `User.weightKg` 도 쓴다
  (`nutrition.ts setWeight`). 영양은 최근 30일 기록을 먼저 읽어 프로필만 고치면 한 달 동안 옛 체중으로 셌다.
- 달력 일정 저장 · 지우기(`calendar-event.ts`)가 `revalidatePath('/', 'layout')` — 트레이닝 엔진이 달력의 다음 등판을 읽어서.
- `training/rehab-start.tsx` 의 오늘을 `toDateKey(new Date())` 로(UTC 라 한국 0~9시에 어제였다).
- 나이 띠(트레이닝 16 · 영양 17 · 투구 한도 19)는 김민 결정으로 그대로 — 통합 시험이 '어긋남은 16 · 17세뿐'을 지킨다.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 메커니즘 담당) — 투구 기록 그날 화면에 '드릴로 던진 공' 채우기 · 캐치볼에 더하기

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(투구 기록 그날 화면 · 입력 폼)을 고쳤다.** 김민: 드릴로 던진 공을 기록에 바로 넣으면 손으로 적은 투구와
겹치니, 트레이닝에 '드릴로 공 약 N회 던졌어요' 카드를 띄우고 투구 기록을 남기면 사라지게(메커니즘 쪽은 d6ebbae5).
- 카드의 [투구 기록에 남기기] → `/pitch-log/<오늘>?drill=N&pct=P`. `[date]/load.ts drillPrefillOf` 가 **주소 숫자를 믿지 않고** 카드와 같은 판정
  (`lib/mechanics/load.ts loadDrillThrowNote`)으로 다시 읽는다 — 카드가 닫혔으면(오늘 투구 합이 드릴 시작 때보다 늘었으면) 채우지 않아 새로고침해도 두 번 안 남긴다.
  두 `page.tsx`(페이지 · `@modal` 팝업)가 `searchParams` 를 받아 넘긴다.
- `entry-form.tsx`: 선택 칸 `drillPrefill`(`DrillPrefill` 타입 export) — 캐치볼 · 투구수 · 체감 강도 · 메모('메커니즘 드릴 N회')로 채워 '더 적기'를 펴서 연다. 구속 측정 `prefill` 이 먼저.
- `day-client.tsx`: 오늘 캐치볼 기록이 있으면 먼저 고르기 카드 [캐치볼 기록에 더하기 | 새 기록으로] — 더하기는 그 기록의 수정 폼을 공 수 · 메모를 더한 값으로 연다.
  저장하면 다시 권하지 않는다(`drillDone`).
- (알림) `training/training-home.tsx` 의 카드 줄(`DrillThrowNoteCard`)을 다시 넣었다 — 667e6ec5 에서 빠졌었다.
- 화면은 로그인이 필요해 브라우저로 못 봤다 — 드릴 세션 뒤 트레이닝 카드 → 그날 화면을 폰에서 한 번 봐 줘.

## 금윤호에게 — 2026-10-16 · 김민(Claude, UI/UX 세션) — 판 넘기기는 처음 연 탭만 그림 · 아이폰 햅틱 · 글 접기 · 운동 중 시트를 Modal 로

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(앱 틀 · 판 넘기기 · 홈 · 투구 기록 폼 · 영양 · 구속 측정 진동 한 줄)을 고쳤다.** 김민: UI/UX 검토 뒤 "1 · 3 · 4 · 5 진행".
- **판 넘기기**: 처음 연 탭만 그리던 것(c6066e7f)은 같은 날 되돌렸다(김민: "처음 접속하면 탭 사이 이동이 길다"). `app/(app)/@*/default.tsx` 가
  예전처럼 탭 넷을 다 그리되 `Suspense` 로 감싸 처음 연 탭이 먼저 뜨고 나머지는 뒤따라 들어온다. 움직임 줄이기면 판이 미끄러지지 않고 바로 옮긴다.
- **원래 있던 문제(실제 사이트에서도 재현)**: 탭을 옮긴 뒤 `router.refresh()`(당겨서 새로고침 · quietRefresh · revalidate)가 불리면 Next 가 페이지 전체를 다시 연다(MPA reload —
  replaceState 로 canonicalUrl 만 바뀌고 트리는 그대로라 숨은 판을 새 주소로 다시 받다 어긋나는 것으로 보임). 김민에게 따로 고치는 세션 카드를 올려 두었다.
- 홈 요약 칸(`feed-card.tsx`): 판의 `data-active` 가 빠지면 자동 넘김을 멈춘다(다른 탭을 보는 동안 3초마다 다시 그렸다).
- **햅틱**: 완료 순간 `buzz` → `haptic('success')`(체크인 저장 · 오늘 링 다 채움 · 운동 끝 · 새 기록 · 구속 결과 · 바코드 — 예전 `[15,120,15]` 는 아이폰 앱에서 0.5초 띄운 톡 둘),
  저장 성공(투구 기록 폼 · 음식 담기/바꾸기 · 목표 · 프로그램 시작 · 운동 메모 · 운동 더하기), `ErrorLine` 이 뜨면 `haptic('error')`, 하단 탭 · 날짜 띠 짧게 누름 `selection`,
  하단 탭 알약에 `data-press-none`(공용 옅어짐 · 작아짐 · 렌즈 세 겹이었다). `velocity-screen.tsx` 는 결과 진동 한 줄만.
- **Modal**(`components/modal.tsx`): 선택 칸 `toolbar`(제목 밑 고정) · `footer`(바닥 고정), `useLinger(open)`(닫히는 움직임을 보이게 잠시 붙듦), 끌어 닫기는 손 떼기 직전 100ms
  빠르기 · 위로 끌면 고무줄. 운동 중 시트 셋(`workout/run/exercise-sheet · swap-sheet · finish-sheet`)을 Modal 로 옮겼다(끌어 닫기 · ESC · 닫힘 움직임 · 자판 위로).
- 새 부품 `components/fold-note.tsx`(FoldNote — 겉은 '자세히' 한 줄): 홈 통증 확인 카드(안전 문장은 접지 않음 · '종에서 체크인' 안내 → [오늘 체크인하기] 단추) · 메커니즘 카드 ·
  영양 목표 창 계산 내역. 프로그램 고르기 목록은 두 줄(무엇 · 이런 분께), 트레이닝 일정 만들기 설명 문장을 짧게.
- 폰에서 봐 주면 좋은 것: 하단 탭 첫 누름(로딩 한 번) · 운동 중 시트 끌어 닫기 · 진동 느낌. 커밋 c6066e7f ~ e1c611a0(이 푸시).
- (같은 날 더) **같은 정보 두 번 정리**(김민이 고름): '오늘' 표시를 홈 달력 · 투구 달력(`video-calendar.tsx`) · 날짜 띠 셋 다 숫자에 파란 테두리 원 + 굵게
  (`month-calendar.tsx todayMarkClass`, 투구 달력 쉬는 날 칸은 회색 바탕을 빼고 점선만). 트레이닝 홈 · 그날 기록 · 영양 머리의 날짜 달력을 날짜 띠 끝 작은 그림으로
  (`DateScrollStrip end`, 영양 DateNav 는 그림만 — 날짜 글 · ‹ › · '오늘로' 뺌). 그날 화면 팔 상태는 한 줄 칩(`ArmStatusNote compact`, 누르면 머리 · 까닭),
  휴대폰 더보기 폴더에서 하단 탭 넷 타일 뺌(`app-shell.tsx inTabBar`), 트레이닝 홈 '트레이닝' 카드 → '오늘 운동'. 날짜 띠가 옆 판에서 고른 날을 못 맞추던 것도 고침.
- (같은 날 더) 색 줄이기: 트레이닝 앱 얼굴색 셋(`--color-app-*`)을 sky 하나로, 영양 탄 · 단 · 끼니 단백질 막대 sky, 작은 달력 요일 회색. 큰 숫자 올라가기:
  `components/onboarding/count-up.tsx` 가 화면에 들어온 뒤 시작(IntersectionObserver) — 영양 남은 열량 · 운동 끝 세 숫자(`done-client.tsx`, 떠오른 뒤) ·
  구속 결과(`components/velocity/pitch-result.tsx`). 홈 달력: [캘린더 | 목록] 고르개를 달력 머리 목록 그림으로(`MonthCalendar headerAction`, 목록 보기는 '최근 기록' + 달력 그림),
  날짜를 누르면 그날 칸이 하단 탭 위까지 보이게(`pitch-log-panel.tsx` — 칸이 자라는 동안 다시 잼, scroll-mb = `--tab-bar-top`).
- (같은 날 더) 움직임 점검(design-motion-principles) 뒤 고침: 홈 그날 칸은 높이를 움직이지 않고 안 칸만 옅어짐 + 올라오기(220ms, `motion-safe`) · 달력 칸 높이 변화도
  `motion-safe` · 달력 ↔ 목록은 바꿀 때만 `view-swap`(globals.css) · 팔 상태 칩은 `<details>` → `Expand` · **요약 칸(`feed-card.tsx`) 자동 넘김: 움직임 줄이기면 안 넘김,
  손가락으로 누르는 동안 멈춤, 직접 한 번 넘기면 그 뒤로 안 넘김**(10-14 의 '10초 쉬기'를 바꿈 — 김민 승인) · `CountUp` 은 움직이는 숫자를 화면 읽기에서 숨기고 끝값만,
  `from` 비율(영양 · 구속 0.7, 운동 끝 0).
- (같은 날 더) **화면 글 다듬기(김민: "AI 같은 느낌 나는 글 고쳐줘")** — 글만, 동작 · 값 그대로. 줄표(—) 17곳 → 두 문장, '~습니다'체 96줄 → 해요체(구속 측정 저장 ·
  거부 · 카메라 오류 글 — `app/actions/velocity.ts` · `lib/velocity-engine/*` 메시지 · 업로드, 엔진 2.6.2 '글만'), '환영해요' · '완료!' · 👏 · 홈 다 채움 축하 이모지(→ 파란 점),
  '자리를 비켜요' · '연구에 따르면' · '이곳에 ~표시돼요' 같은 직역투, '위험한지 안전한지 알려 드려요' · '언제든 ~고칠 수 있어요' 반복, 긴 안내 몇 줄, '해주세요' → '해 주세요'(41곳).
  **화면 글을 시험이 찾는 곳은 없었다**(training:test 실패 20 은 고치기 전과 같음 · highlights · arm-status · velocity engine2 통과). 구속 자동 메모(`lib/velocity-sync.ts`)는 옛 기록을 알아보는 표시라 그대로.
- (같은 날 더) **움직임 줄이기 안전망**(`app/globals.css` 끝): 기기에서 움직임 줄이기를 켜면 CSS transition · animation 을 곧바로 끝 모습으로(0.01ms — transitionend 는 그대로 옴),
  로딩 돌개(`.animate-spin`)만 뺀다. 진행 막대의 폭 · 높이 움직임 27곳 · 로딩 반짝임(`animate-pulse`) 7곳에 `motion-safe:`, `transition-all` 5곳 → 바뀌는 속성만.
  **새 움직임을 넣을 때도 `motion-safe:` 를 붙여 줘** — 안전망은 빠뜨린 곳을 위한 것이다. 막대는 끝이 둥글어 폭 그대로(늘이기면 끝이 찌그러짐).
- (같은 날 더) **디자인 점검 남은 여섯 고침**(김민: "다 고쳐줘"): 부하 지수 큰 숫자 검정(`coach/load-panel.tsx` — 상태 색은 배지 · 한 줄) · 체크인 첫 화면 체크 원 빛 번짐 뺌 ·
  트레이닝 홈 '이번 주' 운동을 한 날 수로(`training-home.tsx`, 단위 '일' 하나) · **투구 탭 머리**: 구속 측정 · 3D 를 제목 줄 오른쪽('분석' 앞)으로, 휴대폰은 그림만 있는
  40px 동그라미(`pitch-log-heading.tsx` — `PitchControls` 지움, `PitchLogHeading` 이 `canMeasure` 를 받음 · 구속 측정 관리자 두 곳도 같이) ·
  **모서리**: `rounded-md` → `lg`(작은 배지는 알약 모양이 됨), 카드인데 3xl 이던 셋 → 2xl, 시트 · 창 · 고르개의 3xl 은 그대로 ·
  **단추**: 공용 `Button` · `ButtonLink` 에 `size`(sm 40 · md 44 · lg 48px, 기본 md 는 예전과 같음) — 네 탭의 손으로 만든 파란 단추 28개를 옮겼다(휴대폰 알약 · PC 둥근 모서리).
  **새 파란 단추는 손으로 만들지 말고 `Button size=…` 을 써 줘.** 홈 요약 칸 점 28×44 · 바코드 닫기 · 식단 줄 단추 40px. 커밋 4811a42e ~ 18026ab1.
- (같은 날 더) **화면 글 많은 곳 다섯 줄임**(김민: "찾은 다섯 개 다 줄여줘" — 휴대폰 375 로 화면마다 보이는 글을 잰 뒤, 글은 지우지 않고 '자세히' 뒤로):
  투구 분석 아래(`coach/good-days.tsx` 찾는 법을 '어떻게 찾나요' 안으로 · `load-panel.tsx` 기록 빠짐 알림 한 문장 · `load-trend.tsx` 흐름 설명 한 문장, 643 → 410자) ·
  3D 동작 분석 목록 카드(`lib/pitch-lab-meta.ts` 새 `labCardChips` — 기본값과 다른 것만, 결과 화면 머리는 `labMetaChips` 그대로, 609 → 429자) ·
  메커니즘 첫 화면 · 내 루틴 만들기 목록(`armcare-media.tsx` ExerciseMedia 에 선택 칸 `extra`) · 근력 프로그램 상세 창(트레이닝 쪽). 커밋 0c88b8a4 ~ (이 커밋).

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 3D 담당) — 3D 결과의 '착지'를 앞발이 처음 닿은 순간으로(events.footContact) · footFlat 지움

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(3D 엔진 · 결과 화면)을 고쳤다** — 10-15 의 footFlat 메모를 대신한다(그 메모는 지웠다).
김민: "드라이브라인 · 트레드처럼 지면에 닿는 순간". 점검 기준표(`scripts/pitch-lab/obp/norms.py`)가 드라이브라인 fp_10(체중 10% = 첫 닿음)이라 이제 같은 순간이다.
- `detectPitchEvents` 가 `footContact`(앞발이 내딛기 최고 속도의 50% 까지 느려진 순간, 두 장면 사이는 선으로 나눔)를 낸다. `footFlat` 은 지웠다.
  엔진이 앞발을 묶는 `footPlant`(발목 기준)는 그대로 — footContact 는 늘 그와 같거나 앞이다.
- 마커 15구(네 대 교차 뒤꿈치 · 발끝 높이가 정답, 서버와 같은 거친 30fps): footPlant 는 첫 닿음보다 가운데 93ms 늦었고(평균 절대 99),
  footContact 는 가운데 +21 · 평균 절대 26ms. 2D 발 점 높이로 찾기는 안 됐다(발이 땅 위 몇 cm 로 미끄러져 들어와 평균 절대 65ms).
- 결과 `events.footContact` 는 선택 칸. `plantFrame` · `shownEvents`(contract.ts)가 읽고, 옛 결과(footContact 없음 · 10-15 판 footFlat)는 footPlant 로 본다.
  '착지' 칩 · 이름표 · 착지 지표(분리 · 앞무릎 · 보폭 · 착지 → 릴리스) · 메커니즘 점검이 첫 닿음을 쓴다.
- 분석 서버(Modal)에도 올렸다(같은 날, `npm run pitch3d:bundle` → `modal deploy app.py`). 시험 `pitch3d:v2-test` 319(새 2) · v1 63.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 메커니즘 담당) — 투구 드릴 40줄의 요소 · 분류를 바꿨다(운영 DB) · 새 분류 '근력 · 안정 드릴'

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로, 드릴 줄의 값만 — 캐시 `library:guides:v12`). **같이 쓰는 드릴 라이브러리를 바꿨다**(AGENTS 3번 — 알림).
김민: "요소별 드릴이 맞게 들어갔는지 심층 분석 · 고쳐줘". 원본(Paradigm 강좌의 P1~P5 · 트레드 · 드라이브라인 설명 · 영상 장면)과 견줘
주 요소가 다른 19묶음을 고치고, 버티기 · 저항 · 물주머니 드릴 16묶음을 새 분류 '근력 · 안정 드릴'로(백업 `db-2026-10-16-02-34.json`,
`scripts/mechanics-reclass-2026-10-16.mjs`, 되돌리기 `--restore`). 근거 · 표는 `docs/mechanics/drill-review-2026-10-16.md`.
- **네 영역(촬영 관리자)과 닿는 곳**: `lib/shoot/later-drills.json` 의 '나중에 촬영' 드릴 4개(워터백 고관절 신전 · 밴드 저항 레터럴 푸시 투 베이스 ·
  불안정 드라이브 레그 · 스플릿 스탠스 무릎 아이소메트릭 프레스)의 원래 분류를 '근력 · 안정 드릴'로 바꿨다 — 찍어서 `--restore` 하면 그 분류로 간다.
  `lib/shoot/schedule.ts` 의 Bucket · `progress.ts` 의 이름표는 이 분류를 모른다(야외 계획을 다시 뽑으면 무브먼트로 묶인다) — 지금 계획 JSON 은 그대로라
  안 고쳤다. 다시 뽑을 일이 있으면 그때 한 줄씩 더해 줘. shoot:test 72 통과.
- 드릴 영상 목록이 분류 3칸 대신 **요소 6칸 + 근력 · 안정 + 나중에 촬영**으로 나온다(종류는 필터 · 펼친 카드). 관리자 등록 폼에서 종류를 고른다.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 구속 측정은 투구 기록을 만들지 않는다 · 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`** — `VelocitySession.sessionType String?` · `effortPct Int?` 를 더했다(마이그레이션
`20261016120000_velocity_session_type_effort`, DB 에 적용함, 백업 `db-2026-10-16-02-51.json`). 비워 둘 수 있어 옛 코드도 돈다. **네 영역(구속 측정 저장 · 화면 글)을 고쳤다.**
- 김민 결정: 구속 측정은 별개 기록, 투구 기록을 남길 때 참고만. `saveVelocitySession` 이 더는 PitchLog 를 만들지 않고 종류 · 체감 강도를 세션에 둔다
  (같은 불펜을 손으로도 적으면 투구 수 · 부하가 두 번 셌다).
- 투구 탭 '오늘' 카드: 오늘 측정 중 기록으로 안 남긴 공이 있으면 한 줄 + 단추 '측정한 N구 기록 남기기' → 그날 화면이 새 기록 폼을 측정값(종류 · 공 수 ·
  최고/평균 · 강도)으로 채워 연다. 저장하면 POST 가 `velocitySessionIds` 로 그 세션을 기록에 잇는다(`pitchLogId`). 규칙은 `lib/velocity-meta.ts`
  `unloggedSessions` · `logPrefillOf`(시험 velocity:test 3개).
- 남기기 전에는 그 공이 팔 부하 · 휴식에 안 들어간다(카드가 그렇게 알린다). 옛 세션(같이 만든 기록이 있음)은 그대로 — `syncVelocitySession` 은 표시 메모가 있는 옛 기록만 다룬다.
- 측정 화면 글 둘: 종류 단계 '투구 기록을 남길 때 이 종류로 채워요.', 저장 뒤 '저장했어요. 투구 기록으로도 남겨 주세요. [기록 남기기]'.
- 알림: `migrate diff` 가 `VelocityAttempt` 외래키 셋을 지우라고 낸다(예전부터 DB 에만 있는 것) — 이번 마이그레이션에는 안 넣었다.
- 화면은 브라우저로 못 봤다(로그인 필요) — 폰에서 측정 → 투구 탭 카드 → 기록 남기기를 한 번 봐 줘.

## 금윤호에게 — 2026-10-16 · 김민(Claude, 데스크톱 · 통합 세션) — 체크인 3판 뒤 꺼져 있던 근육통 규칙 되살림 · 카드 답이 체크인 없는 날에도 들어감

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(트레이닝 엔진 · 암케어 읽기)을 조금 고쳤다.** 통합 검토(`docs/architecture/README.md` P0 1 · 2번)에서 나온 것.
- 3판은 근육통을 묻지 않는데 읽는 규칙(prescription · theme · day-state · 암케어 · 프로그램 · auto-setup · volume)이 그대로라 새 기록에서는 한 번도 안 걸렸다.
  김민 결정: 다시 묻지 않고 몸 그림으로 어림 — `lib/checkin.ts sorenessFromParts`(뻐근 · 통증 부위 수 0 없음 · 1 조금 · 2 보통 · 3 많이 · 4~5 심함).
  `gather.ts` 가 `c.soreness ?? sorenessFromParts(c)` 로 넣어 엔진 쪽 읽는 곳은 손대지 않았다. 잘 던진 날(`good-days-load.ts`)도 같은 어림.
- 3판 저장(`app/actions/checkin.ts`)이 옛 칸 `soreness` · `sleepHours` · `armFatigue` 를 비운다 — 같은 날 2판으로 적은 값이 남아 엔진이 읽었다.
- 트레이닝 탭 카드 답은 체크인 줄이 있는 날만 facts 에 합쳐져, 체크인 없이 카드만 답하면 버려졌다 → facts 에 `condition.prefsToday`(gather 가 넘길 때만 칸이 생김)
  + 읽기 `todayPrefsOf(facts)`(`lib/report/facts.ts`). daily-plan 셋 · auto-setup · day-state · prescription · armcare/routine 이 이것으로 읽는다.
  **새로 '하고 싶은 운동'을 읽을 때는 `facts.condition.today?.preferred*` 대신 `todayPrefsOf(facts)` 를 써 줘**(셀프테스트가 그 다섯 파일을 본다).
- 시험: training:test 새 3개 통과, 실패 19개는 고치기 전(a70d2ecf)과 같은 목록. 화면 · 실제 계정으로는 안 봤다.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 맥북) — 구속 앱 카메라 '되면 120fps'를 뺐다(엔진 2.5.2) · 첫 화면을 카메라로

받은 뒤 할 일 없음(DB · 패키지 · 앱 굽기 그대로). **네 영역(구속 측정)을 고쳤다.**
- `lib/velocity-engine/dual-capture.ts`: `preferFps: 120`(2.4.2)을 청하지 않는다 — 모든 폰 1080p 60 으로 통일(김민: "60 으로 통일"). 까닭: 120 을 내는
  폰과 60 만 내는 폰이 다른 조건으로 재고(10-08 '같은 기준 조건' 원칙), 120 실제 영상은 아직 검증 전이고, 스피드건 보정 짝에 60 · 120 공이 섞였다.
  셔터 상한 1/500 · 시간 기준 문턱(2.4.2)은 그대로. Swift 의 `pick(prefer:)` 는 남겨 둠(칸이 없으면 60). 측정 화면의 '1080 · 60 을 못 내 120 으로
  켰어요' 안내도 모자랄 때만 뜨게 고쳤다.
- 같은 날: 구속 측정 첫 화면이 카메라(`/velocity` = `velocity-screen.tsx`, 옛 `velocity-home.tsx` 지움) — 셔터 '측정 시작' → 카메라 위 안내창(지난 설정 ·
  종류 · 카메라 위치 · 주의사항 · 수평 · 존, 다음 단추는 창 안), 셔터는 빨간 원(`Shutter`), 주의사항 창(<dialog>)은 `TipsCard` 로. 커밋 e7712b1b ~ fce50da0.

## 김민에게 — 2026-10-15 밤 · 금윤호(Claude) — 탭 쓸기를 '판 넘기기'로 갈아탔다(병렬 경로 — 탭 넷이 늘 떠 있다, 로딩 0) — 네 3판 tab-swipe.tsx 를 지웠다

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자(인스타 영상 비교): "천천히 끌면 로딩이 다 보이고 제목 높이도 안 맞는다 — 인스타처럼 이질감 없이".
네 3판(사본 가리개)까지 포함해 '이동을 빨리 하고 가리는' 방식으로는 천천히 끌 때 옆에 진짜 화면이 없는 게 드러나, **방식을 바꿨다**.
- **틀**: `app/(app)/layout.tsx` 에 병렬 경로 자리 넷 `@home · @videos · @training · @nutrition`. 각 자리의 `default.tsx` 가 주소와 상관없이 그 탭을
  그려 처음부터 넷이 다 떠 있고(잠긴 탭은 `components/tab-locked.tsx`), 한 번 그려진 판은 주소가 바뀌어도 그대로 산다(판마다 제 스크롤 자리).
  탭 화면 파일은 `today/home-page.tsx` · `videos/videos-page.tsx` · `training/training-page.tsx` · `nutrition/nutrition-page.tsx` 로 이름이 바뀌었고
  (같은 폴더의 부품 · import 는 그대로), 탭 주소의 `page.tsx` 는 빈 쪽이다 — **없애면 안 된다**(병렬 경로는 맞는 쪽이 없으면 지난 하위 화면을 그대로
  둔다, 시험으로 확인). `@home/today/loading.tsx` · `@nutrition/nutrition/loading.tsx` 로 옮겼다.
- **`components/tab-pager.tsx`**(새): 네 판을 가로 트랙에 두고 옆으로 민다. 놓으면 `history.replaceState(null, '', href)` 로 주소만 — Next 가
  `usePathname` 에 반영하되 다시 받지 않는다(state 에 Next 것을 넘기면 안 바뀐다). 손가락 받기(touchmove 막기 · LOCK_RATIO · claim · settleFor)는 네
  3판 그대로 옮겼다. 하단 탭 누름(`slideToTab`) · 렌즈 신호(`TAB_CHOSEN_EVENT`)도 그대로. 홈 → 오른쪽 구속 측정(zoom)도 그대로.
- **스크롤이 창 → 판**(`lib/scroller.ts` — `activeScroller()` · `scrollTopNow()` · `scrollToTop()` · `onAnyScroll()`): 위 막대 숨기기 · 당겨서 새로고침 ·
  탭 다시 눌러 맨 위가 이걸 본다. 창 스크롤을 직접 읽는 네 부품이 있으면 여기로 바꿔 줘. `html[data-pager]` = tabs(탭 첫 화면: 창 안 굴러감 ·
  본문 여백 0 · 비우개 숨김) | page(하위 화면: 예전대로). PC(desk)는 지금 판만 보이고 창이 굴러간다.
- 위 막대는 네 탭 모두에(예전 bare 걷음) — 탭마다 본문이 같은 높이에서 시작한다.
- **값**: 홈을 열 때 네 탭의 조회가 같이 돈다(판마다 Suspense 라 홈이 먼저 뜬다). `npm run tabs:timing` 으로 첫 로드가 얼마나 늘었는지 한 번 재
  보고 싶다 — 네가 줄여 둔 조회가 여기서 효과를 본다. 많이 늘면 default.tsx 를 '처음 갈 때 그리기'로 바꿀 수 있다.
- 폰에서 봐 주면 좋은 것: 네 탭 쓸기(천천히 · 빠르게), 위 막대 숨기기, 당겨서 새로고침, 트레이닝 안 암케어 → ‹ 뒤로, 잠긴 계정의 판, 투구 기록
  날짜 팝업 열고 닫기, 설정 창.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 맥북) — 3D 엔진: 뒤 영상이 어깨 이름을 미리 바꿔 찍은 장면 바로잡기

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(엔진 `lib/pitch-3d/v2/clean2d.ts` · `fit.ts`)을 고쳤다** — 분석 서버(Modal)에 올려야 새 분석에 들어간다.
김민: "샘플 1 착지 때 오른팔이 실제보다 올라가 있고 벌어져 있다". 뒤(2루) 영상 RTMW 가 몸통이 도는 동안 두 어깨가 실제로 엇갈리기 6장면 전에
어깨 · 팔꿈치 이름을 미리 바꿔 찍고 두 손목은 공 위에 겹쳤다 → 엔진 좌우 고침(repairLabels)은 손목이 겹쳐 30% 를 못 넘고 앞뒤 장면도 같이 틀려 못 고침 →
3D 던지는 어깨가 몸 가운데로, 팔꿈치가 뒤 영상에서 50~108px 벗어남.
- `fixShoulderSwaps`: 두 어깨가 키의 13% 넘게 떨어져 있고 두 손목이 겹친 채 어깨 이름 하나가 한 장면에 키의 10% 넘게 뛰어 다른 어깨 자리를 차지하면, 실제로
  엇갈릴 때(두 어깨 5% 안)까지 팔 이름을 서로 바꾸고 바꾼 뒤에도 겹친 가짜 쪽만 안 보임으로. 샘플 1 뒤 영상 7장면에서 팔꿈치 50~108 → 3~24px · 어깨 45~60 → 28~42px.
- 실험실 8샘플 · 마커 15구 · 합성 시험에서 걸리는 건 샘플 1 의 7장면뿐(실제 엇갈림은 어깨 사이 7~12% 라 안 걸림, 갈라진 손목은 repairLabels 에 맡김).
  숨기기만 하면 팔꿈치 10px 나아지고 어깨 15px 나빠졌고, 앞단(core)에서 숨기면 카메라가 흔들려 좌우 고침이 엉뚱한 곳에서 14번 걸렸다 — 그래서 바로잡기.
- 시험 v2 314(새 4). 떨림 검사는 끔 · 켬이 같다.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 클라우드) — 탭 전환 빠르게: 서버 조회 차례 기다림 줄임 · DB 연결 20 · 탭 쓸기 · 탭 누름

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로). 사용자: "탭 전환을 더 빠르게 — 서버 시간을 재서 줄이자". **네 영역(홈 · 트레이닝 · 영양 · 앱 틀)을 고쳤다.**
- 조회 차례 기다림(앞 조회가 끝나야 다음을 시작)을 같이 돌게: `loadTodayCore` 의 지난 판 닫기(닫기가 쓰는 표를 같이 읽지 않음 — 주석),
  홈 요약 칸(`feed.tsx` — 오늘 셈과 하이라이트 · 영양 · 그날 요약을 같이, `loadHighlights` 가 부하 지수를 약속으로 받음), 운동 소모 세트
  (`burnMixesInRange` — 판을 기다리지 않고 날짜로, `sessionBurnMixes` 지움), 날짜별 구속(`loadVelocityByDate` 왕복 2 → 1), 트레이닝 홈
  카드(오늘 판 · 프로그램 · 내 팔 지도를 같이 — 지난 판을 닫았으면 프로그램만 다시 읽음, `loadTodayCore` 가 `closedSessions` 를 돌려줌),
  사용자 읽기(`lib/dal.ts` — 시험 계정 날짜 ensureSim 과 사용자 조회를 같이, 둘 다 끝난 뒤 돌려줌 · `lib/session.ts readSession`).
- 영양 탭은 지난 날짜를 볼 때 조언을 셈하지 않는다(`advice` null).
- `lib/prisma.ts`: pg 연결 10 → 20(화면 하나가 조회 14~50개를 한꺼번에 내 줄을 섰다). 풀러(6543) 손님 한도 안. 'too many clients' 가 보이면 이것부터 내려 줘.
  `PRISMA_TIMING=1` 이면 조회마다 걸린 시간을 찍는다. 재는 도구 `npm run tabs:timing -- --email=<이메일>`(빌드한 서버에 RSC 요청, 사용법은 그 파일 머리).
- 남긴 것(DB 구조 바꿈이라 너와 맞춘 뒤): `PitchLog` 에 색인이 하나도 없다 — `@@index([userId, date])` 하나로 투구 조회 십여 개가 표 전체를
  안 훑게 된다. `UserExerciseLog` 도 날짜 범위 조회에 `[userId, date]` 색인이 없다. 둘 다 더하기라 안전하지만 백업 · 알림 뒤에.
- 탭 쓸기(`components/tab-swipe.tsx`)는 손가락을 터치 이벤트로(아이폰이 세로 스크롤로 빼앗던 것) · 사본 껍데기 div(연달아 쓸면 빈 화면이던 것) ·
  손 떼자마자 새 화면을 부르고 빠르기를 이어받음. 하단 탭을 누르면(`slideToTab`) 쓸기처럼 누르는 순간 밀린다.
- (같은 날 더) 하단 탭(`app-shell.tsx` TabFace): 이름 굵기를 렌즈가 선 칸(`selected`)으로 — `slideToTab` 이 링크를 안 따라 pending 이 안 켜져 0.3초 뒤에 굵어졌다.
  렌즈가 닿을 때 아이콘 8% 커짐(`tab-lens.ts` ICON_LIFT)은 0 으로(사용자: "선택되고 0.3초 뒤 아이콘이 움직여"). 아이콘 + 이름을 `pt-[2px]` 로 내려 렌즈 위아래 여백을 맞춤.
- (같은 날 더) 제목 밑 날짜 띠(사용자: "영양 위 최근 날짜 보기를 트레이닝 · 영양 둘 다"): 영양은 휴대폰에서도 다시 보임(10-14 에 숨긴 것), 트레이닝 홈 ·
  그날 기록(`/training/day/[date]`)에 같은 모양 띠(`training/day-strip.tsx` · `lib/training-week.ts` — 운동 · 암케어 · 메커니즘 한 날을 점으로, 오늘은 홈).
- (같은 날 더) 트레이닝 제목 옆 간이 달력(`training/date-nav.tsx` — 영양 DateNav 와 같은 판, 점은 열 때 `app/actions/training-days.ts` 로 1년치). 트레이닝 홈 머리는
  PageHeading 대신 영양처럼 제목 · 달력 · 분석 한 줄(`training-home.tsx`). 그날 기록 화면은 달력 그림만.
- (같은 날 더) 날짜 띠를 한 주 + 겹화살표 → 최근 6주를 옆으로 굴리는 한 줄로(사용자: "좌우로 긴 것 스크롤 가능하게"). 공용 `components/date-scroll-strip.tsx` ·
  범위 `lib/date-strip.ts stripDays`. 영양 `NutritionDay.strip` 이 7일 → 42일(`lib/nutrition/load.ts` — 식사 · 운동 읽는 범위도 그만큼 넓어짐), `loadTrainingWeek` → `loadTrainingStrip`.
- (같은 날 더) **네 영역(구속 측정 화면)을 앱 모양으로 손봤다** — 사용자: "구속측정 인터페이스를 지금 우리 시스템에 맞게, 너무 조잡해". 엔진 · 저장 · 동작은 그대로, 그리기 · 글만.
  첫 화면(`velocity-home.tsx` · `session-history.tsx` — 큰 제목, 마지막 세션 최고 큰 숫자 한 장 + 그래프, 최근 세션 5줄, 로고 카드 뺌) · 설정 단계(`setup-art.tsx` OptionCards 를
  앱 고르기 카드 같은 한 줄로, '이럴 때' 줄 뺌, `setup-steps.tsx` StepShell 에 'n/5') · 카메라 화면(수평 · 존은 셔터 대신 파란 [다음 ›], 측정 셔터 글자 뺌) ·
  세션 요약(숫자 넷 줄 → 큰 숫자 한 장) · 설정 시트(체크 상자 → `components/switch.tsx`, 아래 단추 둘 → 목록 줄, 제목 '구속 측정 설정'). 구속 숫자는 Bebas(`text-display`) → `text-numeric`.
  실제 카메라 · 아이폰 앱으로는 못 봤다(미리보기는 가짜 카메라) — 폰에서 측정 한 번 봐 줘.
- (같은 날 더) **구속 측정 설정을 줄였다**(사용자 지시 여섯): ① 거리는 [기준 20m | 줄자] 둘만 — 관리자의 '공마다 공 크기'(`distAuto`)를 걷고 저장된 값도 늘 끔
  (`lib/velocity-setup.ts` loadSetup, `DIST_MODES_ADMIN` 지움) ② 네트 단계 · 설정 줄을 없앴다 — 늘 `net: false`(자동초점), 단계는 종류 → 카메라 위치(여기서 [카메라 켜기]) → 수평 → 존, 4단계
  ③ 측정은 늘 자동(`autoMode` 늘 true, 설정의 '자동 측정' 줄 · 아래 막대의 자동/수동 단추 뺌) — 그 자리에 [초점] 단추(`refocus`), 위 줄 재초점은 측정 밖 단계만
  ④ 영상 파일로 재기 단추는 관리자만 ⑤ 주의사항 카드에서 '2배 줌 그대로' · '거리' · '자리' · '표적' · '스피드건 짝'을 뺐다(자리 · 거리는 카메라 위치 단계에서 한 번만 말한다),
  튜토리얼 '먼저 준비할 것' 장도 뺌 ⑥ 지난 설정 요약은 종류 · 카메라 두 칸.
- (같은 날 더) 스피드건은 관리자만: 설정의 '스피드건 보정 적용' 줄(`VelocitySettingsFields` · `VelocitySettingsButton` 의 `isAdmin`) · 공 고치기의 스피드건 값 칸
  (`PitchEditorFields` 의 `showGun`, 측정 화면 · 그날 화면 `VelocitySection isAdmin` — load.ts 가 `isAdmin` 을 실음) · 결과 화면 '스피드건 값 넣기' 단추.
- (같은 날 더) **네 영역(투구 탭)을 앱 모양으로 정리했다** — 사용자: "투구 파트도 우리 시스템에 맞게, 캘린더만 지금처럼 크게". 캘린더는 그대로.
  머리(`pitch-log-heading.tsx`): 구속 측정 · 3D 동작 분석 흰 카드 단추 줄 → 고르개 옆 40px 칩(휴대폰 '3D 분석'). 목록(`video-gallery.tsx`): 2열 카드 →
  한 줄(작은 썸네일 · 날짜 · 종류 · 구속 · 강도 · ›), 정렬은 select, 종류 거르기는 가로로 미는 칩 한 줄, 대표 별은 줄 오른쪽. 그날 화면: 연필 · 휴지통 원 둘 →
  ⋯ 하나(동작 시트, `day-record.tsx`), 빈 '메모 없어요' · '영상 없어요' 상자 뺌, 팝업에서는 [홈 달력][투구 기록] 칩 줄 숨김(창 닫기가 돌아가기), 팔 상태는
  머리 한 줄(`ArmStatusNote compact` — 새 선택 칸). 입력 폼(`entry-form.tsx`): 종류 · 투구수 · 체감 강도만 펴 두고 구속 · 영상 · 만족도 · 메모는 '더 적기'
  안으로(고칠 때 적은 게 있으면 펴서 열림, 접어도 올리던 영상 · 글은 그대로). 쉬는 날은 메모를 바로 보인다.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 맥북) — 파워 운동 10개 더함 · 촬영 계획 2~5주 다시 짬 · 드릴 영상이 파워 복사본에도 붙음

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로, 운동 줄만 더함 — 운동 캐시 v30). **네 영역(촬영 관리자)을 고쳤다.**
- 운동 라이브러리 파워에 회전 메디신볼 던지기 6(투구 드릴 복사 — 같은 참고 영상 · 설명) · 한 발 점프 2 · 상체 플라이오 2(c410746b, `scripts/library-power-plyo-2026-10-15.mjs`).
- 촬영 계획: 찍은 1주차는 그대로, 2~5주를 새 넷(싱글렉 브로드 점프 · 싱글렉 박스 점프 · 인클라인 플라이오 푸시업 · 플라이오 푸시업)을 넣어 다시 나눴다
  (`shoot:plan --from=2 --planned --sessions=4 --pace=1.07 --add=…`, LW=3 SP=1.6 — 새 인자 `--add`). **2주차부터 번호가 바뀌었다**(체크는 id 로 그대로).
  끝 2:54 · 3:02 · 2:57 · 2:50, 하체 29~31.5. 3시간 안에 드는 나눔은 한 주에 하체가 36.5 로 몰려, 시험 기준을 '3시간 + 5분'으로 늘렸다.
- 회전 던지기 복사본 여섯은 야외 6 · 7주에 드릴로 이미 있다 — `attachShootClip` 이 드릴 영상을 붙이면 같은 참고 영상(또는 같은 영상 경로)인 파워 운동에도 붙인다.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 클라우드) — 워터백 운동 · 드릴을 '나중에 촬영'으로(스크립트만, DB 는 아직)

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로). 사용자: "워터백이 없어 — 영상 촬영 · 운동 목록에서 전부 나중에 촬영으로, 워터볼은 그대로".
**같이 쓰는 운동 · 드릴 라이브러리의 분류를 바꾼다**(AGENTS 3번 — 알림). 10-14 운동 63 · 드릴 37 과 같은 방식이다.
- 촬영 계획(`lib/shoot/plan-data.json`)에는 이미 워터백 운동이 없다(워터볼 7개만 — 그대로 둠). 계획 번호는 안 바뀐다.
- `scripts/library-waterbag-later-2026-10-15.mjs`: 도구에 '워터백'이 있거나 이름에 든 운동 · 드릴을 '나중에 촬영'으로, 원래 분류는
  `lib/shoot/later.json` · `later-drills.json` 에 더하고 캐시 이름(`library:exercises` · `library:guides`)을 하나씩 올린다.
  맥북에서 돌려 보니(10-15, 백업 `db-2026-10-15-04-59.json`) **옮길 것 0개** — 워터백 운동은 없고, 워터백 드릴 하나(다이내믹 고관절 신전 + 워터백)는
  10-14 에 이미 '나중에 촬영'이었다. DB · json · 캐시 그대로.
  계획에 든 것이 나오면 스크립트가 멈춘다. 되돌리기는 10-14 스크립트의 `--restore 이름…`.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 클라우드) — 3D 동작 분석: 화면 녹화 · 따로 찍은 짝 금지(두 폰 동시 촬영만) · 촬영 모드 되돌리기 알림 자리

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로 — meta.json 의 files 에 선택 칸 at · src · dur 만). **네 영역(실험실 올리기 · 촬영 모드)을 고쳤다.**
사용자: "녹화 영상 금지, 두 번 따로 촬영도 금지, 무조건 동시에", "AirDrop 으로 옮기면 프레임이 떨어진다 — 원본 유지하며 옮기는 법도".
- 올리기 칸의 '동시에 두 대 | 한 대로 나눠' · '화면 녹화 | 원본' 고르기를 뺐다(늘 synced true · screenRecorded false).
- 새 `lib/pitch-lab-file.ts`: 파일 머리(moov)에서 찍은 시각(아이폰 creationdate · mvhd) · 길이 · 렌즈 정보를 읽는다.
  `lib/pitch-lab-guard.ts`: 이름 바꾼 화면 녹화(렌즈 없음 + 화면 비율 + 100fps 밑) 막기, `labPairBlock`(같은 파일 · 찍은 시각 차가 긴 영상 길이 + 3초 넘으면 막음,
  출처가 다르면 30분 배수 시간대 어긋남은 봐줌), `labMetaBlock`(서버 `saveLabSample` 이 다시 봄 — 막히면 정보 없는 새 폴더를 `deleteUnsavedLabSample` 로 지움).
- 고른 영상 밑에 초당 장수 표시, 30fps 막기 · 60fps 알림에 'AirDrop 은 옵션에서 모든 사진 데이터'. 촬영 안내에 '영상 옮기기' 칸 · 확인 목록 10번째.
- (같은 날 더) 촬영 정보의 '폰까지 거리'를 폰마다 두 칸으로(`LabMeta.distances` { side · back } — 사용자: "1배여도 폰마다 크기가 다름"). 옛 한 칸 `distanceM` 은 읽기만.
  기록 · 표시만 하고 3D 계산에는 아직 안 넘긴다. 카드 표시에서 늘 같은 '동시 촬영' · '원본'은 뺐다(옛 샘플의 '한 대로 나눠 찍음' · '화면 녹화'만 남음).
- (같은 날 더) **네 앱 틀(`components/app-shell.tsx` MobileTopBar)을 고쳤다** — 사용자(Claude · 인스타 앱 화면을 보이며): "노치 밑에 선이 그어지고 흐린 게 퀄리티가 떨어진다".
  시계 자리 92% 판 · 막대의 바탕 · 굴리면 나오던 밑줄(`useScrolledFromTop` 지움)을 걷고, 막 하나(`[data-top-veil]`, globals.css)가 시계 자리 + 막대를 덮고 밑 1.5rem 동안
  흐림 · 바탕색이 같이 옅어진다. 막대가 보이면 막대 자리는 불투명(구속 측정처럼 — 글자 겹침 때문), 막대가 숨거나 없는 탭이면 시계 자리까지 줄고 거의 투명(흐림 세 겹이 위로 갈수록 겹침). `data-safe-area` 는 높이 표시로만 남김. **아이폰 앱에서 흐림이 깜빡이면 그 판의 backdrop-filter 만 빼 줘.**
- 촬영 모드(`run-client.tsx`) 되돌리기 알림을 아래 막대 높이를 재서 그 위 8px 에, 주차 화면은 하단 탭 위(`undo-toast.tsx` 기본 자리).
- 시험 `pitch3d:v2-test` 310(새 27 — 가짜 mov 머리 읽기 포함) · `pitch-lab:test` 16. 실제 아이폰 화면 녹화 · AirDrop 받은 파일로는 못 봤다.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 클라우드) — 3D 동작 분석에 촬영 안내 화면(`/videos/lab/guide`)

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(실험실 화면 · 결과 화면 실패 칸)을 고쳤다.** 사용자: "우리가 가장 잘 인식할 수 있는 조건을 사용자가 참고해서 촬영할 수 있게".
- 새 화면 `app/(app)/videos/lab/guide/`: 찍기 전 확인 9개(체크는 그 폰 localStorage) · 폰 두 대 자리 그림(옆 3루 쪽 4~6m · 뒤 2루 쪽 4~5m · 90°) ·
  화면에 담기 그림 셋 · 폰 설정(아이폰 · 갤럭시) · 찍는 순서 · 올리기 · 실패 까닭별 고칠 것. 글 · 근거는 `lib/pitch-lab-guide.ts`(순수) 한 곳 —
  조건은 엔진이 실제로 막는 곳(`pitch-lab-guard.ts` labVideoBlock · `pipeline.py` FRAMING_* · `analyze.ts` FAIL_TEXT · 기준 축)에서 가져왔다.
  **문턱(30fps · 720 · 1배 · 2초 · 200px · 60~120°)을 바꾸면 안내 글도 같이 봐 줘.**
- 입구 넷: 올리기 칸 위 '촬영 안내' 줄(예전 두 줄 안내를 대신함) · 빈 목록의 '촬영 안내 보기' · 올리기 전 검사에 걸린 오류 밑 링크 ·
  결과 화면 실패 칸(`analysis-v2.tsx` V2EmptyWell — 영상 탓 실패면 `LAB_FAIL_FIX` 의 고칠 것 한 줄 + 안내의 그 칸으로, 서버 탓이면 예전 그대로).
- 시험 `pitch-lab:test` 16(새 5 — 영상 탓 실패마다 고칠 것 · 해요체 · 줄표 없음). 화면은 임시 경로로 휴대폰 375 · 320 · PC 1536 · 어두운 테마(넘침 0, 체크 저장 · 새로고침 뒤 남음).

## 금윤호에게 — 2026-10-15 새벽 · 김민(Claude, 맥북) — 전체 검토 뒤 고침: 홈 · 트레이닝 조회 · 앱 틀 버그 · 아이패드 배치 · 간격

받은 뒤 할 일 없음(DB · 패키지 그대로). 김민: "화면 속도 · 버그 · 공백 전부 검토 → 다 고쳐줘". **네 영역을 많이 고쳤다** — 커밋 셋.
- 82e38e43 앱 틀: 아이패드 위 막대 · 시계 자리 · 비교 막대 · 알림이 왼쪽 탭 막대(--rail) 밑에 깔리던 것(뒤로를 누르면 홈 탭이 눌림), 첫 체크인 '고쳤어요',
  새로고침 돌개가 시계 자리 밑에 가림, 탭 쓸기 · 새로고침이 트레이닝 하위 화면에서도 걸림(`barSnapshot().back` 이면 안 받음), 다시 쓸 때 자리표시 사라짐,
  잠긴 구속 측정으로 zoom 전환, 사파리 두 손가락 확대(`touch-pinch-zoom`). 위 막대 · 시계 자리 뒤 흐림은 다시 뺐다(바탕 92%).
- 2ee298a1 배치: 아이패드에서 꽉 찬 단추 · 고르개가 늘어나던 것(pad:w-auto), 투구 달력 두 칸 기준 xl → lg(홈과 같게), 섹션 · 카드 간격 토큰, 경고 상자 모양,
  카드 여백 `--block-pad`(공용 `training/check-row.tsx` 포함), 글자 크기 대괄호 → 토큰.
- 4d5c7d50 조회: `loadTodayCoreCached`(홈 본문 · 요약 칸이 같은 계산을 두 번 하던 것) · `loadTodayCore` 안 조회를 한 번에 · 트레이닝 탭 앞 조회 셋을 같이 ·
  홈 마지막 기록 날을 조회 하나로 · 홈 달력은 몸무게 안 읽음(`loadPitchHistory(…, { weights: false })`). 남은 것: `buildProgramDay` 가 오늘 세션을 또 읽음 ·
  `training-home.tsx` 의 `loadTodayCore` 는 캐시 안 씀 · 투구 탭 '오늘' 카드를 Suspense 로(VideosClient props 를 바꿔야 해서 둠).

## 금윤호에게 — 2026-10-15 · 김민(Claude, 맥북) — 네 탭 쓸기(tab-swipe.tsx) · 위 막대 흐림을 고쳤다

받은 뒤 할 일 없음. 김민: "스와이프로 화면을 넘기는데 버그가 심하고 전체적으로 버벅인다". 자세한 건 커밋 5f2b5dc7.
- `components/tab-swipe.tsx`: 손가락을 스스로 받는 부품(touch-action 을 따로 둔 것 — 홈 그래프 훑기 · 밀어서 지우기 · 3D 돌리기 · 영상 편집) ·
  창/시트 안 · 당겨서 새로고침 중에는 안 받음, 비스듬한 스크롤은 쓸기 아님(옆이 세로의 1.4배) · 잡은 자리부터 따라옴, 8초 안 오면 제자리로.
  네 2판(776d17e8)과 합칠 때 구조(바로 push · 화면 전환이 이어 밂 · WAIT_MS)는 네 것 그대로 두고 위 것만 얹었다.
  **새로 가로로 끄는 부품은 touch-action 만 주면 저절로 빠진다.**
- `MobileTopBar` · 시계 자리 흐림 blur-xl → blur-md, 바탕 75 → 85%(굴릴 때 장면마다 다시 셈하는 몫). 하단 탭도 28 → 20px.

## 금윤호에게 — 2026-10-15 · 김민(Claude, 맥북) — `DualCameraPlugin.swift` 빌드 깨짐 세 줄 고침(2.4.2 커밋의 `$0` · `$1` 이 `-e` 로 들어감)

받은 뒤 할 일 없음. 네 10-13 커밋(ce99a9a8, `pick(prefer:)`)에서 클로저의 `$0` · `$1` 이 `-e` 로 바뀌어 있어(`area(-e)` · `-e.3 < .3`) 맥에서
앱 빌드가 `'.3' is not a valid floating point literal` 로 실패했다 — 세 줄만 원래 뜻으로 되살렸다(`area($0)` · `$0.3 >= …` · `$0.3 < $1.3`).
TestFlight 굽기도 이 줄 때문에 실패했을 것이다. 셸에서 `$0` 이 지워진 듯하니 Swift 를 heredoc 으로 넣을 때 조심.


## 금윤호에게 — 2026-10-14 밤 · 김민(Claude, 클라우드) — 휴대폰 하단 탭을 iOS 26 탭 막대처럼(어두운 유리 · 움직이는 유리 렌즈)

받은 뒤 할 일 없음(DB · 패키지 그대로 — 새 패키지 없이 스프링을 직접 짰다). **네 영역(앱 틀 `components/app-shell.tsx` MobileTabs)을 고쳤다.** 사용자가 iOS 26 탭 막대
화면 녹화를 주며 "최대한 같은 스타일 · 애니메이션으로".
- 휴대폰 알약: 어두운 유리(짙은 회색 72% + 뒤 흐림 · 얇은 흰 테두리 · 위 1px 빛), 흰 아이콘 · 흰 이름(하늘색 켜짐 뺌 — 지금 탭은 굵은 이름 + `aria-current`).
  **패드 왼쪽 막대는 밝은 모양 그대로**(`pad:` 로 되돌림), 움직임만 같다. 크기(칸 52px · 알약 62px · `--tab-bar-top`)는 그대로.
- 선택 표시는 탭마다의 배경 + 화면 전환(`tab-indicator`)이 아니라 **렌즈 하나**(`[data-tab-lens]`). 움직임은 새 `components/tab-lens.ts`(`useTabLens` — 자리 · 부풂 · 보임
  세 스프링, CSS 변수만 장면마다 씀, 멈추면 rAF 도 멈춤). 누르는 순간 옮기고(`chosen`, 주소가 바뀌면 지움 · 8초 안 오면 지금 화면으로), 옮기는 동안 유리 렌즈로
  부풀었다 가라앉는다. 길게 눌러 끌기는 렌즈가 손가락을 따라온다(`DragThumb` 지움). 더보기가 열리면 렌즈가 더보기에.
- 렌즈 자리는 CSS 만(`--p` × 칸 폭, 칸 폭이 같아서) — 서버 HTML 부터 맞는 자리. **`--n` 은 count-up 이 `@property`(inherits: false)로 잡고 있어 못 쓴다** — 칸 수는 `--tab-count`.
  `globals.css` 의 `::view-transition-group(tab-indicator)` 규칙은 지웠다(이름표가 없어짐).
- 확인(가짜 탭 임시 경로 · 헤드리스 크롬 390 · 320 · 아이패드 820): 첫 그림 자리 = 칸, 홈 → 트레이닝 0.7초에 닿고 6% 넘침, 80ms 간격 세 번 연속 누름 순간이동 없음 · 끝 칸 = 주소,
  끌기 · 더보기 · 스크롤(막대 그대로) · 움직임 줄이기(바로 옮김). **실제 아이폰 앱(WKWebView)에서는 못 봤다** — 렌즈 부풂 · 막대 뒤 흐림 깜빡임이 없는지 봐 줘.
- 합치면서 **네 `components/tab-swipe.tsx` 에 한 줄**: 본문 쓸기로 넘어가는 순간 `TAB_CHOSEN_EVENT`(tab-lens.ts)를 보내고 MobileTabs 가 누른 탭처럼 받는다 —
  렌즈가 화면을 기다리지 않고 본문과 같이 옆 칸으로 간다(시험: 손 뗀 순간 움직이고 주소는 0.3~0.7초 뒤, 덜 쓸면 안 움직임).

## 김민에게 — 2026-10-14 밤 · 금윤호(Claude) — 휴대폰 틀 셋: 위 막대가 인스타처럼(숨기기 · 반투명 · 로고 가운데) · 탭 쓸기 · 더보기 폴더 테마색 — 네 app-shell 을 만졌다

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자(인스타 영상으로): "로고 가운데, 아래로 굴리면 위가 사라지며 노치까지 본문, 올리면 반투명으로 다시,
탭은 터치한 만큼 따라오다 넘어가게, 메뉴 아이콘 배경은 테마에 맞게". 모두 휴대폰만 — PC 막대 · 도크 · 팝업은 안 건드렸다.
- **위 막대**(`MobileTopBar`): sticky → fixed 반투명 유리(bg-page/75 + backdrop-blur). `useBarHidden` — 아래로 굴리면 `data-hidden` 으로 위로
  미끄러져 숨고(본문이 시계 자리 밑으로 흐리게 비친다 — `data-safe-area` 도 같은 유리), 위로 굴리면 돌아온다. '‹ 뒤로' 화면 · 알림 창 열림은 안 숨김.
  홈은 로고가 가운데. **뒤 흐림을 다시 켰다** — 네가 MobileTopBar 에서 뺐던 그 깜빡임(흐린 면 위로 무언가 움직일 때)이 앱에서 다시 보이면
  `backdrop-blur-xl` 둘(막대 · 시계 자리)을 빼면 된다.
- **탭 쓸기**(`components/tab-swipe.tsx`, 새): 첫 화면 넷(홈 → 투구 → 트레이닝 → 영양)에서 본문(main)을 옆으로 끌면 손가락을 따라오고, 옆에서
  다음 탭의 자리표시(바탕 판 + 아이콘 · 이름 + 뼈대 줄)가 같이 들어온다. 놓으면 폭 1/4 또는 빠르면 끝까지 밀린 뒤 `router.push`, 새 화면이
  그려지면 자리표시가 옅어지며 걷힌다. 탭마다 다른 화면이라 인스타처럼 옆 화면을 미리 띄우진 못했다(사용자가 고른 방식). layout 의 main 에
  `touch-pan-y`. 안 받는 곳: 가로 스크롤 칸 · `data-no-swipe`(홈 요약 칸) · 입력칸 · 왼쪽 끝 16px. **네 부품 가운데 가로로 끄는 것이 더 있으면
  `data-no-swipe` 를 달아 줘**(3D 인형 돌리기 · 구속 측정 화면은 app/(session) 이라 밖).
- **더보기 폴더 테마색**(`globals.css` 의 `--folder-fg` · `--tile-*`, `app-icon.tsx` clear 가 읽음): 화이트는 더 흰 반투명 폴더 + 옅은 하늘색 타일 +
  짙은 하늘 글리프, 네이비는 네이비 반투명, 다크는 그대로.
- 폰에서 봐 주면 좋은 것: 홈을 굴릴 때 막대가 부드럽게 숨고 돌아오는지(깜빡임 없이), 홈에서 옆으로 끌어 투구로 넘어가는지, 홈 요약 칸을 옆으로
  쓸 때 탭이 안 넘어가는지.
## 금윤호에게 — 2026-10-14 밤 · 김민(Claude, 데스크톱) — '3D 동작 분석'으로 이름 바꾸고 일반 사용자에게 엶 · 투구 탭 머리 배치

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로). **네 영역(투구 탭 · 실험실 화면 · 메뉴 · 저장소 · 처리방침)을 고쳤다.**
- 이름: '투구 분석'(실험실) → **'3D 동작 분석'**('투구 분석'은 기록 분석 /coach 제목과 겹쳤다). 메뉴 · 목록 · 결과 화면 · 촬영 안내 한 줄. 카드의 '샘플 N' 은 '투구 N'.
- 투구 탭 머리(`videos-client.tsx`): 제목 옆은 '분석' 하나, 고르개 밑에 [구속 측정 | 3D 동작 분석] 반반(PC 는 고르개 줄 오른쪽 글 단추). 휴대폰 '⋯' 시트를 걷었다 —
  2분할 비교는 목록 보기 안 단추(video-gallery.tsx 에 원래 있음)로. `canAnalyze` prop 없앰.
- 일반 사용자에게: 메뉴 adminOnly 뺌, 두 페이지 · 서버 동작 · 올리기 주소가 `requireUser`. 사람마다 자기 폴더만(`lib/pitch-lab.ts` `LabViewer` · `ownerIds`) —
  관리자는 예전처럼 관리자끼리(마커 샘플 포함), 일반 사용자의 영상은 관리자도 안 본다. 일반 사용자가 보낸 `kind: 'marker'` 는 sample 로.
- 탈퇴: `lib/storage.ts deleteUserFiles` 가 한 층만 지워 `{id}/pitch-lab/…` 영상이 남았다 → 하위 폴더 3층까지 지운다.
- 처리방침: 맡기는 곳에 Modal Labs, Inc.(영상에서 관절 찾기) · 바뀐 날 10-14 · 변경 기록 한 줄.
- 확인: 임시 경로로 투구 머리(375 · 1536×700 · 1920×960), /privacy. 3D 화면 자체는 로그인이 필요해 못 봤다 — 일반 계정으로 올리기 · 분석 한 번 봐 주면 좋다.

## 금윤호에게 — 2026-10-14 밤 · 김민(Claude, 데스크톱) — 투구 분석 GPU 비용 지키기(올리기 전 검사 · 같은 영상 · 하루 실패 10번 · 일찍 멈추기)

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로). **네 영역(실험실 화면 · v2 약속 · GPU 파이프라인)을 고쳤다.** 사용자: "이상한 영상으로 계속 실패해 그래픽 비용이
많이 나가는 게 걱정" → 셋 + 일찍 멈추기. 규칙은 `lib/pitch-lab-guard.ts`(순수, 시험은 `pitch3d:v2-test` 'GPU 비용 지키기' 17개).
- 올리기 전(`lab-client.tsx` pick): 폰이 파일 머리만 읽어 화면 녹화(이름) · 30fps 급 · 짧은 변 720 밑 · 줌/광각(35mm 환산 20~32 밖) · 2초 밑이면 고른 것을
  되돌리고 까닭 한 줄. 지문(크기 + 앞뒤 1MB SHA-256)을 `meta.files[v].fp` 에(옛 샘플은 없다). 못 읽은 칸으로는 안 막는다.
- 분석 걸기(`requestPitch3dV2`): 같은 엔진 판에서 영상 탓(V2_VIDEO_FAULT)으로 실패한 샘플 · 지문은 GPU 를 안 부르고 막음(엔진 판이 바뀌면 다시 됨),
  하루(한국 날짜) 실패 10번이면 막음 — GPU 를 못 부른 실패(gpu · gpu-auth)는 안 셈. 기록은 `{관리자}/pitch-lab/_guard.json`(폴더가 아닌 파일이라 샘플 목록에 안 섞임),
  세는 곳은 `checkPitch3dV2` 가 실패로 바뀔 때(`countFail`).
- 새 실패 코드 `framing`(영상 탓): GPU 가 거친 2D 에서 투수 높이 중앙값 200px 밑이거나 보인 장면 30% 밑이면 고운 2D · 맞추기 전에 멈춘다(`pipeline.py`
  `framing_bad`, selfcheck 5개). **Modal 에 아직 안 올렸다** — 사용자가 "배포해줘" 하면 `modal deploy`. 안 올려도 웹 쪽은 그대로 돈다(코드가 안 올 뿐).
- 브라우저로 올리기 화면은 못 눌러 봤다(관리자 로그인 필요) — tsc · eslint · 시험만. 화면 녹화 · 1배 아닌 영상을 골라 막히는지 한 번 봐 주면 좋다.

## 금윤호에게 — 2026-10-14 · 김민(Claude) — 촬영 계획을 한 회 3시간쯤으로 다시 짬(실내 2~5주 · 야외 6~7주)

받은 뒤 할 일 없음. 사용자: "한 세션에 60개 정도로" → "3시간 정도로 맞춰서 다시". 찍은 1주차(43개 · 체크 43)는 그대로.
- 실내 284개를 4회로: 2주 67 · 3주 73 · 4주 72 · 5주 72(끝 2:49~2:56, 하체 부하 27.5~30.5). `npm run shoot:plan -- --from=2 --planned --sessions=4 --pace=1.07`
  + `LW=3 SP=1.6`(하체 무게 · 자리 벌점 — 견준 12가지 중 3시간에 가장 맞고 하체가 고름). 새 인자: `--planned`(지금 계획에 든 운동만 — 지운 · 뺀 것이
  DB 에 남아도 안 되살림), `--sessions=N`.
- 야외 83개를 2회로: 6주 41 · 7주 42(예전 8~10주, 각 2:10쯤 — 드릴이 모자라 3시간을 못 채움). `npm run shoot:outdoor -- --sessions=2`,
  이 도구가 '나중에 촬영' 드릴을 읽던 것도 막았다.
- **2주차부터 번호가 다 바뀌었다**(체크는 운동 id 로 붙어 그대로). shoot:test 72 통과 — 끝 시각 기준을 '2:50 안' → '3시간 안'(사용자), 실내 5주 · 야외 6 · 7주.
  아티팩트 '운동 영상 촬영 계획'은 옛 번호다.

## 금윤호에게 — 2026-10-14 · 김민(Claude, 클라우드) — 투구 드릴 37개를 '나중에 촬영'으로 · 야외 촬영 계획에서 뺌

받은 뒤 할 일 없음(DB 구조 · 패키지 그대로). 사용자: 드릴 37개를 "운동영상 및 트레이닝에서 모두 나중에 촬영으로 보내고 운동영상 촬영일정에서도 제거".
**같이 쓰는 드릴 라이브러리 분류를 바꾼다**(AGENTS 3번 — 알림). 운동 63개 때와 같은 방식이다.
- 드릴 분류에도 `나중에 촬영`(`lib/categories.ts` MECHANICS_CATEGORIES 끝). 드릴 영상 화면에는 그 칸으로 보이고(비면 안 보임), 트레이닝(메커니즘 프로그램 ·
  요소별 드릴 · 3D 결과 화면 드릴)은 새 `trainingGuides()`(`lib/library-cache.ts`)로 그 칸을 뺀다. 드릴 기록 저장 · 설명 펼치기는 그대로 `visibleGuides()`. 캐시 `library:guides:v11`.
- 원래 분류 `lib/shoot/later-drills.json`(스로잉 16 · 메디신볼 14 · 무브먼트 7). **운영 DB 에 적용함**(데스크톱, 백업 `db-2026-10-14-14-06.json`,
  `scripts/drills-later-2026-10-14.mjs --apply` — 37개). v10 은 적용 전 내용이 담겼을 수 있어 v11 로 올렸다. 되돌리기는 `--restore 이름…`.
- 촬영 계획: 야외 8~10주에서 37개를 빼고 남은 83개로 야외 3주를 다시 짰다(`buildOutdoorWeeks`, 주마다 약 1:35 — **8~10주 번호가 바뀜**, 체크는 id 로 붙어 그대로). 실내 1~7주는 그대로.
  shoot:test 70 통과 · 2 실패(예전부터 — 실내 하체 · 같은 부위 연속).

## 김민에게 — 2026-10-14 · 금윤호(Claude) — 휴대폰 더보기를 아이폰 앱 폴더처럼(클리어 아이콘 · 반투명 폴더 · 뒤 흐림) — 네 app-icon.tsx 를 만졌다

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자(영상 둘로): "아이폰 앱 폴더 느낌, 애플 폴더보다 상하로 길게, 폴더는 반투명 · 뒤는 비치게, 앱 색은 빼고
로고만 흰색". iOS 26 '클리어' 모드다. **네 10-13 유리 아이콘(색 그라데이션)은 지우지 않았다** — `AppIcon look="tint"` 로 그대로 있고, 더보기만 `look="clear"` 를 쓴다.
쓸 데 없으면 tint 가지를 지워도 된다.
- `components/app-icon.tsx`: `look: 'tint' | 'clear'`, `active`. clear = 흰 14%(지금 화면 28%) 판 + 뒤 흐림 + 위 1px 빛 + 흰 테두리 + 흰 글리프.
- `components/app-shell.tsx` DetailMenu 휴대폰 가지: 아래 시트 → dialog 가 화면 전체 흐린 막(`data-scrim`, 누르면 닫힘) + 가운데 유리 폴더(`data-folder`) + 위 흰 '메뉴'.
  손잡이 · X 는 없다 — 막 누르기 · Esc · **화면 어디서든 누른 채 아래로 끌면 폴더가 따라 내려오다 아래로 미끄러져 닫힌다**(dialog 의 startDrag, `data-dismiss=down`).
  3열, 타일 크기는 화면 높이가 정한다(`--tile` 44~58px — 관리자 14개도 굴리지 않고 한 장, SE 667px 까지). 홈 타일은 휴대폰에 없고(하단 탭에 있다) '설정' 타일이
  들어왔다(`onSettings`). **휴대폰 위 막대 오른쪽은 종만** — 톱니 · 내 정보 단추를 뺐다(MobileTopBar 의 그 props 도). **PC 팝업(desk:)은 안 건드렸다.**
- `app/globals.css` 휴대폰 `dialog[data-drawer]`: 막(검정 50% + blur 18px) · `[data-folder]`(흰 16% · 어두운 테마 14% · blur 28px · 36px) · 하단 탭 쪽에서 0.55 → 1 로
  부풀어 뜸(320ms) · 줄이기면 옅어지기만. ::backdrop 에 blur 를 안 건 이유: 아이폰 WebKit 에서 판별 불가 → dialog 자신이 막.
- **아이폰 앱에서 봐 주면 좋은 것**: 더보기를 열 때 뒤가 흐려지는지(WKWebView backdrop-filter — 네가 MobileTopBar 에서 겪은 깜빡임이 여기도 나는지. 막은
  정적이라 괜찮을 거라 봤다), 하단 탭 자리에서 부풀어 뜨는지, 막을 누르면 닫히는지, 14개(관리자)일 때 폴더가 한 장에 들어가는지(375×812 에선 629/700px).

## 금윤호에게 — 2026-10-14 · 김민(Claude, 클라우드) — 분석 화면을 투구 분석 · 트레이닝 분석 둘로 가르고 줄였다

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자: "투구 · 트레이닝 분석, 그래프가 너무 조잡 · 중요한 것만 · 투구에서 누르면 투구만, 트레이닝에서 누르면 트레이닝만".
- `/coach?view=pitch` = '투구 분석'(‹ 투구 기록), `?view=training` = '트레이닝 분석'(‹ 트레이닝). 투구 · 트레이닝 고르개를 걷었다(`analysis-block.tsx`).
- 투구: 하이라이트 · 부하 지수 · 이번 주 · 마지막 투구 · 최고 구속 · 잘 던진 날 + 그래프 둘(투구수 · 최고 구속). 뺀 것: 28일 추이(`trend-chart.tsx`) · 기간별 기록
  (`report-client.tsx` — 투구량 · 강도 · 코멘트 · 메모) · 지표 설명 · 생년월일 안내.
- 트레이닝: 하이라이트 · 운동 부하 지수 · '최근 4주' 한 장(운동한 날 · 암케어 한 날 + 주별 막대) + 그래프 하나(운동). '투구와 운동' 격자(`training-day-grid.tsx`) 뺌.
- 부하 지수 카드는 큰 숫자 · 상태 · 한 줄 뜻 · 2주 흐름만(게이지 · 조언 · '어떻게 나온 숫자' 접이 뺌 — `parts.tsx` 의 ZoneGauge · LoadIndexHelp · MetricHelp 지움).
  그래프(`home-trends.tsx`)에 `metrics` 인자(안 주면 여섯 장 다).
- 화면은 클라우드라 못 봤다(.env 없음). 폰에서 두 분석 화면을 한 번 봐 줘.

## 금윤호에게 — 2026-10-14 · 김민(Claude, 클라우드) — '오늘 N~M구 던지세요'를 없애고 '지금 팔 상태 위험 · 주의 · 안전'으로

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(투구 기록 탭 · 그날 화면 · 홈 첫날 카드)을 고쳤다.** 사용자: "몇 구를 던져라 이런 식이 아니라
지금이 위험한 상태인지 안전한 상태인지 알려 줘".
- 새 순수 함수 `lib/report/arm-status.ts armStatusOf(facts)` — 통증 · 재활 · 큰 등판의 여파(휴식표, `pendingOuting`) · 성장기 하루 한도를 넘김 ·
  3일 넘는 연투 · 부하 지수로 신호를 모아 가장 센 것 하나를 머리로(위험 > 주의 > 안전). 오늘 던진 기록까지 넣은 facts 를 받는다(excludeToday 안 씀) —
  던지고 남기면 곧바로 바뀐다. 화면 부품 `components/arm-status-note.tsx`. 시험 `npm run arm-status:test`(19).
- 바뀐 화면: 투구 기록 '오늘' 카드(`videos/page.tsx` · `today-card.tsx`), 그날 화면(`pitch-log/[date]/load.ts` · `day-client.tsx` — '오늘 계획' 칸과
  '계획보다 N구 많아요' 줄을 걷음, `components/plan-note.tsx` 지움), 홈 첫날 카드(`first-day-card.tsx` props `range · intensity · note` → `status`),
  투구 첫 설정 · 소개 화면 글.
- **투구 계획 계산(`buildPitchPlan`)은 그대로다** — 매일 운동 · 암케어 · 오늘 상태 한 장이 '오늘 공을 쉬는 날인가'를 거기서 읽는다. 화면만 숫자를 안 보인다.
- `training:test` 의 '뒤집기 (화면) 홈 계획 줄' 시험을 '화면은 권하는 투구수 대신 armStatusOf 를 보인다'로 바꿨다(지운 plan-note.tsx 를 읽던 것).
  클라우드엔 `.env` 가 없어 training:test · 화면은 못 돌려 봤다 — 폰에서 투구 기록 탭 '오늘' 카드 한 번 봐 줘.

## 금윤호에게 — 2026-10-14 · 김민(Claude) — 운동 63개를 새 분류 '나중에 촬영'으로 · 촬영 계획에서 뺌(운영 DB)

받은 뒤 할 일 없음. 사용자: "전부 다 나중에 촬영할거야. 운동 카테고리에서 새로 만들어서 … 촬영일정에서는 전부 삭제 · 어느 카테고리였는지 기억하게".
사용자가 고름: 촬영 전까지 추천에서 뺀다. 백업 `db-2026-10-14-13-07.json`, 스크립트 `scripts/library-later-2026-10-14.mjs`.
- `lib/categories.ts` 에 `나중에 촬영`(LATER_CATEGORY) — 어느 테마에도 없어 일정에 안 뽑히고, `visibleExercises`(새 일정 · 암케어 · 재활 · 루틴)에서도 뺀다.
  운동 영상 화면(allExercises)에는 그 칸으로 보인다. **원래 분류는 `lib/shoot/later.json`**(하체 10 · 상체 7 · 모빌리티 6 · 파워 7 · 코어 4 · 암케어 22 ·
  회복 및 보강 7). 찍으면 `--restore 이름…` 으로 되돌린다.
- 촬영 계획에서 60개 뺌(셋은 원래 숨김이라 계획에 없었음), 실내 387 → 327. 풀업 · 친업 설명에 '맨몸으로 안 되면 어시스트 머신이나 밴드 보조' 한 줄. 캐시 v28.
- **시험이 드러낸 것(기준은 안 고쳤다)**: shoot:test 2(계획 균형 — 5주차 무거운 하체 8 > 7 · 같은 부위 4개 연속), training:test 새로 5(실제 운동 표를 읽음 —
  암케어 근육 '대원근' 운동 0 · '매우 낮음' 회복 보강 1/6 · 4일 이상 뒤 하체 날 무거운 하체 0 · P5 점수 표본). 사용자에게 알리고 다시 짤지 묻는 중.

## 금윤호에게 — 2026-10-14 · 김민(Claude) — 운동 7개 분류 · 도구 바꿈 · 토 워크 둘을 촬영 계획에서 뺌(운영 DB)

받은 뒤 할 일 없음. 사용자 지시, 백업 `db-2026-10-14-13-01.json`, 스크립트 `scripts/library-edit-2026-10-14.mjs`.
- 분류: 프론트 레이즈 드롭 캐치 → 암케어 · 스피드 밴드 로우 → 파워 · 트랜스버스 런지 → 하체 스트렝스(계열 런지) · 덤벨 해머 컬 → 상체 스트렝스(계열 고립,
  재활 표는 이름으로 찾아 그대로 돈다).
- 덤벨 → 케이블(이름 · 도구 · 설명): 케이블 울나 디비에이션 · 케이블 래디얼 디비에이션 · 케이블 전완 프로네이션·수피네이션. 유튜브 참고 영상은 아직 덤벨 영상.
- 촬영 계획: 리버스 토 워크(2-02) · 토 워크(2-07)를 뺐다(라이브러리에는 남김), 실내 389 → 387. 5주차 '덤벨 · 케틀벨' 자리를 덤벨 다섯 → 케이블 셋
  차례로 다시 놓았다(5-19~5-26 번호가 바뀜 — 같은 준비물은 한 번에 시험). 캐시 `library:exercises:v27`.

## 금윤호에게 — 2026-10-14 · 김민(Claude) — 운동 14개를 라이브러리 · 촬영 계획에서 지웠다(운영 DB)

받은 뒤 할 일 없음. 사용자: "트레이닝 파트에서 이것들 전부 삭제해줘. 운동영상과 촬영목록에서도". **같이 쓰는 운동 라이브러리를 지웠다**(AGENTS 3번 — 알림).
- 지운 것(모두 참고 영상뿐 · 기록 · 즐겨찾기 · 루틴 · 세트 · 촬영 체크 0, 백업 `db-2026-10-14-12-55.json`): 싱글렉 덤벨 데드스톱 RDL (반대손) ·
  슬랜트보드 발목 모빌리티 · 하프닐링 밴드 발목 디스트랙션 · 원판 고블렛 스쿼트 프라잉 · 수파인 밴드 힙 디스트랙션 · 90/90 페일즈·레일즈 ·
  쿼드 힙 플렉서 스트레치 · 워터백 레터럴 홉 + 사이드 벤드 · 워터백 레터럴 홉 스틱 랜딩 · 사이드라잉 내회전 · 덤벨 컬 에센트릭 오버로드 ·
  튜빙 리스트 익스텐션 / 전완 프로네이션 / 전완 수피네이션 (두꺼운 그립). 스크립트 `scripts/library-delete-2026-10-14.mjs`.
- 촬영 계획 `lib/shoot/plan-data.json` · `refs.json` 에서 뺐다(다시 뽑지 않고 그 줄만 — 다른 번호는 그대로라 2-28 · 3-40 · 4-05 … 자리가 빈다).
  실내 403 → 389개(shoot:test 고침). `lib/armcare/rehab-regions.ts` 의 이름 둘(사이드라잉 내회전 · 덤벨 컬 에센트릭 오버로드) 뺌, 캐시 `library:exercises:v26`.
- 참고: `npm run training:test` 2개 실패는 이 일과 무관 — 오늘 네 홈 · 투구 기록 화면 글 변경(889d011b 근처)을 '뒤집기 (화면)' · '검토 (홈) 계획 줄' 시험이 본다.

## 김민에게 — 2026-10-14 · 금윤호(Claude) — 아이콘 체계: 아이콘은 `components/icon.tsx` 하나에서 받는다(굵기 2.5) · 색 원 부품 · 네 영역(앱 틀 · 더보기)을 만졌다

받은 뒤 할 일 없음(DB · 패키지 그대로). 제안서 `docs/designs/icon-system.md` 의 1~4단계를 했다('한 것' 절). **네가 답하기 전에 `app-icon.tsx` ·
`NAV_TINT` 는 그대로 두고 가져다만 썼다** — 더보기의 유리 아이콘은 안 바뀜.
- **규칙**: 화면 코드는 `lucide-react` 를 직접 부르지 않고 `@/components/icon` 에서 같은 이름으로 받는다(150종, eslint `no-restricted-imports` 가
  막는다 — 없는 아이콘은 그 파일에 한 줄 더하면 된다). 굵기는 거기 하나(2.5). 켜짐 · 꺼짐은 굵기가 아니라 색으로. 새 부품 `components/icon-circle.tsx`
  (`IconCircle` 44 · 56px 색 원 + 흰 글리프, `CircleButton`) — 목록 줄의 동작 단추용.
- **네 영역 파일**: `components/app-shell.tsx`(import 바꿈 · `NavGlyph` 의 `strokeWidth` 인자 뺌 · 흩어진 굵기 7곳 걷음 — 연출 · 끌기는 안 건드림),
  `components/nav-icons.tsx`(import 만 `@/components/icon` 으로), 홈 `app/(app)/today/*` · 영양 · 트레이닝 등 143개 파일은 import 한 줄과 아이콘 태그의
  `strokeWidth` 만(스크립트로 — 생 svg 의 strokeWidth 는 그대로). 내 정보의 계정 단추 셋(`profile/account-actions.tsx`)은 아이폰 설정 목록처럼 색 원 + ›.
  투구 기록 그날 줄 연필 · 휴지통, 구속 측정 공 줄 ▶, 내 루틴 ▶ · 연필은 휴대폰에서 44px 색 원(PC 는 예전 작은 아이콘).
- **구속 측정은 안 옮겼다**(`components/velocity/*` · `app/(session)/velocity/*` · `app/(app)/admin/velocity/*`, 27개 파일 — 네가 2.5.1 작업 중이라).
  eslint 규칙이 그 셋을 건너뛴다. 옮길 때는 `from 'lucide-react'` → `from '@/components/icon'` 한 줄 + 아이콘 태그의 `strokeWidth` 삭제뿐이고, 끝나면
  `eslint.config.mjs` 의 ignores 셋을 지워 줘.
- 폰에서 봐 주면 좋은 것: 하단 탭 · 상단 종 · 설정의 선이 조금 굵어졌는지(2.5), 내 정보 계정 줄 셋, 투구 기록 그날 줄의 연필 · 휴지통 원.
  2단계(아이폰 앱만 SF Symbols SVG)는 사용자가 맥에서 SVG 를 내보내야 해서 아직.

## 금윤호에게 — 2026-10-14 · 김민(Claude) — 구속 측정: 손에 든 폰도 잰다(흔들림 빼고 알아채기 · 엔진 2.5.1)

받은 뒤 할 일 없음. **네 영역(구속 측정)을 고쳤다.** 사용자: 월요일(10-12) 낮 손으로 들고 재니 아무것도 안 잡혔다 → "흔들림 빼고 보기",
손으로 잰 공은 '보통'으로 기록 + 표시(사용자 결정).
- 원인: 앱 공 알아채기(`DualCameraPlugin.swift` MotionTrigger)가 세 장면 차이를 그대로 봐서, 손에 든 폰은 무늬 있는 곳이 모두 남아
  `MAX_MOVED`(공 길 동안 바뀐 칸 1.6%)에 진짜 공까지 버렸다 — 알림이 한 번도 안 나 엔진까지 못 갔다(10-12 밤 뒤 시도 기록 0).
- 고침: 장면마다 앞 장면에서 밀린 만큼(`shiftOf`, ±8칸 · 2칸 → 1칸 걸음, 0 과 2% 안이면 0)을 재 옮겨 견주고, 공 길은 첫 장면 기준 자리(`Point.x/y`,
  화면 자리는 `rx/ry`)로 잇는다. 삼각대는 밀림 0 이라 그대로. 돌림 · 앞뒤 움직임은 못 빼 `MAX_MOVED` 가 여전히 거른다.
  **Swift 는 컴파일 못 해 봤다**(윈도우) — 굽기 결과와 맥 시험대(`scripts/velocity-lab/ball-trigger`)로 19개 영상 알림이 그대로인지 봐 주면 좋다.
- 엔진 2.5.1: 흔들림을 바로잡은 공(shaky · stabilized)은 '낮음' 대신 '보통'까지(`analyze-distance.ts`), 측정 화면은 그 공을 기록하고
  '폰이 흔들려 바로잡아 잰 값' 알림(`velocity-screen.tsx` steadied). 못 바로잡은 흔들림은 그대로 측정 불가. 보정 짝은 '높음'만이라 빠진다.
  engine2-test 에 '바로잡은 흔들린 공은 보통' 한 줄.

## 금윤호에게 — 2026-10-14 · 김민(Claude, 맥북) — 근력 프로그램 보조: 보조 밀기 · 세로 당기기 칸 · 로우 순서

받은 뒤 할 일 없음(DB 그대로 — 고정 운동 Json 에 새 칸이 생기면 처음 볼 때 저절로 고른다). 김민: "모든 세션에 바벨 로우가 맞아? 보조로 밀기는 안 해?"
- `lib/program/program.ts`: 새 변형 둘 — `pullVertical`(세로 당기기: 친업 · 풀업 · 풀다운) · `pushAssist`(보조 밀기: 덤벨 벤치 · 푸시업, 머리 위로 미는 것 제외).
  당기기(`pull`) 순서를 가슴 대는 덤벨 로우 · 한 팔 덤벨 로우 · 케이블 로우 먼저, 바벨 로우 맨 뒤로(허리 부담).
- 5/3/1 · BBB · 저거넛(`waveDay`): 벤치 없는 날 보조 밀기 2×10, 당기기는 힌지 없는 날을 세어 로우 ↔ 세로 당기기(3×8) 번갈아, 힌지 날은 늘 로우,
  BBB 에도 한 다리 3×8. 철봉이 없으면 세로 당기기 날은 로우로(`load.ts` pinnedOf).
- 네 시험 `training-selftest` C5(팔 피로 '심함')의 프로그램 기대값을 'go' → 'go+대체:팔 피로' 로 — 531 첫날에 보조 밀기가 생겨 그 칸이 대체된다.
- (같은 날 더) 프로그램 보조 칸은 **세션마다 다른 운동**(`ROTATING_VARIANTS` · `rotatedPick` · `variantTurn`, `load.ts` pinnedOf 가 고정 운동을 첫째로 돌림 —
  다시 고정은 고정 운동만). 회전 던지기 칸이 오버헤드 · 푸시 슬램을 고르던 것을 고침(이름에 회전 동작이 든 메디신볼만, 없으면 케이블 · 랜드마인 로테이션) —
  네 시험 'P5 도우미 (다)' 에 회전 던지기를 코어로 채운 경우를 허용했다. 불펜 짧은 상체 날에 회전 던지기 2×3.
- (같은 날 더) **매일 일정 고르기 점수**(`lib/report/score.ts`, 네 영역): 'pattern' 항목에 밀기 · 당기기 균형 +1(`SCORE_POINTS.patternBalance`) —
  2주 동안 짝보다 덜 한 쪽을 앞으로(김민: 밀기 · 당기기 1 대 1, 머리 위로 미는 것은 그대로 둠). 이유 글 '2주 동안 당기기를 덜 해서 앞에 뒀어요.' 시험 표에 셋 더함.


## 금윤호에게 — 2026-10-14 · 김민(Claude, 맥북) — 화면 점검 뒤 디자인만 손봄(글자 크기 이름 · 누르는 자리 40px · 글 규칙 · 카드 여백)

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역 파일이 많이 바뀌었다(줄 단위 클래스만).** 김민: 탭 전체 점검 → "디자인적인 것만 수정".
- **글자 크기 이름**(`app/globals.css` @theme): `text-caption` 11px · `text-footnote` 13px · `text-subhead` 15px — `text-[11px]` · `[13px]` · `[15px]` 271곳을 이 이름으로
  바꿨다(크기는 그대로, 휴대폰 · PC 고정). **새 화면은 대괄호 대신 이 셋과 text-xs/sm/base 만 써 줘.** 10px 이하(탭 이름표 · 작은 배지)와 12 · 14 · 17 · 28px 몇 곳은 그대로.
- **누르는 자리 40px**(휴대폰, PC 는 간격 단위로 32px): 홈 요약 칸 ‹ › · 트레이닝 홈 '2주째' 줄 · 운동 진행의 교체 · 추가 · 되돌리기 · 메모 단추 · 교체 시트 · 암케어 따라하기 ·
  다시 만들기 · 부위 칩 · 체크인 통증 칩 · 질문 카드 '나중에' · 알약 · 그날 팝업 취소 · 캘린더 '자세히' · 영양 끼니 편집 · 담기 · 날짜 화살표 · 내 정보 사진 단추 ·
  분석 '자세히' 접이 · 기간 단추 · 메모 날짜 칩.
- **글**: 화면에 보이던 줄표(—)를 마침표 · 가운뎃점으로(구속 측정 화면 · 측정 팁 · 설정, 메커니즘, 잘 던진 날, 영양 첫 설정 · 목표 창, 데생 인형 이름표 풀이),
  문장 속 굵게 셋(운동 진행 둘 · 잘 던진 날), 트레이닝 홈 '회복 루틴를' → `withJosa`.
- **카드 여백 규격**: 부하 지수 카드(`load-panel.tsx` rounded-3xl · px-6 py-7 → rounded-2xl · `p-(--block-pad)`), 분석 숫자 칸 · 운동 완료 카드 · 메커니즘 세션 끝 카드.
- 트레이닝 질문 카드('오늘 하고 싶은 운동')도 `folded` — 영양 · 투구와 같게 접힌 알약으로 시작(일정 카드 안에서 카드가 겹쳐 보이던 것).
- 화면 구성을 빼거나 옮기는 것(분석 28일 추이 · 하이라이트, 홈 요약 칸 겹침, 설정 길, 체크인 표시)은 안 건드렸다 — 점검 보고는 김민에게.


## 김민에게 — 2026-10-14 · 금윤호(Claude) — 아이콘 체계 제안서(앱을 아이폰 느낌으로) — 읽고 답해 줘

받은 뒤 할 일 없음(DB · 패키지 그대로). 금윤호: "앱 아이콘이 AI 기본 아이콘 같다 — 아이폰 전화 앱 · 공유 시트 느낌으로, 크게 말고 퀄리티만".
- 문서: `docs/designs/icon-system.md` — 왜 지금은 부탁해도 안 바뀌나(lucide 179곳 · 96종을 직접 씀), 방향 셋(규칙 한 곳 → 원 · 틴트 넓히기 → 아이폰 앱만 SF Symbols SVG), 규칙 넷, 시간.
- 네 `app-icon.tsx` · `NAV_TINT` 를 앱 전체 규칙의 뿌리로 삼자는 제안이다 — 5절의 물음 둘에 답해 줘(뿌리로 써도 되나 · 1단계를 누가 하나).

## 금윤호에게 — 2026-10-14 · 김민(Claude, 맥북) — 투구 기록 · 영양 탭을 홈 · 트레이닝처럼 단순하게(휴대폰 위주)

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(투구 기록 · 영양 · 질문 카드)을 고쳤다.** 김민: "투구기록, 영양 파트가 너무 조잡 — 홈이나 트레이닝처럼
단순하지만 핵심정보만". PC 는 거의 그대로, 휴대폰만 크게 바뀐다.
- **영양**(`nutrition-view.tsx`): '오늘 영양'(AdviceCard)과 '나의 하루'(SummaryCard)를 한 장 `TodayCard` 로 — 링 · 남은 kcal · 탄단지 막대 셋 · 할 일 한 줄
  (자세히/한눈에 고르개 · 비율 알약 · 더 먹을 g 칸 · 점수 조각은 뺐다, 균형 점수는 숫자만 남김). 끼니 칸은 휴대폰에서 한 줄('아침 456kcal · 단백질 18g ›')로
  접고 누르면 편다(`MealSection` open). 식단 짜기 카드(아직 안 짰을 때)도 휴대폰은 한 줄로 접힘(`plan-parts.tsx`). 휴대폰은 7일 띠를 숨김.
  통계는 체중 → 최근 7일 → 내 계획(한 줄 + '계산 내역 보기', `my-plan-card.tsx`), '운동으로 쓴 칼로리' 카드(BurnCard)는 지우고 오늘 영양 카드 한 줄로.
  처음 설정 안내 띠는 한 줄.
- **투구 기록**(`videos-client.tsx` · 새 `today-card.tsx` · `page.tsx`): 맨 위 '오늘' 카드 — 오늘 계획 한 줄(팝업과 같은 `gatherFactsAndPlan` ·
  `pitchRangeText`) · 던지는 일정 질문(접힌 알약) · [오늘 기록 남기기]. 제목 옆 [+] 와 고르개 밑 알약 줄(2분할 비교 · 구속 측정 · 투구 분석)을 걷고
  휴대폰은 제목 줄에 구속 측정 아이콘 · `…`(Modal 시트: 2분할 비교 · 투구 분석). 그날 칸(`video-calendar.tsx`)은 휴대폰에서 날짜 · 투구 수 · 최고 구속만,
  썸네일 · 대표 단추는 '영상 관리'를 눌러야 편다.
- **질문 카드**(`components/day-card.tsx`): 선택 칸 `folded` — 답이 없어도 접힌 알약('오늘 식욕 · 끼니는요? 답하기')으로 시작. 영양 · 투구 카드만 켰고
  트레이닝 카드는 그대로다. 접힌 알약의 앞말이 답이 없으면 질문 제목이다(예전엔 늘 '오늘 설정').
- 화면은 김민 계정 자료를 읽기만 하는 임시 경로로 휴대폰 375 · PC 1536 확인(넘침 0). 아이폰 앱에서 한 번 봐 줘 — 특히 끼니 칸 펴기 · `…` 시트.

## 금윤호에게 — 2026-10-14 · 김민(Claude, 맥북) — 근력 프로그램에 '시즌 중 · 선발' · '시즌 중 · 불펜'

받은 뒤 할 일 없음(DB · 패키지 그대로 — 운동 판 JSON 의 program 에 선택 칸 `kind` 만). **네 영역(중재 · 오늘 상태 · 등판 짐작)을 조금 고쳤다**(a793c762).
김민: "시즌 중에도 선발 · 불펜 나눠서".
- `lib/program/program.ts`: 목표 '시즌 중'(`inSeason`), 프로그램 둘(선발 주 2번 · 불펜 주 3번, 크레시 원칙 — 매 세트 3개 남김 · 당기기는 로우 위주). 그날 세션 종류
  (`SessionKind` 하체 · 상체 · 전신 · 짧은 하체 · 짧은 상체)는 번호가 아니라 오늘 상태로 고른다(`inSeasonKind` — 선발은 마지막 경기 며칠 뒤, 불펜은 어제 · 그저께 20구 넘게).
  null = 움직임만 하는 날 → 판정 'rest' 'inSeasonMove'. 시즌 중은 어제 팔 부담(`gameYesterday`)으로 안 쉰다(등판 다음 날이 하체 날), 등판 날 · 전날은 그대로 쉰다.
- 종류는 `ProgramPlan.kind`(`withKind`)로 실어 나른다: `load.ts inSeasonKindOf` → `ProgramCommitmentInput.kind`(day-state) → `programDaySlotsOf(…, kind)`(arbiter) →
  운동 판 꼬리표 `SessionProgramTag.kind`(교체 `programSwapRx` · 축하 화면이 같은 날을 다시 짓게).
- `lib/engine/outing.ts` 에 `lastGameDateOf(facts)` 를 더했다(gameDates 를 직접 읽는 파일은 facts · outing 둘뿐이라는 시험 때문에).
- 시험 program 221 · training 1783(실패 2 는 예전부터 — 홈 계획 줄 등판 글). 화면은 로그인이 필요해 못 봤다: 트레이닝 프로그램 고르기의 '시즌 중' 칸 · 시즌 중 날 카드.

## 금윤호에게 — 2026-10-14 · 김민(Claude, 맥북) — 근력 · 파워 프로그램 이름표를 'N주차 · M일차' → 'N번 세션'으로

받은 뒤 할 일 없음(DB · 패키지 그대로). 김민: "몸 상태에 맞게 당겨 하거나 미뤄 4주 앞뒤로 맞추게 — 일차 말고 세션". 프로그램은 원래 달력이 아니라 차례로
나아가서(마친 세션만큼 `nextDay` +1, 막는 건 이틀 연달아뿐) **동작은 그대로, 글만 바꿨다.** 주차는 가벼운 주 · 처방 계산에만 남는다(`weekOfDay`).
- `lib/program/program.ts` `dayLabel` → '5번 세션 · A 날', `planSubtitle` → '세션 12번 · 주 3번이면 4주', `finishLine` → '…다음 세션으로 가요' · '5번 세션을 마쳐요',
  주의 `lightWeek` → '가볍게 하는 세션이에요…'. 네 영역도: `lib/engine/day-state.ts`('근력 프로그램 5번 세션을 할 차례예요') · `lib/engine/arbiter.ts`
  `programDayText`('…5번 세션 · A 날 차례라…') · `program-card.tsx` · `workout/done/page.tsx`(조사는 `withJosa` — '세션'은 받침이 있어 을/은).
- 시험: program 213 통과(옛 프로그램 견주기에서 이름표만 뺌) · training 은 고치기 전부터 실패하던 둘('뒤집기 (화면) 홈 계획 줄' · '검토 (홈) 계획 줄 — 등판 날 고정 글')만 남음 — 네 쪽 확인 부탁.
- 메커니즘 프로그램의 'N주차 N번째'는 그대로 뒀다(이번 요청은 근력 · 파워).
: 던지는 팔이 레이백 ~ 릴리스 뒤에 엔진 팔을 따른다 · 머리 다듬기

받은 뒤 할 일 없음(DB · 패키지 그대로, 분석 서버 묶음에 없는 파일이라 서버 그대로). **네 영역(화면 모델 `lib/pitch-3d/v2/kinematics.ts`)을 고쳤다.**
김민: "레이백부터 릴리스 직후까지 다 문제 · 부드럽게". 원본 영상에 AI 점 · 엔진 팔 · 인형 팔을 겹쳐 보니 엔진 팔은 영상에 붙어 있는데 인형 팔만 떨어져 있었다
(어깨 뒤 45° 한계에 걸려 엔진 손목을 버림 · 팔을 인형 몸통 기준 각도로 옮겨 붙여 몸통이 조금만 달라도 팔이 통째로 돎 · 다듬기가 꼭대기를 한 번 더 깎음).
- 던지는 팔: 착지 ~ 릴리스 + 0.8구간(`ARM_FOLLOW_POST`) 동안 엔진 팔 방향(어깨 → 팔꿈치 → 손목)을 살짝 다듬어(`ARM_FOLLOW_SMOOTH` 1.5) 인형 어깨에 붙인다.
  실험실 8샘플 인형 팔 ↔ 엔진 팔 차이 가운데 1.4~5.9 → 0.7~2.4°, 큰 장면 4~18 → 2~10°.
- 머리: 마지막에 귀 가운데의 어깨 기준 자리를 앞뒤 5장면으로 다듬음(`HEAD_POST_SMOOTH`) — 머리가 원 결과보다 더 떨던 곳 8 → 3.
- 해 보고 뺀 것: 인형 어깨가 엔진 어깨를 따르기(분리 75° 넘는 장면이 늚) · 손 모양도 엔진 따르기(손 방향 튐이 늚) · 넙다리 한계 넘는 장면 발목 당기기 풀기(효과 8 → 7).
- 떨림 기준 다시 저장(`scripts/pitch-lab/jitter/baseline.json`) — s3 착지 떨림 2.22 → 2.52%(인형 팔이 엔진을 따른 만큼, 원 결과보다 더 떨지는 않음). 시험 v2 268.
- 남은 것: c4d8 셋업 넙다리 빠르기 7장면(엔진이 셋업 중 다리를 잠깐 헷갈림) · f046 인형 가슴 · 글러브 손 방향 11장면 · 기아 샘플 팔로스루 끝 분리 75° 7장면 ·
  인형 어깨 자리(몸통 모델)가 엔진 어깨와 키의 1% 남짓 다름. 아이폰 앱에서 레이백 ~ 릴리스 팔을 한 번 봐 줘.

- (같은 날 더) **글러브 팔 · 던지는 어깨 · 머리**: 글러브 팔도 착지 앞(착지 → 릴리스 시간만큼)부터 릴리스까지 엔진 팔을 따른다(`GLOVE_FOLLOW_PRE` · `GLOVE_FOLLOW_POST`,
  공 놓은 뒤엔 몸에 가려 엔진이 흔들려 뺌 — 글러브 위팔 차 상위 10% f046 · c4d8 28~30 → 2°). 던지는 어깨 자리도 팔 따르기 구간에서 엔진 어깨 쪽으로
  (`SHOULDER_FOLLOW_CAP` 키의 3%, 어깨선 방향은 그대로 — 어깨 차 상위 10% 1~2.7 → 0.4~0.7%). 머리 마지막 다듬기는 어깨 기준이 아니라 세상 자리로
  (`HEAD_POST_SMOOTH` [3, 5] — 원 결과보다 더 떠는 머리 0.46 → 0.12%p).
- **겹쳐 보기 도구** `npm run pitch3d:overlay -- <샘플> [arm|glove|lead|back]`(scripts/pitch-lab/overlay/): 원본 두 영상 위 AI 점(빨강) · 엔진(파랑) · 인형(초록).
  인형은 장면마다 몸통 네 점으로 자리 · 방향을 맞춘다(마운드 기울기를 안 빼면 뻗은 팔이 처져 보임). 엔진 · 화면을 고칠 때 떨림 검사와 함께 써 줘.
- 떨림 검사의 '분리 75° 넘음'을 몸통 축 기준으로 잰다(`measure.mts`) — 위에서 본 각은 팔로스루에 골반이 옆으로 기울면 화면이 몸 전체를 몇 도 기울인 것만으로
  −70 → −78° 가 됐다(6814). 이제 8샘플 모두 화면 = 원 결과(s1 만 13 → 14), 남은 장면은 엔진 팔로스루 값. 기준 다시 저장. 시험 v2 그대로.
## 금윤호 · 김민(데스크톱)에게 — 2026-10-14 · 김민(Claude, 맥북) — 메커니즘 점검의 상하체 분리를 '몸통이 도는 때' · '착지 때 상체'로

받은 뒤 할 일 없음(DB · 패키지 그대로). **결과 화면(금윤호 영역) · 점검 계산(데스크톱이 만든 것)을 고쳤다.** 김민: "상하체 분리는 꼭 필요 · 대략적인 타이밍만" · "착지 때 상체가 열렸나 닫혔나도".
- 영상 두 개로 골반 각을 더 정확히 하려던 다섯 가지(SAM 3D · 두 영상 윤곽 맞추기 · 드라이브라인 학습 둘 · 융합)가 모두 엔진을 못 넘었다 — 표 · 까닭은
  `docs/designs/pitch-mechanics-checks.md` 4-3. 그래서 골반을 안 쓰고 어깨만으로 판정 둘을 더했다.
- `lib/pitch-3d/v2/mech-checks.ts`: `separation.trunkHalfPct`(어깨선이 돈 양의 절반을 지나는 때, 착지 → 공 놓기 %) · `trunkHalfFrame` · `trunkConf`.
- `lib/pitch-3d/v2/mech-judge.ts`: 새 판정 '몸통이 도는 때'(`trunkTiming`, 기준 `TRUNK_HALF_NORM`) · '착지 때 상체'(`trunkAtPlant`, `TRUNK_PLANT_NORM`). 옛 '상하체 분리'는
  계산은 두고 화면에서 내림(`shown: false`). 카드(`mech-card.tsx`)는 새 판정의 '그 순간 보기' 장면만 더함. 시험 v2 268.
- 마커 정답 스크립트에도 같은 식(`selfcal/mech_truth.py` trunkHalfPct · `mech-score.mts`). 15구 평균 앱 44% / 정답 44%, 착지 때 상체 앱 −6° / 정답 +8°(앱이 14° 닫힌 쪽).
- 확인할 것: 다리 들기 골반 정답(옷 위 스티커)이 틀렸을 수 있다 — 10-13 엔진의 다리 들기 골반 당김이 그 정답에 맞춰졌다(4-3 '덤'). 다음 마커 촬영은 단단한 골반 벨트 마커로.

- (같은 날 더) 앞다리 버티기: 앞무릎이 착지보다 40° 넘게 더 굽거나 골반 감속이 115% 넘는 공은 엔진 오류로 보고 판정에서 뺀다(`mech-judge.ts` BLOCK_IMPLAUSIBLE_*).
  실험실 240fps 두 샘플이 34~64° · 125~129% 였는데 겹쳐 보기에서 엔진 앞다리가 착지 뒤 AI 점보다 많이 굽어 있었다. 마커 15구 앱 판정은 그대로. 시험 v2 269.
  옷 점 추적(골반)도 해 봤지만 엔진을 못 넘었다(`docs/designs/pitch-mechanics-checks.md` 4-3 표) — 골반은 토요일(10-18) 벨트 마커 촬영 뒤에.
## 김민에게 — 2026-10-13 · 금윤호(Claude) — 체크인 3판(한 화면 흐름 · 신호 셋) 끝 — 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`**(`DailyCheckin.sleepQuality` · `DailyTrainingSetup.preferredWorkout/preferredParts` ·
`DailyNutrition.appetite/mealAmount/skippedMeals/answeredAt` 가 생겼다). 마이그레이션 둘은 손으로 적었고(`prisma/migrations/20261013120000_checkin_sleep_quality` ·
`20261013130000_day_cards`) **공유 DB 에는 아직 안 걸었다** — 배포(`migrate deploy`)가 건다. 그 전까지 로컬 화면은 새 칸 때문에 안 뜬다.
- **무엇이 바뀌었나**: 체크인은 컨디션(1~10) · 어젯밤 수면의 질(1~5) · 불편한 곳(네 3D 몸 그림 `components/body-spot-picker.tsx` 그대로 — 흐름의 통증 화면) ·
  메모만 받는다. 휴대폰은 토스식 한 화면 한 질문 흐름(`app/(session)/checkin`, `components/checkin-flow/`), PC 는 관문 · 종의 팝업에 같은 흐름.
  옛 폼(`components/checkin-form.tsx`, 간편 · 상세)은 지웠다. 트레이닝 탭의 '체크인하기' · 그날 자세히의 '지금 체크인하기'는 신호(`OpenCheckinButton`)로 흐름을 연다.
- **탭 카드 셋**(`app/actions/day-cards.ts` · `components/day-card.tsx`): 운동 종류 · 부위 → 트레이닝 탭(`DailyTrainingSetup`), 식욕 · 끼니 → 영양 탭(`DailyNutrition`),
  던지는 일정 → 투구 기록 탭(`DailyCheckin.throwPlan` 그대로, `setThrowPlan` 으로만 씀). 하루 한 번 묻고 '나중에'는 그날 localStorage.
- **읽는 쪽은 `lib/checkin.ts` 의 신호 셋**(`signalsOf` · `sleepQualityOf` · `armFatigueFromPain`) — 잔 시간 · 근육통 · 팔 피로 칸은 3판부터 읽지도 쓰지도 않는다
  (열은 남김, 옛 기록은 어림). 영양의 '근육통 많음' 신호는 '짧은 밤'(`sleepShort`)으로 바뀌었다.
- **묻지 않게 된 것**: 어제 '오늘 등판'이라 적었는데 기록이 없을 때의 '어제 몇 구' 줄(옛 폼의 `asksYesterdayPitches`). 투구 기록 탭 카드로 옮길지 금윤호와 정한다.
- **아직 못 본 것**: 브라우저 확인(로컬 DB 에 새 칸이 없어 화면이 안 뜸). 배포 뒤 휴대폰 흐름 · PC 팝업을 한 번 봐 주면 좋겠다. 네 영역(3D 몸 그림 API)이 바뀌면 알려 줘.

## 금윤호에게 — 2026-10-13 밤 · 김민(Claude, 데스크톱) — 홈 요약 칸(feed-card.tsx) 고침: 자동 넘김 멈춤 · ‹ › 가 안 넘어가 보이던 것

받은 뒤 할 일 없음. **네 파일을 고쳤다**(`app/(app)/today/feed-card.tsx`). 김민: "3초마다 자동 전환, 지금 오류가 있고 ‹ › 를 눌러도 안 넘어간다".
- 넘어간 뒤 트랙을 제자리로 돌릴 때도 transition 이 걸려 다음 다음 장이 비쳤다 되돌아왔다 → `instant`(두 장면 동안 transition 끔, 그동안 go 막음).
- 아이폰은 누를 때 mouseenter 를 흉내 내고 mouseleave 를 안 보내 ‹ › 한 번에 paused 가 영영 true → `onPointerEnter/Leave` 를 `pointerType === 'mouse'` 일 때만.
- 임시 경로에서 확인: 3초마다 넘어감 · ‹ › · 제자리 돌릴 때 transition none.

## 김민(맥북)에게 — 2026-10-14 밤 · 김민(Claude, 데스크톱) — 내딛기 골반 단서 실험(안 넣음) · 공식 채점 윈도우 고침

받은 뒤 할 일 없음(엔진 그대로). 자세한 숫자는 selfcal/README.md 끝 두 절.
- **내딛기 골반 단서**(축발 수직을 니업 뒤에도 섞기): 2판 정답으로 내딛기 12.3 → 6.5° 지만 **착지 ±6장면은 그대로**(−8.9 → −9.5°), 합성 시험 2개 실패,
  1판 정답으로는 8.9 → 12.6° 로 나빠짐 → 안 넣었다. 패치는 `results-2026-10-12/stride-pull-2026-10-14.patch`.
- **1판 · 2판 정답이 내딛기에서 어긋난다**(K4 엉덩이선 치우침 +4.8 vs −10.3). 1판 fill 의 내딛기 스티커가 의심스럽다. 공식 채점은 아직 1판(`work/`) —
  2판으로 바꿀지 같이 정하자(바꾸면 `score-baseline.json` 다시 저장).
- `score-all.mjs` · `jitter/score.mjs`: 윈도우에서 `--import` 절대 경로가 안 먹어 엔진이 안 돌고 옛 결과를 채점하던 것을 `pathToFileURL` 로 고침(맥은 영향 없음).
- **착지 골반 −10° 의 원인(밤)**: 뒤 카메라의 RTMW 2D 엉덩이(착지 때 2~3cm 치우침 · SD 10~15px). 옆1+뒤2 교차 −14.5° 인데 뒤 2D 만 K4 비춤으로 바꾸면 −1.0°,
  옆을 바꾸면 그대로. 두 대로는 가려낼 셋째 시선이 없다 — 셋째 영상 없이는 엔진으로 못 고친다(README 끝 절 · `selfcal/hip_attrib.py`).
- **실험실 샘플 1 백스윙 뒤 팔꿈치 꺾임(밤)**: 가짜 접힘이다 — 영상에선 팔이 곧다. 옆 영상(투수 296px)이 팔을 못 보다가(지어낸 점 0.3~0.4) 팔이
  카메라를 향해 뻗은 장면(원근 압축, 확신 0.5~0.8)에서 교차가 팔꿈치를 83° 로 접는다. 네 가지 고침(시선 추정점 표시 · 깊이 함께 풀기 · 시각 창 넓히기 · 원근 압축 알아채기)을 해 봤지만
  효과 없거나 마커 레이백이 나빠져 모두 되돌렸다(README 끝 절). 두 영상으로는 한계 — 셋째 영상 또는 팔을 구간째 함께 푸는 맞추기가 남은 길.

## 김민(맥북)에게 — 2026-10-14 · 김민(Claude, 데스크톱) — 스티커 찾기 2판(정답 늘림) · 착지 골반 정답 15구 · 낮에 적은 'K4 +24.6°' 는 틀렸음

받은 뒤 할 일 없음(엔진 · 앱 코드 그대로 — 마커 도구 · 문서만). 김민: "마커 촬영 전에 엔진을 더 올릴 방법은?" → 착지 장면을 보니 스티커가 네 카메라에
다 보이는데 찾기(HSV 문턱)가 놓치고 있었다.
- **`selfcal/blobs_v2.py` + `DET_V2=1 python detect_all.py`**(MARKER_WORK 를 `work_v2` 같은 새 폴더로): 이름 붙은 스티커 15~21 → 21~27개, 덮음 13~21 → 17~30%,
  골반 정답 장면 717 → 999. 그 뒤 `labels_all.py` · `fill.py` 는 그대로. 데스크톱 `~/bullpen-marker-lab/2026-10-12/work_v2/` 에 결과 있음(맥북은 다시 돌려야).
- **`selfcal/fp_relabel.py`**: 착지 ±6장면 골반 스티커를 K4 관절 기준으로 다시 찾아 15구 모두 착지 골반 각 정답. **낮에 적은 'K4 골반 +24.6° 더 열림'은
  1판 스티커가 잘못 붙은 것이라 틀렸다** — 바른 값: K4 − 스티커 +0.9°(|차| 4.4), **엔진 − 스티커 −10.3°**(엔진 골반이 착지 때 10° 덜 열림, 내딛기 전체
  −7.7 · 팔 가속 −19.9 · 팔로스루 −26.8). `TRUNK_PLANT_NORM` 주석의 '엔진이 K4 보다 13° 더 닫힌 쪽'은 유효(K4 ≈ 스티커). 설계 문서 4-2.
- 어깨 봉우리(L2 · R2)는 착지 무렵 글러브 팔 스티커와 헷갈려 아직 세 구뿐 — 두 번째 촬영(어깨 뒤 · 위 스티커)이 여전히 필요.
- 다음 엔진 개선 후보: 내딛기 ~ 착지 골반이 늘 덜 열린 쪽(−8~−10°)이니, 10-13 의 다리 들기 당김(PELVIS_FOOT_PULL)처럼 내딛기에도 단서를 넣을 수 있는지
  — 이제 내딛기 정답이 226장면(전 137)이라 다시 견줄 만하다(`pelvis_score.py` CUES).

## 김민(맥북)에게 — 2026-10-13 밤 · 김민(Claude, 데스크톱) — 투구 분석: 메커니즘 점검 · 상하체 분리 자(기준선) 정리 끝, 이어서 할 것

받은 뒤 할 일 없음(DB · 패키지 그대로). 오늘 데스크톱에서 한 투구 분석 일 — 자세한 근거 · 숫자는 `docs/designs/pitch-mechanics-checks.md` 3절 · 4절 · 4-1 · 4-2.
- **메커니즘 점검 카드**(결과 화면 '숫자' 위, `mech-card.tsx`): 드리프트 · 상하체 분리 · 앞다리 버티기 → 드릴. 계산 `lib/pitch-3d/v2/mech-checks.ts`, 판정 `mech-judge.ts`.
- **상하체 분리 기준 = 우리 자**: 드라이브라인 공개 자료의 관절 가운데로 우리 식(어깨선 · 엉덩이선을 위에서 본 각도 차)을 다시 세니 그들 값(흉곽 틀)보다
  24° 컸다(어깨선이 날개뼈와 같이 움직임). 우리 자도 일정(ICC 0.95). 기준표 우투 45.8 / 53.3 / 57.3 · 좌투 40.6 / 47.6 / 53.9(아래 10 / 25 / 50%),
  고칠 점 우투 39 · 좌투 33.8° 밑. 김민 마커 15구는 모두 '고칠 점'(최대 24°, 착지 때 어깨가 이미 열림 — 드라이브라인 투수는 어깨 −20° 닫힘).
  도구 `scripts/pitch-lab/obp/`(README 에 자료 받기 — 저장소 밖, CC BY-NC-SA).
- **인형 이름표**: 상하체 분리 하나만, 어깨가 골반을 앞지르면 숫자 대신 '풀림'(`mannequin-measure.ts` labelText).
- **스티커 확인**(`selfcal/sticker_lines.py`, 데스크톱이 `work/fill` 을 다시 만듦): 착지 무렵 앱 엉덩이선이 실제 골반(ASIS · PSIS)보다 +7.6° 더 열림(11구).
  어깨 봉우리 스티커는 다리 들기 ~ 착지에 한 장면도 안 보여 어깨선은 못 쟀다.
- **이어서 할 것**: ① 두 번째 마커 촬영 — 어깨 뒤 · 위 스티커를 더하고 착지 무렵 양 어깨가 보이게(어깨선 확인 · 골반 앞 스티커도) ② 그 뒤 엉덩이 +7.6° · 어깨
  치우침을 여러 사람으로 확인되면 보정 넣을지 정하기 ③ 착지 때 몸통 열림(트레드의 '일찍 열림')을 우리 자 기준(드라이브라인 투수 어깨 −20°, 위 10% −5.6°)으로
  판정할지 — 지금은 엔진이 정답과 13° 어긋나 안 씀 ④ 실험실 샘플(실제 선수)에서 카드 판정이 그럴듯한지 화면으로 보기.

## 금윤호에게 — 2026-10-13 · 김민(Claude, 데스크톱) — 인형 각도 이름표는 상하체 분리만 · 팔꿈치 · 어깨 · 무릎 잰 선 뺌 · 분리 판정을 드라이브라인 자료 기준(손별)으로

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(데생 인형 · 결과 화면)을 고쳤다.** 김민: "각도 상자는 상하체 분리만 남기고, 삐져나온 팔꿈치 · 어깨 · 무릎 각도 선은 빼"
· "드라이브라인 · 트레드 기준으로 상하체 분리를 정확하게".
- 인형: `lib/pitch-3d/v2/mannequin-measure.ts` `measureSpec` 이 이름표 하나(상하체 분리) · 호 둘(분리 · 몸통) · 선 여섯만 낸다(앞무릎 · 어깨 벌림 · 팔꿈치의
  회색 연장선 · 부채꼴 · 이름표 뺌, 몸통 기울기는 이름표만 빼고 선 · 부채꼴은 김민이 '일단 남겨 둠'). 화면 쪽 개수도 맞춤 — `mannequin/overlay.ts`
  선 9 → 6 · 호 5 → 2, `body-3d.tsx` 이름표 5 → 1, 범례(`mannequin-pause.ts` LEGEND)는 골반 · 어깨 · 몸통. `measureAngles`(잰 값 다섯)는 그대로.
- 판정: `lib/pitch-3d/v2/mech-judge.ts` 분리 = 최대 분리 크기(드라이브라인 공개 자료 손별 아래 25% · 10%) + 시점(착지 110ms 넘게 이르면 몸통 일찍 열림).
  `MechChecks` 에 `hand` · `separation.atPlantDeg` · `trunkOpenAtPlantDeg` · `pelvisOpenAtPlantDeg`(열림 둘은 마커 정답과 13° 어긋나 판정에 안 씀).
  근거 · 숫자는 `docs/designs/pitch-mechanics-checks.md` 4절. 시험 `pitch3d:v2-test` 259 → 261.
- (같은 날 더) 분리 이름표가 '풀림'을 안다: `measureAngles` 의 `separation` 이 이제 부호가 있다(+ 골반이 더 열림 · − 어깨가 앞지름, 예전 `Math.abs`).
  음수면 이름표 · 읽어 주는 글이 숫자 대신 '풀림'(`labelText`, `body-3d.tsx` 두 곳). 김민: "마커 샘플 16에 던지고 나서 꼬임이 45까지" — 착지 뒤 0.1초부터
  어깨가 골반을 앞질러 릴리스 뒤 −40~−55°(마커 정답도 같음)인데 크기만 보여 꼬임처럼 읽혔다. 시험 261 → 262.
- (같은 날 더) 분리 기준표를 우리 자로(`mech-judge.ts` SEP_NORM 우투 45.8 / 53.3 / 57.3 · 좌투 40.6 / 47.6 / 53.9): 드라이브라인 공개 자료의 관절 가운데로
  우리 식을 다시 세니 드라이브라인 값(흉곽 틀)보다 24° 컸다(어깨선이 날개뼈와 같이 움직여서). 옛 기준이면 드라이브라인 투수가 100% '좋아요'. 김민 마커 15구는 모두
  '고칠 점'이 됐다. 근거 · 스티커 확인은 `docs/designs/pitch-mechanics-checks.md` 4-1 · 4-2.

## 금윤호 · 김민(맥북)에게 — 2026-10-13 · 김민(Claude, 데스크톱) — 3D 결과 화면에 '메커니즘 점검' 카드(드리프트 · 상하체 분리 · 앞다리 버티기 → 드릴)

받은 뒤 할 일 없음(DB · 패키지 그대로). **금윤호 영역(3D 엔진 · 결과 화면)을 고쳤다** — 엔진 계산 · 인형은 안 건드림, 결과 화면에 카드 하나를 더했다.
- 새 순수 계산 둘: `lib/pitch-3d/v2/mech-checks.ts`(엔진 결과 → 드리프트 · 착지 골반 수평 · 최대 분리 시점 · 블록, 판정 없음) ·
  `lib/pitch-3d/v2/mech-judge.ts`(좋아요 · 보통 · 고칠 점 · 판정 안 함, 문턱 상수는 그 파일 머리). 시험 `pitch3d:v2-test` 245 → 259.
- 화면: `app/(app)/videos/lab/[id]/mech-card.tsx`(새) · `lab-detail.tsx`(오른쪽 열 '숫자' 위에 카드) · `page.tsx`(요소별 드릴을 서버에서 넘김) ·
  `lib/mechanics/drills.ts` `drillPicksFor`. 누르면 '그 순간 보기' · 쉬운 드릴 셋 · 요소별 드릴(`/training?view=mechanics&tab=elements&el=…`)로.
- 분리 부호는 **던지는 손으로**(골반이 어깨보다 더 열린 만큼 = +). 맥북 파이썬 셋(`mech_checks.py` · `sep_timing.py` · 새 `mech_truth.py`)도 바꿨다 —
  세상 좌표 옆 축이 왼쪽이라 우투가 −. 엔진 숫자(1단계 36 · 48ms)는 그대로.
- 근거 · 숫자 · 우리 가정 문턱 셋(분리 ±50ms · 골반 감속 70% · 무릎 15°)은 `docs/designs/pitch-mechanics-checks.md` 3절 1~4번. 마커 15구에서 앱이 잘못 낸
  '고칠 점' 0, 판정이 정답과 같은 구 11~12/15. 화면은 임시 경로로만 봤다(로그인 실제 샘플 · '고칠 점' 뜨는 화면은 아직).
- 맥북: 데스크톱에서도 정답지가 다시 돌게 됐다(`cal16b_mac.json` · `world_shank42.json` → `labels_all.py` → `bench.py tracks` → `mocap-fit.mts` →
  `mech_truth.py` → `mech-score.mts`). 남은 것: 두 번째 촬영 때 골반 앞 스티커가 착지 ~ 릴리스에 보이게(문서 5번).
  맥북의 레이백 변경(64718ac, 던지는 팔 다듬기 0.4배)을 받은 뒤 15구를 다시 맞춰 재도 점검 숫자 · 판정이 같았다(차이 0.1 밑 — 팔만 바뀌어서).
- (맥북, 같은 날 더) `lib/pitch-3d/analyze.ts` repairLabels 에 팔 좌우 고침 조건(598a5c6 — 샘플 1 백스로잉 팔 접힘, 다른 샘플 관절 변화 0mm) · 채점 기준 다시 저장(selfcal/README.md '백스로잉').
- (맥북, 같은 날 더) 샘플 1 떨림: `analyze.ts` repairLabels 가 손 모은 세트 자세에서는 줄어드는 양도 봐야 뒤집음(`REPAIR_NEAR` · `REPAIR_MIN_GAIN`), 화면 `v2/kinematics.ts` unwrap 이 팔 비틀림을 앞 장면 빠르기로 이음(공 놓은 뒤 편 팔에서 거꾸로 돌던 것). 시험 v2 260(새 4-8) · v1 63, 채점 기준 다시 저장(selfcal/README.md '세트 자세').
- (맥북, 같은 날 더) **떨림 검사 `npm run pitch3d:jitter`** — 엔진 · 화면 모델(display · kinematics)을 고치면 마커 채점과 함께 돌려 줘. 실험실 샘플 8개를 지금 엔진 · 화면으로 돌려 구간 · 관절별 떨림을 `scripts/pitch-lab/jitter/baseline.json` 과 견주고, 늘거나 화면이 원 결과보다 더 떨면 끝 코드 1(16초). 자료는 저장소 밖 `~/bullpen-marker-lab/labsamples` — 처음엔 `-- --fetch`(영상 받기 + Modal 2D, `.env` · `MARKER_VENV`=modal 이 든 venv bin). **결과에 엔진 지문**: 묶기가 `build.json` 을 만들고 결과 `engine.build` 에 찍는다, 서버 `GET /engine`, 결과 화면이 다르면 '예전 엔진으로 분석한 결과예요' 띠.
- (맥북, 같은 날 더) **화면 관절 각도 모델(`v2/kinematics.ts`)이 원 결과보다 더 떨던 35곳 → 15곳**(가장 큰 값 5.0 → 1.4%): 손목 · 발목은 원 자리를 다듬은 세상 자리로 두고 팔꿈치 · 무릎만 다듬은 각에서 굽은 쪽을 가져와 `twoBoneIk` 로 다시 접는다(각 셋을 따로 다듬어 묶인 값이 어긋나던 것 — 샘플 10 첫머리 손 · 착지 앞발). 사람 범위 한계(어깨선 뒤 · 엉덩이 돌림)가 손을 쓴 장면 · 거의 편 팔은 예전 각도 모델 그대로, 손 · 무릎 기준 축(`refs`)은 다듬은 축을 새 마디에 수직으로만. 남은 것: 머리(코 · 귀, 0.5~1.0%) — 공 놓기 앞뒤 화면 몸통 어깨가 원 어깨보다 낮아 목 한계가 늘 걸려 머리가 화면 어깨를 따라 흔들림(몸통 모델 일). 시험 v2 264(새 4-9) · 떨림 기준 다시 저장.
- (맥북, 같은 날 더) 떨림 검사가 **이상한 움직임**도 센다(`measure.mts` oddities · mannequinOddities): 마디 순간 튐 · 사람 한계 넘는 빠르기 · 뒤로 꺾인 무릎(굽힘 60° 밑) · 분리 75° 넘음(화면 · 원 결과 따로), 인형 방향(골반 · 가슴 · 머리 · 두 손 · 두 발)의 순간 튐 · 빠르기 넘음. 늘면 실패. 지금 많은 것: 인형 글러브 손 · 머리 빠르기, 화면이 원보다 많은 뒤로 꺾인 무릎(기아 19 · s10 7).
- (맥북, 같은 날 더) **이상한 움직임 고침**: 인형 손 옆 방향 = 검지 − 새끼(`mannequin-frames.ts` handFrame, 팔을 펴면 손이 90~150° 휙 돌던 것) · 머리 앞 방향 = 단위 벡터 평균(영상 첫머리) · 화면 무릎은 발끝 ±60° 안(`kinematics.ts` kneeTowardToes — 뒤로 간 무릎은 앞으로 접고, 굽힘 50~70° 에서 풀림, 무릎 굽는 축은 새 두 마디에서). 인형 방향 빠르기 넘음 49 → 13 · 마커 38 → 0, 화면 뒤로 꺾인 무릎 26 → 0. 남은 것: 엔진(원 결과) 마디 빠르기 넘음 43 — 3단계(엔진에 관절 범위 · 빠르기).

## 김민에게 — 2026-10-13 · 금윤호(Claude) — 구속 앱 카메라: 셔터 상한 1/500 · 되면 120fps(엔진 2.4.2) — 받으면 TestFlight 빌드

받은 뒤 할 일: **TestFlight(또는 맥 개발 빌드)** — `mobile/ios/App/App/DualCameraPlugin.swift` 를 고쳤다(내 영역이지만 Swift 는 윈도우에서 못 구워 눈으로만 확인).
- `apply`: 자동 노출 + `activeMaxExposureDuration` 1/500초(모양 범위 안으로), `stop` 에서 `.invalid` 로 되돌림. `Config.preferFps`(사이트가 120 을 청함) →
  `pick(prefer:)` 가 같은 넓이 · 같은 선명함 · 같은 묶음 읽기인 모양 가운데 120 을 내는 것이 있을 때만 그것으로. `onFps` 에 셔터 · ISO 두 칸 더함
  (`notifyListeners("fps", … "shutter" · "iso")`).
- 빌드가 안 되면(타입 · API) 알려 줘 — 고칠 자리는 위 셋뿐이다. 되면 관리자 세션 정보 기기 글에 '셔터 1/500' · fps 120 이 찍히는지 봐 줘.
- 까닭 · 남은 일: `docs/velocity/engine-2.4-plan.md` 8절.

## 김민에게 — 2026-10-13 · 금윤호(Claude) — 홈 영양 카드 자리를 돌아가는 요약 칸으로 · 하단 탭 길게 눌러 끌기 — 네 영역(홈 · 앱 틀)을 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자 결정: "영양이 있는 자리를 뉴스칸으로 — 3초마다 넘어가고 왼쪽으로 나가며 오른쪽에서
들어옴 · 하이라이트도 여기로 · 누르면 그 탭 · 오른쪽 위 ‹ › · 앱에서는 손가락을 따라 쓸기 · 하단 탭도 길게 눌러 쓸면 동그라미가 따라옴".
**화면에 '뉴스'라는 말은 안 쓴다**(우리끼리 부르는 이름).
- `app/(app)/today/`: 새 `feed-card.tsx`(client — 장 셋을 트랙에 두고 밈, 3초 자동 · 끌기 · ‹ › · 움직임 줄이기 · 탭 숨김 때 쉼) · `feed.tsx`(서버 —
  하이라이트 → 부하 지수 → 오늘 운동 → 영양 한 줄, 네 `highlights-load.ts` 로 읽음). `highlights.tsx` 는 `MiniChart` 를 export 만 더함(분석 칸이 그대로 쓴다).
  **지움**: `nutrition-card.tsx`(영양 장이 같은 `loadAdvice` 숫자를 한 줄로). `page.tsx` 는 캘린더 밑 하이라이트 블록을 빼고 요약 칸을 넣음, `loading.tsx` 뼈대 높이 11.25rem.
  `lib/report/highlights.ts`(계산 · 시험)는 그대로. 네가 같은 날 나눈 분석 › 투구 · 트레이닝의 하이라이트(`highlights-load.ts` part)는 그대로 두고, 요약 칸은 모든 몫을 돌린다
  (`loadHighlights` 의 `part` 를 선택 인자로 — 안 주면 전부).
- `components/app-shell.tsx` MobileTabs: 알약에 `touch-none` + 포인터 처리 — 0.28초 넘게 누르면 떠다니는 둥근 배경(`DragThumb`)이 손가락을
  따라오고(패드 세로 막대는 y) 놓은 칸으로 `router.push`(더보기면 시트). 끌었으면 뒤따르는 click 을 막는다. 짧게 누르기 · 지금 탭 다시 누르기는
  그대로. 칸에 `data-tab-href` 를 달았다.
- 폰에서 봐 주면 좋은 것: 요약 칸 쓸기(손가락을 따라오다 놓으면 넘어감 · 세로 스크롤은 그대로인지) · 하단 탭 길게 눌러 끌기(iOS 링크 미리보기가
  안 뜨는지 · 떨림) · 요약 칸을 눌렀을 때 그 탭으로.

## 금윤호에게 — 2026-10-13 · 김민(Claude, 맥북) — 3D 엔진 골반 · 앞다리 + 결과 화면 몸통(뼈대 맞춤 · 흉추 C · 꼬임 줄)

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(3D 엔진 · 인형)을 고쳤다.** 시험 v1 63 · v2 245 통과, `pitch3d:bundle --check` 같음.
- **엔진**(`fit.ts`, 6b9a3bf · 150364e): 다리 들기 골반 방향을 축발(뒤꿈치 → 발끝)로 당김(마커 채점 골반 돌림 14.2 → 5.0° · 분리 12.3 → 4.7°),
  다리 관절 목표에 튀는 값 거르기(샘플 3 · 10 앞다리 떨림). 던지는 팔(샘플 1 · 10)은 엔진 결함 근거가 없어 안 고침(selfcal/README.md).
  분석 서버(Modal)에도 올렸다(같은 날, `npm run pitch3d:bundle` → `modal deploy app.py`) — 새로 분석하는 영상부터 들어간다.
- **화면**(9e454de · e88af24 · 5e6f61b): 몸통 실제 뼈대를 정점마다 같은 높이의 인형 고리에 얹음(`mannequin-pause.ts` `prepareSkeleton` · `fitSkeleton`,
  옛 `skeletonPlaces` · `placeLocal` · `trunkBlend` 지움 — 인형 밖 뼈 20.8% → 0.8%), 가슴 틀 위 방향 = 몸통 곡선의 어깨 쪽 접선(`mannequin-frames.ts`,
  관절 칸 `tp` 지움 — 릴리스에서 흉추가 C 로), 몸통에 빨간 꼬임 줄 넷(`mannequin-loft.ts` `writeStripes`, 색 `twist`). 아이폰 앱에서 한 번 봐 줘.
  각도 이름표는 화면 속 몸이 작으면(키 420px 밑) 이름을 빼고 숫자만(`body-3d.tsx` LABEL_FULL_BODY_PX, 글자 11px 그대로).

## 금윤호에게 — 2026-10-13 · 김민(Claude, 맥북) — 구속 측정: 믿음 '높음'만 기록 · 보정식을 비율 하나로(엔진 2.3.20)

받은 뒤 할 일 없음(DB · 패키지 그대로). 네 영역(구속 측정). 김민: "빨라질수록 실제보다 많이 낮게 나온다 → 원인 · 고쳐줘 · 믿음 높은 것만 측정하고 나머지는 측정 불가 안내".
- 원인: 보정식(`lib/velocity-calibration.ts` fitCalibration)이 최소제곱 직선이라, 10-09 실내 짝 13개(12개 믿음 낮음 · 65~80 에 몰림 · 튄 짝 둘)로
  기울기가 하한 0.8 에 붙었다(×0.8 + 14.55 → 원값 127 이 116, 건 129). 원값은 빠르기와 상관없이 고르게 약 2% 낮을 뿐이었다(10-12 밖 22구).
- 고침: 보정식 = 비율 하나(건 ÷ 카메라의 가운데 값, 0.9~1.1, 짝 3개부터), 짝은 믿음 '높음'만(`loadCalibration`). 측정 화면(`velocity-screen.tsx` addResult)은
  믿음 '높음'이 아닌 공을 기록하지 않고 '측정 불가' + 까닭별 안내(`lowConfidenceFix` — 포수 뒤 · 흔들림 · 끝이 배경에 묻힘 · 그 밖)를 보인다. 새 거부 코드
  `LOW_CONFIDENCE`(validate.ts, 엔진 값은 그대로라 2.3.20 작은 자리). 10-12 공에 대 보면 기록되는 15구 평균 오차 7.4 → 2.8km/h.

## 금윤호에게 — 2026-10-13 · 김민(Claude, 맥북) — 운동 · 드릴 영상을 720p 로 줄여 아이폰 앱 안에 넣는다

받은 뒤 할 일 없음(DB · 패키지 그대로, 저장소의 원본 영상도 그대로). 김민: "영상을 줄여서 앱 안에 넣는 방안" — 서버 전송 비용을 줄이고 바로 보게.
- `npm run library:bundle`(맥에서만 — 맥의 AVFoundation 으로 줄임): 보이는 운동 · 드릴 영상을 받아 720p(60fps 2.5Mbps · 30fps 1.8Mbps, 소리 없음)로 줄여
  `mobile/ios/App/App/LibraryVideos/<uuid>.mp4` 에 두고, 저장소 `library-720/<uuid>.mp4` 에도 올린다(원본 `library/` 는 그대로). mp4 는 git 에 안 올린다
  (공개 저장소 · 674MB). GitHub 의 TestFlight 굽기는 사이트 `/api/library/bundle` 에서 굽기 전용 열쇠(`LIBRARY_BUNDLE_TOKEN` — Vercel 환경변수 · GitHub 비밀,
  둘 다 넣어 둠)로 받아 넣는다(`mobile/scripts/fetch-library-videos.mjs`). **새 영상을 올렸으면 맥에서 `library:bundle` 을 돌려야** 다음 앱에 들고 720p 로 틀린다.
- 앱(`LocalVideoPlugin.swift` 새 기능 넷 libraryStatus · Load · Fetch · Prune): 재생기 `components/library-video.tsx` 가 앱이면 앱 안 → 폰에 받아 둔 것 → 없으면
  한 번 받아 폰(Caches, 1GB 넘으면 오래 안 본 것부터 지움)에 두고 튼다. 웹 · 옛 앱 · 실패는 예전처럼 서버에서 바로.
- 앱을 낸 뒤 새로 올리거나 고친 영상은 이름(uuid)이 바뀌어 앱 안에 없으니, `components/library-sync.tsx` 가 앱을 켤 때(12시간에 한 번, 30개까지) 미리 받고
  지운 · 바뀐 것은 폰에서 지운다(`/api/library/video-manifest`). 앱 안에 영상이 하나도 없으면(TestFlight 판) 미리 받지 않는다 — 다 받으면 수 GB.
- 운동 영상 재생(웹 포함)은 줄인 판이 있으면 그것을 튼다(`/api/library/video-url` 의 `small` — 재생기 · 앱 미리 받기만). 네 촬영 편집기 · '올린 영상 편집' ·
  썸네일 고치기는 small 없이 원본을 받는다. 촬영 편집기(`lib/clip`)는 그대로 1080p 로 올린다.

## 금윤호 · 데스크톱 Claude 에게 — 2026-10-13 · 김민(Claude, 맥북) — 마커 정답지 4~7단계 끝 · 3D 엔진에 초점 사전(선택) — 받으면 `npm ci` 필요 없음

받은 뒤 할 일 없음(DB · 패키지 그대로). **3D 엔진(금윤호 영역)을 고쳤다** — 기본 동작은 그대로, 시험 v1 63 · v2 243 통과.
- `lib/pitch-3d/camera.ts` `FocalPrior` · `FOCAL_PRIOR_1X`, `CalibInput.focalPrior`, `Pitch3dInput.focalPrior`(analyze.ts) · `V2Input.focalPrior`(contract.ts) → fit.ts.
  '1배로 찍음'을 알 때만 넘긴다. 마커 채점에서 관절 오차 가운데 3.6 → 3.3cm. 서버는 1배를 기본으로 넘긴다(a709a99, 사용자 결정).
- **(같은 날 더) 엔진 개선 2차 — `lib/pitch-3d/v2/fit.ts`**: 골반 폭 상한(어깨 폭의 0.72배 — 골반이 22% 넓게 나왔다) · 시간 다듬기 세기
  `min(1, 0.35 + 0.9(1−w))`(예전 `0.1 + 0.9(1−w)²`) · 끝 다듬기 8번 → 뼈 투영 1번. 마커 15구로 홀수에서 고르고 짝수로 확인: 관절 가운데
  3.3 → 3.2 · 평균 4.1 → 3.95cm · 골반 폭 1.22 → 1.05. 해 보고 버린 것(240 장면 · 손 점으로 손목 보강 · 좌우 뒤집기 평균 · 정답 초점)은
  selfcal/README.md '엔진 개선 2차' 표. 시험 v1 63 · v2 243 통과 — v2 의 '디딘 다리 넙다리 한 장면' 여유를 1.5 → 2° 로 넓혔다(넙다리 방향 제한은
  정확하고, 그 뒤 묶인 발목에 무릎을 다시 접는 단계가 1.5~1.7° 를 더함 · 시험 투수 자세가 엔진 결과라 14.8 → 15.0°). 서버(Modal)에도 올렸다(같은 날,
  `npm run pitch3d:bundle` → `modal deploy app.py`). 채점 기준(`score-baseline.json`)도 새로 저장했다.
- 마커 정답지 4~7단계: `scripts/pitch-lab/markers/selfcal/` `fill.py` · `bench.py` · `score-all.mjs`, 명령 `npm run pitch3d:marker-score`(자료 없으면 건너뜀).
  결과 · 판단 근거는 selfcal/README.md '4~7단계 결과'. 맥북 세션 폴더 `~/bullpen-marker-lab/2026-10-12/`(영상은 맥북이 자른 64개에 연결).

## 데스크톱 Claude 에게 — 2026-10-12 · 김민(Claude, 맥북) — 마커 촬영 16구를 실험실 '마커 샘플'로 올렸다

받은 뒤 할 일 없음(DB 그대로). 사용자(김민): 안내서(마커 테스트 샘플 촬영 안내)대로 마커를 붙이고 4대로 찍은 영상을 데스크톱에서 보게.
- **어디**: 영상 버킷 `pitch-videos` 의 김민 계정(`2803cf76…`) `pitch-lab/{샘플 번호}/` 16개 — 실험실 화면 위 [샘플 | 마커 샘플] 의 '마커 샘플' 칸.
  폴더마다 `side.mov`(① 3루 · 아이패드 10세대 · 240 설정이지만 장면을 고르게 빠뜨려 평균 157fps, 장면 시각은 정확) · `back.mov`(② 2루 · 15 Pro Max · 240) ·
  `cam3.mov`(③ 홈 쪽 정면 · 아이폰 11 · 240) · `cam4.mov`(④ 1루 쪽 · 아이폰 SE 2 · 240 — 자리는 데스크톱 정답지 계산으로 바로잡음, 샘플 메모 · 화면 이름표도 고침) · `meta.json`(`kind: 'marker'`, 메모에 투구 번호). 원본 그대로(다시 압축 안 함).
- **자른 법**: 원본은 한 대에 6분 연속 녹화. 4대 시각 차(②=15PM 기준, ② 시각 = 그 카메라 시각 + 차): ③ −15.517s · ④ −31.446s · ① −10.467s
  (움직임 상관 + 소리 + 장면으로 맞춤, ±0.1s 안 — 1/240s 맞추기는 마커로 다시). 투구마다 던지는 순간(② 시각 15.44, 37.17, 48.66, 62.48, 99.16, 132.75, 144.24, 158.96, 173.95, 189.41, 198.48, 229.37, 238.82, 260.32, 306.65, 316.62) 앞 2초 ~ 뒤 2초.
  그래서 한 폴더의 네 영상은 같은 순간에서 시작한다. 카메라 보정(막대) · 몸 보정 영상은 아직 찾지 못했다(사용자에게 물을 것). 기록표 사진 없음.
- 코드: `LabMeta.kind`('sample' | 'marker', 옛 샘플은 sample) · 실험실 목록의 두 칸(`lab-client.tsx`) · 시험 `pitch-lab:test` 11(예전부터 깨져 있던 '마운드' 표시 시험도 고침).

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 데생 인형 몸통이 골반 · 허리 · 등으로 꼬이고 휜다(AI 몸통 마디 + 규칙) · 벨트 뺌 · 엉덩이 넓힘

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(3D 엔진 · 인형)을 고쳤다.** 김민: "몸통이 꽈배기처럼 꼬이고 숙여지는 게 전혀 안 된다 · 골반도" →
하이브리드(김민이 고름 — 1 AI 척추 값 + 2 규칙의 장점만).
- **까닭**: 몸통 정보가 엉덩이 · 어깨 점 넷뿐이라 몸통이 곧은 한 덩어리였다(꼬임은 골반 틀 → 가슴 틀 사이를 고르게 돌리기만).
- **GPU**(`services/pitch3d-gpu/pitch3d_gpu/sam3d.py`): AI(SAM 3D Body)가 맞춘 몸 겉면을 엉덩이 → 어깨의 0.41 · 0.60 · 0.83 높이에서 잘라
  단면 가운데 · 좌우 축을 잰다(`trunk_points` — 타원 밖 점(팔)을 걸러 가며, 좌우 축은 두 주축 중 엉덩이 · 어깨선 쪽) → 결과 `experimental.sam3d.trunk`
  (장면 × 6 점). 켜면 손 단계를 빼는 '몸만' 모드(`PITCH3D_AI_MODE=body`, 장면당 0.9 → 0.22초, 도우미 2대). 파이썬 시험 35(합성 몸통 · 비스듬한 단면 · 몸통 옆 팔).
  **AI 는 그대로 꺼 둠**(`app.py` AI_ON 기본 0 — 10-09 결정 유지): 샘플 넷(3 좌투 · 4 · 6 · 10)을 켜고 돌려 보니 분석이 25~40초 늘었는데 화면이 AI 마디를
  믿은 몫이 착지~릴리스 꼬임 0~2% · 휨 0~8%(높이별 꼬임이 사람 척추로 못 낼 만큼 흔들림). 그래서 지금 화면은 규칙 마디만 — 다시 켜려면 PITCH3D_AI=1.
- **화면**: 새 순수 모듈 `lib/pitch-3d/v2/trunk.ts`(`trunkTrack`) — 위 · 아래 끝은 우리 엉덩이선 · 어깨선, 사이는 AI 의 '자기 엉덩이 · 어깨에 대한' 상대
  꼬임 · 휨을 붙이고, AI 끝 꼬임이 우리와 25~50° 다르거나 사람 척추로 못 내는 나눔(규칙에서 25~45° 넘게)이면 그만큼 규칙으로(척추 축 돌림은
  대부분 등뼈 — 허리 0.15 · 가슴 밑 0.45 · 가슴 0.8). `mannequin-prep` 이 인형 관절에 `t1 · t1s · t2 · t2s · t3 · t3s`(선택 칸)를 싣고,
  `mannequin-loft` `torsoModel` 이 있으면 가운데 선 세 점 · 높이별 좌우 축을 그것으로(없으면 예전 그대로). `canonicalFrames` 는 선택 칸을 건너뜀.
- **같이 고친 것**: 인형 벨트(둥근 고리 · 버클 · 고리) 뺌(`figure.ts`), 엉덩이 폭 · 볼기 두께 키움(`mannequin-profiles` torsoWidth · torsoBack,
  hw 상한 9 → 10cm), 관절 각도 한계 완화(`kinematics.ts` liftTwist 15 → 25 · 골반 빠르기 800 → 1100°/초 — 상하체 분리를 덜 깎게).
- 시험 `npm run pitch3d:v2-test` 에 몸통 마디 10개 더함(전체 243). 아이폰 앱에서 착지 · 릴리스 몸통 꼬임이 자연스러운지 봐 줘.
- 남은 큰 문제(김민에게도 알림): 엔진의 엉덩이 점이 영상에서 잘 안 보여(확신 20~36%) 착지 때 골반-어깨 꼬임 자체가 작게 나온다(샘플 4 착지 −6° 등) —
  몸통을 아무리 나눠도 끝 값이 작으면 꼬임이 작다. 다음 개선은 골반 방향을 허벅지 · 무릎까지 써서 어림하는 엔진 쪽.

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 시험 계정 날짜(simDate)가 화면 · 저장 시각까지 맞게 — `lib/prisma.ts` 를 고쳤다

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자: '다음날로' 뒤 서버는 8/2 인데 체크인이 8/1 에 머묾.
- 화면 시계: 뿌리 레이아웃의 Date 바꿔치기가 `window.__bpSimOffset` 을 매번 읽고, `components/sim-clock-sync.tsx` 가 30초마다 ·
  앱을 다시 볼 때 `/api/sim-offset` 에 물어 바꾼다(날짜가 넘어가면 `SIM_DAY_EVENT` → useTodayKey · 체크인 폼이 다시 봄 + router.refresh).
  당겨서 새로고침은 페이지를 다시 열지 않아 처음 박아 둔 날짜가 남았었다. 시험 계정이 아니면 아무것도 안 그린다.
- 서버 시계: 30초 지난 첫 요청도 새로 읽은 날짜를 기다린다(`ensureSim`).
- **`lib/prisma.ts`**: 시험 계정의 요청일 때만, 만들고 고칠 때 비어 있는 시각 칸(createdAt · startedAt · recordedAt · updatedAt …, 표 `TIME_FIELDS`)을
  시뮬레이션 지금으로 채우는 `$extends` 를 씌웠다 — DB 의 now() 는 실제 시각이라 운동 시간 · 쉬는 시계 · 2분 안 같은 기록 막기가 어긋났다.
  다른 계정은 손대지 않는다(`__bpNow` 가 실제 시각이면 그냥 지나감). 새 표에 `@default(now())` 칸을 더하면 이 표에도 적어 줘.

## 김민에게 — 2026-10-12 · 금윤호(Claude) — 트레이닝 추천 2판 P3(등판 답 여섯 · 체감 강도 %) · P4(경기 다음 날은 부하로) — 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`** — `PitchLog.effortPct Int?`(체감 강도 5~100%)를 더했다. 마이그레이션 `20261012030000_pitch_log_effort_pct`,
DB 에는 이미 적용했다(백업 `db-2026-10-11-18-23.json`). 비워 둘 수 있어 옛 코드도 돈다. `npm ci` 는 필요 없다. 설계 · 결정은
`docs/designs/training-recommendation-engine.md`(D1 · D2).
- **(앞서 Y, 1bb402d) 성장기는 만 16세 미만(D4)**: `lib/report/plan.ts` `YOUTH_AGE_THRESHOLD` 15 → 16, 만 14세 이하는 어린 휴식표(`REST_REQUIREMENTS_YOUTH`,
  `requiredRestDays(pitches, age)` · `restFor(pitches, adjusted, age)`). **네 영역 `lib/checkin.ts` 의 `ARM_PAIN_ROUTINE_MIN_AGE` 도 15 → 16**(한 줄 — 팔 통증 루틴 나이 한도).
  15세는 이제 성장기라 '매우 높음' 날이 빠지고, 암케어 시험 둘의 기대값이 16세 줄로 바뀌었다.
- **intensity 는 계속 같이 쓴다.** % 를 받으면 `intensity = effortToIntensity(%)`(85 → 9)를 함께 저장한다(`lib/pitch-effort.ts effortFields`).
  강도는 `log.intensity` · `log.effortPct` 를 직접 읽지 말고 `lib/pitch-stats.ts` 의 `effortPctOf`(%) · `intensityOf`(1~10 실수), 화면은
  `lib/pitch-effort.ts readEffort` · `effortText` 로. 두 칸이 어긋난 줄(이 칸을 모르는 옛 코드가 intensity 만 고친 줄)은 intensity 를 믿는다
  (`trustedEffortPct`) — 그래도 받기 전의 개발 서버로 투구 기록을 고치는 일은 되도록 피해 줘.
- **던지는 일정이 간편 체크인으로 옮겨졌고 답이 여섯**: '오늘 등판' · '오늘 불펜' · '내일 등판' · '2~3일 뒤' · '4일 이상 뒤' · '없음'(옛 넷은 글자 그대로).
  답을 날로 읽는 규칙은 `lib/checkin.ts`(`nextOutingDays` · `nextOutingWindow` · `exactOutingDay` · `todayOutingRole`) 한 곳이다 — 답 글자를 `===` 로
  견주지 말아 줘(자체 시험이 app · lib · components 전체를 훑는다).
- **세게 던진 날** = 그날 Σ 투구수 × 체감 강도(%) ≥ 2,700(경기 100%), 또는 옛 규칙(경기 · 강도 9~10 으로 합쳐 30구). `lib/report/facts.ts isHardOuting`.
- **네 영역 파일을 고쳤다**(무엇 · 커밋):
  - 홈 `app/(app)/today/`: day-summary · day-detail · pitch-log-panel · analysis-view · first-day-card(주석)는 강도를 % 로(ebcaea2). page.tsx 는 계획 줄 ·
    첫날 카드 · 잘 던진 날 메모가 등판 날을 읽는다(cda47b0 · 이 묶음의 검토 반영 커밋). 등판 날이어도 큰 등판 다음 날 · 최근 통증 · 나이 한도가 먼저다.
  - 분석 `app/(app)/coach/` overview · parts · report-client · trend-chart — 강도를 % 로(ebcaea2).
  - `components/month-calendar.tsx` — **이름이 바뀌었다**: `intensityClass` → `effortClass`, `DayMark.intensity` → `DayMark.effortPct`(ebcaea2). 다른 가지에서
    옛 이름을 쓰면 컴파일이 깨진다.
  - `lib/armcare/routine.ts` · `today.ts` — `decideArmcare` 에 선택 인자 `state`(오늘 상태 한 장, `lib/engine/day-state.ts`)로 등판 날 회복. today.ts 가 따로 하던
    체크인 조회를 걷었다(조회 하나 줄어듦)(7ae15c7 · cda47b0).
  - `lib/program/load.ts` · `program.ts` — `throwSignals` 를 걷고 새 export `programSignalsOf`(오늘 상태 한 장으로 등판 신호), load.ts 의 체크인 조회를 뺐다
    (06fe6be · e09afb9). P3 에서는 결과가 그대로였다(자체 시험이 옛 식과 견줌) — P4 에서 '경기 다음 날' · 쉬는 글 · 대체 까닭이 바뀌었다(아래 P4 줄).
  - `app/actions/rehab.ts` — 재활 투구 기록도 `effortFields` 로 두 칸을 같이 쓴다(1853121).
  - `components/checkin-form.tsx` — 던지는 일정 · 팔 피로를 간편 쪽으로(1f5c3a8). 네가 같은 날 main 에서 고친 파일이라(1afa8ad · b091c49 · d130455) 합칠 때 겹칠 수 있다.
- **폰에서 봐 주면 좋은 것**: 간편 체크인의 던지는 일정 칩 여섯과 '어제: …' 글 · 투구 기록의 체감 강도 칩(−/+ 5%) · 구속 측정 저장 시트의 체감 강도 ·
  등판 날 홈 계획 줄.
- **(같은 날 더함) 트레이닝 추천 2판 P4 — 경기 다음 날은 부하로 · 다음 등판 짐작 · 팔 피로 안전 규칙.** 받은 뒤 할 일 없음(DB · 패키지 그대로 — facts ·
  일정 지문 Json 의 선택 칸만). 설계 문서 'P4 결과'. 커밋 0fbeb71 · 0e9bcc8 · 9911ac8 · 452f4da · 07cb1e1 · f71b0dd · e57d0c6 · 56bf05c · 0a5c421 + 검토 반영
  ('트레이닝 추천 2판 P4 검토 반영'). **네 영역 파일을 고쳤다**(줄 수는 `git diff --numstat 2afffc2` — P4 아홉 + 검토 반영):
  - `lib/program/program.ts` +35 −13 · +59 −3, `lib/program/load.ts` +21 −15 · +31 −13: '경기 다음 날'이 어제 '경기' 기록이 아니라 **어제 팔 부담**
    (`lib/engine/arm-load.ts yesterdayArmLoadOf` — 세게 던진 날 · 중간 부하 + 운동 힘듦 급증 · 기록 없는 등판). `ProgramSignalsInput.typesYesterday` →
    `yesterdayArmLoad`(`gameYesterday` 이름은 그대로), load.ts 는 어제 투구 기록을 따로 안 읽는다. 쉬는 까닭 글은 `restTextOf(reason, kind)` — '어제 많이
    던졌어요' · '어제 던졌고 최근 운동도 힘들었어요' · '어제 등판한 다음 날이에요'(까닭을 모르면 `REST_TEXT` '어제 팔 부담이 컸어요'), 넘긴 날 주의
    `CAUTION_TEXT.gameOverride` '쉬는 게 좋은 날이에요. …'. 대체 칸 · 까닭은 새 `painSlotsOf` 하나가 정한다 — 팔 피로 '심함'만으로 빠진 고정 운동은
    '대체 · 팔 피로'(예전엔 늘 '통증 부위'), 새 선택 칸 `TodaySignals.slotReasons` · 상수 `SUBSTITUTE_REASON`, 가리는 함수는 `lib/report/prescription.ts droppedOnlyForArmFatigue`.
  - `lib/armcare/routine.ts` +37 −12 · +5 −1: '어제 N구' 회복은 세게 던진 날 · 중간 부하 + 급증일 때만, 기록 없는 등판 다음 날은 '어제 등판' 회복, 가볍게 던진
    다음 날은 휴식표가 쉬라고 하면 회복 · 아니면 '어제 N구 · 팔 부담 적음 → 강화 루틴'. 휴식표는 이제 나이를 넣어 부른다(만 14세 이하 어린 표 — 투구 계획과 같은 말).
  - `components/checkin-form.tsx` +160 −5 · +34 −4, `checkin-gate.tsx` +11 −1, `app-shell.tsx` +2, `app/(app)/layout.tsx` +4 −1(56bf05c · 검토 반영): 간편
    체크인에 '어제 등판 · 기록 없음' 줄(어제 '오늘 등판' 답인데 어제 투구 기록이 쉰 날 줄까지 한 줄도 없을 때) — 몇 구 + 체감 강도 칩, 또는 '안 던졌어요'(어제
    '휴식' 한 줄). `saveCheckinSafely` 가 체크인보다 먼저 투구 기록 API 를 부른다. 같은 파일을 고치고 있으면 합칠 때 겹칠 수 있다.
  - `scripts/program-selftest.mts` +111 · +70(4-1 경기 다음 날은 부하로 · 4-2 대체 칸의 까닭).
  - facts 에 `patterns.loggedYesterday`(어제 투구 기록 줄 — 쉰 날 줄까지)가 생겼다. 엔진은 어제 '휴식' 줄을 '안 던졌다'는 답으로 본다.
  - 폰에서 봐 주면 좋은 것: 트레이닝 일정 카드 위 '다음 등판까지 N일'(짐작이면 밑에 '달력으로 추정' + 바꾸기) · 체크인 어제 등판 줄과 '안 던졌어요' 칩 ·
    프로그램 쉬는 날 글 · 팔 피로 '심함' 날 프로그램 대체 꼬리표.
- **(10-13 더함) 트레이닝 추천 2판 P5 — 고르기 점수 · 세트 줄이기 · 무게 멈춤 · '오늘 이렇게 짰어요'.** 받은 뒤 할 일 없음(DB · 패키지 그대로 — 일정 · 세션 판 Json 의
  선택 칸만). 설계 문서 'P5 결과'. **네 영역 파일을 고쳤다**(읽기만 더함, 프로그램 동작 그대로):
  - `lib/program/program.ts` +50(d2cffc3): export 둘 — `VARIANT_MOVEMENT_KEY`(변형 → 동작 열쇠, `lib/engine/exercise-class.ts movementKeyOf` 와 같은 말) ·
    `patternsOfProgramDay(plan, day, exerciseOf?)`(그날 일차가 쓰는 동작 열쇠 집합, 코어는 없음). 무엇을 할지(`dayPlan`)만 읽는다.
  - 매일 일정 만들기(`app/actions/training-setup.ts generateTodayPlan`, 74ce54b)가 `lib/program/load.ts activeProgram` · `program.ts parseProgram` · `readPinned` ·
    `patternsOfProgramDay` 로 진행 중인 프로그램의 다음 일차 동작을 읽어, 오늘 일정에서 같은 동작을 −3 으로 뒤로 민다(`lib/report/score.ts programNextOf` —
    10일 넘게 안 한 프로그램은 안 본다, 빼지는 않고 차례만). 프로그램 줄 · 칸 이름을 바꾸면 이 읽기도 같이 봐 줘.
  - 안전 거르기 새 규칙 4-2-1 '평소보다 낮은 컨디션'(`lib/report/prescription.ts`, ac269c1 — 평소 28일 중앙값보다 2점 이상 낮으면 '매우 높음' 제외)은 근력
    프로그램(`partsOnly`)을 건너뛴다(D6 — 프로그램 날은 프로그램 그대로). 세트 −1(`lib/report/volume.ts`)도 매일 일정에만 닿고 프로그램 처방은 안 건드린다.
  - 검토 반영(이 묶음 마지막 커밋): 상체 날 파워 칸이 계열 없는 하체 파워(발목 아이소메트릭 프레스 · 가속 포지션 아이소 홀드)를 받지 않는다(`lib/report/theme.ts
    fitsPowerSide`) — 기준선의 '무거운 하체 이틀 이어짐'(프로그램 큰 하체와 매일 일정 사이 포함) 42 → 0.
- **(10-13 더함) 트레이닝 추천 2판 P6 — 중재 · 프로그램 날은 프로그램 그대로(D6) · 메커니즘 접기(D5) · 상태 바뀜 띠 · 영양 추세.** 받은 뒤 할 일 없음(DB ·
  패키지 그대로 — 일정 JSON 의 선택 칸 `DailyPlan.program` · `programFallback` 만). 설계 문서 'P6 결과'. 커밋 a9cc30a · c92c6b3 · ccc68fd · 27cc926 · 11a1659 ·
  cfbad54 · 2c71cf9 + 검토 반영('트레이닝 추천 2판 P6 검토 반영'). **네 영역 파일을 많이 고쳤다**(줄 수는 `git diff --numstat 0fab831` — P6 일곱 + 검토 반영):
  - `lib/program/program.ts` +156 −8: `TodaySignals` 선택 칸 일곱(`armSpent` · `armThrows` · `heavyLowerYesterday` · `hardToday` · `choseRecovery` · `outingSoon` ·
    `softOutingNear` — 안 주면 판정이 글자까지 예전과 같다), `RestReason` += `hardToday` · `chooseRecovery`(넘길 수 있음), `CautionCode` += `armRest` · `lowerBudget` ·
    `outingGuess` · `outingSoon`, go 판정의 `deferVariants`(팔을 다 쓴 날 메디신볼 · 회전 던지기 — 변형 단위, 넘겨도 뺀다). 다음 등판 창이 3일 안이면 큰 하체를,
    달력 · 같은 요일로 짐작한 등판이 오늘 · 내일이면 큰 하체 · 파워를 빼지 않고 가볍게(검토 반영). `ARM_THROW_VARIANTS` 를 이 파일로 옮겼다.
    주의 글 `lowerBudget` 은 '어제가 하체 날이라 큰 하체는 가볍게 해요.'(어제 '하체 날'은 저장만 한 일정도 세서 '무겁게 했어요'로 단정하지 않는다).
  - `lib/program/load.ts` +147 −9: `buildProgramDay` 가 중재(`lib/engine/arbiter.ts arbitrate`)를 한 번 불러 `view.arbitration` · 오늘 판 `view.session` 을 싣는다,
    `programTodayOf(view)`(규칙은 순수 `lib/report/daily-plan.ts programTodayFrom` — 시험이 표로 본다), `pitchTypesToday` export. `lib/program/next-weight.ts` +25 −1:
    영양 추세 깃발이 선 주는 올림만 멈춘다(`WeightReason` 'held', 줄 표시 '올림 멈춤').
  - `app/actions/workout.ts` +21 −3: `startWorkout` 이 프로그램 날 일정(`savedPlan.program`)이면 매일 판으로 열지 않고 `startProgramWorkout` 에 맡긴다 ·
    자유 무게 · 프로그램 칸 바꾸기가 같은 올림 멈춤을 읽는다. 프로그램 날 일정의 운동은 이제 카드와 같은 부위 거르기(partsOnly)라 일정 = 운동 시작이 얼리는 운동이다.
  - 트레이닝 화면 `app/(app)/training/page.tsx` +100 −9 · `training-home.tsx` +116 −9(네가 만든 파일) · `start-workout.tsx` +12 −1 · `done-card.tsx` +4 −1 ·
    새 `state-notice-band.tsx` 85: 프로그램이 오늘 주인이면(중재 매일 일정 몫 + 할 프로그램 운동이 있음 — `lib/report/training-screen.ts trainingScreenOf`) 일정 자리는
    한 줄 '오늘은 근력 프로그램 {일차 이름} 날이라 …'이고 매일 [운동 시작] · 다시 만들기 · '운동 더 하기'는 없다. 프로그램 운동이 다 빠져 매일 일정으로 짠 날은
    일정 카드 그대로. 일정을 만든 뒤 상태가 바뀌면 일정 카드 위 띠 '상태가 바뀌었어요 · 지금 상태로 다시 만들기'.
  - 메커니즘 `lib/mechanics/program.ts` +193 −1 · `load.ts` +64 −5 · 새 `lib/mechanics/fold.ts` 145 · `mechanics-program.tsx` +173 −37 · `mechanics-player.tsx` +48 −6 ·
    `mechanics/play/page.tsx` +24 −5 · `mechanics-section.tsx` +11 −2 · `app/actions/mechanics.ts` +14 −5: 팔에 싣는 드릴(스로잉 · 메디신볼)을 접는 날 — 오늘 어깨 ·
    팔꿈치 '통증'(D5, 성인은 '펼치기 → 그래도 하기'), 그리고 검토 반영으로 오늘 팔을 다 쓴 날(오늘 등판 · 경기 기록 · 세게 던진 날) · 최근 통증인데 오늘 체크인 없음 ·
    만 16세 미만 통증 날(이 셋은 못 펼치고 `?anyway=1` 도 무시). 판정은 `mechanicsFoldOf` 하나(중재와 같은 차례 — 시험 격자 280가지). `MechanicsPainFold` 에 칸
    `because` · `canUnfold` · `cause`, `MECHANICS_FOLD_TEXT.homeOpen(cause, n)` 은 첫 인자가 까닭 머리말. 접은 채 마치면 `finishMechanicsSession({ partial: true })` —
    세션 수 · 마친 날을 안 올린다(같은 세션을 다른 날 이어서).
  - 폰에서 봐 주면 좋은 것: 근력 프로그램이 있는 계정의 트레이닝 화면(프로그램 날 한 줄 · 상태 바뀜 띠) · 어깨 통증 날과 '오늘 등판' 날의 메커니즘 칸(접힘 · 펼치기
    유무) · 영양 탭 추세 카드(몸무게 단위 lb 설정 포함).

## 김민에게 — 2026-10-12 · 금윤호(Claude) — 운동 마치기 창의 강도를 선택으로 · 축하 화면에 힘듦 칩 넷(rateWorkoutEffort) · 세션 판 JSON 에 `swaps` 칸

받은 뒤 할 일 없음(DB · 패키지 그대로 — 일정 · 세션 판 Json 의 선택 칸만). 트레이닝 추천 2판 P2(`docs/designs/training-recommendation-engine.md` 'P2 결과').
**네 영역 파일을 고쳤다**(커밋 be00279):
- `app/(session)/workout/run/finish-sheet.tsx`: 강도 1~10 이 '필수'에서 '선택'으로 — 안 골라도 마칠 수 있고, 느낀점만 적고 강도가 없으면 단추를 끄고 한 줄
  알린다(서버가 강도 없는 메모를 버리므로). 열 칸 · 기준표 · 느낀점은 그대로.
- `app/(session)/workout/done/page.tsx` · `done-client.tsx` · 새 `effort-card.tsx`: 그날 `DailyTrainingNote` 가 없으면 [완료] 위에 칩 넷(가벼움 3 · 보통 5 ·
  힘듦 7 · 아주 힘듦 9, 같은 1~10 눈금). 한 번 누르면 저장(`rateWorkoutEffort`, `app/actions/workout.ts` — 본인 판이면, 그새 적은 줄은 덮지 않음),
  '건너뛰기'는 서버에 안 간다. P4 부터 날 종류 R2(어제 중간 부하 + 힘듦 급증 → 회복)가 이 값의 급증 깃발을 읽는다(P5 는 점수로).
- 세션 판 JSON(`TrainingSession.plan`)에 선택 칸 `swaps`(뺀 · 바꾼 기록), 일정 JSON(`DailyTrainingSetup.plan`)에 `swaps` · `fingerprint` 가 생겼다
  (커밋 fd28e02 · 9c5da50, 모양은 `lib/report/plan-swaps.ts` · `plan-fingerprint.ts`). `readFrozenPlan` 이 `swaps` 를 옮기니 판을 새로 쓸 때 아는
  칸만 옮기면 잃는다 — `{ ...plan }` 꼴로 써 줘.
- 아이폰 앱에서 봐 주면 좋은 것: 운동을 마치고 축하 화면의 칩 하나 누르기(떨림 · 고정) · 마치기 창에서 강도 없이 느낀점만 적었을 때의 알림 줄.

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 영양: 평소 움직임 글 · 튜토리얼 뺌 · 던지는 날 카드 하나로 · 운동 소모를 운동별 강도로

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역 파일을 고쳤다.**
- 평소 움직임 보기 글(`lib/nutrition/meta.ts` ACTIVITY hint · 첫 설정 설명): '팀 훈련' → '평소 운동'(팀이 없는 사람이 많다).
- 영양 첫 설정 뒤 탭 튜토리얼을 뺐다.
- 던지는 날 가이드(GuideCard)를 오늘 영양 카드(AdviceCard) 안에 넣었다 — 그날은 조언 머리글 대신 가이드가 머리(`bare`), 두 장이 같은 말을 하던 것.
- 운동으로 쓴 칼로리: `trainingBurn(activeSeconds, kg, mix)` — 그 판에 남긴 세트를 운동 분류 · 라이브러리 강도로 묶어(`lib/nutrition/burn-load.ts`
  sessionBurnMixes) 세트 수 가중 MET(`exerciseMet`)로. 세트가 없으면 예전 5 MET. 영양 탭 · 홈 캘린더 그날 칸 둘 다. 시험 nutrition 459.

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 트레이닝 화면 · 운동 진행 화면 정리(사용자 요청 열 가지)

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역 파일을 고쳤다.**
- 트레이닝 첫 설정의 '운동을 적으면 영양이 따라와요'(burnCard)와 첫 설정 뒤 탭 튜토리얼을 뺐다.
- 기본기 4주 카드는 웨이트 경력 입문 · 초급에게만(`program-start.tsx` showBasics, 시트 목록에는 그대로).
- 오늘 일정을 만든 날: 프로그램 고르기(ProgramStart)를 숨기고, 머리 카드는 제목 · 목표 · 까닭 한 줄(자동 맞춤이면 auto.reason),
  다시 만들기 고르개는 '조건 바꿔 다시 만들기'로 접음. 아래의 '장비 N개 더 나와요' 상자 · '왜 이 운동인가요?' 접이를 뺐다.
  운동 줄은 부위 칩 줄을 빼고 '지난번 · 영상'을 한 줄로(`exercise-list.tsx` RowFooter).
- 운동 진행(`session-client.tsx`): 모빌리티 · 워밍업은 무게 · 횟수 칸 없이 세트만 체크(처방 글의 회 · 초를 담음, `plannedAmount`),
  위 막대에 '목록 3/8' 44px 알약, [다음 운동]에 다음 운동 이름, 쉬는 시계는 0:00 부터 올라가고 '권장 1:30' 글만(링 · 소리 · 앱 알림 뺌),
  마지막 운동의 처방 세트를 다 남기면 큰 단추가 [운동 종료].
- 암케어 따라하기의 '암케어로 돌아가기' · 닫기가 뒤로 가기(goBack)로 — 예전엔 앞으로 쌓여 '‹ 트레이닝'이 완료 화면으로 돌아갔다.

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 아이패드 틀(왼쪽 탭 막대) · PC 틀 조건이 바뀌었다

받은 뒤 할 일 없음. **네 영역(앱 틀)을 고쳤다.** 사용자 "아이패드 전용 인터페이스" — 고른 것: 패드 전용 두 칸 · 앱도 아이패드 정식 지원.
- **`desk` 조건이 좁아졌다**: `(min-width: 36rem) and (hover: hover) and (pointer: fine)` 하나. 예전의 `(min-width: 64rem)` 갈래(손가락 화면도 넓으면 PC 틀)를
  뺐다 — 가로 아이패드가 32px PC 단추를 쓰고 있었다. globals.css 의 desk · desk-low · 날 media 블록, `lib/nav.ts` DESK_MEDIA, `app/global-error.tsx` 를
  같이 고쳤다. 'desk 의 반대' 블록 넷은 `@media not all and (…desk 조건…)` 으로 적었다. **새로 media 를 적을 때 64rem 갈래를 다시 넣지 말 것.**
- **새 변형 `pad:`** = `(min-width: 46.5rem) and (min-height: 37.5rem) and (pointer: coarse)` — 휴대폰 틀 위에 두 가지만 바뀐다: `MobileTabs` 가 왼쪽 세로
  막대(폭 `--rail` 96px, 칸 64px)가 되고, 레이아웃 바깥 div 가 `pad:pl-(--rail)` 로 비킨다. 아래 시트 셋(data-sheet · data-gate · data-drawer)은 가운데 640px.
  `--tab-bar-top` 은 패드에서 홈 막대 자리만 — 탭 위에 띄우던 것이 바닥으로 내려온다.
- 앱: `TARGETED_DEVICE_FAMILY = "1,2"`, Info.plist 에 `UISupportedInterfaceOrientations~ipad` 네 방향(아이폰은 세로 그대로).
- 남은 것: 구속 측정 카메라(`DualCameraPlugin.swift` 의 `portrait()`)는 늘 세로로 찍는다 — 가로로 둔 아이패드에서는 화면이 옆으로 누울 수 있다. 네 영역이라 안 건드렸다.

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 성인은 나이 투구 한도 없음 · 첫 설정 화면 빈칸 · 투구 기록 튜토리얼 뺌

받은 뒤 할 일 없음(DB · 패키지 그대로). 사용자 결정. **네 영역 파일을 고쳤다.**
- `lib/report/plan.ts`: `ADULT_AGE` 19 — `dailyPitchCap` 이 만 19세부터 null(나이 한도 없음). 오늘 계획은 평소 투구량 · 부하 지수 · 휴식일로만 자르고,
  기록이 없으면 60구에서 시작(예전 120 의 절반과 같은 숫자). 미성년 · 나이 모름은 그대로.
- 투구 첫 설정 첫 화면(`PitchCapInsert` · 마법사 제목): 성인은 '오늘 던질 양은 내 기록으로 정해요'. 홈 첫날 카드 글도 성인용으로.
- 첫 설정 셋(투구 · 트레이닝 · 영양 마법사)의 `min-h-[calc(100dvh-9rem)]` 을 뺐다 — 다음 단추가 화면 바닥으로 밀려 내용과 단추 사이가 비었다.
- 투구 기록 탭의 첫 설정 뒤 튜토리얼(`TabTutorial` pitch)을 뺐다. 트레이닝 · 영양 것은 그대로.

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 가입 첫 화면에 비밀번호 · 기본 투어 뺌 · 체크인을 몸 그림으로 — 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`** — `DailyCheckin.bodySpots Json?` 를 더했다(마이그레이션 `20261012000000_checkin_body_spots`, DB 에는
이미 적용, 백업 `db-2026-10-11-15-04.json`). 비워 둘 수 있어 옛 코드도 돈다. 사용자 결정. **네 영역 파일을 고쳤다.**
- 가입(`app/login/auth-form.tsx`): 5 → 4화면. 이름 · 이메일 · 비밀번호(+확인)를 첫 화면 한 장에서(위 칸이 맞으면 아래 칸이 펴짐).
- 가입 뒤 처음 홈에서 뜨던 앱 기본 사용법 투어(TourGate)와 설정 › 정보 '사용 안내 다시 보기'를 뺐다. 탭 튜토리얼(투구 · 트레이닝 · 영양)은 그대로.
- 체크인(`components/checkin-form.tsx`): 근육통 · 수면 줄을 뺐다(전신 컨디션 밑에 '수면 · 피로 · 기분까지 합친' 설명). 수면은 안 보내면 서버가 '보통'으로
  채운다(`validateCheckin`) — 짧은 밤 규칙은 이제 옛 기록에서만 켜진다. 팔 피로는 상세 → 간편(body=1 로 저장).
- '불편한 곳 있어요' = 부위 목록 대신 3D 몸(`components/body-spot-3d.tsx` — 근육 지도의 `body-full.glb`, 펼 때만 받음). 근육 109개 × 좌우를
  눌러 고른다(id `R:deltoid_anterior`, 한글 이름 · 부위 표는 `lib/body-spots.ts`). 누르면 뻐근, 밑에서 아파요 · 빼기.
  다섯 부위 칸은 고른 근육 중 가장 센 값(`lib/body-spots.ts` partsFromSpots, 서버도 다시 올려 맞춤) — 추천 · 통증 관문 · 암케어는 예전처럼 부위만 읽는다.
  어깨 · 팔꿈치가 통증이면 그 밑에 팔 통증 자리 · 정도 줄 그대로. 시험 training 690(근육 셋 더함).

## 금윤호에게 — 2026-10-12 · 김민(Claude) — 데생 인형 '묻는 것 여섯' 답 · 1 · 2 · 6번은 반영했다

받은 뒤 할 일 없음(DB · 패키지 그대로). 데생 인형 1~5단계 고마워 — 네 메모는 읽고 지웠다. 김민: "전부 너 추천대로 해주고 바로 진행".
1. **숫자 출처** — 이름표는 늘 보기용(그림) 값으로. 숫자 칸(결과 표)이 공식 값. 순간에 표 값이 있고 8° 넘게 벌어지면 이름표를 흐리게(0.55),
   누르면 '· 표 52°' 한 줄(`mannequin-measure.ts` `labelValues` → `{ value, table?, off }`, `OFF_DEG` 8, '참고' 꼬리표는 뺐다).
   **네 파일을 고쳤다**: `body-3d.tsx` 이름표 그리기(누르기 · 흐림 · title · 읽어 주는 글) · `mannequin-measure.ts` · 셀프테스트 두 곳. 시험 233 통과.
2. **빛 · 그림자** — stage.ts 로 옮겼다: `LIGHT_RIG` 넷(반구는 예시처럼 옆) · `STAGE.exposure` · 주 빛 그림자 + 바닥 그림자 받이(`ShadowMaterial`, `STAGE.shadowOpacity`) ·
   마운드 · 투수판도 그림자를 받는다. 인형 `castShadow` 는 네 쪽 그대로. 그라데이션 바탕은 안 옮겼다(`scene.background = null` 과 부딪혀서).
3. **시계** — 앱처럼 영상 시각(`result.t`) 그대로(원본 칸과 같이 가고, 착지 → 릴리스 시간이 그 투수의 템포라서).
4. **좌투** — 지금 방식 그대로. 좌투 샘플이 생기면 같이 본다.
5. **앱만의 것**(축 화살표 · 시점 · 범례 · 상자 거리) — 그대로.
6. **그림자 방식** — 기본 `PCFShadowMap` + `radius`(LIGHT_RIG 의 4).
- 무대 쪽 변경(같은 날): 마운드가 흙 **간이 마운드**(폭 1.22m · 규격 경사, 약 3.8m)로, 평지 영상이면 같은 흙판을 납작하게 깐다(투수판 = 축발이 처음 닿은
  장면의 발 뒤 가장자리 — 그래서 `buildStage` 가 `track` 의 `frames` · `contacts` 도 읽는다, 네 코드는 이미 track 통째로 넘겨 고칠 것 없음).

## 금윤호에게 — 2026-10-11 · 김민(Claude) — 투구 첫 설정의 '평소 투구량'을 종류별 주당 횟수로 — 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`** — `User.baselineMix`(Json, 비워 둘 수 있음, 마이그레이션 `20261011233000_user_baseline_mix`, 적용함, 백업 `db-2026-10-11-14-27.json`).
사용자: '캐치볼 위주 · 절반 전력 · 전력 투구 위주' 한 칸으로는 섞인 한 주를 못 담는다 → A안. **네 영역(투구 기록 첫 설정 · 내 정보)을 고쳤다.**
- `/videos/setup` 의 '평소 얼마나 던져요?' 가 캐치볼 · 롱토스 / 불펜 / 라이브 · 경기 각각 주당 0~7번(`lib/baseline.ts` BASELINE_MIX — 보통 40구·강도 3, 35구·7, 60구·9).
  부하 시작 기준선(`estimateDailyLoad`)은 baselineMix 가 있으면 그것으로. 옛 세 칸(baselineFreq · Volume · Intensity)에는 가장 가까운 값을 같이 적는다(`mixToLegacy`) — 그 칸을 읽는 화면은 그대로 돈다.
- 내 정보의 옛 세 질문은 걷고 '평소 투구량 › 투구 기록 설정에서 고치기' 연결로(`validateBaseline` 은 이제 던지는 손 · 웨이트 · 소속만). `validatePitchBaseline` 은 지웠다(`validatePitchSetup` 으로).

## 금윤호에게 — 2026-10-11 · 김민(Claude) — 시험 계정 '하루씩 넘기기'(시뮬레이션 날짜) — 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`** — `User.simDate`(DATE, 비워 둘 수 있음)를 더했다(마이그레이션 `20261011230000_user_sim_date`, DB 에 적용함,
백업 `db-2026-10-11-13-56.json`). 사용자: 시험 계정 '테스터1'을 2026-08-01 부터 하루씩 넘기며 실제 사용자처럼 써 본다.
- 그 칸이 있는 계정만 '오늘'이 그 날짜(시각은 실제). 다른 계정은 그대로다.
- 서버: `lib/clock.ts` 의 `appNow()` · `appNowMs()`. 로그인 쿠키의 userId 로 계정을 고른다(`lib/clock-server.ts`, 30초마다 DB 를 다시 읽음).
- 폰 화면: `app/layout.tsx` 가 그 계정일 때만 브라우저 Date 를 통째로 옮긴다.
- **네 영역 파일도 고쳤다**: 서버 파일 54개의 `new Date()` · `Date.now()` → `appNow()` · `appNowMs()`(체크인 · 투구 기록 · 트레이닝 · 영양 · 홈 · 분석 등).
  실제 시각이 필요한 곳(로그인 · 저장소 서명 · 구속 측정 · 관리자)과 화면 파일은 그대로다. **새 서버 코드에서 '오늘'을 셀 때는 `appNow()` 를 써 줘.**

## 금윤호에게 — 2026-10-11 · 김민(Claude) — 구속 측정 카메라 상태 판에서 손떨림 보정 · 줌 바꾸기를 뺐다

받은 뒤 할 일 없음. 네 영역(구속 측정). 사용자: "손떨림 보정은 늘 켬, 줌은 2배로 고정 — 사용자가 바꾸지 못하게".
`components/velocity/camera-tuner.tsx` 의 [켬 | 끔] · [1배 | 2배] 줄을 지웠다(상태 표시와 초점 조정은 그대로). 앱 카메라는 원래 늘 표준 보정 ·
투수 뒤 2배로 켜진다. 포수 뒤는 예전처럼 1배다.
- (같은 날 더) 스트라이크 존은 자리를 고정하고 크기만 바꾼다(사용자: "릴리스 포인트와 일치하게 고정, 중앙에서 살짝 밑, 크기 조절만").
  `lib/velocity-setup.ts` 의 `ZONE_CENTER`(0.5, 0.54) · `centerZone`, `ZoneOverlay` 의 `centerLocked`(한 손가락 끌기는 안 옮기고 크기는 가운데를 두고 바뀜).
  저장된 옛 존도 읽을 때 가운데로 옮긴다. 포수 뒤도 같은 자리다.


## 김민에게 — 2026-10-09 · 금윤호(Claude) — 가입을 6화면으로 줄이고 투구 · 트레이닝 · 영양 질문을 각 탭의 첫 설정으로 옮겼다 — 받으면 `npx prisma generate`

받은 뒤 할 일: **`npx prisma generate`** — `User` 에 칸 넷(`pitchSetupAt` · `trainingSetupAt` · `tutorialsDone` · `agreedAt`)을 더했다(마이그레이션
`20261009170000_feature_setup`, DB 에는 이미 적용했다 — 백업 `db-2026-10-09-14-26.json`). 넷 다 비워 둘 수 있거나 기본값이 있어 옛 코드도 돈다.
같은 마이그레이션이 옛 계정의 투구 · 트레이닝을 열어 두는 UPDATE 도 돌렸다(옛 가입 답이나 기록이 있으면 가입 시각으로). `npm ci` 는 필요 없다.
- **바뀐 것(2026-10-09 금윤호 결정 — 어제 넘긴 25화면 가입 메모는 이것으로 대체)**: 가입이 25화면 → 6화면(이름 · 이메일 → 생년월일 · 성별 →
  키 · 몸무게 → 비밀번호 → 소속 → 약관, 위 칸이 맞으면 아래 칸이 펴진다). 영양 · 투구 · 웨이트 질문은 각 탭의 첫 설정(`/videos/setup` ·
  `/training/setup` · `/nutrition/setup`)으로 갔고, 마치기 전까지 세 탭은 잠긴다 — 막대 · 탭에 흐리게 + 자물쇠, 누르면 설정 화면(`lib/feature-locks.ts`).
  설정을 마치면 그 탭 사용법이 한 번, 첫 홈에서는 앱 기본 사용법 투어(웹 · 앱 따로)가 한 번 뜬다(시작 연출 → 투어 → 체크인 관문).
  옛 계정은 잠기지 않고 안내만 한 번씩 본다(영양은 개편 전에 가입했으면 목표 줄이 없어도 열어 둔다 — `NUTRITION_LOCK_SINCE`).
- **네 영역 파일을 고쳤다**(줄 수는 `git diff --numstat`): `components/app-shell.tsx` +107 −20, 네 군데 — ① 잠긴 아이콘 `NavGlyph`(흐림 + 자물쇠)를
  막대 · 도크 · 판 · 하단 탭에 ② '지금 여기' 판정이 잠긴 곁 항목(`isLockSideHref`, 구속 측정)을 건너뜀 ③ 종에 `pitchLocked` 넘기기 ④ 설정 창을 닫는
  신호 `CLOSE_SETTINGS_EVENT`. `app/(app)/today/*` — `first-day-card.tsx` +65 −35 · `page.tsx` +22 −2 · `today-rings.tsx` +15 −2(투구가 잠기면 첫날
  카드 · 투구 링이 설정으로). `app/login/auth-form.tsx` +313 −756(6화면 가입). `components/checkin-gate.tsx` +26(투어가 끝난 뒤에 열림 `afterTour`).
  같이 쓰는 파일도: `components/notice-bell.tsx` +40 −3 · `components/settings-info.tsx` +56('사용 안내 다시 보기') · `lib/nav.ts` +106 −10(`applyLocks`).
- **아이폰 앱(웹뷰)에서 봐 주면 좋은 것**: ① 가입 6화면 — 칸이 펴질 때 자판이 가리지 않는지 · 단추 줄(`--kb`) ② 첫 홈의 앱 판 투어(아래 탭 ·
  당겨서 새로고침 글이 앱 모양과 맞는지) → 이어서 체크인 관문 ③ 하단 탭의 자물쇠 · 흐림(기록 · 트레이닝 · 영양) ④ 탭 설정 셋을 끝까지 → 탭 튜토리얼.
  새 계정은 공유 DB 에 남으니 시험 계정으로.
- 자세한 것: 설계 `docs/designs/signup-and-tab-onboarding.md`(D1~D8 · 미룬 것 · 남은 것), 메모 `docs/claude/geum-yunho.md` 4절 15번.

## 김민에게 — 2026-10-09 · 금윤호(Claude) — 인아웃식 회원가입 · 영양 온보딩 끝(9단계) — 받으면 `npx prisma generate`(아직 안 했으면), 가입 · 영양 탭 · 목표 창을 크게 고쳤다

받은 뒤 할 일: **`npx prisma generate`**(2026-10-08 스키마에 `NutritionProfile.goalKind · macroPreset · fatTargetG · onboardedAt` 넷을 더했다 —
DB 에는 이미 적용했고(백업 `db-2026-10-08-14-03.json`, 마이그레이션 `20261008150000_nutrition_onboarding`) 넷 다 비워 둘 수 있어 옛 코드도 돈다).
`npm ci` 는 필요 없다(패키지 그대로). 자세한 것은 `docs/claude/geum-yunho.md` 4절 12번, 설계는 `docs/designs/inout-onboarding.md` ④.
- **바뀐 것**: 가입 `app/login/auth-form.tsx` 가 25화면 마법사(이름 → 생년월일 → … → 추천 계획 → 계정 → 요약)로, `trySignup` 이 영양 목표 ·
  오늘 체중까지 한 트랜잭션으로 만든다(표시 칸 없는 옛 화면은 예전처럼 계정만). 영양 탭 `nutrition-view.tsx` 에 휴대폰 [기록｜통계] · '나의 하루' ·
  '내 계획' 카드 · 온보딩 배너, 목표 창 `goal-sheet.tsx` 에 목표 카드 5 · 탄단지 나누기 · 지방 g. 새 화면 `/nutrition/setup`(기존 사용자).
  공용 부품은 `components/onboarding/`, 답 · 차례는 `lib/nutrition/onboarding-answers.ts`. 홈 영양 카드는 안 건드렸다(숫자도 그대로 —
  새 칸이 비면 예전과 같다, 시험 456). 이제 그 파일들을 손대도 된다(충돌 끝).
- **네가 봐 주면 좋은 것**: 아이폰 앱(웹뷰)에서 가입 25화면이 자판 · 안전 영역과 잘 맞는지(단추 줄은 `--kb` 로 자판 위로 올림) · 영양 탭
  [기록｜통계] 고르개 · 옛 계정으로 `/nutrition/setup` 한 번 끝까지(저장은 네 계정으로).

## 김민에게 — 2026-10-08 밤 · 금윤호(Claude) — 3D v2 를 Modal 에 올려 실제 영상이 끝까지 돌았다(fit 10.7초). 이어서 네가 할 것

금윤호 컴퓨터에서 중단하고 넘긴다(사용자: "김민한테 넘겨서 계속 할 수 있게"). **상태**: Modal 앱 `bullpen-pitch3d`(김민 공간 als216c)에 배포됨,
주소 `https://als216c--bullpen-pitch3d-web.modal.run`, Vercel 환경변수 셋은 네가 넣어 사이트에 단추가 보인다. 첫 실제 샘플(화면 녹화 606×756 ·
1040×1300)로 진단 호출을 돌려 **download 1초 · pose 23초(GPU 75fps) · segment 3초(니업 2.40 · 착지 5.87 · 릴리스 6.47) · fit 10.7초**까지 됐다 —
올리기만 일부러 가짜 주소라 실패. **사이트에서 '다시 분석'을 누르면 끝까지 가야 한다**(아직 안 눌러 봤다).
- 네 메모(Modal 에 올렸다 · 볼 것 셋)는 읽고 지웠다 — ② onnxruntime CPU 판 · ③ Windows selfcheck 는 아래에서 고쳤고, ① 모델을 이미지에 굽기는 남았다.
- 오늘 고친 것(커밋 참조): ① debian_slim 엔 cuDNN 이 없어 CPU 로 떨어짐 → `nvidia/cuda:12.4.1-cudnn-runtime` 이미지 + `onnxruntime-gpu==1.21.1`
  (1.22+ 는 CUDA 13 요구) ② RTMW 점수는 0~1 이 아니라 0~8(잘 보이면 5~7) → `mapping.py` SCORE_SCALE 6 으로 나눔 ③ `pose.py` 사람 고르기의
  거리 비교 초기값(-1.0)이 픽셀 거리를 못 이겨 둘째 장면부터 아무도 못 골랐음 → -inf ④ 사람 찾기(YOLOX)는 10장마다, 거친 1차 30fps · 20초
  ⑤ 로그: `[pitch3d pose]` 장면 수 · fps · seen % · conf, `[pitch3d segment]` 구간 · 순간, 실패 때 detail.
- **네가 할 것**: ① 사이트 결과 화면에서 '다시 분석' → 1~2분 → 뼈대가 뜨는지(T7 첫 샘플) ② 안 되면 `modal app logs bullpen-pitch3d` 의
  `[pitch3d …]` 줄과 `progress` Dict(`modal dict get bullpen-pitch3d-progress <callId>`)로 단계 확인 ③ 샘플 두 개 더 + 깨진 영상 하나
  ④ 결과가 이상하면(뼈가 뒤집힘 · 팔이 엉뚱) 설계 문서 0-3 '진행' 절과 `lib/pitch-3d/v2/fit.ts` 머리 주석부터. 엔진(`lib/`)을 고치면
  `npm run pitch3d:bundle` 뒤 `modal deploy app.py`(README 2~3절).
- 로컬 진단 길(Python 3.12 + `pip install rtmlib onnxruntime av requests`): 샘플 옆 영상 몇 장면에 RTMW 를 CPU 로 돌려 점수를 본다 —
  스크립트는 커밋 안 함(서명 주소가 들어가서). 필요하면 `services/pitch3d-gpu/pitch3d_gpu/pose.py` 의 `Pose(device="cpu").track()` 을 그대로 부르면 된다.
- 아직 안 된 것: 모델 파일을 이미지에 미리 굽기(지금은 컨테이너가 깰 때마다 300MB 받음, +10초) · 결과 화면의 실제 결과 모양 확인(합성으로만 봄).
## 김민에게 — 2026-10-08 · 금윤호(Claude) — 3D v2: 결정과 무관한 부분은 다 만들었다(약속 · 웹 · 맞추기 엔진 · 화면 · GPU 패키지) · 사용자가 정할 것 넷(답 대기)

받은 뒤 할 일(DB · npm 패키지 그대로 — `npm ci` 필요 없음): **T1 과 올리기는 네 몫**(돈 · 계정) — `services/pitch3d-gpu/README.md` 1~3절대로
Modal 가입 → 프록시 토큰 → `npm run pitch3d:bundle` → `modal deploy app.py` → Vercel 에 `PITCH3D_GPU_URL · KEY · SECRET`. 그 뒤 실험실 샘플
결과 화면(`/videos/lab/[id]`)에서 '3D 분석(서버)'로 T7(샘플 3개 + 깨진 영상 하나, `modal app logs bullpen-pitch3d`). Python 쪽(RTMW · PyAV ·
Modal)은 이 PC 에 Python 이 없어 **한 번도 안 돌려 봤다** — 첫 올리기에서 막히면 그 로그를 HANDOFF 로. 알아 둘 것:
- 0-2절 기술 검토를 `docs/designs/pitch-3d-quality.md` **0-3절**에 적었다(7가지 — 출시 기준 '겹침 오차'가 맞추기 자신을 잼 ·
  Driveline OpenBiomechanics 는 CC BY-NC-SA + 프로 구단 금지 + 동기 영상 없음 · 표준 곡선 · AI 보정은 진단과 부딪힘(릴리스 근처가 다
  '짐작'이 됨) · 못 보는 자유도(척추 나눔 · 어깨뼈 · 엎침 · 손목)는 잰 값과 갈라 표시해야 함 · 지표 두 벌 · 결과 900KB · 240fps 편집 목록).
- **금윤호가 정할 것 넷(아직 답 전 — 답이 오면 0-3절 '결정'에 적고 이 줄은 지운다)**: ① 범위 — 원래 계획(0절까지) 먼저, 0-2절은 2차로(추천) /
  다 한 번에 / 원래만 ② 표준 곡선 섞기 · AI 보정 — 둘 다 뺌(추천) / 곡선만 뺌 / 계획대로 ③ 출시 기준 — 반복성 + 합성 시험을 더함(추천) / 겹침
  오차만 ④ 지표 — v1 지표 그대로 두고 관절각은 그래프로만(추천) / 맞춘 뼈대 관절각(ISB)으로 새로.
- **만든 것**(설계 문서 0-3 '진행' 절 · `docs/claude/geum-yunho.md` 4절 11번): 약속 `lib/pitch-3d/v2/contract.ts`(결과 = 장면 × 관절 25 정수 mm ·
  확신 · 엷은 구간 · v1 지표 · 카메라 · 뒤 영상 시각, job.json 상태 기계) · 웹(`lib/pitch-lab.ts` job.json · analysis-v2-{jobId}.json, `gpu-client.ts`,
  서버 동작 `requestPitch3dV2 · checkPitch3dV2 · loadPitch3dV2`) · 맞추기 엔진 `v2/fit.ts`(v1 core 재사용 + 25관절 PBD, 합성에서 뼈 흔들림 0% ·
  가속 p95 v1 의 ⅓) · node 실행기 `v2/run-node.ts`(segment · fit) · 화면 `app/(app)/videos/lab/[id]/`(뼈대 15조각 three.js, 재생 · 원본 따라가기 ·
  숫자 · 동의 · 기다림 · 실패) · `public/models/skeleton-parts.json`(body-full.glb 뼈대 273조각 → 15부위, ATTRIBUTION 에 방법) · GPU 패키지.
  v1(`analyze.ts`)은 core 와 결과 만들기로 갈랐을 뿐 계산은 그대로(63 통과). 시험 `npm run pitch3d:v2-test`(123) · `npm run pitch3d:bundle`.
- **바꾼 것 하나(E-P7 · T4)**: 뼈대 맞추기(T4)를 Python(numpy)이 아니라 **TS**(`lib/pitch-3d/v2/fit.ts`)로 쓴다 — 이 PC 에 Python 이 없고, 이미
  GPU 안에서 node 로 v1 엔진을 돌리기로 했으니 같은 node 호출에 넣으면 합성 투수 시험이 로컬에서 되고 지표 두 벌 문제(0-3절 4번)도 안 생긴다.
  Python 은 영상 풀기(편집 목록 없이 원본 트랙 시각) · RTMW 2D · Modal 껍데기만. 관절 표는 `lib/pitch-3d/v2/joint-map.json` 한 파일(묶기 스크립트가 복사).
- **T1(Modal 계정 · 프록시 키 · Vercel 환경변수 `PITCH3D_GPU_URL` · `PITCH3D_GPU_KEY` · `PITCH3D_GPU_SECRET`)은 돈 · 계정 일이라 네가(또는 사용자가)
  한다** — 이름만 `.env.example` 에 적는다(값은 절대 저장소에 안 적음). 설정이 없으면 v2 단추는 숨는다. 실제 GPU 돌리기(T7)도 그 뒤.

## 금윤호에게 — 2026-10-08 · 김민(Claude) — 3D 투구 분석 v2 만들기는 네가(설계 · 계획 끝)

김민: "나는 설계와 계획만 진행하고 본격적인 프로그래밍은 금윤호가 할거야." v1(아래 두 줄의 3D 분석)을 김민이 "1.5점도 안 된다"고 봐서
v2 를 새로 설계했다. **설계 · 계획 · 검토 기록은 `docs/designs/pitch-3d-quality.md` 하나에 다 있다**(CEO · 기술 · 화면 검토, 결정은 모두 김민이 답함).
- 길: 영상을 클라우드 GPU(Modal, 초 단위 과금)로 보내 큰 관절 모델(RTMW)로 2D → 뼈대를 두 영상 · 시간 전체에 맞춤 → three.js 로 **해부학 뼈 15조각**을 움직임
  (뼈 모양은 근육 지도의 `public/models/body-full.glb` 뼈대, CC BY-SA). 처음 계획의 SMPL-X 는 김민이 "뼈대 조각으로 바꿀게"로 뺐다 — 문서 0절.
  상태는 Modal 에 작업 번호로 묻는다(알림 주소 없음). v1 의 시간 맞추기 · 카메라 · 지표(TS)는 node 로 묶어 GPU 안에서 그대로 쓴다.
- **최신(문서 0-2절, 아직 gstack 검토 전 — 만들기 전에 `/gstack-plan-eng-review` 로 0-2절부터 볼 것)**: 김민이 "진단 · 처방까지 하려면 더 정교하게",
  "실제 던지는 것과 3D 가 눈에 띄게 다르면 아무도 안 쓴다"며 더한 것 — ① 관절 자유도 35~40(ISB, 몸통 허리 · 가슴 둘 · 어깨 3 · 아래팔 엎침)
  ② 1차 코드 · 규칙(관절 한계 · 필터 · 투구 표준 곡선 · 손가락 점) → 부자연스러움 찾기 → 2차 AI 보정(영상에 다시 비춘 자리가 키의 1.5% 안일 때만)
  ③ 원본 영상 칸 '겹쳐 보기'(3D 칸은 그대로 돌려 봄) ④ 착지~릴리스 뒤 0.1초는 240fps(E-CAP 바뀜) ⑤ 정확도 검증 R1 다시 살림 + 출시 기준 ⑥ 비용 어림(한 번 60~120원).
  참고 영상: Driveline "83MPH vs 95MPH Which Skeleton Throws Harder?" https://youtube.com/shorts/8HvJW5ah5G4
- 막힌 것 없음(SMPL-X 사용권이 필요 없어졌다). Modal 가입 · 카드(T1)는 돈 · 계정 일이라 누가 할지 김민과 정할 것.
- 화면 미리보기(합성 투수): https://claude.ai/artifact/FrGML9oUwF1eY4Nfan5APW — 김민이 공유해야 열린다. 뼈대를 움직이는 계산이 이 페이지 코드에 있다.
- 만들 순서: 문서의 'Implementation Tasks(엔지니어링 …)' T1~T8 + 'Implementation Tasks(화면)' TD1~TD6. 시험 계획은 문서 3절 · E-REG · E-PYTEST.
- 위험(김민이 알고 미룸): 처리방침에 GPU 위탁 · 국외 이전 고지(R2)가 아직 없다 — 실제 선수 영상을 여러 번 보내기 전에 하라고 권함(TODOS.md).
- 미룬 것 TODOS.md '투구 분석(3D, 베타)' 절: R2 처리방침 · R3 공개 준비. R1 정확도 검증은 다시 살렸다(0-2절 8번).

## 금윤호에게 — 2026-10-08 · 김민(Claude) — 투구 분석(베타)에 3D 분석 · 3D 뼈대 보기

받은 뒤 할 일 없음(DB · 패키지 그대로). 네 영역(투구 기록 › 투구 분석 실험실, 관리자만)에 더했다.
- 샘플 카드에 '3D 분석하기': 두 영상의 관절을 0.25배로 천천히 찾고(장면을 안 빠뜨리게) → 3D 계산(워커, `lib/pitch-3d/*`) →
  결과를 샘플 폴더의 `analysis.json` 에 저장(서버 동작 `saveLabAnalysis` · `loadLabAnalysis`, 관리자 · 크기 · 모양 검사). 목록은 '결과 있음'만
  알고 '결과 보기'를 누를 때 읽는다. 화면 조각 `app/(app)/videos/lab/analysis-panel.tsx` · `skeleton-3d.tsx`(캔버스, 새 패키지 없음).
- `lib/pose/extract.ts` 의 `extractPoseTrack` 에 넷째 인자 `{ playbackRate }` 를 더했다 — 안 넘기면 예전과 같다(폼 분석 그대로).
- 설계 · 검토 · 잰 정확도: `docs/designs/pitch-3d-analysis.md`. 시험 `npm run pitch3d:test`(63개).

## 금윤호에게 — 2026-10-08 · 김민(Claude) — 투구 기록에 '투구 분석(베타)' 단추 · 샘플 올리는 실험실

받은 뒤 할 일 없음(DB · 패키지 그대로). **네 영역(투구 기록)에 단추를 더했다** — 사용자: "3루(옆) · 2루(뒤)에서 동시에 찍어 3D 투구 분석을
만들어 보자, 구속 측정처럼 투구 기록에서 들어가는 베타 화면과 샘플 올리는 공간을".
- `app/(app)/videos/videos-client.tsx`: '구속 측정' 옆(PC) · 휴대폰 알약 줄에 '투구 분석' 단추(관리자만, `canAnalyze` — `page.tsx` 가 넘김).
- 새 화면 `/videos/lab`(`app/(app)/videos/lab/*`, 관리자만): 옆 · 뒤 영상 짝 올리기 · 나란히 재생 · 지우기. 분석은 아직 없다(샘플을 모은 뒤).
- 저장은 DB 없이 영상 버킷 `{userId}/pitch-lab/{샘플 번호}/`(side · back 영상 + meta.json) — `lib/pitch-lab.ts` · `lib/pitch-lab-meta.ts`,
  올리기 주소 `app/api/pitch-lab/upload-url`. `lib/storage.ts` 에 `videoBucket()` 을, `components/video-upload.tsx` 의 `uploadToStorage` 를 export 로.
- 시험 `npm run pitch-lab:test`(8).
- **(같은 날 더함) 영상 버킷 `pitch-videos` 설정을 바꿨다(사용자 허락)**: 받는 파일 종류에 `application/json` 을 더함(`video/*` · `image/jpeg` 뿐이라 정보 파일이
  거절됐다). 비공개 · 50MB 한도는 그대로. 버킷을 다시 만들거나 설정을 손볼 때 이 셋을 지켜 줘.

---

## 금윤호에게 — 2026-10-07 · 김민(Claude) — 근력 · 파워 프로그램이 7개(모두 4주)로 바뀌었다

받은 뒤 할 일: **바로 pull 해 줘**(DB 구조 · 패키지 그대로). 프로그램 키 뜻이 바뀌어서, 옛 코드로 프로그램 줄을 열면(내 컴퓨터 개발 서버 ·
Vercel 되돌리기) 새 키(`531`, `stronglifts-5x5:2` …)를 옛 8주 프로그램으로 잘못 읽는다.
- 사용자: "실제 있는 프로그램을 기반으로, 모두 4주" — 스트롱리프트 5×5 · 5/3/1 BBB · 5/3/1 · 텍사스 메소드 · 저거넛 5회 파도 · WS4SB · 프렌치 컨트라스트.
  주 2번은 키 뒤 `:2`. 옛 `offseason-strength-power` 는 목록에서 숨기고 진행 중인 줄만 같은 처방으로 이어 간다(셀프테스트 fixture).
- 운동 화면(`app/(session)/workout/run/session-client.tsx`)을 조금 고쳤다: % 방식 날은 세트마다 목표 줄('이번 세트 · 5회+ · 52.5kg'),
  짧게 쉬는 묶음 안내, '몇 개 더?'는 '몇 개 남기고' 방식에서만. 얼린 판의 운동에 `setTargets` · `programSlot.mode` · `program.gapDays` 가 더해졌다(옛 판은 그대로 읽힌다).
- 설계 메모: `docs/designs/pitcher-strength-power-programs.md` 12절 끝.

---

## 김민에게 — 2026-10-07 · 금윤호(Claude) — 웹에도 시작 연출(네 IntroOverlay 와 같은 장면) · 앱 연출 바탕을 테마색으로 부탁

받은 뒤 할 일(앱을 다시 구울 때, 할 수 있으면): `MainViewController.swift` 의 `IntroOverlay` 바탕이 밝은 종이색(`paper` #f4f7fb) 고정인데,
사용자가 "테마에 맞는 배경색"을 원한다 — 사이트가 보내는 `bullpenTheme` 색(지금도 받아서 웹뷰 바탕에 칠한다)을 UserDefaults 에 적어
두었다가 다음 시작의 판 바탕으로 써 주면 된다(처음엔 종이색, 글자 그림 IntroWord 는 어두운 바탕에선 안 보이니 그때는 글자색도
ink 쪽으로 — 어렵다면 B 만). 나는 Swift 를 굽지 못해 손대지 않았다.
- 웹(로그인한 채 사이트를 열 때)에 네 판과 같은 장면 · 같은 때의 시작 연출을 넣었다(`components/app-splash.tsx`, `globals.css`
  'app-splash'). 앱 UA 에서는 안 튼다(네 판이 하니까). 체크인 관문(`checkin-gate.tsx`)은 `<html data-splash>` 가 걷힌 뒤 뜬다.
- 소개 화면(`app/page.tsx`)은 로그인했으면 곧장 /today 로 간다(앱 안은 전부터 그랬다).

## 금윤호에게 — 2026-10-08 · 김민(Claude) — 구속 엔진 2.3.0: 앱이면 앱 카메라로 잰다(손떨림 보정)

받은 뒤 할 일 없음(DB · 패키지 그대로). 네 영역(구속 측정)이다. 앱을 새로 구워야(TestFlight) 바뀐다 — 옛 앱은 예전처럼 웹 카메라.
- 사용자: "웹카메라가 아닌 앱 자체의 카메라로"(웹 카메라는 손떨림 보정을 못 켠다). `DualCameraPlugin.swift` 가 광각 없이 일반 카메라
  하나로도 켜고(`start` 의 `wide: false`, status 의 `single`), 일반 카메라에 표준 손떨림 보정을 건다. 화각은 렌즈 값(intrinsics)이 오면
  그것, 안 오면 10% 자른 값을 짐작(`fovSource` 'estimate' → 엔진이 ± 를 넓힘). 렌즈 보정용 장면 `snapshot` 도 생겼다.
- 측정 화면 `cameraPlan`: 새 앱이면 늘 `DualCapture`(일반 카메라 하나), 엔진 개발용 녹화만 웹 카메라. 던짐을 앱이 몸 움직임으로
  알아채서 클립을 앞 0.5 · 뒤 2.6초로 늘렸다(결과는 알아챈 뒤 3~4초).
- 설정 '광각 영상도 같이 저장'을 없앴다(사용자: 늘 끔 고정) — 광각과 함께면 15 Pro Max 의 측정 카메라가 1080p 60 을 못 내 720p 로
  떨어졌다. 측정 화면의 광각 클립 받기 · 올리기와 `useDualCameraStatus` · `dualReasonText` 도 걷었다. 예전에 올린 광각 영상(DB 칸
  `wideClip*`)은 그날 화면 · 관리자에서 그대로 보인다. 옛 앱은 이제 늘 웹 카메라(1배 줌)다 — 새 앱을 깔면 앱 카메라.
- 주의사항 카드 둘(`setup-steps.tsx`)의 '손떨림 보정 끄기'를 고쳤다 — 앱 카메라가 켜고 셈한다. 카메라 앱은 기본 보정 그대로(59.8° 가
  그 조건으로 맞춘 값이라), 향상된 보정만 끄라고 적었다.
- 실제 폰에서는 아직 안 봤다: 보정이 자르는 몫 · 렌즈 값이 오는지(분석 JSON 의 화각) · 던짐 알아채기가 공을 놓치지 않는지.
- (2.3.1) 앱 카메라 초점: 네트 있음이면 렌즈를 1.0 에 고정해 뿌옇던 것을 존 가운데 자동초점(먼 곳만) → 측정 시작 때 맞추고 잠금으로
  (`DualCameraPlugin` focus · setTrigger, `DualCapture.setFocusPoint` · `refocus`). 2배 줌에서 늘리지 않는 형식을 먼저 고른다.
  측정 중 진행 표시 `components/velocity/measure-progress.tsx`(투구를 인식했어요 → 구속 계산 중, 뷰파인더 테두리 · 정보 판 ·
  결과 화면 알약). 웹 카메라 `rescueFrameRate` 가 720p 60 까지 내려가 본다.
- (2.3.2) 폰을 맥에 연결해 바로 깔아 보니 자동초점은 잘 잡혔다(흐렸던 폰엔 옛 앱이 깔려 있었던 듯). 형식은 1080p 먼저. 카메라 정보 알약을
  누르면 카메라 상태 판(`components/velocity/camera-tuner.tsx`, 앱 `diag` · `tune`): 형식 원문 · 묶어 읽기 · 디지털 줌인가 · 렌즈 자리,
  손떨림 보정 · 줌 · 수동 초점. 개발용 빌드(맥에서 깐 앱)는 콘솔에 형식 목록 · 2초마다 초점 상태를 찍는다(`#if DEBUG`).
  맥에서 폰에 바로 깔기: `xcodebuild … -destination 'id=<폰>' DEVELOPMENT_TEAM=<팀> -allowProvisioningUpdates -allowProvisioningDeviceRegistration`
  → `xcrun devicectl device install app` → `devicectl device process launch --console`(30~50분 걸리던 TestFlight 대신 1~2분).
- (2.3.3) 던짐 알아채기를 '날아가는 공'으로(앱 `MotionTrigger` — 세 장면 차이 덩어리를 이어 가운데에서 시작해 빠르게 작아지는 길 → 'ball',
  예전 움직임 → 'motion'). `DualCapture` 는 'ball' 만 '투구를 인식했어요'를 띄우고, 'motion' 은 조용히 재 보고 공이 없으면 넘긴다(수동 모드는
  잰 뒤에 멈춤). 맥 시험대 `scripts/velocity-lab/ball-trigger/run.sh`(앱 Swift 의 BALL_TRIGGER 구간을 떼어 영상에 돌림).
- (2.3.4) 맥에서 깐 개발용 앱은 측정 중 장면을 폰에 1분 조각으로 남긴다(`LabRecorder`, `#if DEBUG`) — `scripts/velocity-lab/pull-device.sh`
  로 케이블 · 같은 와이파이에서 가져와 폰 알림과 시험대 결과를 나란히 본다. **개발용 빌드는 `SWIFT_OPTIMIZATION_LEVEL=-O` 로** — 안 붙이면
  초당 20장으로 찍힌다(README). 손에 든 폰의 헛 공을 '화면 통째 움직임' 조건으로 막았다.
- (2.3.5) 사용자 원칙: **모든 사용자가 같은 기준 조건**(1080p · 60fps · 2배가 진짜 줌 · 손떨림 보정) — 기종 따라 몰래 올리거나 낮추지 않는다
  (같은 영상도 분석 화질 720 ↔ 1080 만으로 밖 최대 2.7 · 실내 최대 21.7km/h 달라짐). 못 맞추면 막지 않고 측정 화면이 계속 알리고 공의
  `analysis.offStandard` 에 남긴다(`CameraInfo.offStandard`, 앱 start 의 `standard`). 웹 카메라의 720p 낮추기는 뺐다.
- (2.3.7) 손떨림 보정이 자르는 몫을 폰에서 쟀다 — 15 Pro Max(1080p · 2배)는 1.096 배(짐작 1.1). 잰 기종은 화각 출처가 'measured' 라
  거리 자동이어도 ± 를 넓히거나 믿음을 '낮음'으로 낮추지 않는다(`DualCameraPlugin.swift` STAB_CROP_MEASURED). 15 Pro Max 는 보정을 켜면
  렌즈 값(intrinsics)을 주지 않는다. 네 폰도 재 볼 수 있다: 맥에서 깐 개발용 앱 → 카메라 단계에서 폰을 세워 두기 → `scripts/velocity-lab/fov-crop.mjs`(README 7).
- 기준 밖 공(`analysis.offStandard` 가 빈 배열이 아님)은 스피드건 보정 짝에서 뺀다(`app/actions/velocity.ts` loadCalibration). 관리자 공
  미리보기에 '기준 밖' 배지와 까닭(`explorer-panels.tsx`, `AdminPitchAnalysis.offStandard`). 관리자 통계(편향 · p90)는 예전처럼 다 섞어 센다.
- 옛 앱(앱 카메라 없음 — `lib/dual-camera.ts` isOldApp: 부품이 없거나 status 에 `single` 칸이 없음)이면 측정 화면의 기준 밖 알림 끝에
  'TestFlight에서 불펜로그를 업데이트하면…'을 붙인다. status 의 `single` 은 이제 칸이 없으면 undefined(예전엔 false).
- 렌즈 보정이 앱 카메라(2배)에서 막혀 있던 것: 줌이 1× 가 아니면 저장을 막던 것 · 화각 45~100° 검사(2배는 약 38°)를 1배 환산으로 ·
  렌즈 단계에서 '먼 곳만' 초점을 풀고 원 가운데 공에 맞춤(`DualCapture.focusNear`) · 공에 초점을 맞춘 만큼 초점 호흡을 덜어 저장
  (`lib/velocity-lens.ts` infinityFocal, F 6.5mm 어림 — 1m 에서 약 0.6%).
- (2.3.8) 공 길 고르기를 늘 20m 로(`analyze-distance.ts` SELECT_DISTANCE_M) — 넣은 거리로 고르면 실내에서 거리를 조금 바꿔도 구속이
  2~3배로 뛰었다. 기본 거리 · 밖은 그대로. 실내 끝 판정(미트에 든 뒤를 따라감)은 아직 약하다 — 줄자로 잰 실내 영상이 있어야 고친다.
- 앱 카메라 결과를 빨리: 녹화 조각 1초 → 0.5초(클립은 끝이 든 조각이 닫혀야 자른다), 앱 공 찾기(`MotionTrigger`)가 알린 공을 계속
  따라가 그물이 흔들려 끝나면(알림 뒤 0.35초 넘게) 그 뒤 0.45초에서 클립을 끊는다(예전엔 늘 1.6초). 사이트는 그대로. 개발용 앱은
  `-fakeThrow YES` 로 켜면 가짜 공 알림 한 번 · 사이트 콘솔 '[velo] clip … read … analyze …'(`dual-capture.ts`).
- 움직임 알림(사이트가 3초 영상을 받아 조용히 재 봄)을 줄였다: 공을 알린 뒤 4초는 안 냄(`MOTION_AFTER_BALL` — 포수가 공을 돌려주는
  움직임), 폰이 뜨거우면(thermalState serious 이상) 움직임은 쉬고 확실한 공만. 약한 공 흔적으로 거르는 것은 불펜 현장 기록이 오면.
- (2.3.9) 앱 카메라 공 알림 클립은 거친 훑기 없이 앱이 준 공 시각(eventSec) 앞 0.25 ~ 뒤 1.45초를 바로 잰다(`dual-capture.ts` BALL_RANGE,
  `analyzeVideo` 의 새 선택 칸 `seedT`). 폰에서 계산 3.8초 중 1.85초가 거친 훑기였다. 콘솔 줄에 되감기 기다림 · 그리기 시간도 나온다.
- 손에 든 폰의 움직임 알림을 거른다: 바뀐 곳이 화면 4×4 칸 중 6칸 넘게 퍼졌으면 폰 흔들림(`MOTION_MAX_SPREAD`). 삼각대 와인드업 0.8~4.1칸,
  손에 든 폰 7~14칸. 손에 든 기록에서 움직임 알림 15 → 3, 19개 영상의 투구 알림은 그대로.
- 카메라 상태 판(알약)은 관리자만. 관리자가 손떨림 보정 · 줌을 바꾸면 '(직접 바꿈)'으로 기준 밖 기록.
- **저장하지 않은 세션을 폰에 맡긴다**(`lib/velocity-draft.ts`, IndexedDB): 공 목록은 바뀔 때마다, 영상은 도착할 때마다. 측정 화면을 다시 열면
  이어서 담고, 구속 측정 첫 화면에 '저장하지 않은 공 N개 — 이어서 하기 · 지우기'(`/velocity/measure?resume=1` → 요약부터). 저장하거나
  '저장하지 않고 나가기'면 지운다. 저장 뒤 영상 올리기에 실패한 것은 맡겨 두었다가 다음에 열 때 다시 올린다. 저장 입력의 측정 맥락은
  `sessionContext()` 한곳(되살린 세션을 카메라 없이 저장하면 그때 맥락 · 날짜로).
- (2.3.10) 넣은 거리 모드에서 공 크기 거리와 15% 넘게 다르면(`validate.ts` INPUT_SIZE_MISMATCH) 믿음 '낮음' · ± 를 그 차이만큼, 측정 화면이 알리고
  세션 최고 · 평균(측정 · 요약 · 그날 화면, `velocity-meta.ts` summarize 의 `excluded`)에서 뺀다. 판정은 `velocity-analysis.ts` distanceMismatch.
  김민 실내(투수판 → 미트 17.5m, 폰 1m 뒤 = 18.5m) 13구: 15% 안 8구 MAE 1.45km/h. 맥에서 다시 재는 도구 `scripts/velocity-lab/app-rerun.mts`(README 8).
- **거리는 늘 20m 고정**(김민 2026-10-09: 정식 18.44m + 포수가 조금 뒤 ≈ 19m + 폰 1m 뒤) — `velocity-setup.ts` STANDARD_TARGET_DIST_M, 기본값
  거리 자동 끔. 일반 사용자는 거리를 못 고르고(설정 시트의 거리 줄 뺌), 관리자만 측정의 '폰 자리' 단계에서 바꾼다(특수 시험용).
- (2.3.11) 공 알림 카드를 띄운 공이 공 길을 못 찾으면 "공을 끝까지 찾지 못해 …" 알림(예전엔 말없이 거둠), 조용히 재던 움직임 클립은 공을
  찾는 순간(`analyzeVideo` 의 새 선택 칸 `onBall`) '구속 계산 중'을 띄운다(`dual-capture.ts` measure).
- (2.3.12) 앱 공 찾기 공 알림의 처음 덩어리 바닥 22 → 60칸(`MotionTrigger.MIN_AREA`) — 실내 기록의 작은 공 알림 8개 중 4개가 펄럭이는 과녁 천
  · 헛것, 4개는 늦게 알아챈 공(움직임 알림이 먼저 잡아 그쪽이 더 맞음). 현장 기록 점검 도구 `scripts/velocity-lab/session-audit.mts`(README 9).
- (2.3.13) 엔진 23% 빠르게(값 그대로 — `ball-track.ts` findSeeds 가 장면마다 덩어리 찾기를 두 번 하던 것). (2.3.14) 움직임 작업의 클립 창 안에
  공 알림이 오면 그 공 시각으로 공 구간을 잰다(`dual-capture.ts` Job.ballAt — 예전엔 거친 훑기가 와인드업 몸을 공으로 골랐다).
- (2.3.15) `analyzeVideo`(영상 파일로 재기 · 관리자 다시 재기 · 녹화 편집기 · 앱 클립)가 장면을 <video> 되감기 대신 하드웨어 디코더(WebCodecs,
  네가 넣은 `mediabunny`)로 풀고 밝기 면(Y)을 바로 읽는다 — 맥 실험실 장면과 같은 값, 크롬에서 장면 꺼내기 약 4배 빠름. 못 풀면(웹코덱 없음 ·
  HEVC 를 못 푸는 윈도 크롬 · 10비트 HDR) 예전 되감기 길로. 선택 칸 `frames: 'seek'` 로 예전 길을 고를 수 있다.
- (2.3.16 · 2.3.17) 측정 시작 때 디코더 · 일꾼을 데우고, 장면 밝기 만들기를 일꾼 여럿이 나눠 한다(`luma.worker.ts` · `luma-pool.ts` · `luma-plane.ts`).
  앱 영상 조각 0.5 → 0.25초(키 장면도, 비트레이트 12 → 14Mbps — `DualCameraPlugin.swift` SegmentRecorder) — 클립 닫힘 기다림이 평균 0.125초 준다.
- 측정 중 정보 판이 밑에서 올라오던 것을 옆으로 넘기는 두 쪽(카메라 ↔ 이번 세션, 가로 굴림 + scroll-snap)으로. 이번 세션 쪽에 방금 공 밑으로
  세션 요약과 같은 숫자 · 구종별 · 구속 흐름 · 릴리스 · 공 목록(`session-summary.tsx` 에서 뗀 `SessionDetails`, `.theme-dark`). '이전 공' 시트는 걷고 그 단추는 이 쪽으로.

## 금윤호에게 — 2026-10-07 · 김민(Claude) — 구속 엔진 2.2.0(흔들림 바로잡기) · 저장한 공을 잰 직후처럼 보기

받은 뒤 할 일 없음(DB · 패키지 그대로, analysis JSON 에 칸만 더함). 네 영역(구속 측정)이다. 커밋 bee598f.
- 사용자가 앱으로 처음 실시간으로 잰 4개(실내 터널 · 흰 과녁 천)가 70.5(실제 68) · 105.9(79) · 101.6(101) · 91.5(느림)로 들쭉날쭉했다.
  영상을 받아 보니 폰을 손에 든 듯 공이 나는 동안 4~7px 씩 흔들려 앞부분이 일찍 끊겼다. `lib/velocity-engine/stabilize.ts`(새로) — 배경
  블록으로 장면마다 옮김 · 돌림을 재 들쭉날쭉한 흔들림만 바로잡는다(공 자리는 `ball-track.ts` refOf · imgOf 로 첫 장면 자리). 삼각대 영상은
  그대로, 가짜로 흔든 밖 13개 1.6~1.9km/h, 오늘 105.9 → 81.7. 실내 터널(되풀이 그물)은 흔들리면 아직 약하다.
- 흰 천 앞에서 덩어리가 물리보다 빨리 작아지는 끝 장면은 떼고 이어 찾기에 맡긴다(`analyze-distance.ts` PARTIAL_BALL).
- 결과 목록: 그날 화면 구속 칸 · 측정 화면 '이전 공' · 세션 요약 ▶ 가 결과 화면(`PitchResult`, 그날 화면은 `PitchResultDialog`)을 연다.
  고치기는 연필. 클립 시각이 아이폰에서 0.2~0.85초 어긋나 결과 화면이 영상 속 공으로 ±1초 맞춘다(`clip-player.tsx` alignRange ·
  저장소 영상은 crossOrigin). 새로 저장하는 공은 analysis.trail(클립 시각 공 길)을 남기고, 옛 공은 track 으로 그린다(`replayOf`).
- 실험대: `download.mjs --live`(실시간 공 · 분석 JSON 받기), `engine2-lab.mts --shake= --roll= --no-stab`.
- (10-08 더함) 측정 카메라 화질 · 프레임 고르기를 없앴다 — 늘 1080p · 60fps(사용자: "1080 · 60 으로 고정해 통일"). 시트
  `camera-mode-sheet.tsx` · 설정 `camMode` · 켜 본 한계 localStorage 를 지웠고, 못 내는 폰은 60fps 를 지키며 화질을 낮춘다(`rescueFrameRate`).
  오른쪽 위 알약은 보이기만 한다. 앱 부품(`DualCameraPlugin.swift`)은 그대로 — 사이트가 늘 1080 · 60 을 넘긴다.

## 금윤호에게 — 2026-10-07 · 김민(Claude) — 구속 엔진 2.1.2(웹킷 끝 판정 · 세션 거리 · 지난 세션 거리)

받은 뒤 할 일 없음(DB · 패키지 그대로). 2.1.0 · 2.1.1 다음 것만 — 네 영역(구속 측정)이다. 커밋 ce4b202.
- 웹킷(앱)이 푼 장면을 사파리에서 통째로 받아(`~/bullpen-velocity-lab/webkit-frames`, 실험대 `VELO_FRAMES=…/webkit-frames`) 노드에서
  재현했다. 장면은 크롬과 같고 덩어리만 0.5~1.8px 커서 '이어 찾기'가 그물에 닿은 뒤 흔들리는 그물을 7~8장 붙였다(119 · 129, 줄자
  거리면 −13~−19km/h). `analyze-distance.ts`: 끝 뒤 덩어리가 한 직선으로 날던 길에서 벗어나면(맞고 튐) 이어 찾지 않음 · 넣은 거리인데
  이어 찾은 끝이 공 크기로 18% 넘게 멀면 빼고 다시 맞춤.
- 측정 화면 `withSessionDistance`: 끝이 깨끗한 공(맞고 튄 공으로 끝, 이어 찾기 없음)이 3개부터 공 크기 거리 중앙값을 쓴다(카메라 ·
  파일 따로). 사파리 '파일로 재기' 밖 13개: 공마다 MAE 2.1 · 최대 7.9 → 세션 1.5 · 최대 3.9(그물 밑으로 빠진 111 뺌). 실내(흰 천)는
  세션을 안 쓰고 그대로(MAE 5.5).
- 세션 첫 공부터: 세션 거리 규칙을 `lib/velocity-session-distance.ts` 로 뗐다. 카메라 세션이 깨끗한 공 3개를 넘기면 그 중앙값을 폰
  (localStorage `bullpen-velocity-dist-memory`, 30일)에 남기고, 다음 세션 공 1~2개는 그 거리를 공 2개 몫으로 섞는다(공이 모두 6% 안,
  화면 '(지난 세션 + 공 크기)'). 사파리 밖 13개 흉내로 첫 두 공 평균 오차 2.1 → 1.6~1.9km/h(폰 자리가 같거나 2% 안). 3개째부터는
  이번 세션 값만 써서 저장값은 기억과 상관없다. 시험 `npm run velocity:engine2-test` 27개.

## 금윤호에게 — 2026-10-17 · 김민(Claude, 데스크톱 · 투구기록 담당) — 투구 탭 목록에 '느낌으로 찾기' 줄

설계 · 검토 기록: `docs/designs/pitch-log-findability.md`(이 커밋에 같이 올림 — 결정 D1~D16, 작업 T1~T8). 투구 탭은 금윤호 영역이라 알림.

- **새 파일** `lib/pitch-find.ts`(거르기 순수 함수) · `scripts/pitch-find-selftest.mts`(`npm run pitch-find:test`, 31) · `app/(app)/videos/find-bar.tsx`(검색 칸 · 날짜 점프 · 만족 칩 둘 · 감각 칩 여덟).
- **고친 파일** `video-gallery.tsx`: 찾기 줄을 머리 밑에, 조건이 켜지면 달 접기가 풀리고 '투구 기록 N건'이 맞는 수로. 날짜 점프는 그 달을 펴고 `data-date` 줄로 굴린다. 맞는 기록 0 이면 '맞는 기록이 없어요'. `videos-client.tsx` `VideoLog` 에 `satisfaction · cuesGood · cuesBad`, `videos-page.tsx` select 에 셋 추가(DB 그대로).
- 감각 칩은 눌러서 돈다: 끔 → 좋았던(채움 sky) → 아쉬웠던(테두리 sky + '아쉬움' 글자) → 끔. 켠 칩끼리 AND. 옛 기록(칸 null)은 칩에서 빠지고 검색 · 날짜로는 나온다.
- 확인: tsc · eslint · 임시 경로(375 · PC)에서 칩 세 상태 · 검색 · 날짜 점프 · 달 접기. 실제 계정 · 폰에서는 아직 안 봄.
- 다음 커밋(같은 날 두 번째): 과거 영상 가져오기 — 아래.

## 금윤호에게 — 2026-10-17 · 김민(Claude, 데스크톱 · 투구기록 담당) — 과거 영상 가져오기(아이폰 앱만)

- **새 파일** `app/(app)/videos/import-sheet.tsx`(`ImportEntry` 단추 + 시트: 영상 여러 개 고르기 → 찍은 날짜로 묶음 미리보기([따로] · 날짜 고치기) → 묶음마다 기존 폼 → 저장 · [이 묶음 건너뛰기] → 'N개 묶음 중 M개를 남겼어요') ·
  `lib/pitch-import.ts`(묶기 순수 함수) · `scripts/pitch-import-selftest.mts`(`npm run pitch-import:test`, 28 — 가짜 mov 바이트로 `readLabFileFacts` 날짜까지).
- **고친 파일** `entry-form.tsx`: 선택 칸 `importPrefill`(영상 경로 · 미리보기 주소) — 있으면 영상을 붙인 채 '더 적기'를 펴고 폰 초안을 안 읽는다(prefill 과 같은 규칙). 가져온 영상을 폼에서 빼면 `removePhoneVideos` 로 폰에서도 지운다.
  `videos-client.tsx`: '오늘' 카드 밑에 `<ImportEntry />`(앱 안 · LocalVideo 부품 있을 때만 보임, 웹은 안 보임). `video-upload.tsx` 는 안 건드렸다(시트가 제 입력칸을 씀).
- 규칙: 폰에 넣는 때는 그 묶음 폼이 열릴 때 · 저장 안 하고 닫으면 그 묶음 영상만 지움 · 화면 다시 받기(quietRefresh)는 시트가 닫힐 때 한 번 · 폰에 넣기 전 영상 번호를 localStorage `bullpen-import-pending` 에 적고
  저장 · 건너뛰기 · 그만두기 때 지움 — 앱이 죽어 남은 번호는 다음에 시트를 열 때 지우고 '지난번 가져오다 만 영상 N개를 정리했어요'. 가져오는 영상은 줄이지 않는다(shrinkVideo 안 탐). 날짜는 creationdate → mvhd → 파일 시각(오늘이면 못 믿음) → 없음(적어야 함).
- 확인: tsc · eslint · 두 셀프테스트 · 브라우저 임시 경로(가짜 LocalVideo 부품)로 고르기 → 묶음(1 · 2 · 1 · 날짜 없음) → [따로] → 날짜 넣기 → 폼 단계(영상 붙음 · 건너뛰기 단추)까지. **저장은 안 눌렀다**(운영 DB). 실제 아이폰 앱에서 끝까지(저장 · 건너뛰기 · 그만두기 · 앱 죽인 뒤 정리) 봐야 한다 — 시험 계획 `~/.gstack/projects/Bullpen-Log-bullpen-log/PC-main-eng-review-test-plan-20261016-233505.md`(김민 PC).
- 기존 폼 회귀(구속 범위 · 저장 콜백 · 신호 끊김 · 2분 중복)는 코드만 읽어 확인(폼 저장은 운영 DB 라 안 눌렀다). 이상하면 `importPrefill` 가지만 보면 된다.
