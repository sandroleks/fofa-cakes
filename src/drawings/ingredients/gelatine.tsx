import { c } from '../palette';
import { ground, put } from '../parts';

const sheet = (x: number, y: number, turn: number) => put(x, y, 1, turn, (
  <>
    <rect x={-19} y={-32} width={38} height={64} rx={2} fill={c.ivory} opacity={0.82} />
    <path d="M-19-20L-7-32M-19-6L7-32M-19 8L19-30M-19 22L19-16M-15 32L19-2M-1 32L19 12M13 32L19 26M19-20L7-32M19-6L-7-32M19 8L-19-30M19 22L-19-16M15 32L-19-2M1 32L-19 12M-13 32L-19 26" stroke={c.leafGelatine} strokeWidth={0.9} opacity={0.75} />
    <path d="M-15-8L5-28H13L-15 0zM-3 28L15 10V16L3 28z" fill={c.white} opacity={0.75} />
    <rect x={-19} y={-32} width={38} height={64} rx={2} fill="none" stroke={c.leafGelatine} strokeWidth={1.6} />
  </>
));

/** Two clear leaves, and a cube of what they make. */
export default () => (
  <>
    {ground(38, 50, 84)}
    {sheet(33, 46, -9)}
    {sheet(56, 45, 9)}
    {put(66, 85, 1.25, 0, (
      <>
        <path d="M-14-19L0-13V0L-14-6z" fill={c.jelly} stroke={c.jelly} strokeWidth={4} strokeLinejoin="round" />
        <path d="M14-19L0-13V0L14-6z" fill={c.jellyDark} stroke={c.jellyDark} strokeWidth={4} strokeLinejoin="round" />
        <path d="M0-25L14-19 0-13-14-19z" fill={c.jellyLight} stroke={c.jellyLight} strokeWidth={4} strokeLinejoin="round" />
        <path d="M-12-14V-8" stroke={c.jamLight} strokeWidth={2.5} strokeLinecap="round" />
      </>
    ))}
  </>
);
