import { MiddlewareConsumer, Module, NestModule, DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DB, Db } from '../db/client';
import { AuthController } from './auth.controller';
import { BrandingController } from './branding.controller';
import { LabAuthGuard, LabResolver } from './guards';
import { OrgController } from './org.controller';
import { SubscriptionController } from './subscription.controller';

/** The LAB app. It is given a database handle that logs in as labdost_app (row-level security applies). */
@Module({})
export class LabModule implements NestModule {
  static with(db: Db): DynamicModule {
    return {
      module: LabModule,
      controllers: [AuthController, OrgController, SubscriptionController, BrandingController],
      providers: [{ provide: DB, useValue: db }, LabResolver, { provide: APP_GUARD, useClass: LabAuthGuard }],
    };
  }
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LabResolver).forRoutes('{*path}');
  }
}
