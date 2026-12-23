import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { IconButton } from './Button';
import { ignoreDoubleTap } from './doubleTap';
import { holdStep } from './history';
import { useLeaving } from './leaving';
import { fadeOut, glide, time, track } from './motion';
import { byKeyboard } from './pressing';
import { followRoom } from './seen';
import { useDragToClose } from './useDragToClose';
import styles from './Sheet.module.css';
import { ToastSlot } from './Toast';

export interface SheetProps {
  title: string;
  open: boolean;
  /** Escape, the close button, a tap outside or back. Set `open` to false. */
  onClose: () => void;
  children: ReactNode;
  /** Buttons that stay at the bottom, above the phone's keyboard, while the rest scrolls. */
  footer?: ReactNode;
}

/** A panel over the page: from the bottom on phones, centred from 700 px. */
export function Sheet({ open, ...props }: SheetProps) {
  // Mounted only while open, so what was typed inside starts fresh next time.
  return open ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ title, onClose, children, footer }: Omit<SheetProps, 'open'>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  const pressedOutside = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const drag = useDragToClose({ panel, shade, body }, () => close.current());
  useLeaving(dialog, goDown);
  // There is more above: a line under the title says so.
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => { close.current = onClose; });

  // On an iPhone the keyboard comes while the panel still rises. The one doesn't know of the other:
  // the panel goes on rising, and on top of that glides to its place above the keyboard.
  useEffect(() => followRoom(() => {
    const before = panel.current!.getBoundingClientRect().top;
    return () => {
      const by = before - panel.current!.getBoundingClientRect().top;
      if (Math.abs(by) >= 1) glide(panel.current!, by);
    };
  }), []);

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    ignoreDoubleTap();
    const first = element.querySelector<HTMLElement>('[data-autofocus]') ?? document.activeElement;
    // The ring is for those who use a keyboard. Safari shows it after a tap as well.
    if (first instanceof HTMLElement && element.contains(first)) focusQuietly(first);
    const release = holdStep(() => close.current());
    return () => {
      release();
      ignoreDoubleTap();
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) focusQuietly(opener);
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-labelledby={titleId}
      // A sheet inside this one sends its events up here too: only its own count.
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close.current();
      }}
      // The browser may close it without asking. A late event from a reopen is ignored.
      onClose={(event) => {
        if (event.target === event.currentTarget && !event.currentTarget.open) close.current();
      }}
      onPointerDown={(event) => { pressedOutside.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        // The dialog fills the screen around the panel, so it is "outside".
        if (pressedOutside.current && event.target === event.currentTarget) close.current();
      }}
    >
      <ToastSlot />
      {/* It lets every tap through: outside the panel is the dialog itself. */}
      <div ref={shade} className={styles.shade} data-part="shade" />
      <div ref={panel} className={styles.panel} data-panel data-part="panel" data-scrolled={scrolled || undefined}>
        <div className={styles.grip} {...drag}>
          <span className={styles.handle} data-handle aria-hidden="true" />
          <div className={styles.head}>
            <h2 id={titleId} className={styles.title}>{title}</h2>
            <IconButton label="Close" icon={X} onClick={() => close.current()} />
          </div>
        </div>
        <div
          ref={body}
          className={styles.body}
          data-body
          onScroll={(event) => {
            if (event.target === event.currentTarget) setScrolled(event.currentTarget.scrollTop > 0);
          }}
        >
          <div className={styles.content}>{children}</div>
        </div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </div>
    </dialog>
  );
}

/** `:focus-visible` goes by the keyboard here, in every browser. (TypeScript doesn't know the option yet.) */
function focusQuietly(element: HTMLElement) {
  const options = { preventScroll: true, focusVisible: byKeyboard() } as FocusOptions;
  // One that has the focus already would keep its ring.
  if (element === document.activeElement && !byKeyboard()) element.blur();
  element.focus(options);
}

/** How a closed panel leaves: down, faster than it came, and the shade fades with it. In the middle of the screen it only fades. */
function goDown(element: Element): Animation {
  const ms = time('small');
  const isPanel = element.getAttribute('data-part') === 'panel';
  if (ms === 0 || (isPanel && window.matchMedia('(min-width: 700px)').matches)) return fadeOut(element);
  // With the part that lies behind the keyboard.
  return track(element, {}, isPanel ? { transform: 'translateY(calc(100% + var(--under)))' } : { opacity: 0 }, ms, 'forwards');
}
