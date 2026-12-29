import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DB, Db } from '../db/client';
import { AdminAuthController, AdminGuard, AdminLabsController, AdminPlansController } from './admin.controllers';

/** The SUPERADMIN app. Given a database handle that logs in as labdost_admin. */
@Module({})
export class AdminModule {
  static with(db: Db): DynamicModule {
    return {
      module: AdminModule,
      controllers: [AdminAuthController, AdminPlansController, AdminLabsController],
      providers: [{ provide: DB, useValue: db }, { provide: APP_GUARD, useClass: AdminGuard }],
    };
  }
}
