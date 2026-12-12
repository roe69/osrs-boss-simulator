// Cache module: reads the OSRS cache from OpenRS2 in the browser (docs/cache.md).

import type { Assets, CreateAssets } from '../shared';
import { CacheAssetsImpl } from './assets';
import type { ItemIndex } from './items';

export { CacheArchiveReader } from './archive';
export { OpenRs2Source } from './net';
export { synthesizeSound } from './sound';
export { createStore } from './store';
export { loadMusicTrack } from './music';
export { loadMusicBank } from './musicbank';
export type { CacheItem, ItemIndex } from './items';

export const createAssets: CreateAssets = (config) => new CacheAssetsImpl(config);

/** The item database for createItemTables (src/engine); only assets from createAssets can build it. */
export function loadItemIndex(assets: Assets): Promise<ItemIndex> {
  if (!(assets instanceof CacheAssetsImpl)) return Promise.reject(new Error('loadItemIndex: not a cache Assets'));
  return assets.itemIndex();
}
