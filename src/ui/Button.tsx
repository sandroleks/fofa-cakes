import type { LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, Ref } from 'react';
import styles from './Button.module.css';

type NativeProps = ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> };

export interface ButtonProps extends NativeProps {
  kind?: 'primary' | 'outline' | 'quiet' | 'danger';
  icon?: LucideIcon;
  /** As wide as its container. */
  full?: boolean;
  /** While set, the button is disabled and shows this instead: "Saving…". */
  busy?: string | false;
}

export function Button({
  kind = 'primary', icon: Icon, full, busy, type = 'button', disabled, className, children, ...rest
}: ButtonProps) {
  const classes = [styles.button, styles[kind], full && styles.full, className].filter(Boolean).join(' ');
  return (
    <button {...rest} type={type} className={classes} disabled={disabled || Boolean(busy)}>
      {busy || (
        <>
          {Icon && <Icon aria-hidden size={20} strokeWidth={2.2} />}
          {children}
        </>
      )}
    </button>
  );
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
