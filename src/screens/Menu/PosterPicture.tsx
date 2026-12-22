/** A small poster, for the menu's empty screens. */
export function PosterPicture({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 160" aria-hidden="true">
      <g transform="rotate(-5 60 80)">
        <rect x="19" y="10" width="86" height="146" rx="8" fill="#3a0f22" opacity="0.1" />
        <rect x="17" y="6" width="86" height="146" rx="8" fill="#fbf5ef" />
        <path d="M17 43V14a8 8 0 0 1 8-8h70a8 8 0 0 1 8 8v29H81V34a21 21 0 0 0-42 0v9z" fill="#f3adb9" />
        <path d="M17 43h22v-9a21 21 0 0 1 42 0v9h22" fill="none" stroke="#b52049" strokeWidth="1.4" />
        <path d="M60 31.5c-4.6-3.4-7-5.6-7-8.3a3.6 3.6 0 0 1 7-1.3 3.6 3.6 0 0 1 7 1.3c0 2.7-2.4 4.9-7 8.3z" fill="#b52049" />
        <g strokeLinecap="round" strokeWidth="4">
          <path d="M30 60h30M30 86h38M30 112h26" stroke="#3a0f22" />
          <path d="M30 69h18M30 95h22M30 121h16" stroke="#6d321e" strokeWidth="2.6" opacity="0.7" />
        </g>
        <rect x="39" y="133" width="42" height="11" rx="5.5" fill="#f3adb9" opacity="0.7" />
      </g>
    </svg>
  );
}
