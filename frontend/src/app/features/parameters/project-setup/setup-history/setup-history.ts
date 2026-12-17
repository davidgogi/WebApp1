import { DatePipe } from '@angular/common';
import { Component, HostListener, inject, input, output } from '@angular/core';
import { LucideAngularModule, X } from 'lucide-angular';
import { I18nService } from '../../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';
import { SetupChange, SetupHistoryEntry, STAGE_RULE_LABELS, StageRule, ruleHasDays } from '../setup.model';

interface RuleText {
  name?: string;
  rule: StageRule;
  days: number | null;
  stage: string | null;
}

@Component({
  selector: 'app-setup-history',
  imports: [DatePipe, LucideAngularModule, TranslatePipe],
  templateUrl: './setup-history.html',
  styleUrl: './setup-history.css',
})
export class SetupHistory {
  readonly subtitle = input('');
  readonly entries = input<SetupHistoryEntry[] | null>(null);
  readonly error = input('');
  readonly kind = input<'template' | 'team'>('template');
  readonly closed = output<void>();

  private readonly i18n = inject(I18nService);
  protected readonly XIcon = X;

  @HostListener('document:keydown.escape')
  protected escape(): void {
    this.closed.emit();
  }

  protected lines(entry: SetupHistoryEntry): string[] {
    if (entry.action.endsWith('.create')) {
      return [this.i18n.t(this.kind() === 'template' ? 'Template created' : 'Team created')];
    }
    return entry.changes.map((change) => this.line(change));
  }

  private line(change: SetupChange): string {
    const t = (text: string, params?: Record<string, string>) => this.i18n.t(text, params);
    const template = this.kind() === 'template';
    switch (change.field) {
      case 'name':
        return t(template ? 'Template "{from}" renamed to "{to}"' : 'Team "{from}" renamed to "{to}"', {
          from: change.from ?? '',
          to: change.to ?? '',
        });
      case 'type':
        return t('Project type: "{from}" → "{to}"', { from: change.from ?? '', to: change.to ?? '' });
      case 'status':
        return t(change.to === 'active' ? 'Activated' : 'Deactivated');
      case 'member': {
        const from = this.parse<{ name: string; role: string | null }>(change.from);
        const to = this.parse<{ name: string; role: string | null }>(change.to);
        if (!from && to) {
          return to.role
            ? t(template ? '{name} added to the template team with the role "{role}"' : '{name} added to the team with the role "{role}"', {
                name: to.name,
                role: to.role,
              })
            : t(template ? '{name} added to the template team' : '{name} added to the team', { name: to.name });
        }
        if (from && !to) {
          return t(template ? '{name} removed from the template team' : '{name} removed from the team', { name: from.name });
        }
        return t('Role of {name}: "{from}" → "{to}"', { name: to?.name ?? '', from: from?.role ?? '—', to: to?.role ?? '—' });
      }
      case 'team':
        return change.to
          ? t('Team "{name}" added to the template', { name: change.to })
          : t('Team "{name}" removed from the template', { name: change.from ?? '' });
      case 'stage': {
        const from = this.parse<{ name: string }>(change.from);
        const to = this.parse<{ name: string }>(change.to);
        return to ? t('Stage "{name}" added', { name: to.name }) : t('Stage "{name}" removed', { name: from?.name ?? '' });
      }
      case 'stage.start':
      case 'stage.end': {
        const from = this.parse<RuleText>(change.from);
        const to = this.parse<RuleText>(change.to);
        return t(change.field === 'stage.start' ? 'Stage "{name}" start: "{from}" → "{to}"' : 'Stage "{name}" end: "{from}" → "{to}"', {
          name: to?.name ?? from?.name ?? '',
          from: from ? this.rule(from) : '—',
          to: to ? this.rule(to) : '—',
        });
      }
      case 'stageOrder':
        return t('Stage order: {from} → {to}', { from: change.from ?? '', to: change.to ?? '' });
      default:
        return `${change.field}: ${change.from ?? '—'} → ${change.to ?? '—'}`;
    }
  }

  private rule(value: RuleText): string {
    let text = this.i18n.t(STAGE_RULE_LABELS[value.rule]);
    if (value.rule === 'after_stage' && value.stage) {
      text += ` „${value.stage}“`;
    }
    if (ruleHasDays(value.rule) && value.days !== null) {
      text += ` ${this.i18n.t('{n} days', { n: String(value.days) })}`;
    }
    return text;
  }

  private parse<T>(value: string | null): T | null {
    if (!value) {
      return null;
    }
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
}
