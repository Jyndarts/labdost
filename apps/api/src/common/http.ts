import { BadRequestException, createParamDecorator, ExecutionContext, PipeTransform } from '@nestjs/common';
import { ZodType } from 'zod';

/** Validates a request body against a zod schema; anything unexpected is a 400, never reaches our code. */
export class Zod<T> implements PipeTransform {
  constructor(private schema: ZodType<T>) {}
  transform(value: unknown): T {
    const r = this.schema.safeParse(value);
    if (!r.success) throw new BadRequestException({ error: 'VALIDATION', issues: r.error.issues });
    return r.data;
  }
}

/** Handy access to what the guards attached to the request. */
export const Req = createParamDecorator((key: string | undefined, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest();
  return key ? req[key] : req;
});

/** Postgres error codes we turn into friendly HTTP answers. */
export function pgCode(e: unknown): string | undefined {
  const any = e as { code?: string; cause?: { code?: string } };
  return any?.code ?? any?.cause?.code;
}
export function pgMessage(e: unknown): string {
  const any = e as { message?: string; cause?: { message?: string } };
  return any?.cause?.message ?? any?.message ?? '';
}
