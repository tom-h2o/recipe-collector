import type { CSSProperties, ReactNode, RefObject } from 'react';
import { X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { isPhoneWidth, useContentSwipeToClose, useSwipeToClose } from '@/hooks/useSwipeToClose';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useT } from '@/i18n';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  /**
   * Keep the title for screen readers only. For a sheet whose content says
   * what it is by itself (the account list opens with the person's name).
   */
  hideTitle?: boolean;
  /** One line under the title. */
  description?: ReactNode;
  children: ReactNode;
  /** What takes focus on opening; the first control otherwise. */
  initialFocus?: RefObject<HTMLElement | null>;
  /**
   * Opened on top of another dialog (the open recipe). A nested dialog gets
   * no backdrop unless asked: without one the sheet floats on an undimmed
   * recipe, and a click beside it lands on nothing.
   */
  nested?: boolean;
  className?: string;
}

/**
 * The app's panel for a short task or a list of choices: a sheet rising from
 * the bottom edge on a phone, where a thumb reaches it and the screen behind
 * stays visible above it, and a centred dialog from `sm` up.
 *
 * Built on the Dialog primitive, so it traps focus, closes on Escape and on a
 * tap beside it, and returns focus to what opened it. The title is the serif
 * the rest of the app uses for headings; the surface is opaque, like every
 * dialog (glass is for bars and menus).
 *
 * On a phone the sheet runs to the bottom edge and pads its content by the
 * home indicator's strip, so nothing tappable sits under it. Its handle, title
 * and ✕ stay at the top while the content below them scrolls. It closes when
 * pulled down: by its handle or title row at any time (`useSwipeToClose`), and
 * anywhere on its content once that is scrolled to the top
 * (`useContentSwipeToClose`), as a sheet in iOS itself does.
 */
export function Sheet({ open, onClose, title, hideTitle, description, children, initialFocus, nested, className }: Props) {
  const t = useT();
  const swipe = useSwipeToClose(onClose, isPhoneWidth);
  // The content can be pulled down too, once it is scrolled to its top.
  const contentSwipe = useContentSwipeToClose(onClose, isPhoneWidth);
  // While the keyboard is open the sheet sits on top of it (see the hook).
  const keyboard = useKeyboardInset(open);
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      {nested && (
        <DialogPortal>
          <DialogOverlay forceRender className="bg-black/40" />
        </DialogPortal>
      )}
      <DialogContent
        showCloseButton={false}
        initialFocus={initialFocus}
        data-sheet
        style={{ '--sheet-keyboard': `${keyboard}px` } as CSSProperties}
        className={cn(
          // Phone: pinned to the bottom, full width, rounded on top only.
          'top-auto bottom-[var(--sheet-keyboard,0px)] left-0 translate-x-0 translate-y-0 w-full max-w-none rounded-t-3xl rounded-b-none',
          'max-h-[calc(100dvh-var(--safe-top)-2rem-var(--sheet-keyboard,0px))] gap-0 p-0',
          // A column whose head stays put and whose body scrolls. The whole
          // sheet used to scroll as one, handle, title and ✕ included, so
          // after reading down a long answer neither the ✕ nor the grab zone
          // was on screen. Flex, not the dialog's grid: a grid column grew to
          // its longest unbroken line (a list of long titles, each cut short
          // with an ellipsis, made the content 729 px wide on a 390 px phone),
          // while a flex column's items are as wide as the sheet.
          'flex flex-col overflow-hidden',
          'pb-[var(--safe-bottom)] pl-[var(--safe-left)] pr-[var(--safe-right)]',
          'bg-white dark:bg-card text-sk-on-surface dark:text-foreground ring-sk-outline-variant/40 dark:ring-border shadow-xl',
          'data-open:zoom-in-100 data-closed:zoom-out-100 data-open:slide-in-from-bottom-6 sm:data-open:slide-in-from-bottom-0 sm:data-open:zoom-in-95 sm:data-closed:zoom-out-95',
          // From sm: the centred dialog, clear of both safe-area strips.
          'sm:top-[var(--dialog-top)] sm:bottom-auto sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-full sm:max-w-md sm:rounded-2xl',
          'sm:max-h-[var(--dialog-max-h)] sm:pb-0 sm:pl-0 sm:pr-0',
          className,
        )}
      >
        {/* The grab zone: the handle and the title row. `touch-none` so the
            browser leaves the gesture to us instead of scrolling the page. */}
        <div {...swipe} data-sheet-grab className="shrink-0 max-sm:touch-none max-sm:cursor-grab">
        <div aria-hidden="true" className="sm:hidden mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-sk-outline-variant dark:bg-border" />
        <div className={hideTitle ? 'relative h-3 sm:h-5' : 'flex items-start justify-between gap-3 px-5 pt-4 sm:pt-5 pb-3'}>
          <div className="min-w-0">
            <DialogTitle className={hideTitle ? 'sr-only' : 'font-serif text-xl font-normal text-sk-on-surface dark:text-foreground'}>{title}</DialogTitle>
            {description && (
              <DialogDescription className="mt-1 text-sm font-sans text-sk-on-surface-variant dark:text-muted-foreground">
                {description}
              </DialogDescription>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close')}
            className={`${hideTitle ? 'absolute right-3.5 top-1 sm:top-3 z-10' : 'shrink-0 -mr-1.5'} inline-flex h-9 w-9 items-center justify-center rounded-full text-sk-outline dark:text-muted-foreground hover:bg-sk-surface-low dark:hover:bg-muted hover:text-sk-on-surface dark:hover:text-foreground transition-colors`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        </div>
        <div
          ref={contentSwipe}
          data-sheet-body
          className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5"
        >
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
