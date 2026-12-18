import { addDays } from '../templates/stage-rules.js';
import { OPEN_TASK_STATUSES, TaskStatus } from './task-status.enum.js';

export interface ShiftTask {
  id: string;
  status: TaskStatus;
  startDate: string | null;
  dueDate: string | null;
  waitsFor: string[];
}

const DAY = 24 * 60 * 60 * 1000;

export function isOpen(task: { status: TaskStatus }): boolean {
  return OPEN_TASK_STATUSES.includes(task.status);
}

function movedBy(date: string | null, days: number): string | null {
  return date ? addDays(date, days) : null;
}

export function shiftTasks<T extends ShiftTask>(tasks: T[], from: string[]): T[] {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const moved = new Map<string, T>();
  const queue = [...from];
  while (queue.length) {
    const id = queue.shift()!;
    const task = byId.get(id);
    if (!task || !isOpen(task)) continue;
    const limit = task.waitsFor
      .map((previous) => byId.get(previous))
      .filter((previous): previous is T => !!previous && isOpen(previous) && !!previous.dueDate)
      .map((previous) => previous.dueDate!)
      .sort()
      .at(-1);
    const anchor = task.startDate ?? task.dueDate;
    if (!limit || !anchor || anchor >= limit) continue;
    const days = Math.round((Date.parse(limit) - Date.parse(anchor)) / DAY);
    const next = { ...task, startDate: movedBy(task.startDate, days), dueDate: movedBy(task.dueDate, days) };
    byId.set(id, next);
    moved.set(id, next);
    queue.push(...dependentsOf([...byId.values()], id));
  }
  return [...moved.values()];
}

export function dependentsOf(tasks: ShiftTask[], id: string): string[] {
  return tasks.filter((task) => task.waitsFor.includes(id)).map((task) => task.id);
}

export function waitsOn(tasks: ShiftTask[], taskId: string, targetId: string): boolean {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const seen = new Set<string>();
  const queue = [taskId];
  while (queue.length) {
    const id = queue.pop()!;
    if (id === targetId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    queue.push(...(byId.get(id)?.waitsFor ?? []));
  }
  return false;
}
