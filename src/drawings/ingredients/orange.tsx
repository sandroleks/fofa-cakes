import { c } from '../palette';
import { ground, halfFruit, leaf } from '../parts';

/** An orange and a cut one. */
export default () => (
  <>
    {ground(38, 50, 82)}
    <circle cx={40} cy={45} r={30} fill={c.orange} />
    <path d="M60 22.5A30 30 0 0 1 19 66.5C46 74 68 54 60 22.5z" fill={c.orangeDark} opacity={0.8} />
    <path d="M18 43C19 34 25 27 32 25" stroke={c.orangeLight} strokeWidth={5.5} strokeLinecap="round" fill="none" />
    <path d="M42 18L44 10" stroke={c.leafDark} strokeWidth={3.5} strokeLinecap="round" />
    {leaf(43, 16, 1.45, -8)}
    {halfFruit(65, 62, 1.5, 8, [c.orange, c.orangeDark, c.orangeLight])}
  </>
);
