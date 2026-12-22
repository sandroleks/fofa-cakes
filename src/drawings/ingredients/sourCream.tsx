import { c } from '../palette';
import { ground } from '../parts';

/** A blue bowl of thick sour cream with a spoon in it. */
export default () => (
  <>
    {ground(35, 48, 84)}
    <path d="M58 40L80 10" stroke={c.steelDark} strokeWidth={6.5} strokeLinecap="round" />
    <path d="M57.5 38L79 9" stroke={c.card} strokeWidth={2.5} strokeLinecap="round" />
    <path d="M10 44H86C86 66 74 80 62 83H34C22 80 10 66 10 44z" fill={c.blue} />
    <path d="M86 44C86 66 74 80 62 83H42C62 78 72 62 72 44z" fill={c.blueDark} />
    <path d="M34 82H62V84C62 88 34 88 34 84z" fill={c.blueDark} />
    <ellipse cx={48} cy={44} rx={38} ry={12} fill={c.blueLight} />
    <ellipse cx={48} cy={45} rx={34} ry={9.5} fill={c.blueDark} />
    <path d="M15 45C16 36 26 37 31 33 37 27 48 31 54 34 62 31 72 35 76 39 79 41 81 43 81 45 80 51 66 54.5 48 54.5S16 51 15 45z" fill={c.white} />
    <path d="M81 45C80 51 66 54.5 48 54.5 38 54.5 30 53.5 24 51.5 46 53 64 48 68 35 75 38 81 41.5 81 45z" fill={c.sugarShade} />
    <path d="M24 44C30 47 38 47 44 43.5S56 39 62 42" stroke={c.sugarDark} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    <path d="M17 54C19 61 23 67 28 71" stroke={c.blueLight} strokeWidth={4.5} strokeLinecap="round" fill="none" />
  </>
);
