import { c } from '../palette';
import { plate, put, round, strawberryUp } from '../parts';
import { drips, wall } from '../shapes';

const half = (x: number, y: number, size: number) => put(x, y, size, 0, (
  <>
    <path d="M0-9C5-7 9 0 8 5 6 9-6 9-8 5-9 0-5-7 0-9z" fill={c.strawberry} />
    <path d="M0-5.5C3-4 5.5 1 5 4 3.5 6.5-3.5 6.5-5 4-5.5 1-3-4 0-5.5z" fill={c.strawberryLight} />
    <path d="M0-2C1.5 0 2 2 1.5 3.5-.5 4.2-1.5 3.5-1.5 3.5-2 2-1.5 0 0-2z" fill={c.strawberryPale} />
  </>
));

/** Sponge, cream and strawberries, all in sight. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.white,
      sides: [[60, 114, c.sponge], [76, 98, c.white]],
      over: (
        <>
          <path d={wall(73, 76) + wall(111, 114)} fill={c.spongeDark} opacity={0.7} />
          <path d={drips(60, [5, 9, 4, 8, 6, 10, 4, 8, 5], 6)} fill={c.white} />
        </>
      ),
    })}
    {half(43, 95, 0.8)}
    {half(60.5, 102, 0.95)}
    {half(81, 105.5, 1.05)}
    {half(104, 106, 1.05)}
    {half(127, 104, 1)}
    {half(147.5, 98, 0.85)}
    <path d="M47 61c6-9 27-14 53-14s45 5 53 13c-8 9-30 14-53 14s-46-5-53-13z" fill={c.creamShade} opacity={0.6} />
    {strawberryUp(80, 46, 1.15, -15)}
    {strawberryUp(121, 46, 1.15, 15)}
    {strawberryUp(100, 41, 1.3)}
    {strawberryUp(90, 59, 1.15, -8)}
    {strawberryUp(112, 60, 1.2, 8)}
  </>
);
