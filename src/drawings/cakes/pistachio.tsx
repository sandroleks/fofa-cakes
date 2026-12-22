import { c } from '../palette';
import { pistachioNut, plate, raspberry, round, shine, swirl } from '../parts';
import { drips } from '../shapes';

/** Green glaze, cream and chopped pistachios. */
export default () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: c.pistachio,
      sides: [[62, 114, c.pistachioPale], [86, 91, c.pistachioLight]],
      over: <path d={drips(62, [11, 17, 9, 20, 12, 22, 9, 16, 10], 5)} fill={c.pistachioDark} />,
    })}
    {shine(60, c.pistachioLight, 0.9)}
    <ellipse cx={104} cy={64} rx={44} ry={9} fill={c.pistachioDark} opacity={0.4} />
    {swirl(100, 53, 1)}
    {raspberry(100, 27, 0.9)}
    {swirl(64, 60, 1.05)}
    {swirl(136, 60, 1.05)}
    {pistachioNut(101, 61, 1.05, -8)}
    {pistachioNut(84, 69, 1.15, 16)}
    {pistachioNut(113, 71, 1.15, -20)}
    <path d="M97 76l4-1 1 2-4 1zM63 71l4-1 1 3-4 1zM136 71l4-1 1 3-5 1zM50 64l3-1 2 3-4 0zM148 63l4-1 0 3-3 1zM74 49l3 1-1 3-3-1zM124 46l4 0 0 3-4 0z" fill={c.pistachioNut} />
    <path d="M105 77l3 0 0 2-3 1zM92 78l3-1 1 2-3 1zM134 51l3 1-1 2-3-1zM66 51l3-1 1 2-3 1z" fill={c.pistachioLight} />
  </>
);
