export type ProjectStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';
export type ProjectPriority = 'low' | 'medium' | 'high';

export const PROJECT_STATUSES: ProjectStatus[] = ['planned', 'in_progress', 'completed', 'cancelled'];
export const PROJECT_PRIORITIES: ProjectPriority[] = ['low', 'medium', 'high'];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const PROJECT_PRIORITY_LABELS: Record<ProjectPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

export interface ProjectClient {
  id: string;
  name: string;
  identificationCode: string;
  organizationType: 'company' | 'individual';
  status: 'active' | 'inactive';
}

export interface ProjectPerson {
  id: string;
  name: string;
  position?: string | null;
}

export interface ProjectMember {
  id: string;
  employeeId: string;
  name: string;
  role: string | null;
}

export interface ProjectChange {
  field: string;
  from: string | null;
  to: string | null;
}

export interface ProjectHistoryEntry {
  id: string;
  createdAt: string;
  actorName: string;
  source: 'form' | 'import' | 'rs' | null;
  action: string;
  summary: string;
  changes: ProjectChange[];
}

export interface Project {
  id: string;
  code: string;
  name: string;
  typeId: string;
  type: string;
  request: { id: string; code: string } | null;
  isInternal: boolean;
  client: ProjectClient | null;
  initiator: ProjectPerson | null;
  manager: ProjectPerson;
  assistants: ProjectPerson[];
  members: ProjectMember[];
  stages: ProjectStage[];
  taskStages: TaskStage[];
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string;
  endDate: string | null;
  eventDate: string | null;
  guests: number | null;
  estimatedBudget?: number | null;
  location: string | null;
  description: string | null;
  cancelReason: string | null;
  statusChangedAt: string;
  createdAt: string;
  createdByName: string;
  version: number;
  /** False for team members and viewers: they only read. */
  canEdit: boolean;
}

export interface ProjectTypeOption {
  id: string;
  name: string;
  status: 'active' | 'inactive';
}

export interface ProjectTemplateChoice {
  id: string;
  name: string;
  typeId: string;
  needs: { eventDate: boolean; endDate: boolean };
}

export type StageNote = 'no_event_date' | 'no_end_date' | 'no_anchor' | 'no_start' | 'end_before_start';

export const STAGE_NOTES: Record<StageNote, string> = {
  no_event_date: 'Not calculated: the project has no event date',
  no_end_date: 'Not calculated: the project has no end date',
  no_anchor: 'Not calculated: the stage it follows has no end',
  no_start: 'Not calculated: the stage has no start',
  end_before_start: 'Not calculated: the end fell before the start',
};

export interface ProjectStage {
  id: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  ruled: boolean;
  startNote: StageNote | null;
  endNote: StageNote | null;
}

export interface TaskStage {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  afterStageId: string | null;
  afterDays: number | null;
  durationDays: number | null;
}

export interface TaskStagePayload {
  name: string;
  startDate: string | null;
  afterStageId: string | null;
  afterDays: number | null;
  endDate: string | null;
  durationDays: number | null;
}

export interface ProjectOptions {
  clients: ProjectClient[];
  managers: ProjectPerson[];
  employees: ProjectPerson[];
  team: ProjectPerson[];
  types: ProjectTypeOption[];
  templates: ProjectTemplateChoice[];
  memberRoles: string[];
  nextCode: string;
  self: string | null;
}

export interface ProjectRequestSeed {
  id: string;
  code: string;
  name: string;
  typeId: string | null;
  type: string | null;
  isInternal: boolean;
  clientId: string | null;
  initiatorId: string | null;
  responsibleId: string;
  deadline: string | null;
  eventDate: string | null;
  guests: number | null;
  estimatedBudget?: number | null;
  location: string | null;
  description: string | null;
}

export interface ProjectPayload {
  requestId?: string;
  templateId?: string;
  code?: string;
  name: string;
  typeId: string;
  isInternal: boolean;
  clientId: string | null;
  initiatorId: string | null;
  managerId?: string;
  assistantIds: string[];
  status: ProjectStatus;
  priority: ProjectPriority;
  startDate: string;
  endDate: string | null;
  eventDate: string | null;
  guests: number | null;
  estimatedBudget?: number | null;
  location: string | null;
  description: string | null;
  cancelReason?: string | null;
  version?: number;
  moveStages?: boolean;
}
