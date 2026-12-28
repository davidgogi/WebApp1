import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AuditLog } from '../../audit/audit-log.entity.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Access, CurrentUser, Roles } from '../../auth/decorators.js';
import { atLeast, UserRole } from '../../auth/user-role.enum.js';
import { AppModuleName } from '../../companies/app-module.enum.js';
import { CommentDto, CreateSubtaskDto, CreateTaskDto, DependencyDto, RestoreDto, UpdateSubtaskDto, UpdateTaskDto } from './dto/task.dto.js';
import { CommentView, MyTask, TaskBoard, TasksService } from './tasks.service.js';

@Controller('my-tasks')
@Access(AppModuleName.PROJECTS)
@Roles(...atLeast(UserRole.VIEWER))
export class MyTasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser): Promise<MyTask[]> {
    return this.tasks.mine(user);
  }
}

@Controller('projects/:projectId/tasks')
@Access(AppModuleName.PROJECTS)
@Roles(...atLeast(UserRole.VIEWER))
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  board(@CurrentUser() user: AuthUser, @Param('projectId', ParseUUIDPipe) projectId: string): Promise<TaskBoard> {
    return this.tasks.board(user, projectId);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateTaskDto,
  ): Promise<TaskBoard> {
    return this.tasks.create(user, projectId, dto);
  }

  @Post('restore')
  restore(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: RestoreDto,
  ): Promise<TaskBoard> {
    return this.tasks.restore(user, projectId, dto);
  }

  @Patch(':taskId')
  update(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: UpdateTaskDto,
  ): Promise<TaskBoard> {
    return this.tasks.update(user, projectId, taskId, dto);
  }

  @Delete(':taskId')
  remove(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<TaskBoard> {
    return this.tasks.remove(user, projectId, taskId);
  }

  @Get(':taskId/history')
  history(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<AuditLog[]> {
    return this.tasks.history(user, projectId, taskId);
  }

  @Post(':taskId/subtasks')
  addSubtask(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: CreateSubtaskDto,
  ): Promise<TaskBoard> {
    return this.tasks.addSubtask(user, projectId, taskId, dto);
  }

  @Patch(':taskId/subtasks/:subtaskId')
  updateSubtask(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('subtaskId', ParseUUIDPipe) subtaskId: string,
    @Body() dto: UpdateSubtaskDto,
  ): Promise<TaskBoard> {
    return this.tasks.updateSubtask(user, projectId, taskId, subtaskId, dto);
  }

  @Delete(':taskId/subtasks/:subtaskId')
  removeSubtask(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('subtaskId', ParseUUIDPipe) subtaskId: string,
  ): Promise<TaskBoard> {
    return this.tasks.removeSubtask(user, projectId, taskId, subtaskId);
  }

  @Post(':taskId/dependencies')
  addDependency(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: DependencyDto,
  ): Promise<TaskBoard> {
    return this.tasks.addDependency(user, projectId, taskId, dto);
  }

  @Delete(':taskId/dependencies/:otherId')
  removeDependency(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('otherId', ParseUUIDPipe) otherId: string,
  ): Promise<TaskBoard> {
    return this.tasks.removeDependency(user, projectId, taskId, otherId);
  }

  @Get(':taskId/comments')
  comments(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<CommentView[]> {
    return this.tasks.comments(user, projectId, taskId);
  }

  @Post(':taskId/comments')
  addComment(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: CommentDto,
  ): Promise<CommentView[]> {
    return this.tasks.addComment(user, projectId, taskId, dto);
  }

  @Patch(':taskId/comments/:commentId')
  updateComment(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() dto: CommentDto,
  ): Promise<CommentView[]> {
    return this.tasks.updateComment(user, projectId, taskId, commentId, dto);
  }

  @Delete(':taskId/comments/:commentId')
  removeComment(
    @CurrentUser() user: AuthUser,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ): Promise<CommentView[]> {
    return this.tasks.removeComment(user, projectId, taskId, commentId);
  }
}
