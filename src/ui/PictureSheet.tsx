// A panel with pictures that Fofa draws, to look at, to share or to save: the posters and the ticket.
//
//   <PictureSheet title="Ticket" open={open} onClose={close} of={JSON.stringify(content)}
//     draw={() => drawTicket(content).then((canvas) => [canvas])}
//     name={() => 'fofa-lemon-cake.png'} describe={() => 'Ticket for Lemon cake'} />
//
// What she sees are the very files that are shared. Nothing leaves the phone before she says so.
// When `of` changes they are drawn again, and until then nothing can be shared: she never sends
// an old price.
import { ChevronLeft, ChevronRight, Download, Maximize2, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, IconButton } from './Button';
import { LargePicture } from './LargePicture';
import styles from './PictureSheet.module.css';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

export interface PictureSheetProps {
  title: string;
  open: boolean;
  onClose: () => void;
  /** Everything that is on the pictures, as one text. */
  of: string;
  /** Called when it opens, and each time `of` changes. */
  draw: () => Promise<HTMLCanvasElement[]>;
  /** The name of the file. `index` counts from 0. */
  name: (index: number, count: number) => string;
  /** What is on it, for screen readers. */
  describe: (index: number, count: number) => string;
  /** Less room than a story needs, for a picture that is about as high as it is wide. */
  low?: boolean;
  /** Where the text begins, as parts of the width and the height. On a phone the large view opens there, at twice the width. */
  textAt?: readonly [x: number, y: number];
  /** Under the pictures: something she should know before she sends them. */
  note?: ReactNode;
}

export function PictureSheet({ open, ...rest }: PictureSheetProps) {
  // Mounted only while open, so it draws anew each time.
  return open ? <Pictures {...rest} /> : null;
}

interface Picture { file: File; url: string; width: number; height: number }
/** Some phones never say what became of it. After this long she can press again, in ms. */
const NO_ANSWER = 3000;
/** So long a picture must have been there before she can have seen it, in ms. */
const SEEN = 250;

function Pictures({ title, onClose, of, draw, name, describe, low, textAt, note }: Omit<PictureSheetProps, 'open'>) {
  const toast = useToast();
  const [drawn, setDrawn] = useState<{ of: string; pictures: Picture[] } | null>(null);
  /** What couldn't be drawn. */
  const [failed, setFailed] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [large, setLarge] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const again = useRef(false);
  /** The pictures she has had time to see. Until then a tap is the second one of a double tap. */
  const [seen, setSeen] = useState<typeof drawn>(null);

  useEffect(() => {
    let left = false;
    const timer = window.setTimeout(() => setSlow(true), 400);
    void (async () => {
      const canvases = await draw();
      const files = await Promise.all(canvases.map((canvas, index) => fileOf(canvas, name(index, canvases.length))));
      if (left) return;
      setDrawn({
        of,
        pictures: files.map((file, index) => ({
          file, url: URL.createObjectURL(file), width: canvases[index]!.width, height: canvases[index]!.height,
        })),
      });
      if (again.current) toast({ text: 'Something changed, so it was drawn again.', ahead: true });
      again.current = true;
    })().catch(() => { if (!left) setFailed(of); });
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [of]);
  useEffect(() => {
    if (!drawn) return;
    let left = false;
    let timer: number | undefined;
    const images = [...strip.current?.querySelectorAll('img') ?? []];
    void Promise.all(images.map((image) => image.decode().catch(() => {}))).then(() => {
      if (!left) timer = window.setTimeout(() => setSeen(drawn), SEEN);
    });
    return () => {
      left = true;
      window.clearTimeout(timer);
    };
  }, [drawn]);
  useEffect(() => () => drawn?.pictures.forEach(({ url }) => URL.revokeObjectURL(url)), [drawn]);

  if (failed === of) {
    return (
      <Sheet title={title} open onClose={onClose}>
        <p role="alert" className={styles.failed}>Couldn’t draw the picture. Close this and try again.</p>
      </Sheet>
    );
  }

  const pictures = drawn?.pictures;
  /** What she sees is what is true now. */
  const isNow = drawn?.of === of;
  const ready = isNow && seen === drawn;
  const count = pictures?.length ?? 0;
  const here = Math.min(at, Math.max(0, count - 1));
  const shown = pictures?.[here];
  // Some phones take one file at a time.
  const all = pictures?.map(({ file }) => file) ?? [];
  const shareable = [all, shown ? [shown.file] : []].find((files) => files.length > 0 && canShare(files));

  const share = async (files: File[]) => {
    setSharing(true);
    const timer = window.setTimeout(() => setSharing(false), NO_ANSWER);
    try {
      await navigator.share({ files });
    } catch (problem) {
      // She changed her mind.
      if (!(problem instanceof DOMException && problem.name === 'AbortError')) {
        toast({ text: 'Couldn’t share it. Save the picture instead.', tone: 'problem' });
      }
    } finally {
      window.clearTimeout(timer);
      setSharing(false);
    }
  };
  const save = ({ file, url }: Picture) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    toast({ text: `Saved as ${file.name}`, ahead: true });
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

  // Neither can be used before she has seen the picture, so a tap on them is always meant.
  const buttons = (
    <>
      {/* Quiet beside Share, and the main button where nothing can be shared. */}
      <Button kind={shareable || !pictures ? 'quiet' : 'primary'} icon={shareable || !pictures ? undefined : Download}
        className={shareable && styles.save} data-meant disabled={!ready} onClick={() => save(shown!)}>
        Save picture
      </Button>
      {shareable && (
        <Button icon={Share2} className={styles.share} data-meant disabled={!ready || sharing} onClick={() => void share(shareable)}>
          {shareable.length > 1 ? `Share ${shareable.length} pictures` : 'Share'}
        </Button>
      )}
    </>
  );
  return (
    <Sheet title={title} open onClose={onClose} footer={buttons}>
      <div className={[styles.pictures, low && styles.low, count > 1 && styles.several, note && styles.noted].filter(Boolean).join(' ')}>
        <div className={styles.stage} aria-busy={!isNow || undefined}>
          {pictures ? (
            <div ref={strip} className={styles.strip} onScroll={look}
              {...(count > 1 && { role: 'group', 'aria-label': 'Pictures', tabIndex: 0 })}>
              {pictures.map(({ url, width, height }, index) => (
                <div key={index} className={styles.slide}>
                  <img src={url} width={width} height={height} alt={describe(index, count)} draggable={false} />
                  {/* The whole picture is the button. */}
                  <button type="button" aria-label="Look closer" className={styles.closer} onClick={() => { setAt(index); setLarge(true); }}>
                    <span><Maximize2 aria-hidden size={18} strokeWidth={2.2} /></span>
                  </button>
                </div>
              ))}
            </div>
          ) : <p role="status" className={styles.drawing}>{slow && 'Drawing…'}</p>}
        </div>
        {count > 1 && (
          <div className={styles.pages}>
            <IconButton label="Previous picture" icon={ChevronLeft} disabled={here === 0} onClick={() => go(here - 1)} />
            <span aria-live="polite">{here + 1} of {count}</span>
            <IconButton label="Next picture" icon={ChevronRight} disabled={here === count - 1} onClick={() => go(here + 1)} />
          </div>
        )}
        {note && <p className={styles.note}>{note}</p>}
      </div>
      {large && shown && <LargePicture {...shown} name={describe(here, count)} textAt={textAt} onClose={() => setLarge(false)} />}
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
