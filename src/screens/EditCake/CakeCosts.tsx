// What this cake costs besides its ingredients. Closed, because her usual costs are filled in.
import { ChevronDown, Package } from 'lucide-react';
import { useRef, type RefObject } from 'react';
import { eur, numberText } from '../../domain/format';
import type { Cake } from '../../domain/types';
import { Card } from '../../ui/Card';
import { IconTile } from '../../ui/IconTile';
import { NumberField } from '../../ui/NumberField';
import styles from './CakeCosts.module.css';
import { NOT_A_NUMBER, orEmpty } from './editing';

export const COSTS = ['box', 'energy', 'delivery', 'labourHours', 'markup'] as const;
export type CostName = (typeof COSTS)[number];
export type CostFields = Record<CostName, RefObject<HTMLInputElement | null>>;

const FIELDS: Record<CostName, { label: string; unit: string; price?: boolean }> = {
  box: { label: 'Box', unit: '€', price: true },
  energy: { label: 'Energy', unit: '€', price: true },
  delivery: { label: 'Delivery', unit: '€', price: true },
  labourHours: { label: 'Your hours', unit: 'h' },
  markup: { label: 'Markup', unit: '%' },
};

/** For `fields`: one ref for each cost. */
export function useCostFields(): CostFields {
  return {
    box: useRef(null), energy: useRef(null), delivery: useRef(null), labourHours: useRef(null), markup: useRef(null),
  };
}

export function CakeCosts({ cake, hourlyRate, open, errors, fields, onToggle, onChange, onLeave }: {
  cake: Cake;
  hourlyRate: number;
  open: boolean;
  errors: Partial<Record<keyof Cake, string>>;
  fields: CostFields;
  onToggle: () => void;
  onChange: (costs: Partial<Pick<Cake, CostName>>) => void;
  onLeave: (name: CostName) => void;
}) {
  const known = (value: number, text: string) => (Number.isNaN(value) ? '–' : text);
  const summary = [
    `Box ${known(cake.box, eur(cake.box))}`,
    ...(cake.delivery > 0 ? [`Delivery ${eur(cake.delivery)}`] : []),
    known(cake.labourHours, `${numberText(cake.labourHours)} h`),
    known(cake.markup, `${numberText(cake.markup)}%`),
  ].join(' · ');

  return (
    <Card>
      <h2 className={styles.heading}>
        <button type="button" className={styles.head} aria-expanded={open} aria-controls="cake-costs" onClick={onToggle}>
          <IconTile icon={Package} tint="pistachio" />
          <span className={styles.text}>
            Costs for this cake{' '}
            <span className={styles.summary}>{summary}</span>
          </span>
          <ChevronDown aria-hidden size={24} strokeWidth={1.9} className={styles.arrow} />
        </button>
      </h2>
      {/* Only hidden, so that text that isn't a number yet stays in its field. */}
      <div id="cake-costs" hidden={!open} className={styles.fields}>
        {COSTS.map((name, index) => {
          const { label, unit, price } = FIELDS[name];
          const next = COSTS[index + 1];
          return (
            <NumberField
              key={name}
              ref={fields[name]}
              label={label}
              unit={unit}
              format={price ? 'price' : 'number'}
              value={orEmpty(cake[name])}
              error={errors[name]}
              hint={name === 'labourHours' && !errors[name] && cake.labourHours > 0
                && `${eur(cake.labourHours * hourlyRate)} at ${eur(hourlyRate)}/h`}
              enterKeyHint={next ? 'next' : 'done'}
              onChange={(value) => onChange({ [name]: value ?? NOT_A_NUMBER })}
              onEnter={() => (next ? fields[next].current?.focus() : fields[name].current?.blur())}
              onBlur={() => onLeave(name)}
            />
          );
        })}
      </div>
    </Card>
  );
}
