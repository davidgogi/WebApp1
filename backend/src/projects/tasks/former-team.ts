import { EntityManager } from 'typeorm';

const TEAM = `SELECT manager_id FROM projects WHERE company_id = $1 AND id = $2
  UNION SELECT employee_id FROM project_assistants WHERE company_id = $1 AND project_id = $2
  UNION SELECT employee_id FROM project_members WHERE company_id = $1 AND project_id = $2`;

export async function unassignFormerTeam(manager: EntityManager, companyId: string, projectId: string): Promise<void> {
  const open = `SELECT id FROM project_tasks WHERE company_id = $1 AND project_id = $2 AND status IN ('todo', 'in_progress')`;
  await manager.query(
    `DELETE FROM project_task_assignees WHERE company_id = $1 AND task_id IN (${open}) AND employee_id NOT IN (${TEAM})`,
    [companyId, projectId],
  );
  await manager.query(
    `UPDATE project_subtasks SET assignee_id = NULL
     WHERE company_id = $1 AND NOT done AND task_id IN (${open}) AND assignee_id NOT IN (${TEAM})`,
    [companyId, projectId],
  );
}
