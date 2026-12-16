/** 시연 서버(scripts/coach-v2-demo.mts)만 쓴다 — 개발 서버 프로세스의 AI 요청을 이 컴퓨터의 가짜 코치로 보낸다. 127.0.0.1 이 아니면 멈춘다. 운영에서는 듣지 않는다 */
const url = process.env.COACH_V2_DEMO_STUB;
if (url && process.env.NODE_ENV !== 'production') {
  if (new URL(url).hostname !== '127.0.0.1') throw new Error('demo stub must be 127.0.0.1');
  globalThis.__coachProviderTestUrl = url;
}
