// "Undo" after closing the panel for weight and description: it can come when she is on another page.
import { navigate } from '../../ui/history';
import type { MenuText } from './useMenuChange';

interface Reopening { id: string; text: MenuText }

let next: Reopening | null = null;
const listeners = new Set<() => void>();

/** The panel of this cake again, with what she had typed. */
export function reopenPanel(id: string, text: MenuText): void {
  next = { id, text };
  if (window.location.pathname !== '/menu') navigate('/menu');
  // Or she is there already.
  listeners.forEach((listener) => listener());
}

/** What the menu should open with, once. */
export function takeReopening(): Reopening | null {
  const reopening = next;
  next = null;
  return reopening;
}

export function onReopening(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
