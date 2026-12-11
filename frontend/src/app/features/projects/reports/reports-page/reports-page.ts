import { Component } from '@angular/core';
import { TranslatePipe } from '../../../../core/i18n/t.pipe';

@Component({
  selector: 'app-reports-page',
  imports: [TranslatePipe],
  templateUrl: './reports-page.html',
})
export class ReportsPage {}
