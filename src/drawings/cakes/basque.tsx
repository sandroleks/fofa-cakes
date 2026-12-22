import { c } from '../palette';
import { plate, round, shine } from '../parts';
import { drips, inside, wall } from '../shapes';

const { LEFT, RIGHT } = round;
/** Folds that the baking paper leaves in the side. */
const FOLDS = [[166, 162], [150, 146], [132, 128], [24, 20]] as const;

/** Burnt on top, brown towards the bottom, pale and soft inside. */
export default () => (
  <>
    {plate()}
    {round({
      y: 58,
      top: c.burnt,
      sides: [[58, 114, c.crust]],
      middle: [[58, 114, c.batter], [58, 62, c.burntLight], [62, 66, c.crust], [110, 114, c.crust]],
      over: (
        <>
          <path d={wall(102, 114, 180, LEFT) + wall(102, 114, RIGHT, 0)} fill={c.caramel} opacity={0.3} />
          <path d={FOLDS.map(([a, b]) => wall(70, 114, a, b)).join('')} fill={c.caramelDark} opacity={0.16} />
          <path d={drips(58, [12, 19, 11], 9, 180, LEFT) + drips(58, [15, 10], 9, RIGHT, 0)} fill={c.caramelLight} />
          <path d={drips(58, [7, 11, 6], 7, 180, LEFT) + drips(58, [9, 5], 7, RIGHT, 0)} fill={c.burntLight} />
        </>
      ),
    })}
    <path d={inside(RIGHT, 78, 100)} fill={c.white} opacity={0.35} />
    <path d="M39 57A67 18 0 0 1 100 40 67 18 0 0 1 165 55" stroke={c.caramel} strokeWidth={1.5} fill="none" strokeLinecap="round" opacity={0.7} />
    {shine(56, c.caramelDark, 0.75)}
    <path d="M112 48c14-2 32 0 40 6-8 3-16 0-24 0s-19-2-16-6z" fill={c.burntLight} opacity={0.6} />
  </>
);
