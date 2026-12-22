import { c } from '../palette';
import { ground } from '../parts';

/** A wide low tub of spread, with a knife that has just been in it. */
export default () => (
  <>
    {ground(43, 49, 82)}
    <path d="M7 50L12 72C15 85 81 85 84 72L89 50z" fill={c.white} />
    <path d="M8.5 57L12 72C15 85 81 85 84 72L87.5 57C78 69 18 69 8.5 57z" fill={c.blue} />
    <path d="M70 60L67 81C77 79.5 83 76.5 84 72L89 50z" fill={c.shadow} opacity={0.14} />
    <path d="M22 71C30 75 40 76.5 48 76.5" stroke={c.white} strokeWidth={3.5} strokeLinecap="round" fill="none" />
    <ellipse cx={48} cy={49} rx={42} ry={15} fill={c.white} />
    <ellipse cx={48} cy={50} rx={38} ry={12} fill={c.steel} />
    <path d="M11 49C14 40 28 43 34 38 42 32 56 36 62 39 74 38 84 43 85 50 84 57 68 61.5 48 61.5S12 57 11 49z" fill={c.milk} />
    <path d="M85 50C84 57 68 61.5 48 61.5 38 61.5 29 60.5 22 58.5 48 60 68 54 70 40.5 79 42 84 46 85 50z" fill={c.creamShade} />
    <path d="M20 50C28 55 38 48 44 51S58 56 64 51" stroke={c.creamShade} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    <path d="M76 23L90 8" stroke={c.raspberry} strokeWidth={8} strokeLinecap="round" />
    <path d="M75 21L88 7.5" stroke={c.raspberryLight} strokeWidth={2.5} strokeLinecap="round" />
    <path d="M80 26L50 50C44 52 39 50 41 46 46 37 60 25 73 17z" fill={c.steelDark} />
    <path d="M75 20L45 49C41 50 40 48.5 41 46 46 37 60 25 73 17z" fill={c.card} />
    <path d="M37 47C36 39 45 35 52 37 58 35 61 41 57 45 53 51 40 54 37 47z" fill={c.white} />
    <path d="M57 45C53 51 40 54 37 47 45 49 53 46 55 37.5 60 38 60 42 57 45z" fill={c.creamShade} />
  </>
);
