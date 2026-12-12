'use server';

import { requireOperator, requireOrgCan } from '@/lib/org/access';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { EVENT_MEMO_MAX, EVENT_TITLE_MAX, isDateKey, isEventKind, timeOk } from '@/lib/org/rules';
import { dbDate } from '@/lib/nutrition/days';
import { appNow } from '@/lib/clock';
import { EVENT_STATUS_LABEL, isEventStatus } from '@/lib/org/lesson-pitch';
import { clearTeamWork } from '@/lib/org/team-session-store';
import { eventLine, eventPlayerUsers, notifyEventPlayers, notifyRemovedEventPlayers, retireEventNotifications } from '@/lib/org/notify-org';
import { orgOpenHref } from '@/lib/org/space-nav';
import { toDateKey } from '@/lib/pitch-stats';

/**
 * 조직 일정(OrgEvent, 5단계 팀 달력 · 4단계 레슨 시간표) — 선수 개인의 CalendarEvent 와 다른 표. 모두 requireMaster → requireOrg.
 * 레슨은 회원(memberId)에 붙는다 — 레슨장 홈의 '오늘 레슨'이 그 회원 카드로 간다.
 */

export type OrgActionState = { error?: string; success?: string } | undefined;

export async function saveOrgEvent(_prev: OrgActionState, formData: FormData): Promise<OrgActionState> {
  const user = await requireOperator();
  const org = await requireOrgCan(user, String(formData.get('orgId') ?? ''), 'schedule.manage');
  const id = String(formData.get('id') ?? '').trim();
  const date = String(formData.get('date') ?? '');
  if (!isDateKey(date)) return { error: '날짜를 골라 주세요.' };
  const time = String(formData.get('time') ?? '').trim();
  if (time && !timeOk(time)) return { error: '시각은 HH:MM 꼴로 적어 주세요.' };
  const kind = String(formData.get('kind') ?? '');
  if (!isEventKind(kind)) return { error: '종류를 골라 주세요.' };
  const memberId = String(formData.get('memberId') ?? '').trim() || null;
  let title = String(formData.get('title') ?? '').trim().slice(0, EVENT_TITLE_MAX);
  const memo = String(formData.get('memo') ?? '').trim().slice(0, EVENT_MEMO_MAX) || null;

  if (memberId) {
    const m = await prisma.orgMember.findFirst({
      where: { id: memberId, orgId: org.id, status: 'ACTIVE' },
      select: { nickname: true },
    });
    if (!m) return { error: '회원을 찾을 수 없어요.' };
    if (!title) title = `${m.nickname} 레슨`;
  }
  if (!title) return { error: '제목을 적어 주세요.' };

  const data = { date: dbDate(date), time: time || null, kind, title, memo, memberId };
  /* 알림(계약 9-6 ③-1): 오늘 · 앞으로의 일정만, 새로 · 날짜 · 시각 · 이름 · 종류 · 대상이 바뀔 때만(메모만 고치면 안 보냄) */
  const today = toDateKey(appNow());
  if (id) {
    const found = await prisma.orgEvent.findFirst({ where: { id, orgId: org.id }, select: { id: true, date: true, time: true, kind: true, title: true, memberId: true, status: true } });
    if (!found) return { error: '일정을 찾을 수 없어요.' };
    const saved = await prisma.orgEvent.update({ where: { id }, data, select: { updatedAt: true } });
    const changed = toDateKey(found.date) !== date || found.time !== data.time || found.kind !== kind || found.title !== title || found.memberId !== memberId;
    if (changed && date >= today && found.status !== 'canceled')
      await notifyEventPlayers(org.id, { id, memberId }, {
        kind: 'team', title: '일정이 바뀌었어요', previewTitle: '팀 일정이 변경되었습니다.',
        body: eventLine(data), link: orgOpenHref(org.id, 'p', 'schedule', { kind: 'event', id }),
        eventKey: `event:${id}`, revision: saved.updatedAt.toISOString(),
        urgentDate: toDateKey(found.date) === today ? today : date,
      });
    else if (found.memberId !== memberId) await retireEventNotifications(id, saved.updatedAt.toISOString());
  } else {
    const made = await prisma.orgEvent.create({ data: { ...data, orgId: org.id, createdById: user.id }, select: { id: true, updatedAt: true } });
    if (date >= today)
      await notifyEventPlayers(org.id, { id: made.id, memberId }, {
        kind: 'team', title: '새 일정이 잡혔어요', body: eventLine(data),
        link: orgOpenHref(org.id, 'p', 'schedule', { kind: 'event', id: made.id }),
        eventKey: `event:${made.id}`, revision: made.updatedAt.toISOString(),
      });
  }
  revalidatePath('/manage/calendar');
  revalidatePath('/manage');
  return { success: id ? '고쳤어요.' : '더했어요.' };
}

