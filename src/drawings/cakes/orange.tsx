import { c } from '../palette';
import { leaf, orangeSlice, plate, round, shine } from '../parts';
import { crumbs, drips } from '../shapes';

/** Golden sponge under orange glaze, with slices of orange. */
export default () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: c.orangeLight,
      sides: [[62, 114, c.sponge], [92, 98, c.cream]],
      over: (
        <>
          <path d={crumbs(100, 112, 22, 1.4)} fill={c.orange} />
          <path d={drips(62, [12, 20, 9, 16, 23, 10, 18, 8, 14], 8)} fill={c.orangeDark} opacity={0.35} />
          <path d={drips(62, [12, 20, 9, 16, 23, 10, 18, 8, 14], 6)} fill={c.orangeLight} />
        </>
      ),
    })}
    {shine(60, c.paperLight, 0.9)}
    <ellipse cx={104} cy={65} rx={46} ry={9} fill={c.orangeDark} opacity={0.22} />
    {leaf(123, 50, 1.1, -32)}
    {leaf(78, 51, 1.05, 210, c.leafLight)}
    {orangeSlice(100, 45, 1.2, 0.95)}
    {orangeSlice(76, 61, 1.15, 0.5, 20)}
    {orangeSlice(124, 62, 1.2, 0.5, 40)}
  </>
);
