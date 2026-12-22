import { c } from '../palette';
import { blueberry, leaf, plate, raspberry, round, shine } from '../parts';
import { crumbs, drips } from '../shapes';

/** A pale cheesecake on biscuit, with berry sauce running over the edge. */
export default () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: c.raspberry,
      sides: [[62, 99, c.ivory], [98, 114, c.biscuit]],
      over: (
        <>
          <path d={crumbs(101, 112, 34, 1.5)} fill={c.biscuitLight} />
          <path d={crumbs(101, 113, 26, 1.2, 176, 4, 7)} fill={c.biscuitDark} />
          <path d={drips(62, [12, 22, 9, 17, 26, 11, 19, 9, 14], 5)} fill={c.raspberry} />
        </>
      ),
    })}
    {shine(60, c.raspberryLight, 0.8)}
    <ellipse cx={104} cy={61} rx={42} ry={9} fill={c.raspberryDark} opacity={0.5} />
    {leaf(128, 50, 1, -22)}
    {leaf(74, 48, 0.9, 205, c.leafLight)}
    {blueberry(84, 45, 1)}
    {raspberry(101, 42, 1.1, -8)}
    {blueberry(118, 47, 1.05, 30)}
    {raspberry(76, 55, 1.1, 14)}
    {raspberry(131, 56, 1.05, -14)}
    {blueberry(94, 59, 1.1, 60)}
    {raspberry(112, 58, 1.15, 6)}
  </>
);
