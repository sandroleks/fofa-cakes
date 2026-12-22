import { c } from '../palette';
import { ground } from '../parts';

/** Two bananas. */
export default () => (
  <>
    {ground(38, 48, 83)}
    <path d="M66 14C74 40 58 64 22 66 17 67 15 72 19 75 54 86 90 58 80 16z" fill={c.lemonDark} />
    <path d="M64 14C66 36 48 56 16 52 10 52 8 57 12 60 40 76 82 58 76 14z" fill={c.lemon} />
    <path d="M76 14C82 58 40 76 12 60 44 66 72 50 70 14z" fill={c.butterDark} />
    <path d="M58 34C52 46 38 55 24 56" stroke={c.lemonLight} strokeWidth={4.5} strokeLinecap="round" fill="none" />
    <path d="M63 16L64 6C65 4 74 4 75 6L80 17C76 20 67 20 63 16z" fill={c.stalk} />
    <path d="M71 4.5C73 4.5 74.5 5 75 6L80 17C78 18.5 75 19 72.5 19z" fill={c.stalkDark} />
    <path d="M16 52C10 51 7 57 12 60.5 14 58 16 55 16 52zM20 66C15 67 14.5 72 18.5 75 20 72 21 69 20 66z" fill={c.stalkDark} />
  </>
);
