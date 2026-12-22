import { c } from '../palette';
import { ground } from '../parts';

/** Anything else: a jar with a cloth lid and a heart on its label. */
export default () => (
  <>
    {ground(32, 48, 85)}
    <path d="M22 32H74C79 37 81 42 81 48V74C81 83 76 87 68 87H28C20 87 15 83 15 74V48C15 42 17 37 22 32z" fill={c.card} />
    <path d="M18 46C30 50 66 50 78 46V73C78 81 74 84 67 84H29C22 84 18 81 18 73z" fill={c.jam} />
    <path d="M64 48C70 47.6 75 47 78 46V73C78 81 74 84 67 84H54C64 80 65 72 65 62z" fill={c.jamDark} />
    <path d="M23 53V70" stroke={c.jamLight} strokeWidth={4.5} strokeLinecap="round" />
    <rect x={32} y={55} width={32} height={22} rx={5} fill={c.white} />
    <path d="M48 73C42 69 39.5 66.5 39.5 63.5 39.5 59 46 58.5 48 62.5 50 58.5 56.5 59 56.5 63.5 56.5 66.5 54 69 48 73z" fill={c.raspberry} />
    <path d="M12 34C16 30 18 26 19 20 21 8 75 8 77 20 78 26 80 30 84 34 80 40 76 35 71 39 66 34 61 41 55 37 50 42 45 38 40 38 35 41 30 35 25 39 20 36 15 40 12 34z" fill={c.pink} />
    <path d="M63 11.5C71 13 76.5 16 77 20 78 26 80 30 84 34 80 40 76 35 71 39 68 36 65 37.5 62 38.5 67 30 67 20 63 11.5z" fill={c.pinkDark} opacity={0.65} />
    <path d="M18 26C34 32 62 32 78 26" stroke={c.white} strokeWidth={3.5} fill="none" strokeLinecap="round" />
    <path d="M28 16l3-1.5M40 13l3-.5M35 21l3-.5M48 19l3 0M57 14.5l3 .5M61 21l3-.5" stroke={c.white} strokeWidth={3} strokeLinecap="round" />
  </>
);