export async function deleteOrgEvent(formData: FormData) {
  const user = await requireOperator();
  const ev = await prisma.orgEvent.findUnique({
    where: { id: String(formData.get('id') ?? '') },
    select: { id: true, orgId: true, date: true, time: true, title: true, memberId: true, status: true, updatedAt: true },
  });
  if (!ev) return;
  await requireOrgCan(user, ev.orgId, 'schedule.manage');
  /* 알릴 사람은 지우기 전에(계약 9-6 ③-1) — 오늘 · 앞으로의 살아 있는 일정만. 지운 일정은 열 곳이 없어 일정 탭으로 */
  const tell = toDateKey(ev.date) >= toDateKey(appNow()) && ev.status !== 'canceled' ? await eventPlayerUsers(ev.orgId, ev, undefined, ev.updatedAt.toISOString()) : [];
  /* 3단계 참석 · 메뉴 · 등판도 같이 지운다. 남긴 수행일지(선수 운동 세트)는 실제로 한 운동일 수 있어 기본은 그대로 —
     화면이 물어 '같이 빼기'(work=remove)를 고르면 뺀다(계약 9-6 ①-6 F, 결정 4) */
  if (formData.get('work') === 'remove') await clearTeamWork(ev.id, user.id);
  await prisma.$transaction([
    prisma.orgEventAttendee.deleteMany({ where: { eventId: ev.id } }),
    prisma.orgPlan.deleteMany({ where: { eventId: ev.id } }),
    prisma.orgOuting.deleteMany({ where: { eventId: ev.id } }),
    prisma.orgComment.deleteMany({ where: { eventId: ev.id } }),
    prisma.orgEvent.delete({ where: { id: ev.id } }),
  ]);
  await notifyRemovedEventPlayers(ev.orgId, ev.id, tell, {
    kind: 'team', title: '일정이 빠졌어요', previewTitle: '팀 일정이 삭제되었습니다.',
    body: eventLine(ev), link: orgOpenHref(ev.orgId, 'p', 'schedule'),
    eventKey: `event:${ev.id}`, revision: 'removed', urgentDate: toDateKey(ev.date),
  });
  revalidatePath('/manage/calendar');
  revalidatePath('/manage');
}

/** 지도 활동 확인(2단계, 결정 6) — 예정 · 실시 · 취소. 출석 · 수강권과 무관하다. 실시로 바꾼 때를 남긴다 */
export async function setOrgEventStatus(formData: FormData): Promise<OrgActionState> {
  const user = await requireOperator();
  const status = String(formData.get('status') ?? '');
  if (!isEventStatus(status)) return { error: '상태를 골라 주세요.' };
  const ev = await prisma.orgEvent.findUnique({
    where: { id: String(formData.get('id') ?? '') },
    select: { id: true, orgId: true, status: true, date: true, time: true, title: true, memberId: true },
  });
  if (!ev) return { error: '일정을 찾을 수 없어요.' };
  await requireOrgCan(user, ev.orgId, 'schedule.manage');
  /* 취소하며 '남긴 수행일지도 빼기'를 고른 때(결정 4) */
  if (status === 'canceled' && formData.get('work') === 'remove') await clearTeamWork(ev.id, user.id);
  if (ev.status !== status) {
    const saved = await prisma.orgEvent.update({ where: { id: ev.id }, data: { status, doneAt: status === 'done' ? appNow() : null }, select: { updatedAt: true, date: true, time: true, title: true, memberId: true, id: true } });
    /* 취소 · 되살림은 선수에게(계약 9-6 ③-1) — 오늘 · 앞으로의 일정만 */
    if ((status === 'canceled' || ev.status === 'canceled') && toDateKey(saved.date) >= toDateKey(appNow()))
      await notifyEventPlayers(ev.orgId, saved, {
        kind: 'team',
        eventKey: `event:${ev.id}`, revision: saved.updatedAt.toISOString(),
        urgentDate: toDateKey(saved.date),
        previewTitle: status === 'canceled' ? '팀 일정이 취소되었습니다.' : '팀 일정이 복구되었습니다.',
        title: status === 'canceled' ? '일정이 취소됐어요' : '취소한 일정을 다시 잡았어요',
        body: eventLine(saved),
        link: orgOpenHref(ev.orgId, 'p', 'schedule', { kind: 'event', id: ev.id }),
      });
  }
  revalidatePath('/manage/calendar');
  revalidatePath('/manage');
  return { success: EVENT_STATUS_LABEL[status] };
}
