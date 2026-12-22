import { c } from '../palette';
import { ground, put } from '../parts';

const egg = (x: number, y: number, size: number, turn: number, [colour, light, dark]: readonly [string, string, string]) => put(x, y, size, turn, (
  <>
    <path d="M0-26C12-26 20-7 20 5 20 17 12 24 0 24S-20 17-20 5C-20-7-12-26 0-26z" fill={colour} />
    <path d="M8-23C15-17 20-4 20 5 20 17 12 24 0 24-9 24-15 20-18 14-2 20 14 8 8-23z" fill={dark} />
    <path d="M-13 1C-13-8-9-16-4-18-1-19 1-16-2-13-6-9-8-4-8 2-8 5-13 5-13 1z" fill={light} />
  </>
));

/** A brown egg and a pale one. */
export default () => (
  <>
    {ground(38, 50, 81)}
    {egg(63, 51, 1.18, 14, [c.cream, c.white, c.paper])}
    {egg(33, 57, 1.1, -10, [c.egg, c.eggLight, c.eggDark])}
  </>
);
