import test from 'node:test';
import assert from 'node:assert/strict';
import { createNewGame, FIXED_RANGED_DAMAGE, GameEngine } from '../assets/engine.js';

function makeState(player = { x: 20, y: 20 }) {
  const state = createNewGame(0x521801, 'advanced');
  state.dungeon.width = 40;
  state.dungeon.height = 40;
  state.dungeon.tiles = Array.from({ length: 40 }, () => Array(40).fill(1));
  state.dungeon.stairs = null;
  state.player.x = player.x;
  state.player.y = player.y;
  state.groundItems = [];
  state.groundGold = [];
  state.dungeon.stairs = null;
  state.monsters = [];
  return state;
}

const predictableRandom = {
  int(min) { return min; },
  next() { return 0.99; },
  pick(values) { return values[0]; },
  chance() { return false; },
};

test('吸命個体 heals 25% of actual player HP lost, capped by its missing HP', () => {
  const state = makeState({ x: 6, y: 6 });
  const monster = {
    id: 'life-steal-test', kind: 'slime', name: '吸命のスライム',
    x: 5, y: 5, hp: 50, maxHp: 100, attack: 12, defense: 0,
    exp: 30, boss: false, floorBalanceVersion: 7, rareVariant: true, lifeStealRate: 0.25,
    actionSpeed: 'normal', actionProgress: 0,
  };
  state.player.hp = 20;
  state.monsters = [monster];

  new GameEngine(state).attackPlayer(monster, predictableRandom);

  const damageMatch = state.message.match(/(\d+) ダメージを受けた/);
  const actualDamage = 20 - state.player.hp;
  assert.ok(damageMatch, 'the monster should land an attack');
  assert.equal(actualDamage, Number(damageMatch[1]));
  const expectedHealing = Math.floor(Number(damageMatch[1]) * 0.25);
  assert.ok(actualDamage > 0);
  assert.equal(monster.hp, 50 + expectedHealing);
  assert.match(state.message, new RegExp(`生命を吸収し、HPが${expectedHealing}回復`));
});

test('分裂個体 creates up to two small offspring without duplicate rewards', () => {
  const state = makeState();
  state.player.baseAttack = 100;
  const monster = {
    id: 'split-test', kind: 'slime', name: '分裂するスライム',
    x: 10, y: 10, hp: 1, maxHp: 20, attack: 10, defense: 2,
    exp: 8, boss: false, floorBalanceVersion: 7,
    rareVariant: true, splitVariant: true,
  };
  state.monsters = [monster];
  const engine = new GameEngine(state);

  engine.attackMonster(monster, predictableRandom);

  assert.equal(state.monsters.length, 2);
  assert.match(state.message, /分裂し、小型個体が2体現れた/);
  for (const child of state.monsters) {
    assert.equal(child.splitOffspring, true);
    assert.equal(child.rareVariant, false);
    assert.equal(child.maxHp, 6);
    assert.equal(child.exp, 0);
    assert.ok(Math.max(Math.abs(child.x - state.player.x), Math.abs(child.y - state.player.y)) > 1);
  }
  assert.equal(new Set(state.monsters.map((child) => `${child.x},${child.y}`)).size, 2);
  assert.equal(state.groundItems.length, 0);
  assert.equal(state.groundGold.length, 0);

  // Offspring do not recursively split or create extra drops.
  engine.attackMonster(state.monsters[0], predictableRandom);
  assert.equal(state.monsters.length, 1);
  assert.equal(state.monsters[0].splitOffspring, true);
  assert.equal(state.groundItems.length, 0);
  assert.equal(state.groundGold.length, 0);
});

test('星弾個体 fires a fixed-damage 8-direction shot and observes its cooldown', () => {
  const state = makeState({ x: 10, y: 5 });
  const monster = {
    id: 'star-shot-test', kind: 'slime', name: '星弾のスライム',
    x: 4, y: 5, hp: 30, maxHp: 30, attack: 8, defense: 1,
    exp: 30, boss: false, rareVariant: true, starShotVariant: true,
    starShotCooldown: 0, actionSpeed: 'normal', actionProgress: 0,
  };
  state.player.hp = 30;
  state.monsters = [monster];
  const engine = new GameEngine(state);

  assert.equal(FIXED_RANGED_DAMAGE.starShot, 4);
  engine.performMonsterAction(monster, predictableRandom);
  assert.equal(state.player.hp, 26);
  assert.equal(monster.starShotCooldown, 2);
  assert.equal(state.elementalAreaEffect.element, 'star');
  assert.deepEqual(state.elementalAreaEffect.cells.at(-1), { x: 10, y: 5 });

  const afterFirstShot = state.player.hp;
  engine.performMonsterAction(monster, predictableRandom);
  assert.equal(state.player.hp, afterFirstShot);
  assert.equal(monster.starShotCooldown, 1);

  engine.performMonsterAction(monster, predictableRandom);
  assert.equal(state.player.hp, afterFirstShot);
  assert.equal(monster.starShotCooldown, 0);

  engine.performMonsterAction(monster, predictableRandom);
  assert.equal(state.player.hp, afterFirstShot - 4);
  assert.equal(monster.starShotCooldown, 2);
});

test('星弾 is blocked by walls and cannot fire at targets outside the 8 directions', () => {
  const blockedState = makeState({ x: 10, y: 5 });
  const blockedShooter = {
    id: 'blocked-star-shot', kind: 'slime', name: '星弾のスライム',
    x: 4, y: 5, hp: 30, maxHp: 30, attack: 8, defense: 1,
    exp: 30, boss: false, rareVariant: true, starShotVariant: true,
    starShotCooldown: 0,
  };
  blockedState.dungeon.tiles[5][7] = 0;
  blockedState.monsters = [blockedShooter];
  const blockedHp = blockedState.player.hp;
  new GameEngine(blockedState).performMonsterAction(blockedShooter, predictableRandom);
  assert.equal(blockedState.player.hp, blockedHp);
  assert.equal(blockedState.elementalAreaEffect, undefined);

  const offAxisState = makeState({ x: 10, y: 8 });
  const offAxisShooter = {
    ...blockedShooter, id: 'off-axis-star-shot', x: 4, y: 5, starShotCooldown: 0,
  };
  offAxisState.monsters = [offAxisShooter];
  const offAxisHp = offAxisState.player.hp;
  new GameEngine(offAxisState).performMonsterAction(offAxisShooter, predictableRandom);
  assert.equal(offAxisState.player.hp, offAxisHp);
  assert.equal(offAxisState.elementalAreaEffect, undefined);
});

test('rare variant thresholds retain the overall rare spawn budget while adding three categories', async () => {
  const { readFile } = await import('node:fs/promises');
  const engine = await readFile(new URL('../assets/engine.js', import.meta.url), 'utf8');
  assert.match(engine, /random\.next\(\) \* 0\.092/);
  assert.match(engine, /rarityRoll < 0\.072/);
  assert.match(engine, /rarityRoll < 0\.082/);
  assert.match(engine, /rarityRoll < 0\.092/);
  assert.match(engine, /lifeStealRate = 0\.25/);
  assert.match(engine, /splitVariant = true/);
  assert.match(engine, /starShotVariant = true/);
});
