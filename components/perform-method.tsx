import type { ReactNode } from 'react';
import { instructionMethod, METHOD_TITLE } from '@/lib/instruction-blocks';
import { instagramReferenceLabel, splitInstagramReference } from '@/lib/mechanics/reference-draft';

export function PerformMethod({
  text,
  showTitle = true,
  referenceLink = false,
  renderText,
}: {
  text: string;
  showTitle?: boolean;
  referenceLink?: boolean;
  renderText?: (text: string) => ReactNode;
}) {
  const reference = referenceLink ? splitInstagramReference(text) : null;
  const lines = instructionMethod(reference?.text ?? text);
  if (!lines.length && !reference?.url) return null;

  return (
    <div className="space-y-2 text-sm leading-relaxed text-ink/85">
      {lines.length > 0 && showTitle && <h3 className="font-semibold text-ink">{METHOD_TITLE}</h3>}
      {lines.map((line, index) => (
        <div key={index} className="flex gap-2">
          {line.marker && <span className="shrink-0 text-sky-strong">{line.marker}</span>}
          <span className="min-w-0 whitespace-pre-wrap break-keep">{renderText ? renderText(line.text) : line.text}</span>
        </div>
      ))}
      {reference?.url && (
        <a href={reference.url} target="_blank" rel="noreferrer" className="inline-block font-semibold text-sky-strong">
          {instagramReferenceLabel(reference.segment)} ↗
        </a>
      )}
    </div>
  );
}
