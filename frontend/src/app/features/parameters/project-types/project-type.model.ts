export type ProjectTypeStatus = 'active' | 'inactive';

export interface ProjectType {
  id: string;
  name: string;
  status: ProjectTypeStatus;
  projectCount: number;
  requestCount: number;
  templateCount: number;
}

export interface ProjectTypeHistoryEntry {
  id: string;
  createdAt: string;
  actorName: string;
  kind: 'create' | 'rename' | 'activate' | 'deactivate' | 'delete';
  name: string;
  newName: string | null;
}
