import { c } from '../palette';
import { ground } from '../parts';
import { dots } from '../shapes';

const ROWS: [number, number, number][] = [
  [28, 38, 7.7], [41, 35, 7.7], [55, 35, 7.7], [68, 38, 7.7], [21, 51, 7], [34, 49.5, 7.7], [48, 48.5, 7.9], [62, 49.5, 7.7], [75, 51, 7],
  [27.5, 63.5, 7.2], [41, 63, 7.7], [55, 63, 7.7], [68.5, 63.5, 7.2], [34.5, 75, 6.8], [48, 76.5, 7.2], [61.5, 75, 6.8], [48, 87, 5],
];

/** One big raspberry. */
export default () => (
  <>
    {ground(26, 50, 87)}
    <path d="M15 46C15 24 81 24 81 46 81 68 62 91 48 91 34 91 15 68 15 46z" fill={c.raspberryDark} />
    <path d={dots(ROWS)} fill={c.raspberry} />
    <path d={dots(ROWS.filter(([x]) => x > 61).map(([x, y, r]) => [x, y, r] as const))} fill={c.raspberryShade} />
    <path d={dots(ROWS.filter(([x]) => x < 61).map(([x, y]) => [x - 2.5, y - 2.8, 2.4] as const))} fill={c.raspberryLight} />
    <path d="M48 24C42 34 34 36 25 32 29 30 32 27 32 24 27 24 23 22 21 18 30 15 38 17 44 20L46 9C47 7 50 7 51 9L52 20C58 17 67 15 75 18 73 22 69 24 64 24 65 27 67 30 71 32 62 36 53 34 48 24z" fill={c.leaf} />
    <path d="M48 24C53 34 62 36 71 32 67 30 65 27 64 24 69 24 73 22 75 18 67 19 57 20 48 24z" fill={c.leafDark} opacity={0.6} />
  </>
);
