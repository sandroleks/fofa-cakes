import { Check } from 'lucide-react';
import { useRef, type MouseEvent, type PointerEvent } from 'react';
import styles from './Switch.module.css';

/** From here on the knob follows the finger, in px. */
const FOLLOWS = 4;
/** Up to here it is still a tap: fingers slide a little. */
const TAP = 10;
/** The same where the knob had nowhere to go. The browsers send a click for about as long. */
const TAP_AT_EDGE = 15;

/**
 * On or off, at once: by a tap, or dragged like the phone's own. The tick and the place of the knob
 * say it without the colour.
 */
export function Switch({ label, on, disabled, onChange }: {
  label: string;
  on: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  /** `at`: where the knob is, from 0 to 1. Null until it is dragged. `far`: the farthest the finger has been. */
  const drag = useRef<{ id: number; x: number; from: number; way: number; at: number | null; far: number } | null>(null);
  const dragged = useRef(false);

  const show = (button: HTMLElement, at: number | null) => {
    button.toggleAttribute('data-dragged', at !== null);
    if (at === null) button.style.removeProperty('--on');
    else button.style.setProperty('--on', String(at));
  };
  const down = (event: PointerEvent<HTMLElement>) => {
    // What lies in a locked button still reports the finger.
    if (!event.isPrimary || disabled) return;
    dragged.current = false;
    const way = Number.parseFloat(getComputedStyle(event.currentTarget).getPropertyValue('--way'));
    drag.current = { id: event.pointerId, x: event.clientX, from: Number(on), way, at: null, far: 0 };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const now = drag.current;
    if (now?.id !== event.pointerId) return;
    const dx = event.clientX - now.x;
    if (now.at === null) {
      if (Math.abs(dx) < FOLLOWS) return;
      dragged.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    now.far = Math.max(now.far, Math.abs(dx));
    now.at = Math.min(1, Math.max(0, now.from + dx / now.way));
    show(event.currentTarget, now.at);
  };
  /** The finger lifts, or the page scrolls after all. */
  const end = (event: PointerEvent<HTMLElement>, lifted: boolean) => {
    const now = drag.current;
    if (now?.id !== event.pointerId) return;
    drag.current = null;
    if (now.at === null) return;
    show(event.currentTarget, null);
    if (lifted && now.far < (now.at === now.from ? TAP_AT_EDGE : TAP)) {
      // The browser's click says so, as after any tap.
      dragged.current = false;
      return;
    }
    // The nearer side wins.
    const next = now.at >= 0.5;
    if (lifted && next !== on) onChange(next);
  };
  const click = (event: MouseEvent) => {
    // A mouse clicks after a drag as well.
    if (dragged.current && event.detail !== 0) return;
    onChange(!on);
  };

  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled}
      className={styles.switch} onClick={click} onPointerDown={down} onPointerMove={move}
      onPointerUp={(event) => end(event, true)} onPointerCancel={(event) => end(event, false)}>
      <span className={styles.track}>
        <span className={styles.knob}>{on && <Check aria-hidden size={18} strokeWidth={3} />}</span>
      </span>
    </button>
  );
}
