import { c } from '../palette';
import { mariaBiscuit, plate, round } from '../parts';
import { crumbs } from '../shapes';

const { LEFT, RIGHT } = round;
const LAYERS = [0, 1, 2, 3, 4];

/** Bolo de bolacha: Maria biscuits soaked in coffee, with buttercream between them. */
export default () => (
  <>
    {plate()}
    {round({
      y: 60,
      top: c.mousseLight,
      sides: [[60, 114, c.mousseLight]],
      middle: [
        [60, 114, c.batter], [60, 65, c.mousseLight],
        ...LAYERS.map((i) => [67 + i * 9.7, 73 + i * 9.7, c.toastDark] as const),
        ...LAYERS.map((i) => [71 + i * 9.7, 73 + i * 9.7, c.coffee] as const),
      ],
      over: (
        <>
          <path d={crumbs(92, 113, 34, 2, 177, LEFT + 3) + crumbs(92, 113, 12, 2, RIGHT - 3, 5)} fill={c.toast} />
          <path d={crumbs(98, 113, 24, 1.8, 177, LEFT + 3, 6) + crumbs(98, 113, 8, 1.8, RIGHT - 3, 5, 6)} fill={c.crustLight} />
        </>
      ),
    })}
    <path d="M48 61C56 52 76 47 100 47" stroke={c.batter} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    {mariaBiscuit(100, 46, 1.05)}
    {mariaBiscuit(133, 52, 1.05, 4)}
    {mariaBiscuit(66, 53, 1.05, -4)}
    {mariaBiscuit(80, 66, 1.05, 3)}
    {mariaBiscuit(99, 54, 1.1, -3)}
  </>
);
