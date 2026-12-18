import { Component, computed, inject } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { TranslatePipe } from '../../../../../core/i18n/t.pipe';
import { Modal } from '../../../../../shared/modal/modal';
import { TASK_STATUS_LABELS } from '../task.model';
import { TaskStore } from '../task-store';

@Component({
  selector: 'app-task-dialogs',
  imports: [LucideAngularModule, Modal, TranslatePipe],
  templateUrl: './task-dialogs.html',
  styleUrl: './task-dialogs.css',
})
export class TaskDialogs {
  protected readonly store = inject(TaskStore);
  protected readonly XIcon = X;
  protected readonly statusLabels = TASK_STATUS_LABELS;

  protected readonly links = computed(() => {
    const task = this.store.deleting();
    return task ? task.waitsFor.length + this.store.blockedBy(task).length : 0;
  });
}
