'use server';

import { allowFeature } from '@/lib/release-gate';
import { requireUser } from '@/lib/dal';
import {
  ackGuideClaim,
  claimGuide,
  guideContext,
  guideItem,
  hiddenGuides,
  hideGuide,
  rearmGuide,
  releaseGuideClaim,
  type GuideItemResponse,
} from '@/lib/workout/guide/service';
import type {
  GuideAckResponse,
  GuideClaimResponse,
  GuideContextResponse,
  GuideHiddenListResponse,
  GuidePrefResponse,
  GuideReleaseResponse,
} from '@/lib/workout/guide/contract';

/**
 * 첫 운동 가이드(FIRST-EXERCISE-GUIDE r1) — 아이폰 앱이 /api/rpc/app-guide.<함수> 로 부른다. 트레이닝 기능의 일이다(베타에도 트레이닝과 같이 열림).
 * 계정은 늘 로그인에서 정한다. 입력은 모두 밖에서 온 값이라 서버가 다시 거른다(lib/workout/guide/service.ts).
 * 이름이 load 로 시작하는 것은 읽기, 나머지(claim · ack · release · hide · rearm)는 쓰기다.
 * 자동 표시(r2): claim 은 짧은 띄울 권리만 받고, 카드를 실제로 띄운 뒤 ack 가 '본 상세' · '다시 표시 씀'을 적는다.
 */

/** 화면이 가진 항목들(최대 GUIDE_CONTEXT_LIMIT)의 상태 · 강도 정보 */
export async function loadAppGuideContext(keys: unknown): Promise<GuideContextResponse> {
  allowFeature('training');
  const user = await requireUser();
  return guideContext(user, keys);
}

/** 자동으로 띄우기 직전 — { key, route: 'detail' | 'start', claimId } */
export async function claimAppGuide(input: unknown): Promise<GuideClaimResponse> {
  allowFeature('training');
  const user = await requireUser();
  return claimGuide(user, input);
}

/** 카드를 실제로 띄웠다 — { key, claimId } */
export async function ackAppGuide(input: unknown): Promise<GuideAckResponse> {
  allowFeature('training');
  const user = await requireUser();
  return ackGuideClaim(user, input);
}

/** 허락받았지만 띄우지 못했을 때 — { key, claimId } */
export async function releaseAppGuideClaim(input: unknown): Promise<GuideReleaseResponse> {
  allowFeature('training');
  const user = await requireUser();
  return releaseGuideClaim(user, input);
}

/** '다시 보지 않기' — { key, requestId } */
export async function hideAppGuide(input: unknown): Promise<GuidePrefResponse> {
  allowFeature('training');
  const user = await requireUser();
  return hideGuide(user, input);
}

/** 설정의 '다시 자동 표시' — { key, requestId } */
export async function rearmAppGuide(input: unknown): Promise<GuidePrefResponse> {
  allowFeature('training');
  const user = await requireUser();
  return rearmGuide(user, input);
}

/** 설정 '가이드 다시 보기'의 숨긴 항목 */
export async function loadAppGuideHidden(): Promise<GuideHiddenListResponse> {
  allowFeature('training');
  const user = await requireUser();
  return hiddenGuides(user);
}

/** 한 항목의 가이드 재료(직접 보기 · 미리 보기) — 상태를 바꾸지 않는다 */
export async function loadAppGuideItem(key: unknown): Promise<GuideItemResponse> {
  allowFeature('training');
  const user = await requireUser();
  return guideItem(user, key);
}
