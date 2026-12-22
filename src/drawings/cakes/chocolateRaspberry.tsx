import { c } from '../palette';
import { leaf, plate, raspberry, round, shine } from '../parts';
import { drips } from '../shapes';

/** Raspberry layers under dark chocolate, with raspberries on top. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.chocolate,
      sides: [[60, 114, c.raspberry], [80, 86, c.raspberryCream], [97, 103, c.raspberryCream]],
      over: <path d={drips(60, [11, 20, 9, 15, 24, 10, 18, 8, 14], 6)} fill={c.chocolate} />,
    })}
    {shine(58, c.chocolateLight, 0.9)}
    <ellipse cx={105} cy={60} rx={40} ry={9} fill={c.chocolateDark} opacity={0.6} />
    {leaf(127, 50, 1.05, -18)}
    {leaf(75, 49, 1, 200, c.leafLight)}
    {raspberry(89, 44, 1.15, -10)}
    {raspberry(110, 43, 1.15, 10)}
    {raspberry(78, 56, 1.15, 12)}
    {raspberry(123, 56, 1.15, -10)}
    {raspberry(100, 58, 1.25)}
  </>
);
