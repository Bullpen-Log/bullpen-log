'use server';

import { requireOperator, requireOrgCan } from '@/lib/org/access';
import { revalidatePath } from 'next/cache';
import { canRequestNotice, noticeRecipients, noticeStillDue } from '@/lib/notification-delivery';
import { notify } from '@/lib/notify';
import { after } from 'next/server';
import { prisma } from '@/lib/prisma';
import { NOTICE_BODY_MAX, NOTICE_TITLE_MAX } from '@/lib/org/rules';

/** 조직 공지(OrgNotice, 5단계) — 앱 전체 공지(SupportNotice)와 다른 표. 선수는 /join 의 '참여한 팀 · 레슨장'에서 본다 */

export type OrgActionState = { error?: string; success?: string } | undefined;

export async function saveOrgNotice(_prev: OrgActionState, formData: FormData): Promise<OrgActionState> {
  const user = await requireOperator();
  const org = await requireOrgCan(user, String(formData.get('orgId') ?? ''), 'notice.publish');
  const id = String(formData.get('id') ?? '').trim();
  const title = String(formData.get('title') ?? '').trim().slice(0, NOTICE_TITLE_MAX);
  const body = String(formData.get('body') ?? '').trim().slice(0, NOTICE_BODY_MAX);
  const pinned = formData.get('pinned') === 'on';
  if (!title) return { error: '제목을 적어 주세요.' };
  if (!body) return { error: '내용을 적어 주세요.' };
  if (id) {
    const found = await prisma.orgNotice.findFirst({ where: { id, orgId: org.id }, select: { id: true } });
    if (!found) return { error: '공지를 찾을 수 없어요.' };
    await prisma.orgNotice.update({ where: { id }, data: { title, body, pinned } });
  } else {
    const notice = await prisma.orgNotice.create({ data: { orgId: org.id, title, body, pinned, authorId: user.id } });
    if (canRequestNotice(org.kind, id, formData.get('requestRead'))) {
      after(async () => {
        const recipients = await noticeRecipients(prisma, org.id, notice.id, user.id);
        for (let i = 0; i < recipients.length; i += 8) {
          await Promise.all(recipients.slice(i, i + 8).map(({ userId, memberId }) =>
            notify(userId, {
              kind: 'team', topic: `team:${org.id}`, actionKey: `notice:${notice.id}`,
              eventKey: `notice:${notice.id}`, revision: '1',
              confirm: (tx) => noticeStillDue(tx, { orgId: org.id, noticeId: notice.id, authorId: user.id, userId, memberId }),
              title: '팀 공지를 확인해 주세요.', previewTitle: '팀 공지 확인 요청이 왔습니다.',
              link: `/org/notice-view?member=${memberId}&id=${notice.id}`,
            })
          ));
        }
      });
    }
  }
  revalidatePath('/manage/notices');
  revalidatePath('/manage');
  revalidatePath('/join');
  return { success: id ? '고쳤어요.' : '올렸어요.' };
}

export async function deleteOrgNotice(formData: FormData) {
  const user = await requireOperator();
  const n = await prisma.orgNotice.findUnique({ where: { id: String(formData.get('id') ?? '') }, select: { id: true, orgId: true } });
  if (!n) return;
  await requireOrgCan(user, n.orgId, 'notice.publish');
  await prisma.$transaction([prisma.orgNoticeRead.deleteMany({ where: { noticeId: n.id } }), prisma.orgNotice.delete({ where: { id: n.id } })]);
  revalidatePath('/manage/notices');
  revalidatePath('/manage');
  revalidatePath('/join');
}
