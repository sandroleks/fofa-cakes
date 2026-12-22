// Her sign-in can end while she is anywhere in the app, and Google always brings her back to the
// start page. So the sign-in page notes where she was, and the app goes on from there.
import { editingId, showDraft } from '../screens/EditCake/opening';

const KEY = 'fofa-return';
/** Settings is where she signs out herself, so that one is not a place to return to. */
const PLACES = /^\/(cakes\/new|cakes\/[\w-]+(\/edit)?|pantry|menu)$/;

export function noteReturn(): void {
  const path = window.location.pathname;
  // On the start page there may be a note already, from before Google.
  if (!PLACES.test(path)) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ path, editing: editingId() }));
  } catch {
    // Storage refused: she starts from her cakes.
  }
}

/** The address to go on from, once. */
export function takeReturn(): string | null {
  try {
    const note = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { path?: unknown; editing?: unknown } | null;
    sessionStorage.removeItem(KEY);
    if (typeof note?.path !== 'string' || !PLACES.test(note.path)) return null;
    const id = note.path === '/cakes/new' ? note.editing : /^\/cakes\/([\w-]+)\/edit$/.exec(note.path)?.[1];
    if (typeof id === 'string') showDraft(id, true);
    return note.path;
  } catch {
    return null;
  }
}
