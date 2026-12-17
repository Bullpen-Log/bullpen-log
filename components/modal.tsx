'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { DESK_MEDIA } from '@/lib/nav';

/** 휴대폰 틀인가 — 휴대폰의 창은 아래에서 올라오는 시트다(globals.css 의 dialog[data-sheet]) */
function isPhone() {
  return typeof window !== 'undefined' && !window.matchMedia(DESK_MEDIA).matches;
}

/** 창이 날아올 자리 — Modal 의 origin */
export type ModalOrigin = { x: number; y: number };

/** 누른 단추의 한가운데(화면 기준 px) — 못 재면 null(창이 제자리에서 떠오른다) */
export function modalOrigin(e?: { currentTarget: Element } | null): ModalOrigin | null {
  const r = e?.currentTarget.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
}

/**
 * 닫은 뒤에도 내용을 붙들어 두는 시간(ms).
 *
 * 창은 닫힐 때 0.12~0.13초에 걸쳐 줄어들며 사라진다(app/globals.css 의 dialog ·
 * dialog[data-pop]). 그동안 내용을 비우면 빈 창이 제목도 없이 줄어들어 한 번 번쩍인다.
 * 넉넉히 잡아 움직임이 끝난 뒤에 비운다.
 */
const CLOSE_MS = 200;

/**
 * 한 창에 무엇을 띄울지 — 내용, 열림, 날아올 자리를 함께 다룬다.
 *
 * 닫아도 내용은 닫히는 움직임이 끝날 때까지 남긴다(CLOSE_MS). 그 뒤에 비우므로 창 안의
 * 무거운 것(3D 등)은 닫힌 창에 오래 남지 않는다. 비우기 전에 다시 열면 그대로 이어 쓴다.
 */
export function useModalState<T>() {
  const [content, setContent] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<ModalOrigin | null>(null);

  useEffect(() => {
    if (open) return;
    const id = setTimeout(() => setContent(null), CLOSE_MS);
    return () => clearTimeout(id);
  }, [open]);

  /** 연다 — e 를 주면 그 단추 자리에서 날아온다 */
  const show = useCallback((next: T, e?: { currentTarget: Element } | null) => {
    setOrigin(modalOrigin(e));
    setContent(next);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  /** 열린 창의 내용만 바꾼다(창 안에서 다른 것으로 옮겨 갈 때) */
  return { content, open, origin, show, close, setContent };
}

/**
 * 열림이 꺼진 뒤에도 CLOSE_MS 동안 붙들어 둔다 — `{open && <창/>}` 으로 그리는 곳이 닫히는 움직임을 보이게
 * (`{shown && <창 open={open}/>}`). 꺼지자마자 떼면 시트가 내려가지 않고 뚝 사라진다(운동 중 시트 셋, 2026-10-16).
 */
export function useLinger(open: boolean) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open || !shown) return;
    const id = setTimeout(() => setShown(false), CLOSE_MS);
    return () => clearTimeout(id);
  }, [open, shown]);
  return shown;
}

