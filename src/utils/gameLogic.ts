import type { Task } from '../types';

export const XP_PER_LEVEL = 300;

export function calculateLevelFromXp(totalXp: number): number {
  const safeXp = Math.max(0, Number.isFinite(totalXp) ? totalXp : 0);
  return Math.floor(safeXp / XP_PER_LEVEL) + 1;
}

export function calculateLevelProgress(totalXp: number): {
  level: number;
  currentLevelBaseXp: number;
  nextLevelXp: number;
  progressInLevel: number;
  percentage: number;
} {
  const safeXp = Math.max(0, Number.isFinite(totalXp) ? totalXp : 0);
  const level = calculateLevelFromXp(safeXp);
  const currentLevelBaseXp = (level - 1) * XP_PER_LEVEL;
  const nextLevelXp = level * XP_PER_LEVEL;
  const progressInLevel = Math.max(0, safeXp - currentLevelBaseXp);
  const percentage = Math.min(100, Math.max(0, Math.round((progressInLevel / XP_PER_LEVEL) * 100)));
  return {
    level,
    currentLevelBaseXp,
    nextLevelXp,
    progressInLevel,
    percentage,
  };
}

export function isStationUnlockedPure(
  task: Pick<Task, 'id' | 'orderIndex' | 'status'>,
  allWorldTasks: Array<Pick<Task, 'id' | 'orderIndex' | 'status'>>
): boolean {
  const sorted = [...allWorldTasks].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  const currentIdx = sorted.findIndex((t) => t.id === task.id);
  if (currentIdx <= 0) return true;

  for (let i = 0; i < currentIdx; i++) {
    if (sorted[i].status !== 'done') {
      return false;
    }
  }
  return true;
}

export function reorderWorldTasksPure<T extends Pick<Task, 'id' | 'worldId' | 'orderIndex'>>(
  allTasks: T[],
  taskId: string,
  direction: 'up' | 'down',
  nowTime: number = Date.now()
): T[] {
  const target = allTasks.find((t) => t.id === taskId);
  if (!target) return allTasks;

  const worldTasks = allTasks
    .filter((t) => t.worldId === target.worldId)
    .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

  const idx = worldTasks.findIndex((t) => t.id === taskId);
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= worldTasks.length) {
    return allTasks;
  }

  const reordered = [...worldTasks];
  const temp = reordered[idx];
  reordered[idx] = reordered[swapIdx];
  reordered[swapIdx] = temp;

  const normalizedWorldTasks = reordered.map((t, orderIndex) => ({
    ...t,
    orderIndex,
    updatedAt: nowTime,
  }));

  const otherTasks = allTasks.filter((t) => t.worldId !== target.worldId);
  return [...otherTasks, ...normalizedWorldTasks];
}

export function filterDeletedEntities<T extends { id: string }>(
  items: T[],
  deletedIds: Set<string>
): T[] {
  return items.filter((item) => item && item.id && !deletedIds.has(item.id));
}

export interface AchievementBadge {
  id: string;
  icon: string;
  name: string;
  description: string;
  unlocked: boolean;
}

export interface LeaderboardEntry {
  userId: string;
  name: string;
  avatarKey?: string;
  level: number;
  totalXp: number;
  tasksMined: number;
  badgesUnlocked: number;
  rank: number;
}

export function computeUserBadges(
  user: { id: string; totalXp?: number; tasksMined?: number },
  tasks: Array<Pick<Task, 'status' | 'assigneeId' | 'assigneeIds' | 'completedAt' | 'deadline'>>
): AchievementBadge[] {
  const userTasks = tasks.filter(
    (t) => t.assigneeId === user.id || (Array.isArray(t.assigneeIds) && t.assigneeIds.includes(user.id))
  );
  const doneTasks = userTasks.filter((t) => t.status === 'done');
  const minedCount = Math.max(user.tasksMined || 0, doneTasks.length);
  const xp = user.totalXp || 0;

  const hasOnTimeTask = doneTasks.some((t) => {
    if (!t.deadline || !t.completedAt) return false;
    const dlEnd = new Date(`${t.deadline}T23:59:59`).getTime();
    return Number.isFinite(dlEnd) && t.completedAt <= dlEnd;
  });

  const coopCount = userTasks.filter(
    (t) => Array.isArray(t.assigneeIds) && t.assigneeIds.length >= 2
  ).length;

  return [
    {
      id: 'first_mine',
      icon: '⛏️',
      name: 'Thợ Mỏ Khởi Hành',
      description: 'Hoàn thành ít nhất 1 trạm nhiệm vụ',
      unlocked: minedCount >= 1,
    },
    {
      id: 'active_miner',
      icon: '🔥',
      name: 'Chiến Binh Chăm Chỉ',
      description: 'Hoàn thành từ 5 trạm nhiệm vụ trở lên',
      unlocked: minedCount >= 5,
    },
    {
      id: 'diamond_master',
      icon: '💎',
      name: 'Bậc Thầy Kim Cương',
      description: 'Tích lũy từ 1.000 XP trở lên',
      unlocked: xp >= 1000,
    },
    {
      id: 'on_time_hero',
      icon: '⚡',
      name: 'Đúng Hạn Chuẩn Chỉ',
      description: 'Hoàn thành nhiệm vụ đúng hoặc trước hạn chót',
      unlocked: hasOnTimeTask,
    },
    {
      id: 'team_player',
      icon: '🤝',
      name: 'Đồng Đội Co-op',
      description: 'Phối hợp làm chung từ 2 trạm trở lên',
      unlocked: coopCount >= 2,
    },
  ];
}

export function computeLeaderboard(
  users: Array<{ id: string; name: string; avatarKey?: string; totalXp?: number; tasksMined?: number }>,
  tasks: Array<Pick<Task, 'status' | 'assigneeId' | 'assigneeIds' | 'completedAt' | 'deadline'>>
): LeaderboardEntry[] {
  const enriched = users.map((u) => {
    const xp = u.totalXp || 0;
    const doneTasksCount = tasks.filter(
      (t) =>
        t.status === 'done' &&
        (t.assigneeId === u.id || (Array.isArray(t.assigneeIds) && t.assigneeIds.includes(u.id)))
    ).length;
    const mined = Math.max(u.tasksMined || 0, doneTasksCount);
    const badges = computeUserBadges(u, tasks);
    return {
      userId: u.id,
      name: u.name,
      avatarKey: u.avatarKey,
      level: calculateLevelFromXp(xp),
      totalXp: xp,
      tasksMined: mined,
      badgesUnlocked: badges.filter((b) => b.unlocked).length,
      rank: 0,
    };
  });

  enriched.sort((a, b) => {
    if (b.totalXp !== a.totalXp) return b.totalXp - a.totalXp;
    if (b.tasksMined !== a.tasksMined) return b.tasksMined - a.tasksMined;
    return a.name.localeCompare(b.name, 'vi');
  });

  return enriched.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}
