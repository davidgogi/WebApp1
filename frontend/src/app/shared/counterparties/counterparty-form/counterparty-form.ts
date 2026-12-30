import { deferredPaymentProblem } from '../deferred-payment';
import { Component, OnInit, computed, effect, inject, input, output, signal } from '@angular/core';
import { CodeOwnerCheck, codeProblem, georgianCodeHint, normalizeCode } from '../identification-code';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { LucideAngularModule, Trash2 } from 'lucide-angular';
import {
  Counterparty,
  CounterpartyContact,
  CounterpartyPayload,
  CounterpartyType,
  CounterpartyStatus,
  LEGAL_FORMS_BY_TYPE,
  LEGAL_FORM_LABELS,
  LegalForm,
  OrganizationType,
  counterpartyTypeOf,
} from '../counterparty.model';
import { CounterpartyService } from '../counterparty.service';
import { TranslatePipe } from '../../../core/i18n/t.pipe';
import { CategoryPicker } from '../category-picker/category-picker';
import { isValidEmail } from '../../email/email';

@Component({
  selector: 'app-counterparty-form',
  imports: [TranslatePipe, FormsModule, LucideAngularModule, CategoryPicker],
  templateUrl: './counterparty-form.html',
  styleUrl: './counterparty-form.css',
})
export class CounterpartyForm implements OnInit {
  private readonly counterpartyService = inject(CounterpartyService);

  readonly counterparty = input<Counterparty | null>(null);
  readonly initial = input<Partial<CounterpartyPayload> | null>(null);
  readonly hint = input('');
  readonly supplierOnly = input(false);
  readonly clientOnly = input(false);
  readonly createWith = input<((payload: CounterpartyPayload) => Observable<Counterparty>) | null>(null);
  readonly source = input<'form' | 'rs'>('form');
  readonly startTab = input<'main' | 'contacts'>('main');
  readonly saved = output<Counterparty>();
  readonly cancelled = output<void>();

  protected readonly RemoveIcon = Trash2;


  protected readonly legalFormLabels = LEGAL_FORM_LABELS;
  protected readonly tab = signal<'main' | 'contacts'>('main');
  protected readonly isSaving = signal(false);
  protected readonly formError = signal('');
  protected readonly name = signal('');
  protected readonly organizationType = signal<OrganizationType>('company');
  protected readonly identificationCode = signal('');
  protected readonly codeOwner = new CodeOwnerCheck();
  protected readonly codeHint = computed(() =>
    georgianCodeHint(normalizeCode(this.identificationCode()), this.organizationType()),
  );
  protected readonly counterpartyType = signal<CounterpartyType | ''>('');
  protected readonly isClient = computed(() => this.counterpartyType() === 'client' || this.counterpartyType() === 'both');
  protected readonly legalForm = signal<LegalForm | ''>('');
  protected readonly legalForms = computed(() => LEGAL_FORMS_BY_TYPE[this.organizationType()]);
  protected readonly sameAsAddress = signal(true);
  protected readonly actualAddress = signal('');
  protected readonly deferredPayment = signal(false);
  protected readonly deferredPaymentDays = signal<number | null>(null);
  protected readonly deferredPaymentTouched = signal(false);
  protected readonly deferredPaymentError = computed(() => deferredPaymentProblem(this.deferredPaymentDays()));
  protected readonly deferredPaymentInvalid = computed(() => this.deferredPaymentError() !== '');
  protected readonly vatPayer = signal(true);
  protected readonly contactPerson = signal('');
  protected readonly phone = signal('');
  protected readonly email = signal('');
  protected readonly emailChecked = signal(false);
  protected readonly emailInvalid = computed(
    () => this.emailChecked() && this.email().trim() !== '' && !isValidEmail(this.email()),
  );
  protected readonly address = signal('');
  protected readonly categoryId = signal('');
  protected readonly note = signal('');
  protected readonly status = signal<CounterpartyStatus>('active');
  protected readonly contacts = signal<CounterpartyContact[]>([]);
  protected readonly contactError = signal('');
  protected readonly contactFirstName = signal('');
  protected readonly contactLastName = signal('');
  protected readonly contactPhone = signal('');
  protected readonly contactPosition = signal('');
  protected readonly contactEmail = signal('');

  constructor() {
    effect(() => this.codeOwner.check(this.identificationCode(), this.counterparty()?.id));
    effect(() => {
      const form = this.legalForm();
      if (form && !this.legalForms().includes(form)) {
        this.legalForm.set('');
      }
    });
  }

