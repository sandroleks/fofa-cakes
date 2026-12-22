import { c } from '../palette';
import { leaf, pastryCase, put } from '../parts';

/** Thin slices of apple, red at the edge, laid in a circle. */
const ring = (count: number, rx: number, ry: number, size: number, from: number) => (
  Array.from({ length: count }, (_, i) => {
    const angle = from + (i * 360) / count;
    const x = 100 + rx * Math.cos((angle * Math.PI) / 180);
    const y = 82 + ry * Math.sin((angle * Math.PI) / 180);
    return { angle, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  })
    .sort((a, b) => a.y - b.y)
    .map(({ angle, x, y }) => (
      <g key={angle} transform={`translate(${x} ${y}) scale(${size} ${size * 0.62}) rotate(${Math.round(angle + 90)})`}>
        <path d="M-17 9C-16-6-7-13 0-13S16-6 17 9C9 3-9 3-17 9z" fill={c.apple} />
        <path d="M-16.5 9C-14.5-4-7-10.5 0-10.5S14.5-4 16.5 9C9 3-9 3-16.5 9z" fill={c.toastDark} />
        <path d="M-15.5 8C-13.5-4-7-9.8 0-9.8S13.5-4 15.5 8C9 1.5-9 1.5-15.5 8z" fill={c.lemonSponge} />
        <path d="M-10 0C-7-4.5-4-6 0-6.2" stroke={c.butterPale} strokeWidth={2.5} strokeLinecap="round" fill="none" />
      </g>
    ))
);

/** An apple tart or pie, with a small apple in the middle. */
export default () => (
  <>
    {pastryCase(c.caramelLight)}
    {ring(12, 49, 9.5, 1.15, 4)}
    {ring(7, 26, 4.5, 1.05, 20)}
    <ellipse cx={104} cy={81} rx={17} ry={5} fill={c.shade} opacity={0.35} />
    {put(100, 65, 0.42, 0, (
      <g transform="translate(-48 -50)">
        <path d="M48 30C40 22 14 20 13 48 13 70 28 88 38 87 43 87 45 85 48 85S53 87 58 87C68 88 83 70 83 48 82 20 56 22 48 30z" fill={c.apple} />
        <path d="M70 25C78 29 83 36 83 48 83 70 68 88 58 87 53 87 51 85 48 85 46 85 44 85.5 42 86.2 66 78 78 52 70 25z" fill={c.appleDark} opacity={0.75} />
        <path d="M21 50C21 40 25 34 32 32" stroke={c.appleLight} strokeWidth={7} strokeLinecap="round" fill="none" />
        <path d="M36 28C42 35 54 35 60 28 55 26 51 27 48 30 45 27 41 26 36 28z" fill={c.appleDeep} />
        <path d="M48 31C48 22 50 14 54 9" stroke={c.husk} strokeWidth={6} strokeLinecap="round" fill="none" />
        {leaf(51, 20, 1.9, -4)}
      </g>
    ))}
  </>
);
