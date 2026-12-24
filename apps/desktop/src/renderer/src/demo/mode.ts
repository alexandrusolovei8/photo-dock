/**
 * Whether to run on made-up data. Never in the desktop app, where the main process provides the
 * real library. In a browser there is no main process: `?demo=1` turns the demo on, `?demo=0` turns
 * it off, and otherwise it depends on how the page was built.
 */
export function demoRequested(options: { hasDesktop: boolean; search: string; builtAsDemo: boolean }): boolean {
  if (options.hasDesktop) return false;
  const choice = new URLSearchParams(options.search).get('demo');
  if (choice === '1') return true;
  if (choice === '0') return false;
  return options.builtAsDemo;
}
