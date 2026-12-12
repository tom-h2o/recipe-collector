import type { CSSProperties } from 'react';
import { Toaster } from 'sonner';
import { AlertTriangle, CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { useKeyboardInset } from '@/hooks/useKeyboardInset';
import { useT } from '@/i18n';

/**
 * A spinner of our own. Sonner's stops under "Reduce motion": its stylesheet
 * switches off every animation on a toast's direct children, which is where
 * its spinner sits, so on an iPhone with that setting the toast showed a
 * frozen wheel. iOS keeps its own activity indicator turning under Reduce
 * motion, and so does this one; it is nested deeper than that rule reaches.
 */
function Spinner() {
  return (
    <svg className="app-toast-spinner" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" strokeWidth="2.5" opacity="0.25" />
      <path d="M12 3a9 9 0 0 1 9 9" fill="none" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The app's notifications: one dark capsule at a time, at the bottom of the
 * screen — on a phone just above the tab bar, from `lg` (no tab bar) near the
 * bottom edge — never over the top corner, where it used to lie on a
 * dialog's ✕. It goes by itself; ✕ or a swipe down or sideways takes it away
 * sooner. A newer message replaces the one showing.
 *
 * Sonner still does the work (timing, stacking, swiping, the live region);
 * only its look is replaced (`unstyled`, the `.app-toast` rules in
 * index.css). With the keyboard open the capsule sits on the keyboard, not
 * behind it.
 */
export function AppToaster() {
  const t = useT();
  const keyboard = useKeyboardInset();
  const bottom = keyboard > 0 ? `${keyboard + 12}px` : 'var(--toast-bottom)';

  return (
    <Toaster
      position="bottom-center"
      visibleToasts={1}
      closeButton
      swipeDirections={['bottom', 'left', 'right']}
      className="app-toaster print:hidden"
      containerAriaLabel={t('Notifications')}
      style={{ '--width': '440px' } as CSSProperties}
      offset={{ bottom }}
      mobileOffset={{ bottom, left: '12px', right: '12px' }}
      icons={{
        success: <CircleCheck className="app-toast-icon" data-tone="success" aria-hidden="true" />,
        error: <CircleAlert className="app-toast-icon" data-tone="error" aria-hidden="true" />,
        warning: <AlertTriangle className="app-toast-icon" data-tone="warning" aria-hidden="true" />,
        info: <Info className="app-toast-icon" data-tone="info" aria-hidden="true" />,
        loading: <Spinner />,
        close: <X className="w-4 h-4" aria-hidden="true" />,
      }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: t('Close notification'),
        classNames: {
          toast: 'app-toast glass glass-toast',
        },
      }}
    />
  );
}
