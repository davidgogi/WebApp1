import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { I18nService } from './i18n/i18n.service';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (!component.hasUnsavedChanges()) return true;
  return inject(I18nService).confirm('You have unsaved changes. If you leave this page, they will be lost. Leave anyway?');
};
