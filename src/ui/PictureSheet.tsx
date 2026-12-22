// A panel with pictures that Fofa draws, to share or to save: the posters and the ticket.
//
//   <PictureSheet title="Ticket" open={open} onClose={close}
//     draw={() => drawTicket(content).then((canvas) => [canvas])}
//     name={() => 'fofa-lemon-cake.png'} describe={() => 'Ticket for Lemon cake'} />
//
// What she sees are the very files that are shared. Nothing leaves the phone before she says so.
import { ChevronLeft, ChevronRight, Download, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from './Button';
import styles from './PictureSheet.module.css';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

export interface PictureSheetProps {
  title: string;
  open: boolean;
  onClose: () => void;
  /** Called once each time it opens. */
  draw: () => Promise<HTMLCanvasElement[]>;
  /** The name of the file. `index` counts from 0. */
  name: (index: number, count: number) => string;
  /** What is on it, for screen readers. */
  describe: (index: number, count: number) => string;
  /** Less room than a story needs, for a picture that is about as high as it is wide. */
  low?: boolean;
  /** Under the pictures: something she should know before she sends them. */
  note?: ReactNode;
}

export function PictureSheet({ open, ...rest }: PictureSheetProps) {
  // Mounted only while open, so it draws anew each time.
  return open ? <Pictures {...rest} /> : null;
}

interface Picture { file: File; url: string; width: number; height: number }

function Pictures({ title, onClose, draw, name, describe, low, note }: Omit<PictureSheetProps, 'open'>) {
  const toast = useToast();
  const [pictures, setPictures] = useState<Picture[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const [sharing, setSharing] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);

  useEffect(() => {
    let left = false;
    let made: Picture[] = [];
    const timer = window.setTimeout(() => setSlow(true), 400);
    void (async () => {
      const canvases = await draw();
      const files = await Promise.all(canvases.map((canvas, index) => fileOf(canvas, name(index, canvases.length))));
      if (left) return;
      made = files.map((file, index) => ({
        file, url: URL.createObjectURL(file), width: canvases[index]!.width, height: canvases[index]!.height,
      }));
      setPictures(made);
    })().catch(() => { if (!left) setFailed(true); });
    return () => {
      left = true;
      window.clearTimeout(timer);
      made.forEach(({ url }) => URL.revokeObjectURL(url));
    };
    // Only when it opens: what she looks at doesn't change under her eyes.
  }, []);

  if (failed) {
    return (
      <Sheet title={title} open onClose={onClose}>
        <p role="alert" className={styles.failed}>Couldn’t draw the picture. Close this and try again.</p>
      </Sheet>
    );
  }

  const count = pictures?.length ?? 0;
  const shown = pictures?.[at];
  // Some phones take one file at a time.
  const all = pictures?.map(({ file }) => file) ?? [];
  const shareable = [all, shown ? [shown.file] : []].find((files) => files.length > 0 && canShare(files));

  const share = async (files: File[]) => {
    setSharing(true);
    try {
      await navigator.share({ files });
    } catch (problem) {
      // She changed her mind.
      if (!(problem instanceof DOMException && problem.name === 'AbortError')) {
        toast({ text: 'Couldn’t share it. Save the picture instead.', tone: 'problem' });
      }
    } finally {
      setSharing(false);
    }
  };
  const save = ({ file, url }: Picture) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    toast({ text: `Saved as ${file.name}` });
  };
  const go = (index: number) => {
    const { offsetLeft, offsetWidth } = strip.current!.children[index] as HTMLElement;
    strip.current!.scrollTo({ left: offsetLeft + offsetWidth / 2 - strip.current!.clientWidth / 2 });
  };
  /** The one in the middle. */
  const look = () => {
    const { scrollLeft, clientWidth, children } = strip.current!;
    const middle = scrollLeft + clientWidth / 2;
    const away = [...children].map((slide) => Math.abs((slide as HTMLElement).offsetLeft + (slide as HTMLElement).offsetWidth / 2 - middle));
    setAt(away.indexOf(Math.min(...away)));
  };

  // Neither can be used before the picture is there, so a tap on them is always meant.
  const buttons = (
    <>
      {/* Quiet beside Share, and the main button where nothing can be shared. */}
      <Button kind={shareable || !pictures ? 'quiet' : 'primary'} icon={shareable || !pictures ? undefined : Download}
        className={shareable && styles.save} data-meant disabled={!shown} onClick={() => save(shown!)}>
        Save picture
      </Button>
      {shareable && (
        <Button icon={Share2} className={styles.share} data-meant disabled={sharing} onClick={() => void share(shareable)}>
          {shareable.length > 1 ? `Share ${shareable.length} pictures` : 'Share'}
        </Button>
      )}
    </>
  );
  return (
    <Sheet title={title} open onClose={onClose} footer={buttons}>
      <div className={low ? `${styles.pictures} ${styles.low}` : styles.pictures}>
        <div className={styles.stage} aria-busy={pictures ? undefined : true}>
          {pictures ? (
            <div ref={strip} className={styles.strip} onScroll={look}
              {...(count > 1 && { role: 'group', 'aria-label': 'Pictures', tabIndex: 0 })}>
              {pictures.map(({ url, width, height }, index) => (
                <img key={url} src={url} width={width} height={height} alt={describe(index, count)} draggable={false} />
              ))}
            </div>
          ) : <p role="status" className={styles.drawing}>{slow && 'Drawing…'}</p>}
        </div>
        {count > 1 && (
          <div className={styles.pages}>
            <IconButton label="Previous picture" icon={ChevronLeft} disabled={at === 0} onClick={() => go(at - 1)} />
            <span aria-live="polite">{at + 1} of {count}</span>
            <IconButton label="Next picture" icon={ChevronRight} disabled={at === count - 1} onClick={() => go(at + 1)} />
          </div>
        )}
        {note && <p className={styles.note}>{note}</p>}
      </div>
    </Sheet>
  );
}

function canShare(files: File[]): boolean {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files });
  } catch {
    return false;
  }
}

function fileOf(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(new File([blob], name, { type: 'image/png' }));
      else reject(new Error('The picture could not be made'));
    }, 'image/png');
  });
}
