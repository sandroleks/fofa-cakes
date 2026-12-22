// The picture and the title of a thing move from its card in a list to its own page,
// and back. The browser pairs them by name (`view-transition-name`), and a name may be
// on the screen only once: so of all the cards, only the one she opens carries it.
import { useState } from 'react';

let last: string | null = null;

/** For CoverPage: this is the thing she is looking at, so its card is the one to go back to. */
export function rememberOpened(id: string) {
  last = id;
}

/** For a list: which card is being opened or was open last, and the function to say so on a tap. */
export function useOpened(): [string | null, (id: string) => void] {
  const [opened, setOpened] = useState(last);
  return [opened, (id) => {
    last = id;
    setOpened(id);
  }];
}

/** For the parts of the card with that id: `<span style={id === opened ? MOVES.title : undefined}>`. */
export const MOVES = {
  tint: { viewTransitionName: 'cover-tint' },
  picture: { viewTransitionName: 'cover-picture' },
  title: { viewTransitionName: 'cover-title' },
} as const;
