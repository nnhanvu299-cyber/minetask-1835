import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  XP_PER_LEVEL,
  calculateLevelFromXp,
  calculateLevelProgress,
  isStationUnlockedPure,
  reorderWorldTasksPure,
  filterDeletedEntities,
  computeUserBadges,
  computeLeaderboard,
} from '../src/utils/gameLogic.ts';
import { hashPassword, verifyPassword } from '../src/utils/passwordHash.ts';

describe('XP & Level Calculation', () => {
  it('computes level correctly with 300 XP per level', () => {
    assert.equal(XP_PER_LEVEL, 300);
    assert.equal(calculateLevelFromXp(0), 1);
    assert.equal(calculateLevelFromXp(299), 1);
    assert.equal(calculateLevelFromXp(300), 2);
    assert.equal(calculateLevelFromXp(650), 3);
    assert.equal(calculateLevelFromXp(-50), 1);
  });

  it('computes level progress accurately for Level 1 and higher levels', () => {
    const lv1 = calculateLevelProgress(150);
    assert.equal(lv1.level, 1);
    assert.equal(lv1.currentLevelBaseXp, 0);
    assert.equal(lv1.nextLevelXp, 300);
    assert.equal(lv1.progressInLevel, 150);
    assert.equal(lv1.percentage, 50);

    const lv3 = calculateLevelProgress(660);
    assert.equal(lv3.level, 3);
    assert.equal(lv3.currentLevelBaseXp, 600);
    assert.equal(lv3.nextLevelXp, 900);
    assert.equal(lv3.progressInLevel, 60);
    assert.equal(lv3.percentage, 20);
  });
});

describe('Sequential Station Locking', () => {
  it('unlocks first station and locks subsequent stations until predecessors are done', () => {
    const tasks = [
      { id: 't2', orderIndex: 1, status: 'todo' as const },
      { id: 't1', orderIndex: 0, status: 'in_progress' as const },
      { id: 't3', orderIndex: 2, status: 'todo' as const },
    ];
    assert.equal(isStationUnlockedPure(tasks[1], tasks), true);
    assert.equal(isStationUnlockedPure(tasks[0], tasks), false);
    assert.equal(isStationUnlockedPure(tasks[2], tasks), false);

    tasks[1].status = 'done';
    assert.equal(isStationUnlockedPure(tasks[0], tasks), true);
    assert.equal(isStationUnlockedPure(tasks[2], tasks), false);
  });
});

describe('Station Reordering', () => {
  it('moves stations up/down within the same world and normalizes orderIndex', () => {
    const allTasks = [
      { id: 'a1', worldId: 'w1', orderIndex: 0 },
      { id: 'a2', worldId: 'w1', orderIndex: 1 },
      { id: 'a3', worldId: 'w1', orderIndex: 2 },
      { id: 'b1', worldId: 'w2', orderIndex: 0 },
    ];

    const movedUp = reorderWorldTasksPure(allTasks, 'a3', 'up', 1000);
    const w1AfterUp = movedUp.filter((t) => t.worldId === 'w1').sort((a, b) => a.orderIndex - b.orderIndex);
    assert.deepEqual(w1AfterUp.map((t) => t.id), ['a1', 'a3', 'a2']);
    assert.deepEqual(w1AfterUp.map((t) => t.orderIndex), [0, 1, 2]);
    assert.equal(movedUp.find((t) => t.id === 'b1')?.orderIndex, 0);

    const noOp = reorderWorldTasksPure(allTasks, 'a1', 'up', 1000);
    assert.equal(noOp, allTasks);
  });
});

describe('Deletion Tombstone Filtering', () => {
  it('filters out deleted entity IDs cleanly', () => {
    const items = [{ id: 'w1' }, { id: 'w2' }, { id: 'w3' }];
    const deleted = new Set(['w2']);
    const result = filterDeletedEntities(items, deleted);
    assert.deepEqual(result.map((i) => i.id), ['w1', 'w3']);
  });
});

describe('Password Hashing & Verification', () => {
  it('hashes and verifies valid passwords and rejects empty stored passwords', async () => {
    const hashed = await hashPassword('Secret1835!');
    assert.ok(hashed.startsWith('sha256:'));

    const ok = await verifyPassword('Secret1835!', hashed);
    assert.equal(ok.valid, true);
    assert.equal(ok.needsUpgrade, false);

    const wrong = await verifyPassword('WrongPass', hashed);
    assert.equal(wrong.valid, false);

    const emptyStored = await verifyPassword('anything', '');
    assert.equal(emptyStored.valid, false);
  });
});

describe('Leaderboard & Achievement Badges', () => {
  it('unlocks badges based on tasks mined, XP, deadlines, and co-op participation', () => {
    const user = { id: 'u1', name: 'An', totalXp: 1100, tasksMined: 5 };
    const tasks = [
      {
        status: 'done' as const,
        assigneeId: 'u1',
        assigneeIds: ['u1', 'u2'],
        deadline: '2026-12-30',
        completedAt: new Date('2026-12-25T10:00:00').getTime(),
      },
      {
        status: 'in_progress' as const,
        assigneeId: 'u1',
        assigneeIds: ['u1', 'u2'],
      },
    ];
    const badges = computeUserBadges(user, tasks);
    assert.equal(badges.every((b) => b.unlocked), true);
  });

  it('sorts leaderboard by XP descending, then tasksMined', () => {
    const users = [
      { id: 'u1', name: 'Bình', totalXp: 300, tasksMined: 2 },
      { id: 'u2', name: 'An', totalXp: 900, tasksMined: 4 },
      { id: 'u3', name: 'Chi', totalXp: 300, tasksMined: 5 },
    ];
    const board = computeLeaderboard(users, []);
    assert.deepEqual(board.map((e) => e.userId), ['u2', 'u3', 'u1']);
    assert.deepEqual(board.map((e) => e.rank), [1, 2, 3]);
    assert.equal(board[0].level, 4);
  });
});
