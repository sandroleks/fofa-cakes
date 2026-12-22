import { c } from '../palette';
import { ground } from '../parts';

/** A vanilla flower over two dark pods. */
export default () => (
  <>
    {ground(38, 50, 84)}
    <path d="M12 82C34 78 66 64 86 32" stroke={c.chocolateDark} strokeWidth={6.5} strokeLinecap="round" fill="none" />
    <path d="M24 87C48 84 76 72 90 46" stroke={c.vanillaPod} strokeWidth={6.5} strokeLinecap="round" fill="none" />
    <path d="M14 80.5C34 76.5 64 63 83 33M28 85C50 82 74 70 87 48" stroke={c.vanillaPodLight} strokeWidth={1.5} strokeLinecap="round" fill="none" />
    <path d="M42 40C34 26 36 12 44 7 52 13 52 28 42 40z" fill={c.petal} />
    <path d="M42 40C28 40 13 32 11 22 22 17 36 26 42 40z" fill={c.petal} />
    <path d="M42 40C30 48 16 50 9 43 14 33 30 32 42 40z" fill={c.petalShade} />
    <path d="M42 40C54 28 68 25 75 32 71 43 56 46 42 40z" fill={c.petalShade} />
    <path d="M42 40C56 44 65 54 62 63 50 64 41 54 42 40z" fill={c.petal} />
    <path d="M42 40C44 54 36 66 26 66 21 56 29 44 42 40z" fill={c.petal} />
    <path d="M34 40C32 32 40 29 45 32 53 32 54 42 48 46 46 53 36 52 34 40z" fill={c.lemon} />
    <path d="M39 41C38 37 42 35 45 37 48 38 48 43 45 44 43 47 39 46 39 41z" fill={c.lemonDark} />
    <path d="M43 14V26M18 25C25 27 31 31 35 35M57 57C53 54 49 50 47 47" stroke={c.petalLine} strokeWidth={1.8} strokeLinecap="round" fill="none" />
  </>
);
