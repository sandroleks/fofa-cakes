import { c } from '../palette';
import { cherry, plate } from '../parts';

/** Any dessert: a small cake with a big swirl of cream. */
export default () => (
  <>
    {plate(44, 1)}
    <path d="M62 78L72 119C74 129 126 129 128 119L138 78z" fill={c.wrapper} />
    <path d="M70 84L78 123 85 125 80 86zM91 87L94 127H102L102 87zM112 87L109 127 117 125 123 85zM132 82L123 123 128 119 138 78z" fill={c.wrapperLight} />
    <path d="M120 85L114 126C122 125 127 123 128 119L138 78z" fill={c.shadow} opacity={0.1} />
    <path d="M54 76C50 64 66 58 100 58S150 64 146 76C142 90 58 90 54 76z" fill={c.cream} />
    <path d="M146 76C142 90 58 90 54 76 74 84 122 82 140 64 146 67 147.5 71 146 76z" fill={c.creamShade} />
    <path d="M65 60C62 48 78 43 100 43S138 48 135 60C131 71 69 71 65 60z" fill={c.cream} />
    <path d="M135 60C131 71 69 71 65 60 82 66 114 65 129 49 135 52 136.5 56 135 60z" fill={c.creamShade} />
    <path d="M78 44C75 34 88 30 100 28 112 30 125 34 122 44 118 53 82 53 78 44z" fill={c.cream} />
    <path d="M122 44C118 53 82 53 78 44 90 48 108 47 115 34 122 37 123.5 40 122 44z" fill={c.creamShade} />
    <path d="M70 73l4 1M92 56l3-1M112 73l4-2M84 40l3-1" stroke={c.raspberry} strokeWidth={2.6} strokeLinecap="round" />
    <path d="M90 77l4 0M74 57l3 1M116 54l3-2M106 42l3-1M130 70l3-2" stroke={c.lemonDark} strokeWidth={2.6} strokeLinecap="round" />
    {cherry(100, 25, 1.15)}
  </>
);
