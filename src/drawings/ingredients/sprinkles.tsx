import { c } from '../palette';
import { ground } from '../parts';

const HEAP: [string, string][] = [
  ['M22 45l5-3M42 32l5 2M60 40l4 3M34 47l5 1M70 47l5-1', c.raspberry],
  ['M30 38l3 4M52 28l-2 5M66 36l5 1M46 45l5-2M25 50l4 1', c.lemon],
  ['M38 40l5-1M57 34l4-3M50 38l4 3M62 47l4-3M16 48l3-3', c.blue],
  ['M46 25l3-3M36 34l2-4M56 46l-1-4M74 42l3 3M42 49l4 0', c.pistachioDark],
];
const FALLEN: [string, string][] = [['M80 84l5-2', c.raspberry], ['M88 77l3 3', c.blue], ['M8 82l5 1', c.lemonDark], ['M72 88l4 1', c.pistachioDark]];

/** A bowl of sprinkles with a birthday candle. */
export default () => (
  <>
    {ground(37, 48, 85)}
    <path d="M70 46L76 14" stroke={c.white} strokeWidth={8} strokeLinecap="round" />
    <path d="M68.8 35.5l6.6 3M70.4 26.5l6.6 3M72 17.5l6.6 3" stroke={c.pinkDark} strokeWidth={3.5} />
    <path d="M77 11C73 8 75 4 79 0 82 5 82 10 77 11z" fill={c.honey} />
    <path d="M77 10C75.5 8.5 76.5 6.5 78 5 79.5 7 79 9.5 77 10z" fill={c.butterPale} />
    <path d="M10 50C18 42 28 40 34 30 40 20 54 18 60 28 66 38 78 42 84 50z" fill={c.pinkLight} />
    {HEAP.map(([d, colour]) => <path key={colour} d={d} stroke={colour} strokeWidth={4} strokeLinecap="round" />)}
    <path d="M7 49H87C86 70 74 85 47 85S8 70 7 49z" fill={c.white} />
    <path d="M87 49C86 70 74 85 47 85 38 85 31 83.3 25 80.5 52 82 70 68 72 49z" fill={c.cardShade} />
    <path d="M7 49C7 45 87 45 87 49S7 53 7 49z" fill={c.card} />
    <path d="M14 62C24 68 70 68 80 62" stroke={c.pink} strokeWidth={4} fill="none" />
    {FALLEN.map(([d, colour]) => <path key={colour} d={d} stroke={colour} strokeWidth={4} strokeLinecap="round" />)}
  </>
);
