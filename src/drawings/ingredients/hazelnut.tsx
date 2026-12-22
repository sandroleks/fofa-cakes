import { c } from '../palette';
import { ground, hazelnut } from '../parts';

/** Three hazelnuts with their pale ends. */
export default () => (
  <>
    {ground(38, 50, 82)}
    {hazelnut(49, 34, 1.1, 6)}
    {hazelnut(28, 62, 1.12, -22)}
    {hazelnut(68, 63, 1.15, 24)}
  </>
);
