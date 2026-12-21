import test from 'node:test';
import assert from 'node:assert/strict';
import { SoundManager } from '../assets/audio.js';

test('monster and 魔喰い level-ups play the exact same fanfare', () => {
  const sound = new SoundManager();
  sound.context = { currentTime: 10, state: 'running' };
  sound.sfxGain = {};
  const tones = [];
  sound.playFanfareTone = (...args) => tones.push(args);

  sound.playHunterLevelUpFanfare(10);
  const hunterTones = tones.map(([frequency, startAt, ...rest]) => [
    frequency, Number((startAt - 10.018).toFixed(6)), ...rest,
  ]);

  tones.length = 0;
  sound.playMonsterLevelUpFanfare(20);
  const monsterTones = tones.map(([frequency, startAt, ...rest]) => [
    frequency, Number((startAt - 20.018).toFixed(6)), ...rest,
  ]);

  assert.deepEqual(monsterTones, hunterTones,
    'normal monsters must use the same notes, pitch, waveform, and timing as 魔喰い');
});

test('consecutive monster and 魔喰い level-ups use the same queue interval', () => {
  const sound = new SoundManager();
  sound.context = { currentTime: 20, state: 'running' };
  sound.sfxGain = {};

  const monsterStarts = [];
  sound.playMonsterLevelUpFanfare = (startAt) => monsterStarts.push(startAt);
  sound.effectSequence(['monster-level', 'monster-level']);
  assert.deepEqual(monsterStarts, [20, 23.05]);

  const hunterStarts = [];
  sound.playHunterLevelUpFanfare = (startAt) => hunterStarts.push(startAt);
  sound.effectSequence(['hunter-level', 'hunter-level']);
  assert.deepEqual(hunterStarts, [20, 23.05]);
});

test('player level-up melody remains unchanged and 魔喰い keeps its lower transposition', () => {
  const sound = new SoundManager();
  sound.context = { currentTime: 30, state: 'running' };
  sound.sfxGain = {};
  const calls = [];
  sound.playLevelUpFanfare = (...args) => calls.push(args);

  sound.playHunterLevelUpFanfare(31);
  assert.deepEqual(calls, [[31, -2]]);
});

test('monster-level events still route through the monster fanfare entry point', () => {
  const sound = new SoundManager();
  sound.context = { currentTime: 40, state: 'running' };
  sound.sfxGain = {};
  const starts = [];
  sound.playMonsterLevelUpFanfare = (startAt) => starts.push(startAt);

  sound.effect('monster-level');
  sound.effectSequence(['monster-level']);
  assert.deepEqual(starts, [undefined, 40]);
});
