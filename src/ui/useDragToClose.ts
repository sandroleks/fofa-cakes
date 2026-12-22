import { useRef, type PointerEvent, type RefObject } from 'react';

/** Flicking down faster than this closes, in px per ms. */
const FLICK = 0.5;

/**
 * Lets a panel follow the finger downwards. Let go past a third of its height,
 * or flick, and it closes; otherwise it springs back.
 */
export function useDragToClose(panel: RefObject<HTMLElement | null>, close: () => void) {
  /** The one finger being followed: another one changes nothing. */
  const drag = useRef<{ id: number; start: number; y: number; time: number; speed: number } | null>(null);
  const following = (event: PointerEvent) => (drag.current?.id === event.pointerId ? drag.current : null);

  const move = (distance: string, ms: number) => {
    const { style } = panel.current!;
    style.transition = ms ? `transform ${ms}ms ease-out` : 'none';
    style.transform = distance ? `translateY(${distance})` : '';
  };
  const springBack = () => {
    drag.current = null;
    if (panel.current) move('', 200);
  };

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || (event.target as Element).closest('button')) return;
      // A centred panel has no handle and stays put.
      if (window.matchMedia('(min-width: 700px)').matches) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {
        id: event.pointerId, start: event.clientY, y: event.clientY, time: event.timeStamp, speed: 0,
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const now = following(event);
      if (!now) return;
      if (event.timeStamp > now.time) now.speed = (event.clientY - now.y) / (event.timeStamp - now.time);
      now.y = event.clientY;
      now.time = event.timeStamp;
      move(`${Math.max(0, now.y - now.start)}px`, 0);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const now = following(event);
      if (!now) return;
      const distance = event.clientY - now.start;
      const flicked = now.speed > FLICK && distance > 20 && event.timeStamp - now.time < 100;
      if (distance <= panel.current!.offsetHeight / 3 && !flicked) return springBack();
      drag.current = null;
      move('100%', 150);
      window.setTimeout(() => {
        close();
        // If it is still open after all, it comes back.
        requestAnimationFrame(springBack);
      }, 150);
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      if (following(event)) springBack();
    },
  };
}
