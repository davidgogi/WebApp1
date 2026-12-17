export enum StageRule {
  NONE = 'none',
  PROJECT_START = 'project_start',
  BEFORE_EVENT = 'before_event',
  EVENT_DAY = 'event_day',
  AFTER_EVENT = 'after_event',
  PROJECT_END = 'project_end',
  AFTER_STAGE = 'after_stage',
  FROM_START = 'from_start',
}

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

export interface ProjectDates {
  startDate: string;
  endDate: string | null;
  eventDate: string | null;
}

const DAY_LIMITS: Partial<Record<StageRule, [number, number]>> = {
  [StageRule.BEFORE_EVENT]: [1, 365],
  [StageRule.AFTER_EVENT]: [1, 365],
  [StageRule.AFTER_STAGE]: [0, 365],
  [StageRule.FROM_START]: [0, 365],
};

const EVENT_OFFSET: Partial<Record<StageRule, (days: number) => number>> = {
  [StageRule.BEFORE_EVENT]: (days) => -days,
  [StageRule.EVENT_DAY]: () => 0,
  [StageRule.AFTER_EVENT]: (days) => days,
};

export function stageProblem(stages: TemplateStage[]): string | null {
  const known = (date: StageDate, index: number): boolean => {
    if (date.rule === StageRule.NONE) return false;
    if (date.rule === StageRule.AFTER_STAGE) return date.stage !== null && date.stage < index && known(stages[date.stage].end, date.stage);
    if (date.rule === StageRule.FROM_START) return known(stages[index].start, index);
    return true;
  };
  for (const [index, stage] of stages.entries()) {
    for (const [side, date] of [['start', stage.start], ['end', stage.end]] as const) {
      if (side === 'start' && date.rule === StageRule.FROM_START) {
        return 'A stage start can\'t count from its own start';
      }
      const limits = DAY_LIMITS[date.rule];
      if (limits && (date.days === null || !Number.isInteger(date.days) || date.days < limits[0] || date.days > limits[1])) {
        return limits[0] === 1 ? 'Enter the days, from 1 to 365' : 'Enter the days, from 0 to 365';
      }
      if (date.rule === StageRule.AFTER_STAGE && (date.stage === null || date.stage < 0 || date.stage >= index)) {
        return 'Choose the stage';
      }
      if (date.rule === StageRule.AFTER_STAGE && !known(stages[date.stage!].end, date.stage!)) {
        return 'The chosen stage has no end';
      }
    }
    if (stage.end.rule === StageRule.FROM_START && stage.start.rule === StageRule.NONE) {
      return 'Choose how the stage starts first';
    }
    if (endBeforeStart(stage)) {
      return "Stage end can't be earlier than start";
    }
  }
  return null;
}

export function endBeforeStart(stage: TemplateStage): boolean {
  const { start, end } = stage;
  const fromEvent = [EVENT_OFFSET[start.rule], EVENT_OFFSET[end.rule]];
  if (fromEvent[0] && fromEvent[1]) return fromEvent[1](end.days ?? 0) < fromEvent[0](start.days ?? 0);
  if (start.rule === StageRule.PROJECT_END && end.rule === StageRule.PROJECT_START) return true;
  if (start.rule === StageRule.AFTER_STAGE && end.rule === StageRule.AFTER_STAGE && start.stage === end.stage) {
    return (end.days ?? 0) < (start.days ?? 0);
  }
  return false;
}

export function normalizeStage(stage: TemplateStage): TemplateStage {
  const clean = (date: StageDate): StageDate => ({
    rule: date.rule,
    days: DAY_LIMITS[date.rule] ? date.days : null,
    stage: date.rule === StageRule.AFTER_STAGE ? date.stage : null,
  });
  return { name: stage.name.trim(), start: clean(stage.start), end: clean(stage.end) };
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export interface StageRuleRef {
  rule: StageRule;
  days: number | null;
  stageId: string | null;
}

export interface RuledStage {
  id: string;
  startDate: string | null;
  endDate: string | null;
  startRule: StageRuleRef | null;
  endRule: StageRuleRef | null;
}

export type StageNote = 'no_event_date' | 'no_end_date' | 'no_anchor' | 'no_start' | 'end_before_start';

export interface ResolvedStage {
  id: string;
  startDate: string | null;
  endDate: string | null;
  startNote: StageNote | null;
  endNote: StageNote | null;
}

export function resolveStages(stages: RuledStage[], dates: ProjectDates): ResolvedStage[] {
  const ends = new Map<string, string | null>();
  const known = new Set(stages.map((stage) => stage.id));
  const resolve = (ref: StageRuleRef, start: string | null, current: string | null): [string | null, StageNote | null] => {
    const shift = (date: string | null, days: number, note: StageNote): [string | null, StageNote | null] =>
      date ? [addDays(date, days), null] : [null, note];
    switch (ref.rule) {
      case StageRule.PROJECT_START:
        return [dates.startDate, null];
      case StageRule.BEFORE_EVENT:
        return shift(dates.eventDate, -(ref.days ?? 0), 'no_event_date');
      case StageRule.EVENT_DAY:
        return shift(dates.eventDate, 0, 'no_event_date');
      case StageRule.AFTER_EVENT:
        return shift(dates.eventDate, ref.days ?? 0, 'no_event_date');
      case StageRule.PROJECT_END:
        return shift(dates.endDate, 0, 'no_end_date');
      case StageRule.AFTER_STAGE:
        if (!ref.stageId || !known.has(ref.stageId)) return [current, null];
        return shift(ends.get(ref.stageId) ?? null, ref.days ?? 0, 'no_anchor');
      case StageRule.FROM_START:
        return shift(start, ref.days ?? 0, 'no_start');
      default:
        return [current, null];
    }
  };
  return stages.map((stage) => {
    const [startDate, startNote] = stage.startRule ? resolve(stage.startRule, null, stage.startDate) : [stage.startDate, null];
    let [endDate, endNote] = stage.endRule ? resolve(stage.endRule, startDate, stage.endDate) : [stage.endDate, null];
    if (stage.endRule && startDate && endDate && endDate < startDate) {
      endDate = null;
      endNote = 'end_before_start';
    }
    ends.set(stage.id, endDate);
    return { id: stage.id, startDate, endDate, startNote, endNote };
  });
}

export function templateStageRules(stages: TemplateStage[], ids: string[]): Pick<RuledStage, 'startRule' | 'endRule'>[] {
  const ref = (date: StageDate): StageRuleRef | null =>
    date.rule === StageRule.NONE
      ? null
      : { rule: date.rule, days: date.days, stageId: date.rule === StageRule.AFTER_STAGE && date.stage !== null ? ids[date.stage] : null };
  return stages.map((stage) => ({ startRule: ref(stage.start), endRule: ref(stage.end) }));
}

export function templateNeeds(stages: TemplateStage[]): { eventDate: boolean; endDate: boolean } {
  const rules = stages.flatMap((stage) => [stage.start.rule, stage.end.rule]);
  return {
    eventDate: rules.some((rule) => rule === StageRule.BEFORE_EVENT || rule === StageRule.EVENT_DAY || rule === StageRule.AFTER_EVENT),
    endDate: rules.includes(StageRule.PROJECT_END),
  };
}
