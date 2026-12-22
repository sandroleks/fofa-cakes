// The picture and the title of a thing move from its card in a list to its own page,
// and back. The browser pairs them by name (`view-transition-name`), and a name may be
// on the screen only once: so of all the cards, only the one she opens carries it.
//
// Each list has names of its own. Otherwise a cake would turn into the flour she opened
// last when she goes from the cakes to the pantry.
import { useState, type CSSProperties } from 'react';

/** Which list a card and a CoverPage belong to: 'cakes', 'pantry'. */
export type ListName = string;

/** The styles that let each part move. */
export interface Moves {
  tint: CSSProperties;
  picture: CSSProperties;
  title: CSSProperties;
}

/** The card that was opened last, in each list. */
const last = new Map<ListName, string>();

export function movesOf(list: ListName): Moves {
  const part = (name: string): CSSProperties => ({ viewTransitionName: `${list}-${name}`, viewTransitionClass: `cover-${name}` });
  return { tint: part('tint'), picture: part('picture'), title: part('title') };
}

/** For CoverPage: this is the thing she is looking at, so its card is the one to go back to. */
export function rememberOpened(list: ListName, id: string) {
  last.set(list, id);
}

/**
 * For a list of cards that open a CoverPage. Give each CardRow `onOpen={() => open(id)}` and
 * `moves={moves(id)}`.
 */
export function useOpened(list: ListName): { open: (id: string) => void; moves: (id: string) => Moves | undefined } {
  const [opened, setOpened] = useState(() => last.get(list));
  return {
    open: (id) => {
      last.set(list, id);
      setOpened(id);
    },
    moves: (id) => (id === opened ? movesOf(list) : undefined),
  };
}
