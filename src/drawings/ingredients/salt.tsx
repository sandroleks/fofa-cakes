import { c } from '../palette';
import { ground, put } from '../parts';
import { dots } from '../shapes';

/** A salt shaker, a little tilted, with some salt beside it. */
export default () => (
  <>
    {ground(32, 50, 84)}
    {put(46, 48, 1, -8, (
      <>
        <path d="M-17-16H17L22 30Q23 37 16 37H-16Q-23 37-22 30z" fill={c.glass} />
        <path d="M-19.5 4C-10 0 6 7 19.5 2L22 30Q23 37 16 37H-16Q-23 37-22 30z" fill={c.white} />
        <path d="M8-16H17L22 30Q23 37 16 37H4C12 28 11 4 8-16z" fill={c.shadow} opacity={0.09} />
        <path d="M-12-9L-15 24" stroke={c.white} strokeWidth={4.5} strokeLinecap="round" opacity={0.85} />
        <path d="M-19-17C-19-32-12-38 0-38S19-32 19-17C19-12-19-12-19-17z" fill={c.steelDark} />
        <path d="M-19-17C-19-32-12-38 0-38 4-38 7-37.5 10-36 8-28 0-18-14-14-18-15-19-16-19-17z" fill={c.steel} />
        <path d={dots([[-6, -31, 2], [2, -33, 2], [9, -29, 2], [-1, -26, 2]], 0.8)} fill={c.holes} />
      </>
    ))}
    <path d="M60 87C65 84 68 78 73 78S82 84 88 87C84 90 64 90 60 87z" fill={c.white} />
    <path d="M88 87C84 90 64 90 60 87 72 88 78 85 76 79 80 81 83 84 88 87z" fill={c.sugarDark} />
  </>
);
