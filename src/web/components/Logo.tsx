/**
 * The Imagequiz logo (docs/logo/logo.svg): Lucide's "image" icon with a question mark for the sun,
 * its top-right corner breaking up into squares like a photo being revealed. Colour: currentColor.
 */
export function Logo({ className, size }: { className?: string; size?: number | string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      <g transform="translate(9 9.7) scale(0.62) translate(-12 -12.2)" strokeWidth={3.2}>
        <path d="M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5" />
        <path d="M12 17h.01" />
      </g>
      <g fill="currentColor" stroke="none">
        <rect x="15.2" y="2" width="2.4" height="2.4" rx="0.5" />
        <rect x="20" y="6.6" width="2" height="2" rx="0.45" opacity="0.8" />
        <rect x="19.1" y="2.6" width="1.7" height="1.7" rx="0.4" opacity="0.55" />
      </g>
    </svg>
  );
}
