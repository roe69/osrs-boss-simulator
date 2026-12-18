import { describe, expect, it } from 'vitest';
import src from './main.ts?raw';

// Boot is DOM + network, so this checks the wiring in the source; the browser check (docs/screens/w6-setup-*)
// shows "Search 5,371 items" with it and "Search 112 items" without.
describe('boot wiring', () => {
  it('builds the item tables from the cache item index before the ui is created', () => {
    const built = src.indexOf('createItemTables(await loadItemIndex(assets))');
    expect(built).toBeGreaterThan(0);
    expect(built).toBeLessThan(src.indexOf('createUi('));
  });

  it('shows no loading screen and no ui in stage embed mode', () => {
    expect(src).toContain('createLoadingScreen(document.body, !!query)');
    const hidden = src.indexOf("if (query) root.style.display = 'none'");
    expect(hidden).toBeGreaterThan(0);
    expect(hidden).toBeLessThan(src.indexOf('await assets.require('));
  });
});
