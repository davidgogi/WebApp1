import { NgTemplateOutlet } from '@angular/common';
import { Component, TemplateRef, contentChild, input } from '@angular/core';
import { ChevronDown, ChevronRight, LucideAngularModule } from 'lucide-angular';
import { TranslatePipe } from '../../../core/i18n/t.pipe';
import { ListGrouping } from '../list-tools';
import { Pager } from '../../pager/pager';

@Component({
  selector: 'app-list-groups',
  imports: [NgTemplateOutlet, LucideAngularModule, TranslatePipe, Pager],
  templateUrl: './list-groups.html',
  styleUrl: './list-groups.css',
})
export class ListGroups {
  readonly grouping = input.required<ListGrouping<any>>();
  readonly rows = input<readonly unknown[]>([]);
  protected readonly table = contentChild.required(TemplateRef);
  protected readonly ChevronDownIcon = ChevronDown;
  protected readonly ChevronRightIcon = ChevronRight;
}
