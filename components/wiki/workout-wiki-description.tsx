'use client';

import { PerformMethod } from '@/components/perform-method';
import { WikiDataProvider } from '@/lib/wiki/context';
import { WikiGlossary } from './wiki-glossary';
import { WikiProse } from './wiki-prose';
import { useWikiRead } from './use-wiki-read';

export function WorkoutWikiDescription({ text, ownerId }: { text: string; ownerId: string | null }) {
  const read = useWikiRead(ownerId);
  if (read?.status !== 'ready') return <PerformMethod text={text} referenceLink />;

  return (
    <WikiDataProvider snapshot={read.snapshot}>
      <WikiGlossary>
        <PerformMethod text={text} referenceLink renderText={(line) => <WikiProse text={line} />} />
      </WikiGlossary>
    </WikiDataProvider>
  );
}
