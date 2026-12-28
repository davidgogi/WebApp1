export type TaskStatus = 'todo' | 'in_progress' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high';
export type DependencyKind = 'waits_for' | 'blocks';

export const TASK_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'completed', 'cancelled'];
export const TASK_PRIORITIES: TaskPriority[] = ['high', 'medium', 'low'];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export interface TaskPerson {
  id: string;
  name: string;
}

export interface Subtask {
  id: string;
  name: string;
  done: boolean;
  assignee: TaskPerson | null;
  dueDate: string | null;
  priority: TaskPriority | null;
}

export interface Task {
  id: string;
  name: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority | null;
  startDate: string | null;
  dueDate: string | null;
  stageId: string | null;
  assignees: TaskPerson[];
  subtasks: Subtask[];
  waitsFor: string[];
  comments: number;
  createdByName: string;
  createdAt: string;
  version: number;
}

export interface TaskBoardData {
  tasks: Task[];
  canEdit: boolean;
  closed: boolean;
  people: TaskPerson[];
  self: string | null;
  canComment: boolean;
  taskId: string | null;
  moved: number;
}

export interface TaskChange {
  name?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority | null;
  startDate?: string | null;
  dueDate?: string | null;
  stageId?: string | null;
  assigneeIds?: string[];
  version?: number;
}

export interface SubtaskChange {
  name?: string;
  done?: boolean;
  assigneeId?: string | null;
  dueDate?: string | null;
  priority?: TaskPriority | null;
}

export interface TaskDependency {
  taskId: string;
  kind: DependencyKind;
}

export interface NewTask extends TaskChange {
  name: string;
  subtasks: (SubtaskChange & { name: string })[];
  dependencies: TaskDependency[];
}

export interface TaskRestore {
  tasks: { id: string; version: number; startDate: string | null; dueDate: string | null }[];
  subtasks: { id: string; taskId: string; dueDate: string | null }[];
  stages: {
    id: string;
    version: number;
    startDate: string;
    endDate: string;
    afterStageId: string | null;
    afterDays: number | null;
    durationDays: number | null;
  }[];
}

export interface TaskComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
  editedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface FieldNote {
  short: string;
  full: string;
  overdue: boolean;
}

export function isOpen(task: { status: TaskStatus }): boolean {
  return task.status === 'todo' || task.status === 'in_progress';
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

export function byDue(a: Task, b: Task): number {
  return (
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
    (a.priority ? PRIORITY_RANK[a.priority] : 3) - (b.priority ? PRIORITY_RANK[b.priority] : 3) ||
    a.createdAt.localeCompare(b.createdAt)
  );
}

export function shortName(name: string): string {
  const [first, ...rest] = name.split(/\s+/).filter(Boolean);
  return rest.length ? `${first[0]}. ${rest.join(' ')}` : (first ?? '');
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}