/**
 * 가운데에 뜨는 작은 창.
 *
 * 브라우저가 원래 가진 <dialog> 를 쓴다. 직접 만들면 다음을 전부 손으로 해야
 * 하는데, 하나라도 빠지면 키보드나 화면 낭독기를 쓰는 사람이 갇힌다.
 *   ESC 로 닫기 · 창 밖으로 초점이 새지 않게 가두기 · 뒤 배경 가리기
 *   다른 요소 위에 확실히 뜨기(z-index 싸움이 없다)
 *
 * 열고 닫는 것은 부모가 정한다. 창 스스로 닫히는 경우(ESC·배경 클릭)에는
 * onClose 로 알려, 부모가 가진 값과 어긋나지 않게 한다.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  size = 'default',
  origin,
  bigClose = false,
  look = 'sheet',
  toolbar,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /**
   * 휴대폰에서의 모양(PC 는 둘 다 가운데 창).
   *   confirm 화면 가운데 체크인 확인 카드
   *   sheet   아래에서 올라오는 시트(기본)
   *   folder  더보기 메뉴와 같은 폴더 — 화면 전체 흐린 막 + 가운데 반투명 유리 판, 제목은 판 위 글자, X · 손잡이 없음(2026-10-14 사용자
   *           "내 정보 · 설정을 메뉴와 똑같은 느낌으로, X 없이"). 막을 누르거나 제목 줄을 끌어내려 닫는다. 색 · 자리는 globals.css 의
   *           dialog[data-look='folder'](더보기의 dialog[data-drawer] 규칙과 같은 묶음), 안의 줄 · 입력칸은 같은 파일의 '폴더 안의 내용'.
   */
  look?: 'sheet' | 'folder' | 'confirm';
  /** 제목 밑 한 줄 설명. 없으면 안 그린다. */
  description?: string;
  /**
   * 창 너비.
   *
   * 'wide' 는 영상과 폼 분석처럼 좁으면 못 보는 것을 담을 때 쓴다. 기본 너비에
   * 영상을 넣으면 재생 화면이 손바닥만 해져서 볼 이유가 없어진다.
   *
   * 'page' 는 한 화면만 한 창 — 투구 기록 팝업처럼 페이지를 통째로 띄울 때. 폭과 높이를
   * 화면만큼 써서(높이 94%) 안의 내용을 두 칸으로 나눠 놓고 굴리지 않고 보게 한다.
   */
  size?: 'default' | 'wide' | 'page';
  /**
   * 이 창을 연 버튼의 한가운데 (화면 기준 px).
   *
   * 주면 그 자리에서 작게 시작해 가운데로 날아오며 커진다. 어느 버튼을 눌러
   * 뜬 창인지 눈으로 이어진다 — 오른쪽 위를 눌렀는데 화면 한복판에 불쑥
   * 나타나면 시선이 한 번 끊긴다.
   *
   * 자리는 누르는 순간 부르는 쪽이 잰다(누른 버튼이 곧 이벤트의 currentTarget
   * 이다). 창은 늘 화면 한가운데에 서므로, 열린 창의 가운데에서 그 자리까지의
   * 거리를 재서 거기서 출발시킨다(아래 useLayoutEffect).
   */
  origin?: { x: number; y: number } | null;
  /** 닫기(X)를 크게 — 체크인 창(2026-10-13 사용자: "체크인의 x 를 키워줘"). 휴대폰 48px · PC 40px */
  bigClose?: boolean;
  /** 제목 밑에 붙어 굴러가지 않는 칸(고르개 · 찾기 칸) — 본문만 굴러간다. 운동 교체 창이 쓴다(2026-10-16) */
  toolbar?: ReactNode;
  /** 바닥에 붙어 굴러가지 않는 칸(마치기 같은 큰 단추) — 자판이 뜨면 자판 위로. 운동 마치기 창이 쓴다(2026-10-16) */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  /* 폴더 모양의 판 — 끌어내릴 때 창(막) 대신 이것이 움직인다 */
  const folderRef = useRef<HTMLDivElement>(null);
  /*
   * 누름이 배경에서 시작했나 — 배경을 '눌렀다 뗀' 것만 닫는다. 창 안에서 글자를 끌어 고르다 배경에서 놓아도 click 은
   * 창(dialog) 자신에게 와서, 예전에는 그대로 닫혀 적던 기록 · 올린 영상 목록이 사라졌다.
   */
  const pressedBackdrop = useRef(false);

  /*
   * showModal() 은 DOM 을 직접 건드리는 일이라 effect 에서 부른다.
   * 이미 열려 있는 창에 다시 부르면 오류가 나므로 상태를 먼저 본다.
   *
   * 누른 자리에서 날아오는 움직임은 여기서 직접 건다(el.animate).
   *
   * 예전에는 출발점을 CSS 변수(--pop-x·--pop-y)로 넘기고 CSS 애니메이션이 그 변수를
   * 읽게 했다. 그런데 애니메이션 안에서 변수를 읽는 방식은 브라우저마다 다르게
   * 돈다 — 사파리 계열은 변수 값을 한 번 읽고 묵혀 두어서, 설정을 연 뒤 내 정보를
   * 열면 내 정보가 설정 버튼 자리에서 날아왔다. 숫자를 그 자리에서 계산해 그대로
   * 넣으면 어느 브라우저에서나 같다.
   *
   * 출발점은 화면 가운데가 아니라 '창의 실제 가운데'에서 잰다. 휴대폰은 주소창이
   * 들어가고 나오면서 화면 높이가 바뀌어, 화면 가운데로 잡으면 위아래로 어긋난다.
   *
   * 변수는 그래도 적어 둔다. 닫을 때 버튼 쪽으로 줄어드는 것은 CSS transition 이
   * 하는데, 일반 속성 안의 변수는 어느 브라우저에서나 제대로 읽힌다.
   */
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.removeAttribute('data-dismiss');
      folderRef.current?.style.removeProperty('transform');
      el.showModal();
      if (look === 'confirm') el.querySelector('h2')?.focus();

      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (origin && !isPhone()) {
        const box = el.getBoundingClientRect();
        const dx = Math.round(origin.x - (box.left + box.width / 2));
        const dy = Math.round(origin.y - (box.top + box.height / 2));
        el.style.setProperty('--pop-x', `${dx}px`);
        el.style.setProperty('--pop-y', `${dy}px`);

        if (!reduce) {
          /* 옅어지는 것과 날아오는 것은 시간이 달라서 둘로 나눈다 */
          el.animate(
            [
              { transform: `translate(${dx}px, ${dy}px) scale(0.18)` },
              { transform: 'translate(0, 0) scale(1)' },
            ],
            { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
          el.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 180,
            easing: 'ease-out',
          });
        }
      } else {
        el.style.removeProperty('--pop-x');
        el.style.removeProperty('--pop-y');
      }
    }
    if (!open && el.open) {
      /* 끌어내리다 놓아 닫을 때 — 남은 자리(인라인 transform)를 지워야 닫히는 움직임이 거기서 이어진다 */
      el.style.transform = '';
      folderRef.current?.style.removeProperty('transform');
      el.close();
    }
  }, [open, origin, look]);

  /*
   * 휴대폰 시트를 끌어내려 닫기 — 손잡이 · 제목 줄을 잡고 아래로 끌면 따라 내려오고, 충분히(110px) 내리거나 빠르게
   * 튕기면 닫힌다. 덜 내리면 제자리로 돌아간다. 아이폰 시트처럼(2026-10-01 '애플처럼'). 단추를 잡은 것은 끌기가 아니다.
   */
  const drag = useRef<{
    id: number;
    y: number;
    dy: number;
    /* 손 떼기 직전의 빠르기(px/ms) — 처음부터 평균 내면 천천히 끌다 휙 튕긴 것을 못 알아챘다(2026-10-16) */
    vy: number;
    py: number;
    pt: number;
  } | null>(null);
  /* 손가락 자리는 장면마다 한 번만 그린다 */
  const dragFrame = useRef(0);
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      !isPhone() ||
      (e.target as HTMLElement).closest('button, a, input, textarea, select')
    )
      return;
    /* 끄는 중의 둘째 손가락은 무시한다 — 덮어쓰면 첫 손가락을 뗄 때 아무도 안 받아 시트가 내려간 채 남는다 */
    if (drag.current) return;
    drag.current = {
      id: e.pointerId,
      y: e.clientY,
      dy: 0,
      vy: 0,
      py: e.clientY,
      pt: e.timeStamp,
    };
    /* 끄는 동안 폴더 흐림을 끈다(globals.css [data-dragging]) — 흐린 폴더를 움직이면 아이폰이 버벅였다 */
    ref.current?.setAttribute('data-dragging', '');
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = folderRef.current ?? ref.current;
    if (!d || !el || e.pointerId !== d.id) return;
    const raw = e.clientY - d.y;
    /* 위로 끌면 고무줄처럼 조금만 따라온다(아이폰 시트) — 예전엔 꿈쩍도 안 해 끌리는 줄을 몰랐다 */
    d.dy = raw >= 0 ? raw : -Math.min(24, -raw * 0.25);
    const dt = e.timeStamp - d.pt;
    if (dt > 0) d.vy = 0.7 * ((e.clientY - d.py) / dt) + 0.3 * d.vy;
    d.py = e.clientY;
    d.pt = e.timeStamp;
    if (!dragFrame.current)
      dragFrame.current = requestAnimationFrame(() => {
        dragFrame.current = 0;
        if (drag.current)
          el.style.transform = `translate3d(0, ${drag.current.dy}px, 0)`;
      });
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = folderRef.current ?? ref.current;
    if (!d || !el || e.pointerId !== d.id) return;
    drag.current = null;
    cancelAnimationFrame(dragFrame.current);
    dragFrame.current = 0;
    ref.current?.removeAttribute('data-dragging');
    const speed = e.timeStamp - d.pt < 100 ? d.vy : 0;
    if (d.dy > 110 || (d.dy > 30 && speed > 0.5)) {
      /* 폴더는 아래로 미끄러져 닫힌다(globals.css [data-dismiss='down']) — 인라인 자리는 닫는 순간 지운다 */
      if (folderRef.current) ref.current?.setAttribute('data-dismiss', 'down');
      onClose();
      return;
    }
    if (d.dy !== 0) {
      el.animate(
        [{ transform: `translateY(${d.dy}px)` }, { transform: 'translateY(0)' }],
        {
          duration: 220,
          easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        }
      );
    }
    el.style.transform = '';
  };

  /*
   * 'page' 창은 안의 높이가 바뀌면 그 사이를 부드럽게 잇는다.
   *
   * 투구 기록 팝업 안에서 폼을 열고 닫거나 기록이 늘고 줄면 창 높이가 바뀐다. 창은 늘
   * 가운데에 서므로, 그대로 두면 뚝 커지며 위로 튀었다(예전에 불러오는 자리 → 실제 내용일
   * 때 재 보니 430 → 674px). 높이가 바뀐 순간 옛 높이에서 새 높이로 늘여 주면 창이
   * 위아래로 고르게 벌어진다.
   *
   * 재는 것은 창이 아니라 안쪽 내용이다. 창 높이는 움직이는 동안 매 순간 바뀌어서, 창을
   * 재면 제 움직임을 다시 잡아 끝없이 돈다. 크기 알림(ResizeObserver)은 그리기 직전에
   * 오므로 새 높이가 한 번도 보이지 않은 채 옛 높이에서 출발한다.
   */
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const content = contentRef.current;
    if (!el || !content || !open || size !== 'page') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    /*
     * 높이는 offsetHeight 로 잰다. getBoundingClientRect 는 여는 움직임의 축소(scale
     * 0.98)까지 셈에 넣어, 막 뜬 창을 실제보다 작게 읽는다.
     */
    let shown = el.offsetHeight;
    let running: Animation | null = null;
    const observer = new ResizeObserver(() => {
      /* 늘어나는 도중에 또 바뀌면 지금 보이는 높이에서 이어 간다 */
      const from = running ? el.offsetHeight : shown;
      running?.cancel();
      const to = el.offsetHeight;
      shown = to;
      if (Math.abs(to - from) < 2) return;
      const move = el.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 240,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
      });
      running = move;
      move.onfinish = () => {
        if (running === move) running = null;
      };
    });
    observer.observe(content);
    return () => {
      observer.disconnect();
      running?.cancel();
    };
  }, [open, size]);

  return (
    <dialog
      ref={ref}
      aria-label={look === 'confirm' ? title : undefined}
      /* 출발점이 있는 창만 날아온다(PC). 없으면 제자리에서 떠오른다 */
      data-pop={origin ? '' : undefined}
      /* 휴대폰에서는 아래에서 올라오는 시트(globals.css) — PC 에서는 아무 뜻 없다. 폴더 모양은 data-look 으로 */
      data-sheet={look === 'sheet' ? '' : undefined}
      data-look={look === 'folder' ? 'folder' : undefined}

      /*
       * ESC 를 눌러 브라우저가 스스로 닫은 경우에도 부모에게 알린다.
       *
       * 이 창의 닫힘만 받는다. React 는 dialog 의 close 를 부모 쪽으로도 올려 보내서(19.2), 창 안에 뜬 창(투구 기록 팝업
       * 안의 공 고치기 시트, 설정 안의 비밀번호 창)을 닫으면 바깥 창까지 같이 닫혔다.
       */
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      /*
       * ESC 를 직접 받아 닫는다.
       *
       * <dialog> 는 원래 ESC 로 닫히지만, 크롬은 그것을 '사용자가 직접 눌렀는가'와
       * 묶어 두었다. 그래서 상황에 따라 안 닫힐 수 있고, 실제로 시험용 브라우저에서
       * 아무 내용 없는 dialog 조차 안 닫히는 것을 봤다.
       *
       * 브라우저가 스스로 닫는 경우와 겹칠 수 있는데, 둘 다 같은 값을 넣으므로
       * 두 번 불려도 달라지는 것이 없다.
       */
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          /*
           * 위로 올려보내지 않는다.
           *
           * 창 안에 창이 뜨는 자리가 있다 — 설정 창 안의 '비밀번호 바꾸기'가
           * 그렇다. 그대로 두면 ESC 한 번에 안쪽 창과 바깥 창이 같이 닫혀서,
           * 비밀번호 창을 물리려다 설정까지 사라진다.
           */
          e.stopPropagation();
          onClose();
        }
      }}
      /*
       * 배경을 눌러도 닫는다. 배경 클릭은 dialog 자기 자신을 목표로 삼으므로,
       * 안쪽 상자를 눌렀을 때와 이렇게 구분된다.
       */
      onPointerDown={(e) => {
        pressedBackdrop.current = isBackdrop(e.target, ref.current, look === 'folder');
      }}
      onClick={(e) => {
        const fromBackdrop = pressedBackdrop.current;
        pressedBackdrop.current = false;
        if (isBackdrop(e.target, ref.current, look === 'folder') && fromBackdrop)
          onClose();
      }}
      /*
       * m-auto 가 창을 화면 가운데로 보낸다.
       *
       * 브라우저는 원래 <dialog> 에 margin:auto 를 줘서 가운데로 보내는데,
       * Tailwind 가 모든 요소의 여백을 0 으로 초기화하면서 그 규칙까지 지웠다.
       * 그래서 앱의 창이 전부 화면 왼쪽 위 구석(0,0)에 붙어 있었다.
       */
      /*
       * 굴러가는 곳을 하나로 못박는다.
       *
       * 예전에는 안쪽 칸에만 높이를 걸어 두었다(70vh). 거기에 머리글 높이가
       * 더해지면 창 전체가 브라우저 기본 최대 높이를 넘어서, 창도 같이 굴러갔다
       * — 스크롤 막대가 두 개 보이고 둘 중 어느 것을 잡아야 할지 알 수 없었다.
       *
       * 창에 높이를 걸고(max-h) 넘치는 것을 자른 뒤(overflow-clip), 세로로
       * 쌓아 머리글은 고정하고 본문만 남은 높이를 채우게 한다.
       *
       * 'page' 창은 아이폰 앱에서 시계 · 홈 막대 자리를 뺀다 — 창은 가운데에 서므로 둘 중 큰 쪽을
       * 위아래에서 뺀다. 94dvh 그대로면 제목 줄과 닫기(✕)가 시계 밑에 들어가 눌리지 않았다.
       * 브라우저는 그 값이 0 이라 예전과 같다.
       */
      /*
       * 휴대폰: 화면 바닥에 붙은 시트 — 폭 전체, 위 모서리만 둥글게(28px), 위로는 시계 자리 밑 12px 까지. 'page'(투구 기록
       * 팝업)는 그 높이를 늘 다 쓴다(내용이 오는 동안 키가 들쭉날쭉하지 않게). PC: 예전 그대로 가운데 창.
       */
      className={look === 'confirm'
        ? 'm-auto w-[calc(100%-48px)] max-w-[340px] max-h-[calc(100dvh-2*max(12px,env(safe-area-inset-top),env(safe-area-inset-bottom)))] overflow-y-auto overscroll-contain rounded-[26px] border border-ink/15 bg-[color-mix(in_srgb,var(--color-page),var(--color-surface)_45%)] px-4 pt-[26px] pb-4 text-ink shadow-2xl backdrop:bg-[rgba(2,5,12,0.56)]'
        : `mx-0 mb-0 mt-auto flex w-full max-w-none flex-col overflow-clip rounded-t-[28px] rounded-b-none border-0 max-h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)] desk:m-auto desk:max-w-[calc(100vw-1.5rem)] desk:rounded-2xl desk:border desk:border-line ${
        size === 'page'
          ? 'h-[calc(100dvh-env(safe-area-inset-top)-0.75rem)] desk:h-auto desk:max-h-[min(94dvh,calc(100dvh-2*max(env(safe-area-inset-top),env(safe-area-inset-bottom))-1.5rem))] desk:w-[min(76rem,calc(100vw-1.5rem))]'
          : size === 'wide'
            ? 'desk:max-h-[min(85dvh,48rem)] desk:w-[min(62rem,calc(100vw-1.5rem))]'
            : 'desk:max-h-[min(85dvh,48rem)] desk:w-[min(38rem,calc(100vw-1.5rem))]'
      } ${look === 'folder' ? 'bg-transparent shadow-none backdrop:bg-transparent desk:bg-surface desk:shadow-2xl desk:backdrop:bg-black/40' : 'bg-surface shadow-2xl backdrop:bg-black/40'} p-0 text-ink`}
    >
      {/*
        폴더 모양 — 바깥 div 는 화면 전체 막(data-scrim, 누르면 닫힘), 그 가운데에 폴더(data-folder)와 그 위 제목. PC 는 두 겹이
        contents 로 사라져 예전 창 그대로. 시트 모양은 두 겹이 없다(folder 가 아니면 그냥 children).
      */}
      {look === 'confirm' ? (
        <div>
          <h2 tabIndex={-1} className="mb-6 text-center text-[1.1875rem] leading-tight font-extrabold tracking-[-0.5px] outline-none">{title}</h2>
          {children}
        </div>
      ) : null}
      {look !== 'confirm' ? <FolderFrame folder={look === 'folder'} title={title} folderRef={folderRef}>
        {/* 손잡이 · 제목 줄 — 휴대폰은 여기를 잡고 끌어내려 닫는다(startDrag). 폴더 모양은 손잡이 · X 없이 제목만(PC 는 그대로) */}
        <div
          className="shrink-0 touch-none desk:touch-auto"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div
            aria-hidden
            className={`mx-auto mt-2 h-[5px] w-9 rounded-full bg-ink/15 desk:hidden ${look === 'folder' ? 'hidden' : ''}`}
          />
          <div
            className={`flex shrink-0 items-start gap-3 px-5 pt-3 pb-2 desk:border-b desk:border-line desk:py-4 ${look === 'folder' ? 'hidden desk:flex' : ''}`}
          >
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-ink">{title}</h2>
              {description && (
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              /*
               * 폰은 손가락 크기(44px). 2026-10-22 금윤호: "설정의 X 를 우리 느낌의 아이콘으로, 크기도 조금 더" — 싱커 → 덕아웃 뒤로 단추처럼
               * 옅은 회색 원 안에 굵고 끝이 둥근 X(둥근 야구 아이콘과 같은 결). 모든 창의 닫기가 같은 모양이다.
               */
              className={
                bigClose
                  ? '-mr-2 -mt-2 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink/6 text-ink transition-[background-color,transform] hover:bg-ink/10 motion-safe:active:scale-95 desk:-mr-1 desk:-mt-1 desk:h-11 desk:w-11'
                  : '-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink/6 text-ink transition-[background-color,transform] hover:bg-ink/10 motion-safe:active:scale-95 desk:-mr-1 desk:-mt-1 desk:h-10 desk:w-10'
              }
            >
              <CloseGlyph
                className={bigClose ? 'h-6 w-6 desk:h-[22px] desk:w-[22px]' : 'h-5 w-5 desk:h-[18px] desk:w-[18px]'}
              />
            </button>
          </div>
          {/* 폴더 모양(휴대폰) — 제목은 판 위에 있으니(FolderFrame) 여기는 잡고 끌어내리는 빈 띠만. 더보기처럼 손잡이 그림은 없다 */}
          {look === 'folder' && <div aria-hidden className="h-4 desk:hidden" />}
        </div>

        {toolbar && <div className="shrink-0 px-5 pb-3 desk:pt-4">{toolbar}</div>}

        {/*
        내용이 길면 여기서만 굴러간다.

        높이를 따로 적지 않고 제 내용만큼 차지하되, 창이 모자라면 줄어들어
        굴러간다(flex-auto + min-h-0). 창이 이미 높이를 들고 있어서, 여기까지
        숫자를 적으면 둘이 어긋나 또 두 겹이 된다.

        flex-1 이 아니다. flex-1 은 '0 에서 시작해 남는 자리를 채운다'인데,
        창 높이가 내용으로 정해지는 자리에서는 그 '0'을 브라우저마다 다르게
        읽는다. 크롬은 내용 높이로 읽지만 아이폰 사파리는 정말 0 으로 읽어서,
        본문이 접히고 제목 줄만 남은 납작한 창이 떴다. flex-auto 는 내용
        높이에서 시작하므로 어느 브라우저에서나 같다.

        relative 가 꼭 있어야 한다. 칩 속에 숨긴 라디오(sr-only)는 위치를 잡는 기준이
        가장 가까운 '자리 잡힌' 조상인데, 이것이 없으면 창 전체가 기준이 된다. 그러면
        아래쪽 라디오들이 창 자체의 스크롤 길이를 늘리고, 거기로 초점이 가는 순간 창이
        통째로 위로 밀려 제목이 사라진다. 창은 overflow-clip 이라 아예 굴러가지 않게도
        막아 두었다 — hidden 은 사람이 못 굴릴 뿐 브라우저는 굴린다.

        막대는 감춘다(no-scrollbar). 창은 화면의 일부를 덮는 물건이라 그 안에
        또 막대가 서면 테두리가 두 줄로 보인다. 굴리는 것은 그대로 된다 —
        휠·손가락·키보드 모두 평소와 같다.

        overscroll-contain — 끝까지 굴린 뒤 더 밀어도 뒤 화면이 따라 굴러가거나 고무줄처럼 튕기지 않게(2026-10-03
        아이폰 점검).
      */}
        <div
          /* 시트의 맨 아래 칸 — 앱 하단바가 덮는 만큼 비운다(globals.css 'Expo 앱 탭') */
          data-sheet-end={footer || look === 'folder' ? undefined : ''}
          className={`no-scrollbar relative min-h-0 flex-auto overflow-y-auto overscroll-contain px-5 pt-3 desk:py-5 ${look === 'folder' ? 'pb-5' : footer ? 'pb-3' : 'pb-[calc(1.25rem+env(safe-area-inset-bottom))]'}`}
        >
          {/* 내용의 제 높이를 재는 자리(위 'page' 창의 높이 잇기) */}
          <div ref={contentRef}>{children}</div>
        </div>
        {footer && (
          <div data-sheet-end className="shrink-0 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] desk:px-5 desk:pb-5">
            {footer}
          </div>
        )}
      </FolderFrame> : null}
    </dialog>
  );
}

