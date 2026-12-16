import { ProjectChange, ProjectClient, ProjectPerson, ProjectRequestSeed, ProjectTypeOption } from '../projects/project.model';

export type RequestStatus = 'draft' | 'under_review' | 'clarifying' | 'approved' | 'rejected' | 'lost';

export const REQUEST_STATUSES: RequestStatus[] = ['draft', 'under_review', 'clarifying', 'approved', 'rejected', 'lost'];

export const OPEN_REQUEST_STATUSES: RequestStatus[] = ['draft', 'under_review', 'clarifying'];

export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  draft: 'Draft',
  under_review: 'Under review',
  clarifying: 'To clarify',
  approved: 'Approved',
  rejected: 'Rejected',
  lost: 'Lost',
};

export interface ProjectRequest {
  id: string;
  code: string;
  name: string;
  isInternal: boolean;
  client: ProjectClient | null;
  initiator: ProjectPerson | null;
  typeId: string | null;
  type: string | null;
  deadline: string | null;
  eventDate: string | null;
  status: RequestStatus;
  responsible: ProjectPerson;
  registrarName: string;
  guests: number | null;
  estimatedBudget?: number | null;
  location: string | null;
  description: string | null;
  project: { id: string; code: string; name: string } | null;
  submittedAt: string | null;
  clarifyNote: string | null;
  clarifiedByName: string | null;
  clarifiedAt: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  decisionComment: string | null;
  statusChangedAt: string;
  createdAt: string;
  version: number;
}

export interface RequestOptions {
  clients: ProjectClient[];
  responsibles: ProjectPerson[];
  employees: ProjectPerson[];
  types: ProjectTypeOption[];
  nextCode: string;
  self: string | null;
}

export interface RequestPayload {
  code?: string | null;
  name?: string;
  isInternal?: boolean;
  clientId?: string | null;
  initiatorId?: string | null;
  typeId?: string | null;
  deadline?: string | null;
  eventDate?: string | null;
  status?: RequestStatus;
  responsibleId?: string;
  guests?: number | null;
  estimatedBudget?: number | null;
  location?: string | null;
  description?: string | null;
  clarifyNote?: string | null;
  reasonId?: string;
  decisionComment?: string | null;
  version?: number;
}

export interface RequestHistoryEntry {
  id: string;
  createdAt: string;
  actorName: string;
  source: 'form' | 'import' | 'rs' | null;
  action: string;
  summary: string;
  changes: ProjectChange[];
}

export type RequestMover = 'editor' | 'admin';

export const REQUEST_MOVES: Record<RequestStatus, Partial<Record<RequestStatus, RequestMover>>> = {
  draft: { under_review: 'editor', rejected: 'admin', lost: 'editor' },
  under_review: { approved: 'admin', clarifying: 'admin', rejected: 'admin', lost: 'editor' },
  clarifying: { under_review: 'editor', rejected: 'admin', lost: 'editor' },
  approved: {},
  rejected: {},
  lost: {},
};

export function canMove(from: RequestStatus, to: RequestStatus, isAdmin: boolean): boolean {
  const mover = REQUEST_MOVES[from][to];
  return !!mover && (mover === 'editor' || isAdmin);
}

export function requestSeed(request: ProjectRequest): ProjectRequestSeed {
  return {
    id: request.id,
    code: request.code,
    name: request.name,
    typeId: request.typeId,
    type: request.type,
    isInternal: request.isInternal,
    clientId: request.client?.id ?? null,
    initiatorId: request.initiator?.id ?? null,
    responsibleId: request.responsible.id,
    deadline: request.deadline,
    eventDate: request.eventDate,
    guests: request.guests,
    estimatedBudget: request.estimatedBudget,
    location: request.location,
    description: request.description,
  };
}
