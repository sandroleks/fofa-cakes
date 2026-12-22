import { c } from '../palette';
import { plate, put, round } from '../parts';
import { crumbs, crumbsOnTop, cutTop, wall } from '../shapes';

const { LEFT, RIGHT } = round;
/** Five cells of honeycomb, lying flat. */
const COMB = [[-17, 0], [0, -5.5], [17, 0], [-8.5, 7], [8.5, 7]]
  .map(([x, y]) => `M${x! - 8.5} ${y! - 2.5}l8.5-4 8.5 4v5l-8.5 4-8.5-4z`)
  .join('');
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
    {put(100, 40, 1, 0, (
      <>
        <path d={COMB} transform="translate(0 5)" fill={c.honeyDark} stroke={c.honeyDark} strokeWidth={4} strokeLinejoin="round" />
        <path d={COMB} fill={c.honeyLight} stroke={c.honey} strokeWidth={4} strokeLinejoin="round" />
        <path d="M-20-2l5-3M-3-8l5-2.5M15-1l5-2.5" stroke={c.ivory} strokeWidth={2} strokeLinecap="round" />
      </>
    ))}
  </>
);
