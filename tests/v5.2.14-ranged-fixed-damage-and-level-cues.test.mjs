import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewGame, FIXED_RANGED_DAMAGE, GameEngine } from '../assets/engine.js';

const GUARANTEED_ACTION = {
  int: (min) => min,
  chance: (probability) => probability > 0.05,
};

function makeOpenState(modeId, seed) {
  const state = createNewGame(seed, modeId);
  state.dungeon.width = 40;
  state.dungeon.height = 40;
  state.dungeon.tiles = Array.from({ length: 40 }, () => Array(40).fill(1));
  state.dungeon.start = { x: 2, y: 2 };
  state.dungeon.stairs = { x: 38, y: 38 };
  state.player.x = 12;
  state.player.y = 10;
  state.player.maxHp = 100;
  state.player.hp = 100;
  state.player.baseDefense = 90;
  state.monsters = [];
  return state;
}

function makeDragon(kind = 'wyvern') {
  return {
    id: 'test-dragon', kind, name: '検証ドラゴン',
    x: 8, y: 10, hp: 100, maxHp: 100, attack: 50, defense: 0, exp: 1,
    boss: false, rareVariant: false, actionSpeed: 'normal', actionProgress: 0,
    floorBalanceVersion: 7,
  };
}

function makeBreathTarget(id, x, hp = 100) {
  return {
    id, kind: 'slime', name: id, x, y: 10,
    hp, maxHp: hp, attack: 1, defense: 90, exp: 1,
    boss: false, rareVariant: false, actionSpeed: 'normal', actionProgress: 0,
    floorBalanceVersion: 7,
  };
}

function makeBoss(x, { novaChance = 0, areaChance = 1 } = {}) {
  return {
    id: 'test-boss', kind: 'boss', name: '検証ボス',
    x, y: 10, hp: 1000, maxHp: 1000, attack: 100, defense: 0, exp: 1,
    boss: true, bossSize: 2,
    bossAreaAttackChance: areaChance, bossNovaAttackChance: novaChance,
    bossEnraged: true, bossEnrageAttackMultiplier: 2, actionSpeed: 'normal',
  };
}

test('dragon breath deals exactly 8 damage to players and line targets, ignoring attack and defense', () => {
  assert.equal(FIXED_RANGED_DAMAGE.dragonBreath, 8);
  const state = makeOpenState('advanced', 0x5141401);
  const dragon = makeDragon();
  const target = makeBreathTarget('high-defense-target', 10);
  state.monsters = [dragon, target];
  const engine = new GameEngine(state);

  engine.performMonsterAction(dragon, GUARANTEED_ACTION);

  assert.equal(state.player.hp, 92, 'high player defense must not change fixed breath damage');
  assert.equal(target.hp, 92, 'high monster defense must not change breath splash damage');
  assert.match(state.message, /8 ダメージを受けた/);
});

test('two monsters defeated by one breath produce exactly two real monster level-ups', () => {
  const state = makeOpenState('advanced', 0x5141402);
  const dragon = makeDragon();
  const first = makeBreathTarget('first-prey', 10, 8);
  const second = makeBreathTarget('second-prey', 11, 8);
  state.monsters = [dragon, first, second];
  const engine = new GameEngine(state);

  engine.performMonsterAction(dragon, GUARANTEED_ACTION);

  assert.equal(state.monsters.some((monster) => monster.id === first.id), false);
  assert.equal(state.monsters.some((monster) => monster.id === second.id), false);
  assert.equal(dragon.level, 3);
  assert.equal(engine.getMonsterLevelUpCount(), 2);
});

test('boss area attacks deal exactly 10 damage despite high player defense and enrage', () => {
  assert.equal(FIXED_RANGED_DAMAGE.bossArea, 10);
  const state = makeOpenState('expert', 0x5141403);
  const boss = makeBoss(6, { areaChance: 1, novaChance: 0 });
  state.monsters = [boss];
  const engine = new GameEngine(state);

  engine.performMonsterAction(boss, GUARANTEED_ACTION);

  assert.equal(state.player.hp, 90);
  assert.match(state.message, /範囲攻撃.*10 ダメージを受けた/);
});

test('boss nova attacks deal exactly 12 damage despite high player defense and enrage', () => {
  assert.equal(FIXED_RANGED_DAMAGE.bossNova, 12);
  const state = makeOpenState('expert', 0x5141404);
  const boss = makeBoss(5, { areaChance: 1, novaChance: 1 });
  state.monsters = [boss];
  const engine = new GameEngine(state);

  engine.performMonsterAction(boss, GUARANTEED_ACTION);

  assert.equal(state.player.hp, 88);
  assert.match(state.message, /大爆発.*12 ダメージを受けた/);
});

test('level-up event counters reset before a boss-killing action that skips the enemy phase', () => {
  const state = makeOpenState('expert', 0x5141405);
  state.player.x = 8;
  state.player.y = 8;

  const winner = {
    id: 'level-up-winner', kind: 'slime', name: '勝者モンスター',
    x: 15, y: 15, hp: 24, maxHp: 40, attack: 100, defense: 3, exp: 1,
    level: 1, boss: false, rareVariant: false, hunterVariant: false,
    actionSpeed: 'normal', actionProgress: 0,
    retaliationTargetId: 'level-up-hunter', floorBalanceVersion: 7,
  };
  const hunter = {
    id: 'level-up-hunter', kind: 'wolf', name: '魔喰いの検証敵',
    x: 16, y: 15, hp: 1, maxHp: 1, attack: 1, defense: 0, exp: 1,
    boss: false, rareVariant: true, hunterVariant: true, hunterLevel: 3,
    actionSpeed: 'normal', actionProgress: 0, floorBalanceVersion: 7,
  };
  state.monsters = [winner, hunter];
  const engine = new GameEngine(state);

  engine.wait();
  assert.equal(winner.level, 2);
  assert.equal(engine.getMonsterLevelUpCount(), 1);

  state.monsters = [{
    id: 'final-boss', kind: 'boss', name: '最終ボス',
    x: 9, y: 8, hp: 1, maxHp: 1, attack: 1, defense: 0, exp: 1,
    boss: true, bossSize: 1, actionSpeed: 'normal',
  }];
  engine.move('right');

  assert.equal(state.status, 'clear');
  assert.equal(engine.getMonsterLevelUpCount(), 0,
    'a prior action level-up must not be replayed after a boss clear');
  assert.equal(engine.getHunterLevelUpCount(), 0);
});
