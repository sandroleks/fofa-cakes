import { c } from '../palette';
import { ground } from '../parts';

/** A jug so full that the cream runs down its side. */
export default () => (
  <>
    {ground(33)}
    <path d="M71 38C88 32 94 46 87 57 82 65 75 69 68 69" stroke={c.jug} strokeWidth={7.5} strokeLinecap="round" fill="none" />
    <path d="M8 22C18 25 24 30 26 34 28 42 19 50 19 65 19 79 28 87 48 87S78 79 78 65C78 50 71 42 73 26z" fill={c.pink} />
    <path d="M73 26C71 42 78 50 78 65 78 79 68 87 48 87 39 87 32 85.5 27.5 82 54 85 68 68 60 28z" fill={c.pinkDark} />
    <path d="M8 22C12 17 28 14 48 14S74 19 74 26C74 30 73 35 73 39 73 45 66 45 66 39 66 35 61 35 61 40V54C61 61 52 61 52 54V46C52 40 45 40 45 46 45 53 36 53 36 45 36 38 30 34 24 31 18 28 11 28 8 22z" fill={c.cream} />
    <path d="M74 26C74 30 73 35 73 39 73 45 66 45 66 39 66 35 61 35 61 40V54C61 57.5 58.5 59.5 56 59 59 54 55 42 58 36 62 31 70 32 74 26z" fill={c.creamShade} />
    <path d="M18 21.5C26 18.5 38 18 48 18S67 21 67 25 58 29 48 29 26 26 18 21.5z" fill={c.creamShade} />
    <path d="M27 21.5C35 19.5 41 23 49 21 56 19.5 60 23 54 25 47 27 39 25 34 25.5 28 25.5 23 22.5 27 21.5z" fill={c.white} />
    <path d="M27 58C25.5 63 26 68 28 72" stroke={c.pinkLight} strokeWidth={5} strokeLinecap="round" fill="none" />
  </>
);
