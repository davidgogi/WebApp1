import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectType } from './project-type.entity.js';
import { ProjectTypesController } from './project-types.controller.js';
import { ProjectTypesService } from './project-types.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ProjectType])],
  controllers: [ProjectTypesController],
  providers: [ProjectTypesService],
  exports: [ProjectTypesService],
})
export class ProjectTypesSubmodule {}
