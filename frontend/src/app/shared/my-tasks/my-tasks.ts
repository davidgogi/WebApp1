import { DatePipe } from '@angular/common';
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Flag, LucideAngularModule, SquareCheck, X } from 'lucide-angular';
import { daysBetween, endOfWeek, today } from '../../core/dates';
import { TranslatePipe } from '../../core/i18n/t.pipe';
import { MyTask, MyTasksService } from './my-tasks.service';

const PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High' };
const STATUS_LABELS = { todo: 'To do', in_progress: 'In progress' };

@Component({
  selector: 'app-my-tasks',
  imports: [DatePipe, LucideAngularModule, TranslatePipe],
  templateUrl: './my-tasks.html',
  styleUrl: './my-tasks.css',
})
export class MyTasks {
  protected readonly service = inject(MyTasksService);
  private readonly router = inject(Router);

  protected readonly TasksIcon = SquareCheck;
  protected readonly FlagIcon = Flag;
  protected readonly XIcon = X;
  protected readonly priorityLabels = PRIORITY_LABELS;
  protected readonly statusLabels = STATUS_LABELS;

  protected readonly open = signal(false);
  protected readonly count = computed(() => this.service.tasks()?.length ?? 0);
  protected readonly groups = computed(() => {
    const tasks = this.service.tasks() ?? [];
    const now = today();
    const sunday = endOfWeek();
    return [
      { label: 'Overdue', late: true, tasks: tasks.filter((task) => task.dueDate && task.dueDate < now) },
      { label: 'This week', late: false, tasks: tasks.filter((task) => task.dueDate && task.dueDate >= now && task.dueDate <= sunday) },
      { label: 'Later', late: false, tasks: tasks.filter((task) => task.dueDate && task.dueDate > sunday) },
      { label: 'No due date', late: false, tasks: tasks.filter((task) => !task.dueDate) },
    ].filter((group) => group.tasks.length);
  });

  constructor() {
    this.service.refresh();
  }

  @HostListener('window:focus')
  protected focus(): void {
    this.service.refresh();
  }

  @HostListener('document:keydown.escape')
  protected close(): void {
    this.open.set(false);
  }

  protected show(): void {
    this.service.refresh();
    this.open.set(true);
  }

  protected daysLate(task: MyTask): number {
    return daysBetween(task.dueDate!, today());
  }

  protected go(task: MyTask): void {
    this.open.set(false);
    void this.router.navigate(['/projects/projects', task.projectId], { queryParams: { task: task.taskId } });
  }
}
