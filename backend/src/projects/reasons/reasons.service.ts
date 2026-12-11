import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../../audit/audit.service.js';
import { AuthUser } from '../../auth/auth-user.js';
import { Language, translate } from '../../common/i18n/translate.js';
import { nameKey } from '../../common/name-key.js';
import { CreateReasonDto, ReorderReasonsDto, UpdateReasonDto } from './dto/reason.dto.js';
import { ReasonKind, ReasonStatus, RequestReason } from './request-reason.entity.js';

export interface ReasonView {
  id: string;
  kind: ReasonKind;
  name: string;
  status: ReasonStatus;
  position: number;
  requestCount: number;
}

export const DEFAULT_REASONS: Record<ReasonKind, string[]> = {
  [ReasonKind.REJECTION]: [
    'No free resources for the requested date',
    "The service isn't within the company's line of work",
    "The budget doesn't cover the requested scope",
  ],
  [ReasonKind.LOSS]: ['Chose another company', 'The client cancelled the event', 'No reply from the client'],
};

const KIND_NAMES: Record<ReasonKind, string> = { [ReasonKind.REJECTION]: 'rejection', [ReasonKind.LOSS]: 'loss' };

@Injectable()
export class ReasonsService {
  constructor(
    @InjectRepository(RequestReason) private readonly reasonsRepository: Repository<RequestReason>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(actor: AuthUser, language: Language): Promise<ReasonView[]> {
    await this.ensureDefaults(actor, language);
    const reasons = await this.reasonsRepository.find({
      where: { companyId: actor.companyId! },
      order: { kind: 'ASC', position: 'ASC', createdAt: 'ASC' },
    });
    const counts = await this.usage(actor);
    return reasons.map((reason) => this.toView(reason, counts.get(reason.id) ?? 0));
  }

  async otherUsage(actor: AuthUser): Promise<Record<ReasonKind, number>> {
    const rows: { status: string; count: string }[] = await this.reasonsRepository.query(
      `SELECT status, COUNT(*) AS count FROM project_requests
       WHERE company_id = $1 AND decision_reason_id IS NULL AND decision_reason = 'Other' GROUP BY status`,
      [actor.companyId],
    );
    const count = (status: string) => Number(rows.find((row) => row.status === status)?.count ?? 0);
    return { [ReasonKind.REJECTION]: count('rejected'), [ReasonKind.LOSS]: count('lost') };
  }

  async create(actor: AuthUser, dto: CreateReasonDto, language: Language): Promise<ReasonView> {
    await this.ensureDefaults(actor, language);
    await this.assertNameFree(actor, dto.kind, dto.name);
    const last = await this.reasonsRepository.maximum('position', { companyId: actor.companyId!, kind: dto.kind });
    const saved = await this.reasonsRepository.save(
      this.reasonsRepository.create({
        companyId: actor.companyId!,
        kind: dto.kind,
        name: dto.name,
        status: dto.status ?? ReasonStatus.ACTIVE,
        position: (last ?? 0) + 1,
      }),
    );
    await this.audit.record(actor, 'reason.create', `Added ${KIND_NAMES[dto.kind]} reason "${saved.name}"`);
    return this.toView(saved, 0);
  }

  async update(actor: AuthUser, id: string, dto: UpdateReasonDto): Promise<ReasonView> {
    const reason = await this.find(actor, id);
    const before = { name: reason.name, status: reason.status };
    if (dto.name !== undefined && nameKey(dto.name) !== nameKey(reason.name)) {
      await this.assertNameFree(actor, reason.kind, dto.name);
    }
    if (dto.name !== undefined) reason.name = dto.name;
    if (dto.status !== undefined) reason.status = dto.status;
    const saved = await this.reasonsRepository.save(reason);
    if (before.name !== saved.name || before.status !== saved.status) {
      await this.audit.record(
        actor,
        'reason.update',
        before.name !== saved.name
          ? `Renamed ${KIND_NAMES[saved.kind]} reason "${before.name}" to "${saved.name}"`
          : `Set ${KIND_NAMES[saved.kind]} reason "${saved.name}" ${saved.status}`,
      );
    }
    return this.toView(saved, (await this.usage(actor)).get(saved.id) ?? 0);
  }

  async reorder(actor: AuthUser, dto: ReorderReasonsDto): Promise<void> {
    const reasons = await this.reasonsRepository.find({ where: { companyId: actor.companyId!, kind: dto.kind } });
    const known = new Set(reasons.map((reason) => reason.id));
    if (dto.ids.length !== reasons.length || dto.ids.some((id) => !known.has(id)) || new Set(dto.ids).size !== dto.ids.length) {
      throw new BadRequestException('The list of reasons has changed. Refresh the page and try again');
    }
    await this.dataSource.transaction(async (manager) => {
      for (const [index, id] of dto.ids.entries()) {
        await manager.update(RequestReason, { companyId: actor.companyId!, id }, { position: index + 1 });
      }
    });
  }

  async remove(actor: AuthUser, id: string): Promise<void> {
    const reason = await this.find(actor, id);
    const used = (await this.usage(actor)).get(id) ?? 0;
    if (used) {
      throw new ConflictException(`"${reason.name}" is the reason on ${used} requests. Set it Inactive instead`);
    }
    await this.reasonsRepository.delete({ companyId: actor.companyId!, id });
    await this.audit.record(actor, 'reason.delete', `Deleted ${KIND_NAMES[reason.kind]} reason "${reason.name}"`);
  }

  async usable(actor: AuthUser, id: string, kind: ReasonKind): Promise<RequestReason> {
    const reason = await this.reasonsRepository.findOne({ where: { companyId: actor.companyId!, id } });
    if (!reason || reason.kind !== kind) {
      throw new BadRequestException('Choose the reason');
    }
    if (reason.status !== ReasonStatus.ACTIVE) {
      throw new BadRequestException(`The reason "${reason.name}" is inactive`);
    }
    return reason;
  }

  private async ensureDefaults(actor: AuthUser, language: Language): Promise<void> {
    if (await this.reasonsRepository.exists({ where: { companyId: actor.companyId! } })) {
      return;
    }
    await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`reasons:${actor.companyId}`]);
      if (await manager.exists(RequestReason, { where: { companyId: actor.companyId! } })) {
        return;
      }
      for (const kind of Object.values(ReasonKind)) {
        await manager.save(
          DEFAULT_REASONS[kind].map((name, index) =>
            manager.create(RequestReason, {
              companyId: actor.companyId!,
              kind,
              name: translate(name, language),
              position: index + 1,
            }),
          ),
        );
      }
    });
  }

  private async usage(actor: AuthUser): Promise<Map<string, number>> {
    const rows: { id: string; count: string }[] = await this.reasonsRepository.query(
      `SELECT decision_reason_id AS id, COUNT(*) AS count FROM project_requests
       WHERE company_id = $1 AND decision_reason_id IS NOT NULL GROUP BY decision_reason_id`,
      [actor.companyId],
    );
    return new Map(rows.map((row) => [row.id, Number(row.count)]));
  }

  private async assertNameFree(actor: AuthUser, kind: ReasonKind, name: string): Promise<void> {
    const reasons = await this.reasonsRepository.find({ where: { companyId: actor.companyId!, kind } });
    if (reasons.some((reason) => nameKey(reason.name) === nameKey(name)) || nameKey(name) === nameKey('Other')) {
      throw new ConflictException(`The reason "${name}" already exists`);
    }
  }

  private async find(actor: AuthUser, id: string): Promise<RequestReason> {
    const reason = await this.reasonsRepository.findOne({ where: { companyId: actor.companyId!, id } });
    if (!reason) {
      throw new NotFoundException('Reason not found');
    }
    return reason;
  }

  private toView(reason: RequestReason, requestCount: number): ReasonView {
    return { id: reason.id, kind: reason.kind, name: reason.name, status: reason.status, position: reason.position, requestCount };
  }
}
