// A scene player stands, turns, walks and runs with the weapon he wears now, as in a fight (snapshot.ts bas).
import { afterAll, describe, expect, it } from 'vitest';
import { createItemTables, weaponExtra } from '../engine/items/table';
import { createScenePlayer, sceneManifest, type SceneAnchor, type SceneDefs, type StageScene } from './stageScene';

const SHADOW = 27275, WHIP = 4151, HELM = 1163;
const DEFS: SceneDefs = {
  obj: (id) => (id === SHADOW || id === WHIP ? { wearPos1: 3, wearPos2: -1, wearPos3: -1 } : id === HELM ? { wearPos1: 0, wearPos2: 8, wearPos3: -1 } : undefined),
  npc: () => undefined,
  kits: [0, 10, 18, 26, 33, 36, 42],
  kitWearPos: [8, 11, 4, 6, 9, 7, 10],
  bas: (id) => weaponExtra(id).bas,
};
const SOUTH: SceneAnchor = { tile: { x: 100, y: 100, plane: 0 }, size: 3, orientation: 0, key: 'n4', attackSeq: 555, scale: 1 };
createItemTables();
afterAll(() => createItemTables());

describe('scene player stance follows the worn weapon', () => {
  const s: StageScene = {
    loop: 12,
    actors: [{ id: 'me', player: [HELM, SHADOW], at: [0, 2] }, { id: 'skill', player: [SHADOW], at: [2, 2], seq: 879 }],
    steps: [
      { at: 3, actor: 'me', wear: [HELM, WHIP] },
      { at: 5, actor: 'me', move: { to: [2, 3] } },
      { at: 8, actor: 'me', wear: [HELM, SHADOW] },
      { at: 9, actor: 'me', move: { to: [0, 2], run: true } },
      { at: 3, actor: 'skill', wear: [WHIP] },
    ],
  };
  const p = createScenePlayer(s, SOUTH, DEFS, 0);
  const me = (t: number) => p.frame(t).actors.find((a) => a.key === p.keys.get('me'))!;
  const skill = (t: number) => p.frame(t).actors.find((a) => a.key === p.keys.get('skill'))!;
  const moves = (t: number) => {
    const a = me(t).appearance!;
    return [me(t).baseSeq, a.standSeq, a.turnSeq, a.walkSeq, a.runSeq];
  };

  it("stands and moves with Tumeken's shadow's set, the whip's after the switch, the shadow's again after the next", () => {
    expect(moves(0)).toEqual([9494, 9494, 1702, 1703, 1707]);
    expect(moves(2)).toEqual([9494, 9494, 1702, 1703, 1707]);
    expect(moves(3)).toEqual([808, 808, 823, 1660, 1661]);
    expect(moves(5)).toEqual([808, 808, 823, 1660, 1661]);
    expect(moves(8)).toEqual([9494, 9494, 1702, 1703, 1707]);
    expect(me(9).moveMode).toBe('run');
    expect(moves(9)).toEqual([9494, 9494, 1702, 1703, 1707]);
    // The next loop opens in the actor's own gear again.
    expect(moves(12)).toEqual([9494, 9494, 1702, 1703, 1707]);
  });

  it('an actor looping its own seq keeps it through a switch; only his moves change', () => {
    expect(skill(0).baseSeq).toBe(879);
    expect(skill(0).appearance!.walkSeq).toBe(1703);
    expect(skill(3).baseSeq).toBe(879);
    expect(skill(3).appearance!.walkSeq).toBe(1660);
  });

  it('loads every worn weapon\'s ready seq', () => {
    expect(sceneManifest(s, [], DEFS.bas).seqs).toEqual(expect.arrayContaining([9494, 1702, 1703, 1707, 808, 1660, 1661]));
  });
});
