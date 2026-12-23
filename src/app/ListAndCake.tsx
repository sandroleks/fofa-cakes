// The cakes and the open cake: two screens on a phone, side by side from 1024 px. The address alone
// says which cake is open. A window that gets wider or narrower only adds the list or takes it away:
// the cake is the same one all along, with what she is typing.
import { useEffect } from 'react';
import { useWorkspace } from '../data/store';
import { Cakes } from '../screens/Cakes/Cakes';
import { CakePicture } from '../ui/CakePicture';
import { goOnAt, openName } from '../ui/goOn';
import { NothingOpen, OpenSide, Sides } from '../ui/Sides';
import { BesideList, useWide } from '../ui/wide';
import { Cake } from './parts';

/** `id`: of the open cake. */
export function ListAndCake({ id }: { id?: string }) {
  const { cakes } = useWorkspace();
  const both = useWide() && cakes.length > 0;
  useEffect(() => {
    if (!both) return;
    // Opened with Enter: the keyboard goes on in the cake, and not through the rest of the list.
    const goOn = (event: MouseEvent) => {
      const card = event.detail === 0 && event.target instanceof Element ? event.target.closest('[data-list] li a') : null;
      if (!card) return;
      // The first time its page may still be on its way.
      Cake.load().then(() => goOnAt(openName, () => document.activeElement === card), () => {});
    };
    // And back again. First Escape closes a panel, or takes back what she has typed.
    const back = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (event.target instanceof Element && event.target.closest('[data-open]')) document.querySelector<HTMLElement>('[data-list] li a[aria-current]')?.focus();
    };
    window.addEventListener('click', goOn);
    window.addEventListener('keydown', back);
    return () => {
      window.removeEventListener('click', goOn);
      window.removeEventListener('keydown', back);
    };
  }, [both]);
  return (
    <Sides both={both}>
      {(both || id === undefined) && <Cakes open={id} beside={both} />}
      {id !== undefined ? <OpenSide key={id}><BesideList value={both}><Cake id={id} /></BesideList></OpenSide>
        : both && <OpenSide><NothingOpen picture={<CakePicture cake={{ name: '', type: 'cake' }} size={200} />}>Choose a cake to see its price.</NothingOpen></OpenSide>}
    </Sides>
  );
}
