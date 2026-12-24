import { describe, expect, it } from 'vitest';
import { groupByMonth } from './grouping';
import { makeItem } from './testing';

const item = (id: string, date: Date) => makeItem(id, { takenAt: date.getTime() });

describe('groupByMonth', () => {
  it('groups consecutive items by month and keeps the order', () => {
    const groups = groupByMonth(
      [
        item('a', new Date(2024, 6, 30)),
        item('b', new Date(2024, 6, 1)),
        item('c', new Date(2024, 5, 15)),
        item('d', new Date(2023, 5, 15)),
      ],
      'en-US',
    );
    expect(groups.map((g) => [g.key, g.label, g.items.length])).toEqual([
      ['2024-07', 'July 2024', 2],
      ['2024-06', 'June 2024', 1],
      ['2023-06', 'June 2023', 1],
    ]);
  });

  it('returns no groups for an empty library', () => {
    expect(groupByMonth([])).toEqual([]);
  });
});
