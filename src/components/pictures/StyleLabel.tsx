import { Palette } from 'lucide-react';
import { useT } from '@/i18n';
import { styleAndVariant } from '@/lib/pictureStyles';

/**
 * Said on the recipe's picture whenever it is a painting: its style, with the
 * variant ("Pop Art · Screen print"), and "for this recipe only" when the
 * person chose it for this recipe, otherwise one Baroque recipe among
 * Post-Impressionist ones looks like a mistake. Opens the overview, where
 * Back to my style undoes it.
 */
export function StyleLabel({ style, variant, recipeOnly, onOpen }: { style: string; variant: string | null; recipeOnly: boolean; onOpen: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onOpen}
      data-style-label
      className="absolute bottom-3 left-3 z-10 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full glass glass-dark px-3 py-1.5 text-xs font-sans font-semibold text-white print:hidden"
    >
      <Palette className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{recipeOnly ? t('{style} · for this recipe only', { style: styleAndVariant(style, variant) }) : styleAndVariant(style, variant)}</span>
    </button>
  );
}
