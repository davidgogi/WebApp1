import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { AuthUser } from '../auth/auth-user.js';
import { isValidIban, normalizeIban } from '../common/iban.js';
import { CounterpartyBankAccount } from './counterparty-bank-account.entity.js';
import { Counterparty } from './counterparty.entity.js';
import { BankAccountDto } from './dto/bank-account.dto.js';
import { bankAccountText } from './counterparty-history.js';

export function ibanProblem(iban: string): string | null {
  if (iban.startsWith('GE') && iban.length !== 22) {
    return 'A Georgian account number has 22 characters';
  }
  return isValidIban(iban) ? null : 'The account number is not a valid IBAN, e.g. GE29NB0000000101904917';
}

@Injectable()
export class CounterpartyBankAccountsService {
  constructor(
    @InjectRepository(CounterpartyBankAccount)
    private readonly accountsRepository: Repository<CounterpartyBankAccount>,
    @InjectRepository(Counterparty)
    private readonly counterpartiesRepository: Repository<Counterparty>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser, counterpartyId: string): Promise<CounterpartyBankAccount[]> {
    await this.findCounterparty(actor, counterpartyId);
    return this.accountsRepository.find({
      where: { companyId: actor.companyId!, counterpartyId },
      order: { isMain: 'DESC', createdAt: 'ASC' },
    });
  }

  async usedElsewhere(actor: AuthUser, counterpartyId: string, iban: string): Promise<{ counterparties: string[] }> {
    await this.findCounterparty(actor, counterpartyId);
    const rows = await this.accountsRepository.find({
      where: { companyId: actor.companyId!, iban: normalizeIban(iban), counterpartyId: Not(counterpartyId) },
      relations: { counterparty: true },
    });
    return { counterparties: [...new Set(rows.map((row) => row.counterparty!.name))] };
  }

  async create(actor: AuthUser, counterpartyId: string, dto: BankAccountDto): Promise<CounterpartyBankAccount> {
    const counterparty = await this.findCounterparty(actor, counterpartyId);
    const iban = this.checkedIban(dto.iban);
    await this.assertNotOnCounterparty(actor, counterpartyId, iban);
    const saved = await this.dataSource.transaction(async (manager) => {
      if (dto.isMain) {
        await manager.update(
          CounterpartyBankAccount,
          { companyId: actor.companyId!, counterpartyId, isMain: true },
          { isMain: false },
        );
      }
      return manager.save(
        manager.create(CounterpartyBankAccount, {
          companyId: actor.companyId!,
          counterpartyId,
          iban,
          bankName: dto.bankName ?? null,
          currency: dto.currency,
          note: dto.note ?? null,
          isMain: dto.isMain,
        }),
      );
    });
    await this.audit.record(
      actor,
      'counterparty.bank_account_add',
      `Added bank account ${iban} to counterparty ${counterparty.name}`,
      undefined,
      {
        entityId: counterparty.id,
        source: 'form',
        changes: [
          { field: 'bankAccounts', from: null, to: bankAccountText(saved) },
          ...(saved.isMain ? [{ field: 'mainAccount', from: null, to: saved.iban }] : []),
        ],
      },
    );
    return saved;
  }

  async update(
    actor: AuthUser,
    counterpartyId: string,
    accountId: string,
    dto: BankAccountDto,
  ): Promise<CounterpartyBankAccount> {
    const counterparty = await this.findCounterparty(actor, counterpartyId);
    const account = await this.findAccount(actor, counterpartyId, accountId);
    const iban = this.checkedIban(dto.iban);
    if (iban !== account.iban) {
      await this.assertNotOnCounterparty(actor, counterpartyId, iban);
    }
    const before = { text: bankAccountText(account), isMain: account.isMain, iban: account.iban };
    const saved = await this.dataSource.transaction(async (manager) => {
      if (dto.isMain && !account.isMain) {
        await manager.update(
          CounterpartyBankAccount,
          { companyId: actor.companyId!, counterpartyId, isMain: true },
          { isMain: false },
        );
      }
      Object.assign(account, {
        iban,
        bankName: dto.bankName ?? null,
        currency: dto.currency,
        note: dto.note ?? null,
        isMain: dto.isMain,
      });
      return manager.save(account);
    });
    await this.audit.record(
      actor,
      'counterparty.bank_account_update',
      `Changed bank account ${iban} of counterparty ${counterparty.name}`,
      undefined,
      {
        entityId: counterparty.id,
        source: 'form',
        changes: [
          ...(before.text !== bankAccountText(saved)
            ? [{ field: 'bankAccounts', from: before.text, to: bankAccountText(saved) }]
            : []),
          ...(before.isMain !== saved.isMain
            ? [{ field: 'mainAccount', from: before.isMain ? before.iban : null, to: saved.isMain ? saved.iban : null }]
            : []),
        ],
      },
    );
    return saved;
  }

  async remove(actor: AuthUser, counterpartyId: string, accountId: string): Promise<void> {
    const counterparty = await this.findCounterparty(actor, counterpartyId);
    const account = await this.findAccount(actor, counterpartyId, accountId);
    await this.accountsRepository.delete({ id: account.id, companyId: actor.companyId! });
    await this.audit.record(
      actor,
      'counterparty.bank_account_delete',
      `Deleted bank account ${account.iban} of counterparty ${counterparty.name}`,
      undefined,
      {
        entityId: counterparty.id,
        source: 'form',
        changes: [{ field: 'bankAccounts', from: bankAccountText(account), to: null }],
      },
    );
  }

  private checkedIban(value: string): string {
    const iban = normalizeIban(value);
    const problem = ibanProblem(iban);
    if (problem) {
      throw new BadRequestException(problem);
    }
    return iban;
  }

  private async assertNotOnCounterparty(actor: AuthUser, counterpartyId: string, iban: string): Promise<void> {
    if (await this.accountsRepository.existsBy({ companyId: actor.companyId!, counterpartyId, iban })) {
      throw new ConflictException(`This counterparty already has the account ${iban}`);
    }
  }

  private async findAccount(actor: AuthUser, counterpartyId: string, id: string): Promise<CounterpartyBankAccount> {
    const account = await this.accountsRepository.findOneBy({ id, counterpartyId, companyId: actor.companyId! });
    if (!account) {
      throw new NotFoundException('Bank account not found');
    }
    return account;
  }

  private async findCounterparty(actor: AuthUser, id: string): Promise<Counterparty> {
    const counterparty = await this.counterpartiesRepository.findOneBy({ id, companyId: actor.companyId! });
    if (!counterparty) {
      throw new NotFoundException(`Counterparty ${id} not found`);
    }
    return counterparty;
  }
}
