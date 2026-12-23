import { useEffect, useRef, useState } from 'react';
import { eur } from '../domain/format';
import styles from './Amount.module.css';
import { time } from './motion';
import { takesText } from './typing';

/** The last thing she did was typing, and no tap. */
let typed = false;
window.addEventListener('input', () => { typed = true; }, true);
window.addEventListener('click', () => { typed = false; }, true);

export interface AmountProps {
  value: number;
  className?: string;
}

/**
 * Euros that move to a new value after a tap instead of blinking: after a suggested price, or Undo.
 * While she types they follow each digit at once. Screen readers only get the value itself. It takes the font of the text around it.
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
    const duration = time('small');
    if (duration === 0 || (typed && takesText(document.activeElement))) {
      show(value, value);
      return;
    }
    let began: number | undefined;
    let frame = requestAnimationFrame(function step(now) {
      began ??= now;
      const done = Math.min(1, (now - began) / duration);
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
