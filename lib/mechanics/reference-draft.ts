const INSTAGRAM_LINE = 'Instagram 참고 영상 ';
const PANELS = ['위', '가운데', '아래', '첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째'] as const;
export type InstagramSegment = { start: number; end: number; panel?: (typeof PANELS)[number]; recorded?: true };

/** 같은 동작으로 등록하지 않은 릴은 기존 운동에 검수용 클립만 연결한다. */
const reviewClips: Record<string, { url: string; segment: InstagramSegment }> = {
  '30cbb5e3-b068-4518-8b4a-9f9f965e68dc': {
    url: 'https://www.instagram.com/reel/C8Ijbi0uzWT/',
    segment: { start: 8.5, end: 12.3, recorded: true },
  },
  '94dac3ea-d717-4e70-83d4-bc6ef865db41': {
    url: 'https://www.instagram.com/reel/DeP_Af0xJet/',
    segment: { start: 0, end: 5.6, recorded: true },
  },
};

export function instagramReviewClip(id: string) {
  return Object.hasOwn(reviewClips, id) ? reviewClips[id] : null;
}

export function validInstagramSegment(segment: InstagramSegment): boolean {
  return Number.isFinite(segment.start) && Number.isFinite(segment.end) &&
    segment.start >= 0 && segment.end > segment.start &&
    (!segment.panel || PANELS.includes(segment.panel));
}

/** 인스타 게시물의 원본만 열고 추적 쿼리나 자격정보를 저장하지 않는다. */
export function canonicalInstagramLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    const match = url.pathname.match(/^\/(reel|p)\/([\w-]{5,30})\/?$/);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !['instagram.com', 'www.instagram.com'].includes(url.hostname) || !match) return null;
    return `https://www.instagram.com/${match[1]}/${match[2]}/`;
  } catch {
    return null;
  }
}

/** 영상 링크를 설명 끝에 한 줄로 보존한다. 기존 유튜브 ID나 저장소 경로에는 넣지 않는다. */
export function descriptionWithInstagram(description: string, value: string, segment?: InstagramSegment): string {
  const url = canonicalInstagramLink(value);
  if (!url) throw new Error('인스타그램 릴 또는 게시물의 주소를 입력해 주세요.');
  if (segment && !validInstagramSegment(segment)) throw new Error('릴의 시작과 끝을 확인해 주세요.');
  const suffix = segment ? ` | ${segment.start}-${segment.end}${segment.recorded ? '*' : ''}${segment.panel ? ` | ${segment.panel}` : ''}` : '';
  return `${splitInstagramReference(description).text.trimEnd()}\n\n${INSTAGRAM_LINE}${url}${suffix}`;
}

export function splitInstagramReference(description: string): { text: string; url: string | null; segment?: InstagramSegment } {
  const text = description.trimEnd();
  const index = text.lastIndexOf('\n');
  const last = text.slice(index + 1).trimStart();
  if (last.startsWith(INSTAGRAM_LINE)) {
    const [address, span, panel, extra] = last.slice(INSTAGRAM_LINE.length).split(' | ');
    const url = canonicalInstagramLink(address);
    const body = text.slice(0, index + 1).trimEnd();
    if (url && span === undefined) return { text: body, url };
    const match = span?.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)(\*)?$/);
    if (url && match && extra === undefined && (panel === undefined || PANELS.some((value) => value === panel))) {
      const segment: InstagramSegment = { start: Number(match[1]), end: Number(match[2]), panel: panel as InstagramSegment['panel'] };
      if (match[3]) segment.recorded = true;
      if (validInstagramSegment(segment)) return { text: body, url, segment };
    }
  }
  return { text: description, url: null };
}

/**
 * 운동의 인스타그램 참고 영상(2026-12-09) — 직접 찍은 영상도 유튜브 참고 영상도 없을 때만. 설명 끝 한 줄(descriptionWithInstagram)에서 읽어
 * 화면이 바로 쓸 주소 · 단추 글 · 구간(start · end 초)으로 넘긴다. 앱은 그 줄을 설명 글에서 빼고 인스타그램 퍼가기 화면으로 그 구간을 되풀이한다
 * (native/src/armcare/parts.tsx). 여러 장 게시물은 그 장의 주소를 적어 둔다 — 퍼가기는 장을 못 고른다.
 */
export function exerciseInstagram(ex: {
  videoPath: string | null;
  referenceVideoId: string | null;
  description: string | null;
}): { url: string; label: string; start?: number; end?: number } | null {
  if (ex.videoPath || ex.referenceVideoId || !ex.description) return null;
  const { url, segment } = splitInstagramReference(ex.description);
  if (!url) return null;
  return segment ? { url, label: instagramReferenceLabel(segment), start: segment.start, end: segment.end } : { url, label: instagramReferenceLabel() };
}

/**
 * 인스타그램이 앱 안 재생을 막은 운동(음악 저작권 릴 · 퍼가기를 끈 게시물, 2026-12-09)은 그 운동 구간만 무음으로 떠 둔 클립을 쓴다 — 구간 끝에 '*'.
 * 화면에는 영상 경로(videoPath)처럼 실어 늘 쓰던 재생기로 튼다. 주소는 라이브러리 영상과 같은 길로 받는다(app/api/library/video-url).
 */
export function exerciseReferenceClipPath(ex: {
  id: string;
  videoPath: string | null;
  referenceVideoId: string | null;
  description: string | null;
}): string | null {
  if (ex.videoPath || ex.referenceVideoId || !ex.description || !UUID.test(ex.id)) return null;
  return splitInstagramReference(ex.description).segment?.recorded ? `shoot-reference/exercises/${ex.id}.mp4` : null;
}

export const isExerciseReferenceClipPath = (path: string) => /^shoot-reference\/exercises\/[0-9a-f-]{36}\.mp4$/.test(path);

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function mechanicsReferenceClipPath(id: string): string | null {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
    ? `shoot-reference/mechanics/${id}.mp4`
    : null;
}

export function instagramReferenceLabel(segment?: InstagramSegment): string {
  if (!segment) return 'Instagram 참고 영상 보기';
  const time = (value: number) => {
    const tenths = Math.round(value * 10);
    const seconds = Math.floor(tenths / 10) % 60;
    return `${Math.floor(tenths / 600)}:${String(seconds).padStart(2, '0')}${tenths % 10 ? `.${tenths % 10}` : ''}`;
  };
  return `Instagram 참고 영상 · ${time(segment.start)}–${time(segment.end)}${segment.panel ? ` · ${segment.panel} 화면` : ''}`;
}
