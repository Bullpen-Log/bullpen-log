import { Alert } from 'react-native';
import type { deleteCoachThread, renameCoachThread } from '@/app/actions/coach-chat';
import { cleanTitle } from '@/lib/coach/thread-rules';
import { coachRpc } from './coach-rpc';
import { toast } from '~/shell/toast';

/**
 * 대화 이름 바꾸기 · 지우기(2026-12-07 대화 여러 개, 설계 5-3 · 5-5) — 코치 창의 제목 메뉴와 대화 목록이 같이 쓴다.
 * 지우기는 한 번 더 묻는다(되돌릴 수 없다). 서버가 계정을 다시 확인한다.
 */
export function promptRename(id: string, current: string): Promise<string | null> {
  return new Promise((done) => {
    Alert.prompt(
      '대화 이름',
      '1~40자로 적어 주세요.',
      [
        { text: '취소', style: 'cancel', onPress: () => done(null) },
        {
          text: '바꾸기',
          onPress: async (value?: string) => {
            const title = cleanTitle(value ?? '');
            if (!title) {
              toast('이름은 1~40자로 적어 주세요.');
              return done(null);
            }
            const r = await coachRpc<Awaited<ReturnType<typeof renameCoachThread>>>('coach-chat.renameCoachThread', id, title).catch(() => null);
            if (!r || 'error' in r) {
              toast(r && 'error' in r ? r.error : '신호가 약해요. 다시 해 주세요.');
              return done(null);
            }
            done(title);
          },
        },
      ],
      'plain-text',
      current
    );
  });
}

export function confirmDeleteThread(id: string): Promise<boolean> {
  return new Promise((done) => {
    Alert.alert(
      '이 대화를 지울까요?',
      '이 대화의 글만 지워요. 정한 목표와 바뀐 계획은 그대로예요. 되돌릴 수 없어요.',
      [
        { text: '취소', style: 'cancel', onPress: () => done(false) },
        {
          text: '지우기',
          style: 'destructive',
          onPress: async () => {
            const r = await coachRpc<Awaited<ReturnType<typeof deleteCoachThread>>>('coach-chat.deleteCoachThread', id).catch(() => null);
            if (!r || 'error' in r) {
              toast(r && 'error' in r ? r.error : '신호가 약해요. 다시 해 주세요.');
              return done(false);
            }
            done(true);
          },
        },
      ],
      { cancelable: true, onDismiss: () => done(false) }
    );
  });
}
