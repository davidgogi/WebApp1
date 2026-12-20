import { Component, ElementRef, forwardRef, input, output, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { CalendarDays, LucideAngularModule } from 'lucide-angular';

function digitsToText(digits: string): string {
  let text = digits.slice(0, 2);
  if (digits.length > 2) text += '/' + digits.slice(2, 4);
  if (digits.length > 4) text += '/' + digits.slice(4, 8);
  return text;
}

function isoToText(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

function textToIso(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const [, day, month, year] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  const real = date.getFullYear() === Number(year) && date.getMonth() === Number(month) - 1 && date.getDate() === Number(day);
  return real ? `${year}-${month}-${day}` : null;
}

@Component({
  selector: 'app-date-input',
  imports: [LucideAngularModule],
  templateUrl: './date-input.html',
  styleUrl: './date-input.css',
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => DateInput), multi: true }],
})
export class DateInput implements ControlValueAccessor {
  readonly inputId = input('');
  readonly min = input('');
  readonly max = input('');
  readonly invalid = input(false);
  readonly label = input('');
  readonly dateChange = output<string>();

  protected readonly CalendarIcon = CalendarDays;
  protected readonly text = signal('');
  protected readonly value = signal('');
  protected readonly bad = signal(false);
  protected readonly disabled = signal(false);

  private readonly textBox = viewChild.required<ElementRef<HTMLInputElement>>('textBox');
  private readonly nativeBox = viewChild.required<ElementRef<HTMLInputElement>>('nativeBox');

  private onChange: (value: string) => void = () => undefined;
  private onTouched: () => void = () => undefined;

  writeValue(value: string | null): void {
    this.value.set(value ?? '');
    this.text.set(isoToText(value ?? ''));
    this.bad.set(false);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected typed(event: Event): void {
    const box = event.target as HTMLInputElement;
    const text = digitsToText(box.value.replace(/\D/g, ''));
    if (box.value !== text) box.value = text;
    this.text.set(text);
    this.bad.set(false);
    const iso = textToIso(text);
    const next = iso && this.fits(iso) ? iso : '';
    if (text.length === 10 && !next) this.bad.set(true);
    if (next !== this.value()) {
      this.value.set(next);
      this.onChange(next);
      if (next || !text) this.dateChange.emit(next);
    }
  }

  protected finish(): void {
    this.onTouched();
    if (this.text() && !this.value()) this.bad.set(true);
  }

  focusAndOpen(): void {
    this.textBox().nativeElement.focus();
    this.openPicker();
  }

  protected openPicker(): void {
    const native = this.nativeBox().nativeElement;
    try {
      native.showPicker();
    } catch {
      this.textBox().nativeElement.focus();
    }
  }

  protected picked(event: Event): void {
    const iso = (event.target as HTMLInputElement).value;
    if (!iso || !this.fits(iso)) return;
    this.value.set(iso);
    this.text.set(isoToText(iso));
    this.bad.set(false);
    this.onChange(iso);
    this.dateChange.emit(iso);
    this.onTouched();
  }

  private fits(iso: string): boolean {
    return (!this.min() || iso >= this.min()) && (!this.max() || iso <= this.max());
  }
}
