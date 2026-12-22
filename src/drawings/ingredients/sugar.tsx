import { c } from '../palette';
import { cube, ground } from '../parts';

const WHITE = [c.white, c.sugarShade, c.sugarDark] as const;

/** Three lumps of sugar with a sparkle. */
export default () => (
  <>
    {ground(38, 50, 78)}
    {cube(29, 80, 1.25, WHITE)}
    {cube(67, 82, 1.25, WHITE)}
    {cube(48, 53, 1.25, WHITE)}
    <path d="M18 62l2 1M24 69l2 1M57 65l2 1M61 73l2 1M37 35l2 1M43 43l2 1M36 60l2-1M74 62l2-1M55 34l2-1" stroke={c.white} strokeWidth={2.4} strokeLinecap="round" />
    <path d="M79 22c1 5 2 6 7 7-5 1-6 2-7 7-1-5-2-6-7-7 5-1 6-2 7-7zM17 30c.7 3.5 1.5 4.3 5 5-3.5.7-4.3 1.5-5 5-.7-3.5-1.5-4.3-5-5 3.5-.7 4.3-1.5 5-5z" fill={c.white} />
  </>
);
