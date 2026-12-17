export type SetupStatus = 'active' | 'inactive';

export type StageRule =
  | 'none'
  | 'project_start'
  | 'before_event'
  | 'event_day'
  | 'after_event'
  | 'project_end'
  | 'after_stage'
  | 'from_start';

export interface StageDate {
  rule: StageRule;
  days: number | null;
  stage: number | null;
}

export interface TemplateStage {
  name: string;
  start: StageDate;
  end: StageDate;
}

export interface SetupPerson {
  employeeId: string;
  name: string;
  position: string | null;
  role: string | null;
  active: boolean;
}

export interface ProjectTeam {
  id: string;
  name: string;
  status: SetupStatus;
  members: SetupPerson[];
  templateCount: number;
}

export interface TemplateTeam {
  id: string;
  name: string;
  status: SetupStatus;
  members: SetupPerson[];
}

export interface ProjectTemplate {
  id: string;
  name: string;
  typeId: string;
  type: string;
  typeStatus: SetupStatus;
  status: SetupStatus;
  members: SetupPerson[];
  teams: TemplateTeam[];
  stages: TemplateStage[];
  memberCount: number;
}

export interface TemplateOptions {
  types: { id: string; name: string; status: SetupStatus }[];
  people: { id: string; name: string; position: string | null }[];
  teams: TemplateTeam[];
  roles: string[];
}

export interface MemberPayload {
  employeeId: string;
  role: string | null;
}

export interface TeamPayload {
  name: string;
  status: SetupStatus;
  members: MemberPayload[];
}

export interface TemplatePayload {
  name: string;
  typeId: string;
  status: SetupStatus;
  members: MemberPayload[];
  teamIds: string[];
  stages: TemplateStage[];
}

export interface SetupChange {
  field: string;
  from: string | null;
  to: string | null;
}

export interface SetupHistoryEntry {
  id: string;
  createdAt: string;
  actorName: string;
  action: string;
  changes: SetupChange[];
}

export const START_RULES: StageRule[] = [
  'none',
  'project_start',
  'before_event',
  'event_day',
  'after_event',
  'project_end',
  'after_stage',
];

export const END_RULES: StageRule[] = [...START_RULES, 'from_start'];

export const STAGE_RULE_LABELS: Record<StageRule, string> = {
  none: 'None',
  project_start: 'On the project start day',
  before_event: 'Before the event',
  event_day: 'On the event day',
  after_event: 'After the event',
  project_end: 'On the project end day',
  after_stage: 'After a stage ends',
  from_start: 'From the start',
};

export function ruleHasDays(rule: StageRule): boolean {
  return ['before_event', 'after_event', 'after_stage', 'from_start'].includes(rule);
}

export function minDays(rule: StageRule): number {
  return rule === 'before_event' || rule === 'after_event' ? 1 : 0;
}
