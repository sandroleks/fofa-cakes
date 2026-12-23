import type { LucideIcon } from 'lucide-react';
import { useEffect, useState, type ButtonHTMLAttributes, type Ref } from 'react';
import { Link } from 'wouter';
import styles from './Button.module.css';
import './pressing';

type NativeProps = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

export interface ButtonProps extends NativeProps {
  kind?: 'primary' | 'outline' | 'quiet' | 'danger';
  icon?: LucideIcon;
  /** As wide as its container. */
  full?: boolean;
  /** While set, the button can't be tapped again; after 400 ms it shows this: "Saving…". */
  busy?: string | false;
}

export function Button({
  kind = 'primary', icon: Icon, full, busy, type = 'button', disabled, className, children, ...rest
}: ButtonProps) {
  const slow = useAfter(Boolean(busy), 400);
  const classes = [styles.button, styles[kind], full && styles.full, busy && !slow && styles.waiting, className]
    .filter(Boolean).join(' ');
  return (
    <button {...rest} type={type} className={classes} disabled={disabled || Boolean(busy)}
      aria-busy={busy ? true : undefined}>
      {/* Both texts share one place, so the button never gets narrower. */}
      <span className={styles.stack}>
        <span className={slow ? styles.hidden : undefined}>
          {Icon && <Icon aria-hidden size={20} strokeWidth={2.2} />}
          {children}
        </span>
        {slow && <span>{busy}</span>}
      </span>
    </button>
  );
}

export interface ButtonLinkProps {
  href: string;
  kind?: 'primary' | 'outline';
  icon?: LucideIcon;
  /** As wide as its container. */
  full?: boolean;
  className?: string;
  children: string;
}

/** Looks like a Button and opens a screen. */
export function ButtonLink({ href, kind = 'primary', icon: Icon, full, className, children }: ButtonLinkProps) {
  return (
    <Link href={href} className={[styles.button, styles[kind], full && styles.full, className].filter(Boolean).join(' ')}>
      <span className={styles.stack}>
        <span>
          {Icon && <Icon aria-hidden size={20} strokeWidth={2.2} />}
          {children}
        </span>
      </span>
    </Link>
  );
}

/** True once `on` has lasted `ms`. */
function useAfter(on: boolean, ms: number): boolean {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = window.setTimeout(() => setPassed(true), ms);
    return () => {
      window.clearTimeout(timer);
      setPassed(false);
    };
  }, [on, ms]);
  return on && passed;
}

export interface IconButtonProps extends Omit<NativeProps, 'children'> {
  /** What it does, for screen readers. */
  label: string;
  icon: LucideIcon;
}

export function IconButton({ label, icon: Icon, type = 'button', className, ...rest }: IconButtonProps) {
  return (
    <button {...rest} type={type} aria-label={label} className={[styles.icon, className].filter(Boolean).join(' ')}>
      <Icon aria-hidden size={24} strokeWidth={1.9} />
    </button>
  );
}
