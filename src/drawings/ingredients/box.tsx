import { c } from '../palette';
import { ground } from '../parts';

/** A cake box with a ribbon. */
export default () => (
  <>
    {ground(42, 50, 83)}
    <path d="M12 46L46 58V88L12 74z" fill={c.white} />
    <path d="M46 58L86 44V72L46 88z" fill={c.box} />
    <path d="M8 36L46 49V60L8 46z" fill={c.white} />
    <path d="M46 49L90 34V44L46 60z" fill={c.boxDark} />
    <path d="M8 36L50 23 90 34 46 49z" fill={c.white} />
    <path d="M25 42L34 45V83L25 79.5z" fill={c.raspberry} />
    <path d="M62 43.5L72 40V77.5L62 81.5z" fill={c.raspberryDark} />
    <path d="M25 42L68 28.3 76 30.5 34 45z" fill={c.raspberryLight} />
    <path d="M24 31L33 28.3 72 40 62 43.5z" fill={c.raspberry} />
    <path d="M48 36C40 38 26 34 26 24 28 16 42 20 48 34 50 18 64 10 70 18 73 28 58 37 48 36z" fill={c.raspberry} />
    <path d="M46 34C40 34 32 31 32 26 35 22 43 27 46 34zM50 34C52 26 60 18 65 21 66 27 58 33 50 34z" fill={c.raspberryDark} />
    <path d="M43 33C44 30 52 30 53 33 54 37 52 39 48 39S42 37 43 33z" fill={c.raspberryLight} />
  </>
);
