import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewGame, GameEngine } from '../assets/engine.js';

function makeBossState(seed) {
  const state = createNewGame(seed, 'intermediate');
  state.dungeon.tiles = Array.from({ length: 40 }, () => Array(40).fill(1));
  state.dungeon.stairs = null;
  state.player.x = 10;
  state.player.y = 6;
  const boss = {
    id: 'close-range-boss', kind: 'boss', name: '近接範囲ボス',
    x: 8, y: 5, hp: 316, maxHp: 316, attack: 25, defense: 8,
    exp: 10, boss: true, bossBalanceVersion: 3, bossSize: 2,
    bossAreaAttackChance: 0.38, bossNovaAttackChance: 0,
    bossEnrageThreshold: 0, bossEnrageAttackMultiplier: 1,
    actionSpeed: 'normal', actionProgress: 0,
  };
  state.monsters = [boss];
  return { state, boss };
}

test('a boss can use its telegraphed area attack while adjacent to the player', () => {
  const { state, boss } = makeBossState(0x521501);
  const engine = new GameEngine(state);
  const playerHpBefore = state.player.hp;

  engine.performMonsterAction(boss, {
    int: (min) => min,
    chance: () => true,
  });

  assert.equal(playerHpBefore - state.player.hp, 10);
  assert.match(state.message, /範囲攻撃/);
  assert.deepEqual(state.bossAreaEffect, {
    x: 10, y: 6, radius: 1, turn: state.turn + 1,
  });
});

test('an adjacent boss falls back to its normal attack when the area-attack roll fails', () => {
  const { state, boss } = makeBossState(0x521502);
  const engine = new GameEngine(state);

  engine.performMonsterAction(boss, {
    int: (min) => min,
    chance: () => false,
  });

  assert.match(state.message, /近接範囲ボスの攻撃/);
  assert.equal(state.bossAreaEffect, undefined);
});
