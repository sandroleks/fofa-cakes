import { c } from '../palette';
import { plate, round, shine, swirl } from '../parts';
import { crumbs, crumbsOnTop } from '../shapes';

const { LEFT, RIGHT } = round;

/** White outside, deep red inside. */
export default () => (
  <>
    {plate()}
    {round({
      y: 58,
      top: c.white,
      sides: [[58, 114, c.cream]],
      middle: [[58, 114, c.white], [64, 77, c.velvet], [81, 94, c.velvet], [98, 113, c.velvet], [74, 77, c.velvetDark], [91, 94, c.velvetDark], [110, 113, c.velvetDark]],
      over: <path d={crumbs(103, 113, 24, 1.7, 174, LEFT + 3) + crumbs(104, 113, 9, 1.7, RIGHT - 3, 6)} fill={c.velvet} />,
    })}
    {shine(56, c.plateWell, 1)}
    <path d={crumbsOnTop(52, 36, 1.5, 0.5)} fill={c.velvet} />
    {swirl(66, 52, 0.75)}
    {swirl(88, 47, 0.7)}
    {swirl(113, 47, 0.7)}
    {swirl(136, 52, 0.75)}
    {swirl(52, 62, 0.8)}
    {swirl(70, 69, 0.85)}
    {swirl(150, 61, 0.8)}
  </>
);
