import { blueberry, ground, leaf } from '../parts';

/** Three blueberries. */
export default () => (
  <>
    {ground(38, 50, 82)}
    {leaf(56, 24, 1.5, -12)}
    {leaf(38, 26, 1.35, 200)}
    {blueberry(48, 37, 2.7, 10)}
    {blueberry(29, 61, 2.8, -20)}
    {blueberry(67, 62, 2.9, 25)}
  </>
);
