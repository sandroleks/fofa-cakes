import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'wouter';
import styles from './Card.module.css';

const classes = (large: boolean | undefined, className: string | undefined, ...more: string[]) =>
  [styles.card, large && styles.large, ...more, className].filter(Boolean).join(' ');

/** A white card with a soft shadow. `large`: it fills the width of the page, with rounder corners. */
export function Card({ large, className, ...rest }: ComponentProps<'section'> & { large?: boolean }) {
  return <section {...rest} className={classes(large, className)} />;
}

/** A card that opens a screen, as in a list. Say the most important thing first: it is read as one text. */
export function CardLink({ href, onClick, className, children }: {
  href: string;
  onClick?: () => void;
  className?: string;
  children: ReactNode;
}) {
  return <Link href={href} onClick={onClick} className={classes(false, className, styles.link!)}>{children}</Link>;
}
