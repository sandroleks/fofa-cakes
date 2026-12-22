import { useEffect, useRef, useState } from 'react';
import { eur } from '../domain/format';
import styles from './Amount.module.css';

const DURATION = 200;

export interface AmountProps {
  value: number;
  className?: string;
}

/**
 * Euros that move to a new value instead of blinking. Screen readers only get
 * the value itself. It takes the font of the text around it.
 */
export function Amount({ value, className }: AmountProps) {
  const [{ shown, from }, setState] = useState({ shown: value, from: value });
  const latest = useRef(value);

  useEffect(() => {
    const start = latest.current;
    if (start === value) return;
    const show = (next: number, origin: number) => {
      latest.current = next;
      setState({ shown: next, from: origin });
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      show(value, value);
      return;
    }
    let began: number | undefined;
    let frame = requestAnimationFrame(function step(time) {
      began ??= time;
      const done = Math.min(1, (time - began) / DURATION);
      if (done === 1) return show(value, value);
      show(start + (value - start) * (1 - (1 - done) ** 3), start);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);

  // Room for the longer of the two ends, so the width changes once, not on every frame.
  const ends = [eur(value), eur(shown === value ? value : from), eur(from)];
  const room = shown === value ? eur(value) : ends.reduce((a, b) => (b.length > a.length ? b : a));

  return (
    <span className={[styles.amount, className].filter(Boolean).join(' ')} data-amount>
      <span className={styles.spoken}>{eur(value)}</span>
      {/* Drawn by the style sheet, so the page's text holds the value only once. */}
      <span className={styles.seen} data-room={room} data-text={eur(shown)} aria-hidden="true" />
    </span>
  );
}
