// One picture, large, to read it before it is sent: as wide as the screen, or on a phone twice as
// wide, from where its text begins. It scrolls, and two fingers make it larger still.
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { IconButton } from './Button';
import { ignoreDoubleTap } from './doubleTap';
import { holdStep } from './history';
import { useLeaving } from './leaving';
import { fadeOut } from './motion';
import styles from './LargePicture.module.css';

/** Of the picture that stays in sight above and beside the text, in px. */
const AIR = 24;

export function LargePicture({ url, width, height, name, textAt, onClose }: {
  /** It may change while this is open: then she sees the new one. */
  url: string;
  width: number;
  height: number;
  name: string;
  /** Where the text begins, as parts of the width and the height: for a picture with small letters. */
  textAt?: readonly [x: number, y: number];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLeaving(dialog, (element) => fadeOut(element));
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
  // After the effect above, which gives everything its size.
  const scroller = useRef<HTMLDivElement>(null);
  const start = useRef(textAt);
  useEffect(() => {
    const { clientWidth, firstElementChild } = scroller.current!;
    const { offsetWidth, offsetHeight } = firstElementChild as HTMLElement;
    if (start.current && offsetWidth > clientWidth) {
      scroller.current!.scrollTo(start.current[0] * offsetWidth - AIR, start.current[1] * offsetHeight - AIR);
    }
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
      <div ref={scroller} className={textAt ? `${styles.scroll} ${styles.twice}` : styles.scroll} data-part="picture" data-scroll tabIndex={0} role="group" aria-label="Picture">
        <img src={url} width={width} height={height} alt={name} draggable={false} />
      </div>
      <IconButton label="Close" icon={X} data-part="close" className={styles.close} onClick={() => close.current()} />
    </dialog>
  );
}
