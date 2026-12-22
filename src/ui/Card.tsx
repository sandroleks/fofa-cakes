import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from 'react';
import { Link } from 'wouter';
import styles from './Card.module.css';

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/** A white card with a soft shadow. `large`: it fills the width of the page, with rounder corners. */
export function Card({ large, className, ...rest }: ComponentProps<'section'> & { large?: boolean }) {
  return <section {...rest} className={classes(styles.card, large && styles.large, className)} />;
}

/** A card that opens a screen. For a list of things with a picture, take a CardRow. */
export function CardLink({ href, onClick, className, children }: {
  href: string;
  onClick?: () => void;
  className?: string;
  children: ReactNode;
}) {
  return <Link href={href} onClick={onClick} className={classes(styles.card, styles.press, className)}>{children}</Link>;
}

/** A card that does something here, such as opening a panel. */
export function CardButton({ type = 'button', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...rest} type={type} className={classes(styles.card, styles.press, className)} />;
}
