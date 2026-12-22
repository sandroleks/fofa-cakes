import { c } from '../palette';
import { ground } from '../parts';

/** An open jar with a dipper. */
export default () => (
  <>
    {ground(33, 46)}
    <path d="M60 30L82 8" stroke={c.woodDark} strokeWidth={5.5} strokeLinecap="round" />
    <path d="M61 27L81 7.5" stroke={c.wood} strokeWidth={2.5} strokeLinecap="round" />
    <path d="M22 28H70C78 34 80 42 80 50V72C80 82 74 86 66 86H26C18 86 12 82 12 72V50C12 42 14 34 22 28z" fill={c.honey} />
    <path d="M70 28C78 34 80 42 80 50V72C80 82 74 86 66 86H52C64 84 67 76 67 66V48C67 38 64 32 60 28z" fill={c.honeyDark} opacity={0.75} />
    <ellipse cx={46} cy={27} rx={27} ry={8} fill={c.ivory} />
    <ellipse cx={46} cy={28} rx={22.5} ry={5.5} fill={c.honeyDark} />
    <path d="M46 23C52 17 62 20 62 27 60 32 48 33 44 30z" fill={c.wood} />
    <path d="M49 21l9 9M54 19.5l7 7" stroke={c.woodDark} strokeWidth={2} strokeLinecap="round" />
    <path d="M20 26C19 34 24 34 24 42 24 48 31 48 31 41 31 36 35 35 37 34z" fill={c.honeyLight} />
    <path d="M20 47V66" stroke={c.honeyLight} strokeWidth={5} strokeLinecap="round" />
    <path d="M46 47L60 55V71L46 79 32 71V55z" fill={c.paperLight} stroke={c.paperLight} strokeWidth={3} strokeLinejoin="round" />
    <path d="M46 53L54.5 58V68L46 73 37.5 68V58z" fill={c.honeyLight} />
  </>
);
