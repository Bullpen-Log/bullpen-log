import type { deleteCoachThread, renameCoachThread } from '@/app/actions/coach-chat';
import { cleanTitle } from '@/lib/coach/thread-rules';
import { coachRpc } from './coach-rpc';
import { useCoachPanels } from './coach-panels';

export function useThreadActions() {
  const { show } = useCoachPanels();
  return {
    rename(id: string, current: string, done: (title: string) => void) {
      show({
        kind: 'form',
        title: '대화 이름',
        detail: '목록에 표시할 이름을 입력해 주세요.',
        initial: current,
        submit: '저장',
        apply: async (value) => {
          const title = cleanTitle(value);
          if (!title) throw new Error('이름은 1~40자로 적어 주세요.');
          const r = await coachRpc<Awaited<ReturnType<typeof renameCoachThread>>>(
            'coach-chat.renameCoachThread',
            id,
            title
          ).catch(() => null);
          if (!r || 'error' in r) throw new Error(r?.error ?? '신호가 약해요. 다시 시도해 주세요.');
          done(title);
        },
      });
    },
    /** main — 메인 대화는 마디만 비우고 같은 대화로 남는다(2026-12-09) */
    remove(id: string, done: () => void, main = false) {
      show({
        kind: 'form',
        title: main ? '메인 대화를 비울까요?' : '이 대화를 지울까요?',
        detail: main
          ? '메인 대화의 글을 지워요. 메인 대화는 그대로 남고, 정한 목표와 계획은 유지돼요. 지운 글은 복구할 수 없어요.'
          : '이 대화의 글을 지워요. 정한 목표와 계획은 유지돼요. 지운 대화는 복구할 수 없어요.',
        submit: main ? '비우기' : '지우기',
        danger: true,
        apply: async () => {
          const r = await coachRpc<Awaited<ReturnType<typeof deleteCoachThread>>>(
            'coach-chat.deleteCoachThread',
            id
          ).catch(() => null);
          if (!r || 'error' in r) throw new Error(r?.error ?? '신호가 약해요. 다시 시도해 주세요.');
          done();
        },
      });
    },
  };
}
