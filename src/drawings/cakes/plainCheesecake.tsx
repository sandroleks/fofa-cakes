import { c } from '../palette';
import { plate, round, shine } from '../parts';
import { crumbs, wall } from '../shapes';

const { LEFT, RIGHT } = round;

/** Smooth and pale on a thick biscuit base. */
export default () => (
  <>
    {plate()}
    {round({
      y: 62,
      top: c.petal,
      sides: [[62, 99, c.ivory], [97, 114, c.biscuit]],
      middle: [[62, 98, c.cream], [62, 65, c.ivory], [97, 114, c.biscuit]],
      over: (
        <>
          <path d={wall(62, 67, 180, LEFT) + wall(62, 67, RIGHT, 0)} fill={c.ivoryShade} />
          <path d={crumbs(101, 112, 26, 1.5, 177, 118)} fill={c.biscuitLight} />
          <path d={crumbs(101, 113, 18, 1.2, 177, 118, 7) + crumbs(101, 113, 8, 1.2, 34, 4)} fill={c.biscuitDark} />
        </>
      ),
    })}
    <path d="M105 100l2 .5M113 105l2 .5M121 104l3 .7M128 111l2 .5M137 108l3 .7M142 116l2 .5M117 111l2 .5M133 103.5l2 .5" stroke={c.biscuitDark} strokeWidth={2.2} strokeLinecap="round" />
    <path d="M110 108l2 .5M124 109l2 .5M130 105.5l2 .5M145 111l2 .5" stroke={c.biscuitLight} strokeWidth={2.2} strokeLinecap="round" />
    <ellipse cx={100} cy={62} rx={63} ry={16} fill="none" stroke={c.ivoryShade} strokeWidth={1.5} strokeDasharray="190 400" strokeDashoffset={-122} />
    {shine(60, c.white, 0.9)}
  </>
);
