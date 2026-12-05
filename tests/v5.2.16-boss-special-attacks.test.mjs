import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewGame, FIXED_RANGED_DAMAGE, GameEngine } from '../assets/engine.js';
import { getBossStats } from '../assets/modes.js';

function makeState(modeId, seed, bossPosition = { x: 5, y: 5 }, playerPosition = { x: 10, y: 6 }) {
  const state = createNewGame(seed, modeId);
  state.dungeon.width = 40;
  state.dungeon.height = 40;
  state.dungeon.tiles = Array.from({ length: 40 }, () => Array(40).fill(1));
  state.dungeon.stairs = null;
  state.player.x = playerPosition.x;
  state.player.y = playerPosition.y;
  const profile = getBossStats(modeId);
  const boss = {
    ...profile,
    id: `boss-${modeId}-special-test`,
    kind: 'boss',
    name: '特殊攻撃テストボス',
    x: bossPosition.x,
    y: bossPosition.y,
    maxHp: profile.hp,
    hp: profile.hp,
    exp: 10,
    boss: true,
    bossBalanceVersion: 4,
    bossSummoned: false,
    actionSpeed: 'normal',
    actionProgress: 0,
  };
  state.monsters = [boss];
  return { state, boss };
}

const ALWAYS_SELECT_SPECIAL = {
  int: (min) => min,
  chance: () => true,
  next: () => 0.99,
  pick: (values) => values[0],
};
const NEVER_SELECT_SPECIAL = {
  int: (min) => min,
  chance: () => false,
  next: () => 0.99,
  pick: (values) => values[0],
};

test('boss special attack profiles unlock progressively by difficulty', () => {
  const tutorial = getBossStats('tutorial');
  const beginner = getBossStats('beginner');
  const intermediate = getBossStats('intermediate');
  const advanced = getBossStats('advanced');
  const expert = getBossStats('expert');

  assert.equal(tutorial.bossBeamAttackChance, 0);
  assert.equal(beginner.bossBeamAttackChance, 0);
  assert.equal(intermediate.bossBeamAttackChance, 0.16);
  assert.equal(intermediate.bossDrainAttackChance, 0);
  assert.equal(advanced.bossDrainAttackChance, 0.12);
  assert.equal(advanced.bossEnrageSummonCount, 0);
  assert.equal(expert.bossDrainAttackChance, 0.16);
  assert.equal(expert.bossEnrageSummonCount, 2);
});

test('an intermediate boss fires a fixed-damage line beam when the player is in clear sight', () => {
  const { state, boss } = makeState('intermediate', 0x521601);
  boss.bossAreaAttackChance = 0;
  boss.bossNovaAttackChance = 0;
  boss.bossDrainAttackChance = 0;
  boss.bossBeamAttackChance = 1;
  const engine = new GameEngine(state);
  const hpBefore = state.player.hp;

  engine.performMonsterAction(boss, ALWAYS_SELECT_SPECIAL);

  assert.equal(FIXED_RANGED_DAMAGE.bossBeam, 8);
  assert.equal(hpBefore - state.player.hp, 8);
  assert.match(state.message, /蒼晶砲/);
  assert.equal(state.elementalAreaEffect.element, 'blizzard');
  assert.deepEqual(state.elementalAreaEffect.cells.at(-1), { x: 10, y: 6 });
});

test('walls block the boss line beam', () => {
  const { state, boss } = makeState('intermediate', 0x521602);
  boss.bossAreaAttackChance = 0;
  boss.bossNovaAttackChance = 0;
  boss.bossDrainAttackChance = 0;
  boss.bossBeamAttackChance = 1;
  state.dungeon.tiles[6][8] = 0;
  const engine = new GameEngine(state);
  const hpBefore = state.player.hp;

  engine.performMonsterAction(boss, ALWAYS_SELECT_SPECIAL);

  assert.equal(state.player.hp, hpBefore);
  assert.equal(state.elementalAreaEffect, undefined);
});

test('an advanced boss drains fixed HP and heals itself by the same amount', () => {
  const { state, boss } = makeState('advanced', 0x521603, { x: 5, y: 5 }, { x: 9, y: 6 });
  boss.hp = 300;
  boss.bossAreaAttackChance = 0;
  boss.bossNovaAttackChance = 0;
  boss.bossBeamAttackChance = 0;
  boss.bossDrainAttackChance = 1;
  const engine = new GameEngine(state);
  const playerHpBefore = state.player.hp;

  engine.performMonsterAction(boss, ALWAYS_SELECT_SPECIAL);

  assert.equal(FIXED_RANGED_DAMAGE.bossDrain, 9);
  assert.equal(playerHpBefore - state.player.hp, 9);
  assert.equal(boss.hp, 309);
  assert.match(state.message, /生命吸収/);
  assert.match(state.message, /HPが9回復/);
});

test('an expert boss summons up to two minions once when it enters its enrage phase', () => {
  const { state, boss } = makeState('expert', 0x521604, { x: 5, y: 5 }, { x: 24, y: 24 });
  boss.hp = 200;
  boss.bossEnrageThreshold = 0.45;
  boss.bossEnrageSummonCount = 2;
  const engine = new GameEngine(state);

  engine.performMonsterAction(boss, ALWAYS_SELECT_SPECIAL);

  assert.equal(boss.bossEnraged, true);
  assert.equal(boss.bossSummoned, true);
  assert.equal(state.monsters.length, 3);
  assert.equal(state.monsters.filter((monster) => !monster.boss).length, 2);
  assert.match(state.message, /星の眷属を2体召喚/);
  for (const minion of state.monsters.filter((monster) => !monster.boss)) {
    assert.equal(state.dungeon.tiles[minion.y][minion.x], 1);
    assert.ok(Math.max(Math.abs(minion.x - state.player.x), Math.abs(minion.y - state.player.y)) >= 2);
  }

  engine.performMonsterAction(boss, NEVER_SELECT_SPECIAL);
  assert.equal(state.monsters.filter((monster) => !monster.boss).length, 2);
});

test('a boss line beam does not fire at an off-axis target', () => {
  const { state, boss } = makeState('intermediate', 0x521605, { x: 5, y: 5 }, { x: 10, y: 8 });
  boss.bossAreaAttackChance = 0;
  boss.bossNovaAttackChance = 0;
  boss.bossDrainAttackChance = 0;
  boss.bossBeamAttackChance = 1;
  const engine = new GameEngine(state);
  const playerHpBefore = state.player.hp;
  const startingPosition = { x: boss.x, y: boss.y };

  engine.performMonsterAction(boss, ALWAYS_SELECT_SPECIAL);

  assert.equal(state.player.hp, playerHpBefore);
  assert.equal(state.elementalAreaEffect, undefined);
  assert.notDeepEqual({ x: boss.x, y: boss.y }, startingPosition);
});
