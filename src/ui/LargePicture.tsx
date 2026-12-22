// One picture as wide as the screen, to read it before it is sent. It scrolls, and two fingers
// make it larger still.
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { IconButton } from './Button';
import { ignoreDoubleTap } from './doubleTap';
import { holdStep } from './history';
import styles from './LargePicture.module.css';

/** `url` may change while it is open: then she sees the new one. */
export function LargePicture({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    ignoreDoubleTap();
    const release = holdStep(() => close.current());
    return () => {
      release();
      ignoreDoubleTap();
      element.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.large}
      aria-label={name}
      // Not for the panel this lies in.
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        close.current();
      }}
      onClose={(event) => event.stopPropagation()}
    >
      <div className={styles.scroll} data-scroll tabIndex={0} role="group" aria-label="Picture">
        <img src={url} alt={name} draggable={false} />
      </div>
      <IconButton label="Close" icon={X} className={styles.close} onClick={() => close.current()} />
    </dialog>
  );
}
