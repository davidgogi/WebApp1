export type ReasonKind = 'rejection' | 'loss';
export type ReasonStatus = 'active' | 'inactive';

export interface RequestReason {
  id: string;
  kind: ReasonKind;
  name: string;
  status: ReasonStatus;
  position: number;
  requestCount: number;
}

export const OTHER_REASON = 'other';
