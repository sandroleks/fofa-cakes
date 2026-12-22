import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './Toast.module.css';

export interface ToastOptions {
  text: string;
  /** Adds an Undo button. It reports its own failures. */
  undo?: () => void | Promise<void>;
  tone?: 'plain' | 'problem';
}

type Show = (options: ToastOptions) => void;

const ToastContext = createContext<Show | null>(null);

/** `const toast = useToast(); toast({ text: 'Price saved', undo })` */
export function useToast(): Show {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast needs a ToastProvider around it');
  return show;
}

/** Shows one toast at a time: a new one takes the old one's place. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastOptions & { id: number }) | null>(null);
  const count = useRef(0);
  const show = useCallback<Show>((options) => setToast({ ...options, id: (count.current += 1) }), []);
  const dismiss = useCallback(() => setToast(null), []);
  const view = toast && <ToastView key={toast.id} {...toast} onDone={dismiss} />;
  const problem = toast?.tone === 'problem';

  return (
    <ToastContext value={show}>
      {children}
      <div className={styles.place}>
        {/* Always there, so that screen readers notice what appears inside. */}
        <div role="status">{!problem && view}</div>
        {problem && <div role="alert">{view}</div>}
      </div>
    </ToastContext>
  );
}

function ToastView({ text, undo, tone, onDone }: ToastOptions & { onDone: () => void }) {
  const [focused, setFocused] = useState(false);
  const [touched, setTouched] = useState(false);
  const left = useRef(undo ? 10_000 : 6_000);
  const paused = focused || touched;

  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(onDone, left.current);
    return () => {
      window.clearTimeout(timer);
      left.current -= Date.now() - started;
    };
  }, [paused, onDone]);

  const release = () => setTouched(false);
  return (
    <div
      className={tone === 'problem' ? `${styles.toast} ${styles.problem}` : styles.toast}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onPointerDown={() => setTouched(true)}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
    >
      <span className={styles.text}>{text}</span>
      {undo && (
        <button type="button" className={styles.undo} onClick={() => { onDone(); void undo(); }}>Undo</button>
      )}
    </div>
  );
}
