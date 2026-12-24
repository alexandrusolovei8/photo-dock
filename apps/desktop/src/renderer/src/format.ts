const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

/** 1536 → "1.5 KB". Uses powers of 1024, like file explorers do. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${UNITS[exponent]}`;
}

/** The message of an error, without the prefix Electron adds to errors from the main process. */
export function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

/** `count(1, 'photo')` → "1 photo"; `count(1200, 'photo')` → "1,200 photos". */
export function count(n: number, noun: string): string {
  return `${n.toLocaleString()} ${noun}${n === 1 ? '' : 's'}`;
}

/** 0.004 → "1/250 s"; 2.5 → "2.5 s". */
export function formatShutter(seconds: number): string {
  if (seconds >= 0.3) return `${Number(seconds.toFixed(1))} s`;
  return `1/${Math.round(1 / seconds)} s`;
}

/** 4032 × 3024 → "4032 × 3024 · 12.2 MP". */
export function formatDimensions(width: number, height: number): string {
  return `${width} × ${height} · ${((width * height) / 1e6).toFixed(1)} MP`;
}
