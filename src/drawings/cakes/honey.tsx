import { c } from '../palette';
import { honeycomb, plate, round } from '../parts';
import { crumbs, crumbsOnTop, cutTop, wall } from '../shapes';

const { LEFT, RIGHT } = round;
const LAYERS = [0, 1, 2, 3, 4, 5, 6, 7];

/** Medovik: many thin honey layers with cream between them, and crumbs all over. */
export default () => (
  <>
    {plate()}
    {round({
      y: 58,
      top: c.crustDark,
      sides: [[58, 114, c.crustDark]],
      middle: [
        [58, 114, c.batter],
        ...LAYERS.map((i) => [61 + i * 6.7, 64.9 + i * 6.7, c.toast] as const),
      ],
      over: (
        <>
          <path d={crumbs(62, 110, 60, 1.7, 177, LEFT + 3)} fill={c.toastLight} />
          <path d={crumbs(60, 111, 46, 1.5, 177, LEFT + 3, 5) + crumbs(60, 111, 18, 1.5, RIGHT - 3, 4)} fill={c.toastDark} />
          <path d={crumbs(62, 110, 16, 1.6, RIGHT - 3, 4, 6)} fill={c.toastLight} />
        </>
      ),
    })}
    <path d={wall(58, 60, 180, LEFT)} fill={c.toastLight} opacity={0.7} />
    <path d={cutTop(58, LEFT, RIGHT)} fill={c.crust} />
    <path d={crumbsOnTop(54, 70, 1.5, 0.72)} fill={c.toast} />
    <path d={crumbsOnTop(53, 60, 1.6, 0.7, 40)} fill={c.crustLight} />
    {honeycomb(100, 40)}
  </>
);
