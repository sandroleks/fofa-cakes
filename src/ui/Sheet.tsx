import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { IconButton } from './Button';
import { holdEntry } from './history';
import styles from './Sheet.module.css';

export interface SheetProps {
  title: string;
  open: boolean;
  /** Escape, the close button, a tap outside or back. Set `open` to false. */
  onClose: () => void;
  children: ReactNode;
}

/** A panel over the page: from the bottom on phones, centred from 700 px. */
export function Sheet({ open, ...props }: SheetProps) {
  // Mounted only while open, so what was typed inside starts fresh next time.
  return open ? <OpenSheet {...props} /> : null;
}

function OpenSheet({ title, onClose, children }: Omit<SheetProps, 'open'>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  // Random, so that it never matches an entry left from before a reload.
  const [entryId] = useState(() => Math.random().toString(36).slice(2));
  const close = useRef(onClose);
  const pressedOutside = useRef(false);

  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    const release = holdEntry(entryId, () => close.current());
    return () => {
      release();
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [entryId]);

  return (
    <dialog
      ref={dialog}
      className={styles.sheet}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        close.current();
      }}
      // The browser may close it without asking. A late event from a reopen is ignored.
      onClose={() => { if (!dialog.current?.open) close.current(); }}
      onPointerDown={(event) => { pressedOutside.current = event.target === event.currentTarget; }}
      onClick={(event) => {
        // The panel fills the dialog, so only the backdrop has the dialog as target.
        if (pressedOutside.current && event.target === event.currentTarget) close.current();
      }}
    >
      <div className={styles.panel}>
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>{title}</h2>
          <IconButton label="Close" icon={X} onClick={() => close.current()} />
        </div>
        {children}
      </div>
    </dialog>
  );
}
