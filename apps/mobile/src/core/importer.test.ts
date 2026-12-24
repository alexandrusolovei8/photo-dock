import { describe, expect, it, vi } from 'vitest';
import { freeUpSpace, runImport, type GalleryItem, type ImportDeps } from './importer';

const items: GalleryItem[] = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, fileName: `${id}.jpg` }));
const shaOf = (id: string) => id.repeat(64);

function fakeDeps(overrides: Partial<ImportDeps> & { computer?: Set<string> } = {}) {
  const computer = overrides.computer ?? new Set<string>();
  const deps: ImportDeps = {
    hash: vi.fn(async (item: GalleryItem) => ({ sha256: shaOf(item.id), size: 10 })),
    checkStored: vi.fn(async (shas: string[]) => ({ stored: shas.filter((s) => computer.has(s)), trashed: [] })),
    upload: vi.fn(async (_item: GalleryItem, h) => {
      const had = computer.has(h.sha256);
      computer.add(h.sha256);
      return had ? ('duplicate' as const) : ('stored' as const);
    }),
    ...overrides,
  };
  return { deps, computer };
}

describe('runImport', () => {
  it('sends everything the computer is missing', async () => {
    const { deps, computer } = fakeDeps({ computer: new Set([shaOf('b')]) });
    const report = await runImport(items, deps, { batchSize: 2 });
    expect(report.sent).toBe(4);
    expect(deps.upload).toHaveBeenCalledTimes(4);
    expect([...report.onComputer.keys()].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(report.bytesOnComputer).toBe(50);
    expect(computer.size).toBe(5);
  });

  it('resumes: a second run sends nothing new', async () => {
    const { deps } = fakeDeps();
    await runImport(items, deps);
    const again = await runImport(items, deps);
    expect(again.sent).toBe(0);
    expect(again.onComputer.size).toBe(5);
  });

  it('does not send photos trashed on the computer, nor offers to delete them from the phone', async () => {
    const { deps } = fakeDeps({ checkStored: vi.fn(async () => ({ stored: [shaOf('a')], trashed: [shaOf('b')] })) });
    const onProgress = vi.fn();
    const report = await runImport(items, deps, { onProgress });
    expect(report.skippedTrashed).toBe(1);
    expect(report.sent).toBe(3);
    expect(report.onComputer.has('b')).toBe(false);
    expect(report.bytesOnComputer).toBe(40);
    expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ total: 5, done: 5 }));
  });

  it('keeps going when one file fails and reports it', async () => {
    const { deps } = fakeDeps({
      upload: vi.fn(async (item: GalleryItem) => {
        if (item.id === 'c') throw new Error('Wi-Fi dropped');
        return 'stored' as const;
      }),
    });
    const report = await runImport(items, deps);
    expect(report.failed).toEqual([{ id: 'c', fileName: 'c.jpg', message: 'Wi-Fi dropped' }]);
    expect(report.onComputer.has('c')).toBe(false);
    expect(report.onComputer.size).toBe(4);
  });

  it('never counts an item as on the computer if hashing failed', async () => {
    const { deps } = fakeDeps({
      hash: vi.fn(async (item: GalleryItem) => {
        if (item.id === 'a') throw new Error('Only in iCloud');
        return { sha256: shaOf(item.id), size: 1 };
      }),
    });
    const report = await runImport(items, deps);
    expect(report.onComputer.has('a')).toBe(false);
    expect(report.failed[0]?.message).toBe('Only in iCloud');
  });

  it('stops and reports failures if the computer cannot be reached', async () => {
    const { deps } = fakeDeps({ checkStored: vi.fn(async () => Promise.reject(new Error('offline'))) });
    const report = await runImport(items, deps, { batchSize: 2 });
    expect(report.onComputer.size).toBe(0);
    expect(report.failed).toHaveLength(2);
    expect(deps.upload).not.toHaveBeenCalled();
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    const { deps } = fakeDeps({
      upload: vi.fn(async () => {
        controller.abort();
        return 'stored' as const;
      }),
    });
    const report = await runImport(items, deps, { signal: controller.signal });
    expect(report.cancelled).toBe(true);
    expect(report.sent).toBe(1);
  });

  it('uploads several files at once, but never more than the limit', async () => {
    let running = 0;
    let peak = 0;
    const { deps } = fakeDeps({
      upload: vi.fn(async () => {
        running++;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
        return 'stored' as const;
      }),
    });
    const report = await runImport(items, deps, { concurrency: 3 });
    expect(report.sent).toBe(5);
    expect(peak).toBe(3);
  });

  it('sends a photo that appears twice in the gallery only once', async () => {
    const twins: GalleryItem[] = [
      { id: 'x1', fileName: 'x.jpg' },
      { id: 'x2', fileName: 'x copy.jpg' },
    ];
    const { deps } = fakeDeps({ hash: vi.fn(async () => ({ sha256: shaOf('x'), size: 7 })) });
    const report = await runImport(twins, deps);
    expect(deps.upload).toHaveBeenCalledTimes(1);
    expect(report.onComputer.size).toBe(2);
    expect(report.bytesOnComputer).toBe(14);
  });

  it('reports progress up to the total', async () => {
    const { deps } = fakeDeps();
    const onProgress = vi.fn();
    await runImport(items, deps, { onProgress, batchSize: 2 });
    expect(onProgress).toHaveBeenLastCalledWith(expect.objectContaining({ total: 5, done: 5, uploadedBytes: 50 }));
  });
});

describe('freeUpSpace', () => {
  it('deletes only what the computer confirms right now', async () => {
    const onComputer = new Map([
      ['a', shaOf('a')],
      ['b', shaOf('b')],
      ['b-copy', shaOf('b')],
      ['c', shaOf('c')],
    ]);
    const verify = vi.fn(async (shas: string[]) => shas.filter((s) => s !== shaOf('c')));
    const deleteFromPhone = vi.fn(async () => {});
    const report = await freeUpSpace(onComputer, { verify, deleteFromPhone });

    expect(verify).toHaveBeenCalledWith([shaOf('a'), shaOf('b'), shaOf('c')]);
    expect(deleteFromPhone).toHaveBeenCalledWith(['a', 'b', 'b-copy']);
    expect(report).toEqual({ deleted: 3, kept: 1 });
  });

  it('deletes nothing if nothing is confirmed', async () => {
    const deleteFromPhone = vi.fn(async () => {});
    const report = await freeUpSpace(new Map([['a', shaOf('a')]]), { verify: async () => [], deleteFromPhone });
    expect(deleteFromPhone).not.toHaveBeenCalled();
    expect(report).toEqual({ deleted: 0, kept: 1 });
  });

  it('does not delete anything if the user cancels the system dialog', async () => {
    const deleteFromPhone = vi.fn(async () => Promise.reject(new Error('User cancelled')));
    await expect(
      freeUpSpace(new Map([['a', shaOf('a')]]), { verify: async (s) => s, deleteFromPhone }),
    ).rejects.toThrow('User cancelled');
  });
});
