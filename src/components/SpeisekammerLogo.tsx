import { useId } from 'react';

/**
 * The Speisekammer mark: a preserving jar with an S on it.
 *
 * A jar is what a Speisekammer (pantry) holds, something good put by for
 * later; the S makes it this jar and not any jam brand's. It replaced a
 * skeleton key, which fitted the word "vault" but said nothing about food:
 * on a Home Screen it could have been a password manager.
 *
 * One drawing for every screen (it used to be copied into the header and the
 * footer as well, each slightly different). Drawn in `currentColor`, with the
 * S cut out of the jar by a mask, so it sits on any ground in either theme.
 * `plain` leaves the S out, for sizes where it would be a smudge (below about
 * 20 px). The same shapes, with fixed colours, are in `public/favicon.svg`
 * and the PNG icons; `scripts/make-icons.mjs` draws those.
 */
const LID = { x: 20.5, y: 7, width: 23, height: 7.5, rx: 3.2 };
const BODY = 'M23.5 17.5h17c1.800 0 2.300 1.100 3.300 2.500 1.900 2.600 4.200 4.400 4.200 8.600V49a8 8 0 0 1-8 8H24a8 8 0 0 1-8-8V28.600c0-4.200 2.300-6 4.200-8.600 1-1.400 1.500-2.500 3.300-2.500z';
const S = 'M39.400 30.400c.300-2.700-2.300-4.600-5.600-4.300-4 .400-6.400 3.500-4.600 6.500 1.700 2.800 6.800 2.900 8.500 6 1.600 3-1 6.600-5.300 6.700-3.600.100-6.100-2-5.600-4.900';

interface Props {
  size?: number;
  /** Without the S: for very small sizes. */
  plain?: boolean;
  className?: string;
  /** The lid pops off and the jar wobbles (the header's easter egg, JarButton). */
  open?: boolean;
}

export function SpeisekammerLogo({ size = 48, plain = false, className = 'text-sk-primary dark:text-primary', open = false }: Props) {
  const mask = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`jar ${className}`}
      data-open={open || undefined}
    >
      {!plain && (
        <defs>
          <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
            <rect width="64" height="64" fill="#fff" />
            <path d={S} transform="translate(0 2.5)" fill="none" stroke="#000" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          </mask>
        </defs>
      )}
      <rect {...LID} className="jar-lid" />
      <path d={BODY} className="jar-body" mask={plain ? undefined : `url(#${mask})`} />
    </svg>
  );
}
