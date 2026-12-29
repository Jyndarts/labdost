import { auditLog } from '../db/schema';
import { Tx } from '../db/client';

export type Actor = { type: 'user' | 'platform_admin' | 'system'; id?: string | null };

/** Writes one line to the append-only history log, inside the caller's transaction. */
export async function audit(
  tx: Tx, tenantId: string, actor: Actor, action: string,
  opts: { entity?: string; entityId?: string; reason?: string; data?: unknown } = {},
) {
  await tx.insert(auditLog).values({
    tenantId, actorType: actor.type, actorId: actor.id ?? null, action,
    entity: opts.entity, entityId: opts.entityId, reason: opts.reason, data: opts.data as object,
  });
}
