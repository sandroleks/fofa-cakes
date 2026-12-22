/** Today on her phone, as YYYY-MM-DD: for the names of the posters. */
export function today(now = new Date()): string {
  const two = (number: number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "22 Dec 2026", as the tickets have always had it. */
export const dayText = (now = new Date()) => `${now.getDate()} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
