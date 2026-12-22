// "More" at the top right of a cake's page: what she does with a cake now and then.
import { Copy, Ellipsis, Scaling, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAccount, useConnection, useWorkspace } from '../../data/store';
import { duplicateCake } from '../../domain/recipe';
import type { ShownCake } from '../../domain/types';
import { IconButton } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { About } from '../../ui/Toast';
import { ActionRow, ActionRows } from '../ActionRow';
import { reopen } from '../EditCake/opening';
import { useDeleteCake } from './deleting';
import { ScaleSheet } from './ScaleSheet';

const deleted = (cake: ShownCake) => <About name={cake.name}> deleted</About>;

export function CakeActions({ cake }: { cake: ShownCake }) {
  const { cakes } = useWorkspace();
  const { canSave } = useAccount();
  const { notice } = useConnection();
  const remove = useDeleteCake(deleted);
  const [open, setOpen] = useState<'more' | 'scale' | null>(null);
  const close = () => setOpen(null);
  /** She begins nothing new without a connection. Right after a start there is no notice yet. */
  const offline = !canSave && notice !== null;

  return (
    <>
      <IconButton label="More actions" icon={Ellipsis} onClick={() => setOpen('more')} />
      {/* Outside the bar, which has a style of its own for its buttons. */}
      {createPortal(
        <>
          <Sheet title={cake.name} open={open === 'more'} onClose={close}>
            {offline && <p>You’re offline. You can do this when you’re back online.</p>}
            <ActionRows>
              <ActionRow
                icon={Scaling} tint="butter" title="Scale" disabled={offline} onClick={() => setOpen('scale')}
                note={cake.tinCm === null ? 'More or less of everything' : 'For another tin'}
              />
              <ActionRow
                icon={Copy} tint="pistachio" title="Duplicate" note="Start a new cake from this one" disabled={offline}
                onClick={() => {
                  close();
                  reopen(duplicateCake(cake, crypto.randomUUID(), cakes.map(({ name }) => name)));
                }}
              />
              <ActionRow
                icon={Trash2} tint="apricot" title="Delete" danger note="You can bring it back for 30 days" disabled={offline}
                onClick={() => {
                  close();
                  remove(cake);
                }}
              />
            </ActionRows>
          </Sheet>
          {open === 'scale' && <ScaleSheet cake={cake} onClose={close} />}
        </>, document.body,
      )}
    </>
  );
}
