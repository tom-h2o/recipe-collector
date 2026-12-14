import { Palette } from 'lucide-react';
import { useT } from '@/i18n';
import { styleLabel } from '@/lib/pictureStyles';

/**
 * Said on the recipe's picture when this recipe is shown in a style other
 * than the person's own ("Baroque · this recipe only"): otherwise one Baroque
 * recipe among Post-Impressionist ones looks like a mistake. Opens the
 * overview, where Back to my style undoes it.
 */
export function StyleLabel({ style, onOpen }: { style: string; onOpen: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onOpen}
      data-style-label
      className="absolute bottom-3 left-3 z-10 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full glass glass-dark px-3 py-1.5 text-xs font-sans font-semibold text-white print:hidden"
    >
      <Palette className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{t('{style} · this recipe only', { style: styleLabel(style) })}</span>
    </button>
  );
}
