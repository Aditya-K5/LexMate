import { apiClient, Paginated } from '../lib/api-client';
import type { StatusVariant } from '../components/ui/StatusBadge';

export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface TaskItem {
  id: string;
  organizationId: string;
  caseId?: string | null;
  assignedToId?: string | null;
  title: string;
  description?: string | null;
  dueDate?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  case?: { id: string; title: string; caseNumber: string } | null;
  assignedTo?: { id: string; name: string; email: string } | null;
}

export interface TaskWritePayload {
  title: string;
  description?: string | null;
  caseId?: string | null;
  assignedToId?: string | null;
  dueDate?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
}

export const TASK_FILTERS = ['All', 'Pending', 'In Progress', 'Completed'] as const;
export type TaskFilter = (typeof TASK_FILTERS)[number];

export const TASK_FILTER_STATUS: Record<Exclude<TaskFilter, 'All'>, TaskStatus> = {
  Pending: 'PENDING',
  'In Progress': 'IN_PROGRESS',
  Completed: 'COMPLETED',
};

export const TASK_PRIORITY_OPTIONS: TaskPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
export const TASK_STATUS_OPTIONS: TaskStatus[] = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
];

export const tasksService = {
  list: (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: TaskStatus;
      priority?: TaskPriority;
      caseId?: string;
      assignedToId?: string;
      dueFilter?: 'overdue' | 'today' | 'upcoming';
    } = {},
  ) => apiClient.get<Paginated<TaskItem>>('/tasks', { params: { ...params } }),

  get: (taskId: string) => apiClient.get<TaskItem>(`/tasks/${taskId}`),

  create: (payload: TaskWritePayload) => apiClient.post<TaskItem>('/tasks', payload),

  update: (taskId: string, payload: Partial<TaskWritePayload>) =>
    apiClient.patch<TaskItem>(`/tasks/${taskId}`, payload),

  remove: (taskId: string) =>
    apiClient.delete<{ deleted: boolean; id: string }>(`/tasks/${taskId}`),
};

export const taskPriorityVariant = (priority: TaskPriority): StatusVariant | undefined => {
  switch (priority) {
    case 'URGENT':
    case 'HIGH':
      return 'DEADLINE';
    case 'MEDIUM':
      return 'ON HOLD';
    case 'LOW':
    default:
      return undefined;
  }
};
