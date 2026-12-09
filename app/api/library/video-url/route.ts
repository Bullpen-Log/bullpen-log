import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/dal';
import {
  createPlaybackUrls,
  isLibraryPath,
  LIBRARY_HEVC_PREFIX,
  smallLibraryCopies,
  smallLibraryPath,
} from '@/lib/storage';
import { libraryVideoPaths } from '@/lib/library-cache';
import { isExerciseReferenceClipPath } from '@/lib/mechanics/reference-draft';

/** 한 번에 받아갈 수 있는 영상 수. */
const MAX_PATHS = 20;

/**
 * 라이브러리 영상의 재생 주소를 발급한다.
 *
 * 라이브러리는 회원 모두가 보는 자료라 소유자 확인은 하지 않지만,
 * 아무 경로나 열어주면 남의 투구 영상까지 새어 나가므로
 * (1) 라이브러리 폴더인지, (2) 실제로 등록된 영상인지 두 번 확인한다.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: '로그인이 필요해요' }, { status: 401 });
  }

  try {
    const { paths, small } = await req.json();

    if (!Array.isArray(paths) || paths.length === 0) {
      return NextResponse.json({ urls: {} });
    }
    if (paths.length > MAX_PATHS) {
      return NextResponse.json(
        { error: `한 번에 ${MAX_PATHS}개까지만 요청할 수 있어요` },
        { status: 400 }
      );
    }

    // 1) 라이브러리 폴더 밖의 경로는 아예 받지 않는다.
    const requested = paths.filter(
      (p): p is string => typeof p === 'string' && (isLibraryPath(p) || isExerciseReferenceClipPath(p))
    );
    if (requested.length === 0) return NextResponse.json({ urls: {} });

    // 2) 실제로 등록된 영상인지 다시 확인한다. 목록은 캐시에서 온다.
    const registered = await libraryVideoPaths(requested);
    const allowed = requested.filter((p) => registered.has(p));
    if (allowed.length === 0) return NextResponse.json({ urls: {} });

    /*
     * small: 720p 로 줄인 판이 있으면 그것을(재생 · 아이폰 앱이 받아 둘 때 — 서버 전송량이 1/3). 없거나 목록을 못 읽으면 원본.
     * small 'hevc'(새 앱): 720p HEVC 판(H.264 판의 절반 남짓) → 없으면 720p H.264 → 원본.
     * 촬영 편집기 · 썸네일 고치기는 small 없이 원본을 받는다.
     */
    if (small === true || small === 'hevc') {
      const [copies, hevcCopies] = await Promise.all([
        smallLibraryCopies().catch(() => new Set<string>()),
        small === 'hevc'
          ? smallLibraryCopies(LIBRARY_HEVC_PREFIX).catch(() => new Set<string>())
          : Promise.resolve(new Set<string>()),
      ]);
      const pick = new Map(allowed.map((p) => {
        const h = smallLibraryPath(p, LIBRARY_HEVC_PREFIX);
        const s = smallLibraryPath(p);
        return [p, h && hevcCopies.has(h) ? h : s && copies.has(s) ? s : p] as const;
      }));
      const signed = await createPlaybackUrls([...new Set(pick.values())]);
      const urls: Record<string, string> = {};
      for (const [p, s] of pick) if (signed[s]) urls[p] = signed[s];
      return NextResponse.json({ urls });
    }

    return NextResponse.json({ urls: await createPlaybackUrls(allowed) });
  } catch (error) {
    console.error('[POST /api/library/video-url]', error);
    return NextResponse.json(
      { error: '재생 주소를 만들지 못했어요' },
      { status: 500 }
    );
  }
}
