import type { Prisma } from "@/generated/prisma/client";

export type AdminAuditAction =
  | "CREATE_OPPORTUNITY"
  | "UPDATE_OPPORTUNITY"
  | "VERIFY_OPPORTUNITY"
  | "PUBLISH_OPPORTUNITY"
  | "ARCHIVE_OPPORTUNITY"
  | "RESTORE_OPPORTUNITY_TO_DRAFT"
  | "CREATE_SOURCE_DOCUMENT"
  | "VERIFY_SOURCE_VERSION"
  | "UPDATE_SOURCE_STATUS"
  | "CREATE_RULE_SET_DRAFT"
  | "CLONE_RULE_SET_DRAFT"
  | "ADD_RULE_CRITERION"
  | "APPROVE_RULE_SET";

export type AdminAuditEntityType =
  | "OPPORTUNITY"
  | "SOURCE_DOCUMENT"
  | "ELIGIBILITY_RULE_SET";

export interface AuditLogInput {
  adminUserId: string;
  action: AdminAuditAction;
  entityType: AdminAuditEntityType;
  entityId: string;
  details?: Prisma.InputJsonValue;
}

/**
 * Appends an immutable admin audit log entry using the provided Prisma client or transaction.
 */
export async function recordAdminAuditLog(
  tx: Prisma.TransactionClient,
  entry: AuditLogInput,
): Promise<void> {
  await tx.adminAuditLog.create({
    data: {
      adminUserId: entry.adminUserId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      details: entry.details,
    },
  });
}
