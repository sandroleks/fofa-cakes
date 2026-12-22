import styles from './CakePicture.module.css';

/** A cheesecake with a slice cut out. Decoration only: the text beside it says what matters. */
export function CakePicture({ className }: { className?: string }) {
  return (
    <svg className={[styles.picture, className].filter(Boolean).join(' ')} viewBox="0 0 200 124" aria-hidden="true">
      <ellipse className={styles.plate} cx="100" cy="98" rx="96" ry="22" />
      <path className={styles.side} d="M28 46v44c0 11 32 20 72 20s72-9 72-20V46z" />
      <path className={styles.glaze} d="M28 46v13c10 8 17 2 27 8s20 1 30 6 22-2 32 2 22-5 32-4 15-7 23-12V46z" />
      <ellipse className={styles.top} cx="100" cy="46" rx="72" ry="21" />
      <ellipse className={styles.glaze} cx="82" cy="41" rx="36" ry="8" />
      <path className={styles.inside} d="M100 46l31 19v43l-31-20z" />
      <path className={styles.inside} d="M100 46l31 19 26-6z" />
      <path className={styles.side} d="M131 65l26-6v41l-26 8z" />
    </svg>
  );
}
