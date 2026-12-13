// Engine module exports (docs/architecture.md ownership table).

export { createEngine } from './engine';
export { createInputQueue } from './input';
export { createTickClock } from './clock';
export { buildCollision, collisionFromMask, createCollisionMap } from './collision';
export { createItemTables, itemName, weaponBasOf, weaponExtra } from './items/table';
export { coreAssets, playerAssets, weaponAssets, type PlayerAssets } from './assets';
export { KIT_WEARPOS } from './snapshot';
