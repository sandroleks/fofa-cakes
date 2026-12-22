import { c } from '../palette';
import { plate, round, shine, softCaramel } from '../parts';
import { drips } from '../shapes';

const { LEFT, RIGHT } = round;

/** Caramel running down pale cream, with soft caramels and flakes of salt. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.caramel,
      sides: [[60, 114, c.paper]],
      middle: [[60, 114, c.sponge], [60, 66, c.caramel], [78, 84, c.cream], [84, 87, c.caramel], [98, 104, c.cream], [104, 107, c.caramel]],
      over: <path d={drips(60, [16, 28, 12, 22], 6, 180, LEFT) + drips(60, [24, 13], 6, RIGHT, 0)} fill={c.caramel} />,
    })}
    <path d="M55 73v10M67 77v5" stroke={c.caramelLight} strokeWidth={2.5} strokeLinecap="round" />
    {shine(58, c.caramelLight, 1)}
    <ellipse cx={106} cy={54} rx={34} ry={6} fill={c.caramelDark} opacity={0.5} />
    {softCaramel(84, 50, -6)}
    {softCaramel(119, 48, 8)}
    {softCaramel(101, 43, 2)}
    <path d="M62 59l3-1 1 2-3 1zM74 65l3 0 0 2-3 0zM136 54l3 1-1 2-3-1zM131 60l2-1 1 2-2 0zM91 61l3-1 1 2-3 1zM144 61l3 0-1 2-2 0z" fill={c.white} />
  </>
);