  ngOnInit(): void {
    this.tab.set(this.startTab());
    const values = this.counterparty() ?? this.initial();
    this.name.set(values?.name ?? '');
    this.organizationType.set(values?.organizationType ?? 'company');
    this.identificationCode.set(values?.identificationCode ?? '');
    this.counterpartyType.set(
      values?.isSupplier !== undefined && values?.isClient !== undefined
        ? counterpartyTypeOf({ isSupplier: values.isSupplier, isClient: values.isClient })
        : this.supplierOnly()
          ? 'supplier'
          : this.clientOnly()
            ? 'client'
            : '',
    );
    this.deferredPayment.set(!!values?.deferredPaymentDays);
    this.deferredPaymentDays.set(values?.deferredPaymentDays ?? null);
    this.legalForm.set(values?.legalForm ?? '');
    this.sameAsAddress.set(!values?.actualAddress);
    this.actualAddress.set(values?.actualAddress ?? '');
    this.vatPayer.set(values?.vatPayer ?? true);
    this.contactPerson.set(values?.contactPerson ?? '');
    this.phone.set(values?.phone ?? '');
    this.email.set(values?.email ?? '');
    this.address.set(values?.address ?? '');
    this.categoryId.set(values?.categoryId ?? '');
    this.note.set(values?.note ?? '');
    this.status.set(values?.status ?? 'active');
    this.contacts.set(this.counterparty()?.contacts ?? []);
  }

  addContact(): void {
    const contact: CounterpartyContact = {
      firstName: this.contactFirstName().trim(),
      lastName: this.contactLastName().trim(),
      phone: this.contactPhone().trim(),
      position: this.contactPosition().trim() || null,
      email: this.contactEmail().trim() || null,
    };
    if (!contact.firstName || !contact.lastName || !contact.phone) {
      this.contactError.set('Fill in the first name, last name and phone of the contact.');
      return;
    }
    if (!/^\+?[0-9 ()-]{7,20}$/.test(contact.phone)) {
      this.contactError.set('Enter a valid phone number.');
      return;
    }
    if (contact.email && !isValidEmail(contact.email)) {
      this.contactError.set('Enter a valid email address.');
      return;
    }
    this.contacts.update((list) => [...list, contact]);
    this.contactError.set('');
    for (const field of [
      this.contactFirstName,
      this.contactLastName,
      this.contactPhone,
      this.contactPosition,
      this.contactEmail,
    ]) {
      field.set('');
    }
  }

  removeContact(index: number): void {
    this.contacts.update((list) => list.filter((_, i) => i !== index));
  }

  private hasUnaddedContact(): boolean {
    return [
      this.contactFirstName(),
      this.contactLastName(),
      this.contactPhone(),
      this.contactPosition(),
      this.contactEmail(),
    ].some((value) => value.trim());
  }

  private showError(message: string): void {
    this.tab.set('main');
    this.formError.set(message);
  }

  save(): void {
    const code = normalizeCode(this.identificationCode());
    if (!this.name().trim()) {
      this.showError('The counterparty name is required.');
      return;
    }
    const counterpartyType = this.counterpartyType();
    if (!counterpartyType) {
      this.showError('Choose a counterparty role.');
      return;
    }
    const problem = codeProblem(code);
    if (problem) {
      this.showError(problem);
      return;
    }
    if (this.codeOwner.owner()) {
      this.showError('This identification code is already used by another counterparty.');
      return;
    }
    const deferred = this.isClient() && this.deferredPayment();
    if (deferred && this.deferredPaymentInvalid()) {
      this.deferredPaymentTouched.set(true);
      this.showError(this.deferredPaymentError());
      return;
    }
    if (this.email().trim() && !isValidEmail(this.email())) {
      this.emailChecked.set(true);
      this.tab.set('main');
      this.showError('Enter a valid email address.');
      return;
    }
    if (this.hasUnaddedContact()) {
      this.tab.set('contacts');
      this.contactError.set('Add the contact you typed, or clear its fields, before saving.');
      return;
    }
    const payload = {
      name: this.name().trim(),
      organizationType: this.organizationType(),
      identificationCode: code,
      isSupplier: counterpartyType !== 'client',
      isClient: counterpartyType !== 'supplier',
      deferredPaymentDays: deferred ? this.deferredPaymentDays() : null,
      vatPayer: this.vatPayer(),
      contactPerson: this.contactPerson().trim(),
      phone: this.phone().trim(),
      email: this.email().trim(),
      address: this.address().trim(),
      actualAddress: this.sameAsAddress() ? null : this.actualAddress().trim() || null,
      legalForm: this.legalForm() || null,
      categoryId: this.categoryId() || null,
      note: this.note().trim(),
      status: this.status(),
      contacts: this.contacts().map(({ firstName, lastName, phone, position, email }) => ({
        firstName,
        lastName,
        phone,
        position,
        email,
      })),
    };
    const id = this.counterparty()?.id;
    const createWith = this.createWith();
    const request = id
      ? this.counterpartyService.update(id, payload)
      : createWith
        ? createWith(payload)
        : this.counterpartyService.create({ ...payload, source: this.source() });
    this.isSaving.set(true);
    this.formError.set('');
    this.contactError.set('');
    request.subscribe({
      next: (counterparty) => {
        this.isSaving.set(false);
        this.saved.emit(counterparty);
      },
      error: (error: HttpErrorResponse) => {
        this.isSaving.set(false);
        const message = error.error?.message;
        this.formError.set(
          Array.isArray(message)
            ? message.join(', ')
            : typeof message === 'string'
              ? message
              : 'Could not save the counterparty.',
        );
      },
    });
  }
}
