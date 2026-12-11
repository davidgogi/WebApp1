import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RequestReason } from './request-reason.entity.js';
import { ReasonsController } from './reasons.controller.js';
import { ReasonsService } from './reasons.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([RequestReason])],
  controllers: [ReasonsController],
  providers: [ReasonsService],
  exports: [ReasonsService],
})
export class ReasonsSubmodule {}
