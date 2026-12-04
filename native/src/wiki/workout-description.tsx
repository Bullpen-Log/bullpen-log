import { Text, View } from 'react-native';
import { WikiDataProvider } from '@/lib/wiki/context';
import { TYPE, type Palette } from '~/lib/ui';
import { instructionMethod, METHOD_TITLE } from '~/lib/instruction-blocks';
import { WikiText } from './prose';
import { WikiReaderProvider } from './reader';
import { useNativeWikiRead } from './use-wiki-read';

export function WorkoutWikiDescription({ text, c }: { text: string; c: Palette }) {
  const read = useNativeWikiRead();
  const style = [TYPE.reading, { color: c.ink }];
  const method = instructionMethod(text).map(({ text, marker }) => marker ? `${marker} ${text}` : text).join('\n');
  if (!method) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={[TYPE.card, { color: c.ink }]}>{METHOD_TITLE}</Text>
      {read?.status === 'ready' ? (
        <WikiDataProvider snapshot={read.snapshot}>
          <WikiReaderProvider>
            <WikiText text={method} style={style} c={c} />
          </WikiReaderProvider>
        </WikiDataProvider>
      ) : <Text style={style}>{method}</Text>}
    </View>
  );
}
