import type { deleteCoachThread, renameCoachThread } from '@/app/actions/coach-chat';
import { cleanTitle } from '@/lib/coach/thread-rules';
import { useAppCoachLocale } from '~/lib/app-language';
import { coachRpc } from './coach-rpc';
import { useCoachPanels } from './coach-panels';
import { coachCopy } from './i18n';

export function useThreadActions() {
  const { show } = useCoachPanels();
  const t = coachCopy(useAppCoachLocale());
  return {
    rename(id: string, current: string, done: (title: string) => void) {
      show({
        kind: 'form',
        title: t.renameTitle,
        detail: t.renameDetail,
        initial: current,
        submit: t.save,
        apply: async (value) => {
          const title = cleanTitle(value);
          if (!title) throw new Error(t.renameInvalid);
          const r = await coachRpc<Awaited<ReturnType<typeof renameCoachThread>>>(
            'coach-chat.renameCoachThread',
            id,
            title
          ).catch(() => null);
          if (!r || 'error' in r) throw new Error(r?.error ?? t.weakRetry);
          done(title);
        },
      });
    },
    /** main — 메인 대화는 마디만 비우고 같은 대화로 남는다(2026-12-09) */
    remove(id: string, done: () => void, main = false) {
      show({
        kind: 'form',
        title: main ? t.clearMainTitle : t.deleteTitle,
        detail: main ? t.clearMainBody : t.deleteBody,
        submit: main ? t.clearAction : t.deleteAction,
        danger: true,
        apply: async () => {
          const r = await coachRpc<Awaited<ReturnType<typeof deleteCoachThread>>>(
            'coach-chat.deleteCoachThread',
            id
          ).catch(() => null);
          if (!r || 'error' in r) throw new Error(r?.error ?? t.weakRetry);
          done();
        },
      });
    },
  };
}
