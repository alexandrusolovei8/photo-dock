import type { LibraryItem } from '../../shared-types';

export interface MonthGroup {
  /** `2024-07`, stable key for React. */
  key: string;
  /** `July 2024`, in the user's language. */
  label: string;
  items: LibraryItem[];
}

/** Groups items (already sorted newest first) by capture month, in local time. */
export function groupByMonth(items: LibraryItem[], locale?: string): MonthGroup[] {
  const formatter = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
  const groups: MonthGroup[] = [];
  for (const item of items) {
    const date = new Date(item.takenAt);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    let group = groups.at(-1);
    if (group?.key !== key) {
      group = { key, label: formatter.format(date), items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}
