import { c } from '../palette';
import { almond, ground } from '../parts';

/** Three almonds. */
export default () => (
  <>
    {ground(38, 50, 83)}
    {almond(60, 36, 1.15, 40)}
    {almond(28, 54, 1.2, -14)}
    {almond(60, 66, 1.18, 76)}
  </>
);
