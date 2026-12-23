// The cakes and the open cake: two screens on a phone, side by side from 1024 px. The address alone
// says which cake is open. A window that gets wider or narrower only adds the list or takes it away:
// the cake is the same one all along, with what she is typing.
import { useEffect, useRef } from 'react';
import { useWorkspace } from '../data/store';
import { Cakes } from '../screens/Cakes/Cakes';
import { CakePicture } from '../ui/CakePicture';
import { NothingOpen, OpenSide, Sides } from '../ui/Sides';
import { BesideList, useWide } from '../ui/wide';
import { Cake } from './parts';

/** `id`: of the open cake. */
export function ListAndCake({ id }: { id?: string }) {
  const { cakes } = useWorkspace();
  const both = useWide() && cakes.length > 0;
  const cake = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!both) return;
    // Opened with Enter: the keyboard goes on in the cake, and not through the rest of the list.
    const goOn = (event: MouseEvent) => {
      const card = event.detail === 0 && event.target instanceof Element ? event.target.closest('[data-list] li a') : null;
      if (!card) return;
      const look = (frames: number) => {
        // She has gone on by herself.
        if (document.activeElement !== card) return;
        const heading = cake.current?.querySelector<HTMLElement>('main h1');
        if (heading) {
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
        } else if (frames > 0) requestAnimationFrame(() => look(frames - 1));
      };
      // The first time its page may still be on its way.
      Cake.load().then(() => requestAnimationFrame(() => look(10)), () => {});
    };
    window.addEventListener('click', goOn);
    return () => window.removeEventListener('click', goOn);
  }, [both]);
  return (
    <Sides both={both}>
      {(both || id === undefined) && <Cakes open={id} beside={both} />}
      {id !== undefined ? <OpenSide key={id} ref={cake}><BesideList value={both}><Cake id={id} /></BesideList></OpenSide>
        : both && <NothingOpen picture={<CakePicture cake={{ name: '', type: 'cake' }} size={200} />}><p>Choose a cake to see its price.</p></NothingOpen>}
    </Sides>
  );
}