/**
 * 배경(막)을 눌렀나 — 창 자신이거나, 폴더 모양의 화면 전체 막(data-scrim). 폴더 모양이면 폴더(data-folder) 밖 창 안 어디든 —
 * 폴더 양옆 틈은 폭 전체 감싸개가 받아 막으로 안 쳐 닫히지 않았다(2026-10-18, 더보기 detail-menu 의 inFolder 와 같은 규칙)
 */
function isBackdrop(
  t: EventTarget | null,
  dialog: HTMLDialogElement | null,
  folder = false
) {
  if (t === dialog || (t instanceof HTMLElement && t.hasAttribute('data-scrim')))
    return true;
  return (
    folder &&
    t instanceof Element &&
    dialog != null &&
    dialog.contains(t) &&
    !t.closest('[data-folder]')
  );
}

/**
 * 폴더 모양의 두 겹 — 막(data-scrim) 안에 제목 + 폴더(data-folder). 시트 모양이면 children 그대로.
 * 폴더는 tabIndex -1 로 처음 초점을 받는다(첫 입력칸 · 단추에 초점 테두리가 뜨지 않게 — 더보기와 같다).
 */
function FolderFrame({
  folder,
  title,
  folderRef,
  children,
}: {
  folder: boolean;
  title: string;
  folderRef: React.RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  if (!folder) return <>{children}</>;
  return (
    <div data-scrim className="grid h-full w-full place-items-center desk:contents">
      <div className="flex w-full max-w-full flex-col items-center gap-2.5 desk:contents">
        <span
          aria-hidden
          className="text-[15px] font-semibold tracking-tight text-(--folder-fg)/90 desk:hidden"
        >
          {title}
        </span>
        <div
          ref={folderRef}
          data-folder
          tabIndex={-1}
          className="relative flex max-h-[calc(var(--vvh,100dvh)-env(safe-area-inset-top)-env(safe-area-inset-bottom)-6.25rem)] flex-col outline-none desk:contents"
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/** 닫기 X — 둥근 야구 아이콘(lib/round-icons.ts)과 같은 결: 굵고 끝이 둥근 두 획 */
function CloseGlyph({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
