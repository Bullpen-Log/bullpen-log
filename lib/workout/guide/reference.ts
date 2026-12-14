import type { FOCUS_POINTS } from '@/lib/exercise-meta';
import { CLIP_RATES } from '@/lib/workout/guide/contract';

type Focus = (typeof FOCUS_POINTS)[number];
export type GuideReference = Readonly<{ purpose: Focus; videoId: string; start: number; end: number; observation: string }>;

// 투구 동작 예시 전용. Paradigm Pitching의 야마모토 3루 쪽·1루 쪽 원본에서 확인한 구간(2026-12-12).
// 두 원본 모두 느린 화면이다. 출처 플레이어에 시각만 전달한다. 앱의 운동 영상이나 소유 클립으로 등록하지 않는다.
const segments: Record<Focus, Omit<GuideReference, 'purpose'>> = {
  드리프트: { videoId: '07Zzfa5kZAA', start: 21.5, end: 23.8, observation: '왼발이 움직이기 시작할 때 골반이 홈 쪽으로 이동합니다.' },
  드롭: { videoId: '07Zzfa5kZAA', start: 23.4, end: 25.3, observation: '오른쪽 무릎이 굽혀지면서 골반이 낮아집니다.' },
  '상하체 분리': { videoId: 'mDM3cMmFmic', start: 29.2, end: 30.9, observation: '골반이 먼저 돌아갈 때 등번호가 얼마나 오래 보이는지 확인합니다.' },
  브레이크: { videoId: '07Zzfa5kZAA', start: 25.65, end: 27.65, observation: '왼발이 닿고 왼쪽 다리가 몸을 지탱하는 순간을 확인합니다.' },
  '몸통 회전': { videoId: '07Zzfa5kZAA', start: 25.85, end: 27.45, observation: '골반을 따라 가슴이 홈 쪽으로 돌아갑니다.' },
  스로잉: { videoId: 'mDM3cMmFmic', start: 29.65, end: 31.05, observation: '왼발이 닿을 때 오른팔이 어느 위치까지 올라오는지 확인합니다.' },
};

export function referenceFor(purpose: string): GuideReference | undefined {
  if (!Object.hasOwn(segments, purpose)) return undefined;
  const focus = purpose as Focus;
  return { purpose: focus, ...segments[focus] };
}

/** 공식 IFrame API. 짧은 구간이 반복될 때 동작이 가려지지 않도록 재생 단추는 영상 아래에 둔다. */
export function segmentHtml(ref: GuideReference, origin: string): string {
  const { videoId, start, end } = ref;
  const config = JSON.stringify({ videoId, start, end, origin, rates: CLIP_RATES }).replaceAll('<', '\\u003c');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body,#player{margin:0;background:#000;width:100%;height:100%;overflow:hidden}</style></head>
<body><div id="player"></div><script>
(function(){
  var c=${config}, p, lap=0, running=false, seeking=false, allowed=false, revoked=false, misses=0, slow=0;
  function send(s){window.ReactNativeWebView.postMessage(s);}
  function fail(){
    window.pauseSegment();
    send('error');
  }
  function speed(){
    var rate=c.rates[lap];
    if(p.getAvailablePlaybackRates().indexOf(rate)>=0) p.setPlaybackRate(rate);
    else if(rate!==1) fail();
  }
  function jump(){
    seeking=true;misses=0;slow=0;
    p.seekTo(c.start,true);
    speed();
  }
  function tick(){
    if(!running || !allowed || p.getPlayerState()!==1) return;
    if(p.getPlaybackRate()!==c.rates[lap]){
      if(++slow>=12){fail();return;}
      if(slow===5)speed();
    }else slow=0;
    var t=p.getCurrentTime();
    if(t>=c.start-0.08 && t<c.end){
      if(seeking) speed();
      seeking=false;
    }else if(!seeking){
      if(t>=c.end) lap=(lap+1)%c.rates.length;
      jump();
    }else if(++misses>=12) fail();
  }
  window.pauseSegment=function(){
    allowed=false;running=false;revoked=true;
    if(p && p.pauseVideo)p.pauseVideo();
  };
  window.userGesture=function(){revoked=false;};
  window.playSegment=function(){
    if(!p || !p.playVideo || document.hidden)return;
    revoked=false;allowed=true;lap=0;seeking=false;slow=0;p.mute();
    p.playVideo();
  };
  window.onYouTubeIframeAPIReady=function(){
    p=new YT.Player('player',{width:'100%',height:'100%',videoId:c.videoId,
      playerVars:{origin:c.origin,playsinline:1,controls:0,rel:0,start:Math.floor(c.start)},
      events:{
        onReady:function(){
          p.mute();
          p.cueVideoById({videoId:c.videoId,startSeconds:c.start});
        },
        onStateChange:function(e){
          if(e.data===5)send('ready');
          if(e.data===1){
            if(document.hidden || revoked){window.pauseSegment();return;}
            allowed=true;running=true;speed();tick();send('playing');
          }
          if(e.data===2){running=false;send('paused');}
          if(e.data===0 && allowed && running){lap=(lap+1)%c.rates.length;jump();p.playVideo();}
        },
        onError:function(){send('error');},
        onAutoplayBlocked:function(){send('paused');}
      }});
    setInterval(tick,45);
  };
  document.addEventListener('visibilitychange',function(){if(document.hidden) window.pauseSegment();});
})();
</script><script src="https://www.youtube.com/iframe_api"></script></body></html>`;
}
