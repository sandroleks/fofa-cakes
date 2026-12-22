import { ground, pistachioNut } from '../parts';

/** Three pistachios in their shells. */
export default () => (
  <>
    {ground(40, 50, 82)}
    {pistachioNut(50, 30, 2.1, -18)}
    {pistachioNut(31, 58, 2.2, 22)}
    {pistachioNut(66, 66, 2.25, -28)}
  </>
);
