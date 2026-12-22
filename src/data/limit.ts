/** IndexedDB sometimes never answers, and that must not block the app. */
export function withLimit<T>(work: Promise<T>, otherwise: T, limit = 3000): Promise<T> {
  return new Promise((resolve) => {
    const done = (value: T) => {
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(done, limit, otherwise);
    work.then(done, () => done(otherwise));
  });
}
