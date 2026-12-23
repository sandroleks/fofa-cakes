import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { arrive, time, track } from './motion';

/** Faster than this it closes, also after a short way, in px per ms. */
const FLICK = 0.4;
/** Down by more than this in the content it is meant for the panel, and no tap, in px. */
const MEANT = 6;
/** Where a finger has something else to do. */
const FIELDS = 'input, textarea, select, label, [role="slider"]';

interface Drag {
  /** The one finger being followed: another one changes nothing. */
  id: number;
  /** Where the panel would be at the top of its way. */
  start: number;
  y: number;
  time: number;
  speed: number;
}

/**
 * Lets a panel follow the finger downwards, and the shade behind it with it: from its title, and
 * from its content once that is at its top. Let go past a quarter of its height, or flicked, it
 * closes, and leaves from there (leaving.ts); otherwise it springs back.
 */
export function useDragToClose(
  { panel, shade, body }: Record<'panel' | 'shade' | 'body', RefObject<HTMLElement | null>>, close: () => void,
) {
  const drag = useRef<Drag | null>(null);
  const closing = useRef(close);
  useEffect(() => { closing.current = close; });

  /** 0: up in its place. */
  const place = (distance: number) => {
    const element = panel.current!;
    element.style.transform = distance > 0 ? `translateY(${distance}px)` : '';
    shade.current!.style.opacity = distance > 0 ? String(Math.max(0, 1 - distance / element.offsetHeight)) : '';
  };
  /** How far down it is now. She may take hold of it while it still rises. */
  const down = () => new DOMMatrix(getComputedStyle(panel.current!).transform).f;
  const stop = () => {
    for (const element of [panel.current!, shade.current!]) {
      element.getAnimations().forEach((animation) => animation.cancel());
      element.style.animation = 'none';
    }
  };

  const [begin, follow, end, springBack] = [
    (id: number, y: number, at: number) => {
      const distance = down();
      stop();
      place(distance);
      drag.current = { id, start: y - distance, y, time: at, speed: 0 };
    },
    (y: number, at: number) => {
      const now = drag.current!;
      if (at > now.time) now.speed = (y - now.y) / (at - now.time);
      now.y = y;
      now.time = at;
      place(Math.max(0, y - now.start));
    },
    (at: number) => {
      const { start, y, speed, time: moved } = drag.current!;
      const flicked = speed > FLICK && y - start > 20 && at - moved < 100;
      if (y - start <= panel.current!.offsetHeight / 4 && !flicked) return springBack();
      drag.current = null;
      closing.current();
      // If it is still open after all, it comes back.
      requestAnimationFrame(() => { if (panel.current && !drag.current) springBack(); });
    },
    () => {
      drag.current = null;
      const distance = down();
      if (distance <= 0) return;
      const { opacity } = getComputedStyle(shade.current!);
      place(0);
      arrive(panel.current!, `translateY(${distance}px)`);
      track(shade.current!, { opacity }, { opacity: '1' }, time('small'));
    },
  ] as const;
  const work = useRef({ begin, follow, end, springBack });
  useEffect(() => { work.current = { begin, follow, end, springBack }; });

  // The content. The browser scrolls it unless the very first movement is taken from it, so these
  // can't be React's listeners, which come too late for that.
  useEffect(() => {
    const element = body.current!;
    let touch: { id: number; x: number; y: number } | null = null;
    const find = (event: TouchEvent, id: number) => [...event.changedTouches].find(({ identifier }) => identifier === id);
    const onStart = (event: TouchEvent) => {
      touch = null;
      const [finger] = event.touches;
      if (!finger || event.touches.length > 1 || drag.current || !canDrag()) return;
      if (element.scrollTop > 0 || (event.target as Element).closest(FIELDS)) return;
      touch = { id: finger.identifier, x: finger.clientX, y: finger.clientY };
    };
    const onMove = (event: TouchEvent) => {
      const finger = touch && find(event, touch.id);
      if (!touch || !finger) return;
      if (drag.current?.id !== touch.id) {
        const [dx, dy] = [finger.clientX - touch.x, finger.clientY - touch.y];
        if (dx === 0 && dy === 0) return;
        // Up or sideways, or the browser scrolls already: that is no business of the panel.
        if (!event.cancelable || dy < 0 || Math.abs(dx) > dy) { touch = null; return; }
        event.preventDefault();
        if (dy < MEANT) return;
        work.current.begin(touch.id, finger.clientY, event.timeStamp);
        return;
      }
      event.preventDefault();
      work.current.follow(finger.clientY, event.timeStamp);
    };
    const onEnd = (event: TouchEvent) => {
      if (!touch || !find(event, touch.id)) return;
      const { id } = touch;
      touch = null;
      if (drag.current?.id !== id) return;
      if (event.type === 'touchend') work.current.end(event.timeStamp);
      else work.current.springBack();
    };
    const all = [['touchstart', onStart], ['touchmove', onMove], ['touchend', onEnd], ['touchcancel', onEnd]] as const;
    all.forEach(([name, listener]) => element.addEventListener(name, listener, { passive: name !== 'touchmove' }));
    return () => all.forEach(([name, listener]) => element.removeEventListener(name, listener));
  }, [body]);

  const following = (event: PointerEvent) => drag.current?.id === event.pointerId;
  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || drag.current || (event.target as Element).closest('button') || !canDrag()) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      begin(event.pointerId, event.clientY, event.timeStamp);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (following(event)) follow(event.clientY, event.timeStamp);
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      if (following(event)) end(event.timeStamp);
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) {
      if (following(event)) springBack();
    },
  };
}

/** A centred panel has no handle and stays put. */
const canDrag = () => !window.matchMedia('(min-width: 700px)').matches;
