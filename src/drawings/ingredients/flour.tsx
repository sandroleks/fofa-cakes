import { c } from '../palette';
import { ground } from '../parts';

/** A paper bag with an ear of wheat, and a little heap in front. */
export default () => (
  <>
    {ground(34)}
    <path d="M22 28H64V82Q64 85 61 85H25Q22 85 22 82z" fill={c.paper} />
    <path d="M64 28L76 25V77Q76 80 73 81L62 85Q64 84 64 82z" fill={c.paperDark} />
    <path d="M22 28L26 15H70L76 25 64 28z" fill={c.paperLight} />
    <path d="M23 12H70Q73 12 73 15V19Q73 22 70 22H23Q20 22 20 19V15Q20 12 23 12z" fill={c.biscuitLight} />
    <path d="M62 12H70Q73 12 73 15V19Q73 22 70 22H62z" fill={c.biscuit} />
    <ellipse cx={43} cy={54} rx={15} ry={19} fill={c.white} />
    <path d="M43 70V45" stroke={c.honeyDark} strokeWidth={2} strokeLinecap="round" />
    <path d="M43 45C39.5 41.5 40 38 43 35.5 46 38 46.5 41.5 43 45zM42 52C36.5 52 34.5 49 34.5 45 39 45 42 47.5 42 52zM44 52C49.5 52 51.5 49 51.5 45 47 45 44 47.5 44 52zM42 60C36.5 60 34.5 57 34.5 53 39 53 42 55.5 42 60zM44 60C49.5 60 51.5 57 51.5 53 47 53 44 55.5 44 60z" fill={c.honey} />
    <path d="M50 86C55 82 58 74 66 73S79 80 86 86C82 90 54 90 50 86z" fill={c.white} />
    <path d="M86 86C82 90 54 90 50 86 62 87 70 85 74 77 79 80 82 83 86 86z" fill={c.sugarShade} />
  </>
);
