import { c } from '../palette';
import { plate } from '../parts';
import { dots } from '../shapes';

/** A pudim turned out of its ring mould: caramel on top, and its syrup all over the plate. */
export default () => (
  <>
    {plate(70, 1)}
    <path d="M22 121C20 112 34 105 52 104H150C168 105 181 113 178 122 175 130 162 130 153 133 138 139 118 138 104 138 84 139 66 138 50 134 38 131 24 130 22 121z" fill={c.caramel} />
    <path d="M30 122C38 130 60 133 80 134M150 129C160 126 168 124 170 120" stroke={c.caramelLight} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    <ellipse cx={104} cy={117} rx={66} ry={16} fill={c.caramelDark} opacity={0.5} />
    <path d="M52 62C49 80 42 94 37 108 34 117 60 130 100 130S166 117 163 108C158 94 151 80 148 62z" fill={c.butter} />
    <path d="M148 62C151 80 158 94 163 108 166 117 140 130 100 130 98 130 96 130 94 129.9 128 124 134 96 128 66z" fill={c.butterDark} opacity={0.75} />
    <path d="M66 74C63 92 58 108 55 121M88 79C87 96 85 112 84 128M113 79C114 96 116 112 117 128M135 74C138 92 143 108 146 121" stroke={c.butterDark} strokeWidth={2.2} strokeLinecap="round" opacity={0.75} fill="none" />
    <path d="M52 62C51 68 50 73 48.5 78 47 85 55 87 57 80 58 75 62 76 62 81L60 98C59 106 68 107 69 99L71 86C72 81 77 82 77 87V95C77 102 86 102 86 95V89C86 84 92 84 92 89L92 110C92 118 102 118 102 110V90C102 85 108 85 108 90V97C108 104 117 104 117 97V88C117 83 122 82 123 87L126 104C128 111 136 109 135 102L132 84C132 79 137 77 139 82 142 90 151 87 150 79 149 73 148.5 68 148 62z" fill={c.caramel} />
    <path d="M148 62C148.5 68 149 73 150 79 151 87 142 90 139 82 137 77 132 79 132 84L135 102C135.3 105 134.5 107 133 108 130 98 128 84 128 66z" fill={c.caramelDark} opacity={0.55} />
    <ellipse cx={100} cy={61} rx={48} ry={15} fill={c.caramelDark} />
    <ellipse cx={100} cy={59.5} rx={47} ry={14} fill={c.caramel} />
    <ellipse cx={101} cy={60} rx={19} ry={6} fill={c.burntLight} />
    <path d="M82 60C82 56 90 54 101 54S120 56 120 60C116 57 109 56 101 56S86 57 82 60z" fill={c.burnt} />
    <path d="M62 58C64 51 78 48.5 92 48.5 96 48.5 96 52 92 52 80 52.5 73 55 69 59 66 62 61 62 62 58z" fill={c.caramelLight} />
    <path d="M97 92V104" stroke={c.caramelLight} strokeWidth={2.6} strokeLinecap="round" />
    <path d="M56 88C54 95 51 102 48 109" stroke={c.butterLight} strokeWidth={4.5} strokeLinecap="round" fill="none" />
    <path d={dots([[74, 112, 1.5], [79, 119, 1.2], [109, 120, 1.4], [124, 115, 1.4], [66, 118, 1.2], [131, 120, 1.1], [88, 121, 1.1], [150, 110, 1.3]])} fill={c.oilDark} opacity={0.6} />
  </>
);
