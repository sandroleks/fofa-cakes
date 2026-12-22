import { c } from '../palette';
import { leaf, lemonSlice, plate, round, shine } from '../parts';
import { drips } from '../shapes';

/** Yellow sponge, white icing and slices of lemon. */
export default () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: c.milk,
      sides: [[62, 114, c.lemonSponge], [95, 101, c.white]],
      over: (
        <>
          <path d={drips(62, [11, 19, 8, 14, 21, 10, 17, 7, 13], 9)} fill={c.lemonDark} opacity={0.35} />
          <path d={drips(62, [11, 19, 8, 14, 21, 10, 17, 7, 13], 6)} fill={c.milk} />
        </>
      ),
    })}
    {shine(60, c.white, 1)}
    <ellipse cx={104} cy={65} rx={44} ry={9} fill={c.lemonDark} opacity={0.16} />
    {leaf(121, 51, 1.05, -35)}
    {leaf(80, 50, 1, 215, c.leafLight)}
    {lemonSlice(98, 47, 1.1, 0.95)}
    {lemonSlice(77, 61, 1.1, 0.5, 20)}
    {lemonSlice(122, 62, 1.15, 0.5, 40)}
  </>
);
