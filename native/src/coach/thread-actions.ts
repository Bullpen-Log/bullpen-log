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
    remove(id: string, done: () => void) {
      show({
        kind: 'form',
        title: '이 대화를 지울까요?',
        detail: '이 대화의 글을 지워요. 정한 목표와 계획은 유지돼요. 지운 대화는 복구할 수 없어요.',
        submit: '지우기',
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
