import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Verifies a record exists and belongs to the calling organization.
 */
export function assertOrgOwnership<T extends { organizationId: string }>(
  record: T | null,
  organizationId: string,
  entityLabel: string,
): T {
  if (!record) {
    throw new NotFoundException(`${entityLabel} not found`);
  }

  if (record.organizationId !== organizationId) {
    throw new ForbiddenException(
      `Access denied: You do not have permission to access ${entityLabel.toLowerCase()}s in another organization`,
    );
  }

  return record;
}

/**
 * Asserts a client exists and belongs to the calling organization.
 */
export async function assertClientInOrg(
  prisma: PrismaService,
  organizationId: string,
  clientId: string,
): Promise<void> {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { organizationId: true },
  });

  assertOrgOwnership(client, organizationId, 'Client');
}

/**
 * Asserts a case exists and belongs to the calling organization.
 */
export async function assertCaseInOrg(
  prisma: PrismaService,
  organizationId: string,
  caseId: string,
): Promise<{ organizationId: string; clientId: string; title: string }> {
  const record = await prisma.case.findUnique({
    where: { id: caseId },
    select: { organizationId: true, clientId: true, title: true },
  });

  return assertOrgOwnership(record, organizationId, 'Case');
}

/**
 * Asserts a user exists and belongs to the calling organization.
 */
export async function assertUserInOrg(
  prisma: PrismaService,
  organizationId: string,
  userId: string,
  label = 'User',
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { organizationId: true },
  });

  assertOrgOwnership(user, organizationId, label);
}

/**
 * Maps common Prisma known errors to clean NestJS HTTP exceptions.
 */
export function mapPrismaKnownError(
  error: unknown,
  entityLabel: string,
  uniqueConflictMessage?: string,
): Error {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      return new ConflictException(
        uniqueConflictMessage ?? `A ${entityLabel.toLowerCase()} with these details already exists`,
      );
    }
    if (error.code === 'P2003') {
      return new BadRequestException(`Invalid related reference for ${entityLabel.toLowerCase()}`);
    }
    if (error.code === 'P2025') {
      return new NotFoundException(`${entityLabel} not found`);
    }
  }

  return error instanceof Error ? error : new Error(`Unexpected ${entityLabel.toLowerCase()} error`);
}

/**
 * Best-effort audit log writer scoped to an organization.
 */
export async function writeAuditLog(
  prisma: PrismaService,
  params: {
    organizationId: string;
    userId?: string;
    action: string;
    entityType: string;
    entityId?: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  await prisma.auditLog
    .create({
      data: {
        organizationId: params.organizationId,
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        details: params.details as Prisma.InputJsonValue | undefined,
      },
    })
    .catch(() => null);
}
