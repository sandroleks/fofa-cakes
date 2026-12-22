export const isCost = (value: number | null): value is number => value !== null && Number.isFinite(value) && value >= 0;
