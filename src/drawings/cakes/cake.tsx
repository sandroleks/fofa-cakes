import { c } from '../palette';
import { cherry, plate, round, shine, swirl } from '../parts';
import { drips } from '../shapes';

const SPRINKLES: [string, string][] = [
  ['M66 58l3 2M112 66l4-1M92 52l3-2M128 58l3 2', c.lemon],
  ['M78 66l4 0M106 53l3 2M138 64l3-2M58 64l2-2', c.white],
  ['M86 58l2 3M122 51l3-1M98 71l4 1M74 54l3-1', c.blue],
];

/** Any cake: two layers of sponge, pink icing and a cherry. */
export default () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: c.pink,
      sides: [[62, 114, c.sponge], [87, 95, c.cream]],
      over: <path d={drips(62, [12, 20, 10, 16, 23, 11, 18, 9, 14], 6)} fill={c.pink} />,
    })}
    {shine(60, c.pinkLight, 1)}
    {SPRINKLES.map(([d, colour]) => <path key={colour} d={d} stroke={colour} strokeWidth={2.4} strokeLinecap="round" />)}
    <ellipse cx={104} cy={61} rx={18} ry={5} fill={c.pinkDark} opacity={0.5} />
    {swirl(100, 60, 1.25)}
    {cherry(100, 31, 1)}
  </>
);
