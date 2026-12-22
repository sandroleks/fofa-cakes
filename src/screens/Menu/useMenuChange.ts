// What she changes on the menu: the switch, the weight and the description. The saving layer puts
// only those on the cake, asks when another device changed the same text, and gives them to an
// unfinished recipe (`save.menu`). Here is what she hears about it.
import { useState } from 'react';
import { useSave, type MenuFields, type SaveProblem } from '../../data/store';
import type { Cake, ShownCake } from '../../domain/types';
import { useToast } from '../../ui/Toast';

export type MenuText = Pick<Cake, 'weightLabel' | 'description'>;

export function useMenuChange() {
  const save = useSave();
  const toast = useToast();
  /** Texts that the database refused, by the id of the cake, for the form to begin with. */
  const [refused, setRefused] = useState<ReadonlyMap<string, ShownCake>>(new Map());
  const forget = (id: string) => setRefused((now) => (now.has(id) ? new Map([...now].filter(([other]) => other !== id)) : now));

  const flip = (cake: ShownCake, onMenu: boolean) => {
    const onProblem = ({ mine }: SaveProblem) => {
      if (mine) void save.giveUp(mine);
      toast({ text: `Couldn’t change ${cake.name}. Try again.`, tone: 'problem' });
    };
    void save.menu(cake, { onMenu }, { onProblem });
  };

  /** `from`: the cake as it was when she opened the panel. */
  const write = async (from: ShownCake, fields: MenuFields) => {
    forget(from.id);
    const onProblem = ({ mine }: SaveProblem) => {
      if (mine) setRefused((now) => new Map(now).set(from.id, mine));
      toast({ text: `Couldn’t save the text of ${from.name}. Open it to try again.`, tone: 'problem' });
    };
    const result = await save.menu(from, fields, { onProblem });
    // Otherwise she is asked, or told.
    if ((result.kind !== 'saved' && result.kind !== 'waiting') || !result.cake) return;
    const { cake } = result;
    const before = Object.fromEntries(Object.keys(fields).map((key) => [key, from[key as keyof MenuText]]));
    toast({
      text: result.kind === 'saved' ? `${from.name} saved` : 'Kept on this phone', about: from.id,
      undo: () => void save.menu(cake, before),
    });
  };

  /** She keeps the stored text after all. */
  const giveUp = (id: string) => {
    const mine = refused.get(id);
    if (!mine) return;
    forget(id);
    void save.giveUp(mine);
  };

  return { flip, write, refused, giveUp };
}
