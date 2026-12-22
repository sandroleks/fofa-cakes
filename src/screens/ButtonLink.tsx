import type { LucideIcon } from 'lucide-react';
import { Link } from 'wouter';
import buttons from '../ui/Button.module.css';

/** Looks like a Button and opens a screen. */
export function ButtonLink({ href, icon: Icon, kind = 'primary', full, className, children }: {
  href: string;
  icon?: LucideIcon;
  kind?: 'primary' | 'outline';
  full?: boolean;
  className?: string;
  children: string;
}) {
  return (
    <Link href={href} style={{ textDecoration: 'none' }}
      className={[buttons.button, buttons[kind], full && buttons.full, className].filter(Boolean).join(' ')}>
      <span className={buttons.stack}>
        <span>
          {Icon && <Icon aria-hidden size={20} strokeWidth={2.2} />}
          {children}
        </span>
      </span>
    </Link>
  );
}
