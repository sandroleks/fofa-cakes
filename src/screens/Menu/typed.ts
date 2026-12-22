// The text she is typing for a cake, so that a reload finds it again. It stays in this tab
// only, and goes when the form closes. Never shown to another account.
import type { MenuText } from './useMenuChange';

const PLACE = 'fofa-menu-text';

export function keepTyped(accountId: string, id: string, text: MenuText): void {
  try {
    sessionStorage.setItem(PLACE, JSON.stringify({ accountId, id, text }));
  } catch {
    // Full or refused: she still has it on the screen.
  }
}

export function dropTyped(): void {
  try {
    sessionStorage.removeItem(PLACE);
  } catch {
    // Nothing was kept either.
  }
}

export function typedBefore(accountId: string): { id: string; text: MenuText } | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(PLACE) ?? 'null');
    if (kept?.accountId === accountId && typeof kept.id === 'string'
      && typeof kept.text?.weightLabel === 'string' && typeof kept.text?.description === 'string') {
      return { id: kept.id, text: kept.text };
    }
  } catch {
    // Damaged: as if there were nothing.
  }
  return null;
}
