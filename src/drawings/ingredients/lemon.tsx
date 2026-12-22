import { c } from '../palette';
import { ground, halfFruit, leaf } from '../parts';

/** A lemon and a cut one. */
export default () => (
  <>
    {ground(38, 50, 82)}
    {leaf(26, 25, 1.3, -30)}
    <path d="M14 34C10 32 9 27 13 24 17 22 20 24 22 26 36 16 58 18 68 32 72 38 74 42 78 45 82 49 78 55 72 54 62 66 42 72 28 63 16 56 12 44 14 34z" fill={c.lemon} />
    <path d="M68 32C72 38 74 42 78 45 82 49 78 55 72 54 62 66 42 72 28 63 25 61 22.5 58.5 20.5 56 44 64 64 52 62 26 64 28 66 30 68 32z" fill={c.lemonDark} opacity={0.75} />
    <path d="M23 40C24 33 31 28 38 27" stroke={c.lemonLight} strokeWidth={5} strokeLinecap="round" fill="none" />
    {halfFruit(64, 63, 1.45, 8, [c.lemon, c.lemonDark, c.lemonLight])}
  </>
);
