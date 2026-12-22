import { c } from '../palette';
import { ground, walnutHalf } from '../parts';

/** A walnut in its shell and the nut from another. */
export default () => (
  <>
    {ground(40, 50, 83)}
    <path d="M56 10C74 12 86 26 84 42 82 58 68 66 54 64 38 62 28 50 30 34 32 20 42 9 56 10z" fill={c.walnutShell} />
    <path d="M72 16C81 22 85 32 84 42 82 58 68 66 54 64 48 63.2 43 61 39 58 64 60 80 42 72 16z" fill={c.walnutShellDark} />
    <path d="M58 10C50 24 56 34 50 44 46 52 50 58 54 64" stroke={c.walnutLines} strokeWidth={3} strokeLinecap="round" fill="none" />
    <path d="M40 24C44 28 40 34 44 38M36 40C40 42 38 48 42 50M66 22C62 28 70 32 66 38M76 34C72 38 76 44 70 48M60 50C64 50 66 54 70 54M47 18l2 4" stroke={c.walnutLines} strokeWidth={2.2} strokeLinecap="round" fill="none" />
    <path d="M36 32C37 26 40 21 44 18" stroke={c.biscuitLight} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    {walnutHalf(33, 66, 2.6, -8, c.walnutPale)}
  </>
);
