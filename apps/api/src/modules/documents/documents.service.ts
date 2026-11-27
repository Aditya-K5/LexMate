import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, TimelineEventType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  assertCaseInOrg,
  assertClientInOrg,
  assertOrgOwnership,
  mapPrismaKnownError,
  writeAuditLog,
} from '../../common/utils/tenant-helpers';
import { DocumentStorageService } from './document-storage.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { QueryDocumentsDto } from './dto/query-documents.dto';
import { UploadChunkDto } from './dto/upload-chunk.dto';

const DOCUMENT_INCLUDE = {
  case: { select: { id: true, title: true, caseNumber: true } },
  client: { select: { id: true, name: true } },
} satisfies Prisma.DocumentInclude;

export interface UploadedBinaryFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class DocumentsService {
  constructor(
    protected readonly prisma: PrismaService,
    private readonly storage: DocumentStorageService,
  ) {}

  async findAll(organizationId: string, query: QueryDocumentsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.DocumentWhereInput = { organizationId };

    if (query.category && query.category !== 'All') {
      where.category = query.category;
    }
    if (query.caseId) {
      where.caseId = query.caseId;
    }
    if (query.clientId) {
      where.clientId = query.clientId;
    }

    const search = query.search?.trim();
    if (search) {
      where.OR = [
        { fileName: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
        { summary: { contains: search, mode: 'insensitive' } },
        { case: { is: { title: { contains: search, mode: 'insensitive' } } } },
        { client: { is: { name: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    const [total, documents] = await Promise.all([
      this.prisma.document.count({ where }),
      this.prisma.document.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: DOCUMENT_INCLUDE,
      }),
    ]);

    return {
      data: documents,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(organizationId: string, documentId: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: DOCUMENT_INCLUDE,
    });

    const verified = assertOrgOwnership(doc, organizationId, 'Document');
    const downloadToken = this.storage.createSignedDownloadToken(verified.id, organizationId);

    return {
      ...verified,
      downloadToken,
    };
  }

  async uploadFile(
    organizationId: string,
    userId: string,
    file: UploadedBinaryFile,
    dto: CreateDocumentDto,
  ) {
    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }
    if (dto.clientId) {
      await assertClientInOrg(this.prisma, organizationId, dto.clientId);
    }

    const stored = await this.storage.saveFile(organizationId, file);
    return this.persistUploadedDocument(organizationId, userId, stored, dto);
  }

  async uploadChunk(organizationId: string, userId: string, dto: UploadChunkDto) {
    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }
    if (dto.clientId) {
      await assertClientInOrg(this.prisma, organizationId, dto.clientId);
    }

    const chunkResult = await this.storage.saveChunk({
      organizationId,
      uploadId: dto.uploadId,
      chunkIndex: dto.chunkIndex,
      totalChunks: dto.totalChunks,
      dataBase64: dto.dataBase64,
      fileName: dto.fileName,
      mimeType: dto.mimeType,
    });

    if (!chunkResult.completed || !chunkResult.file) {
      return {
        completed: false,
        receivedChunks: chunkResult.receivedChunks,
        totalChunks: dto.totalChunks,
      };
    }

    const document = await this.persistUploadedDocument(organizationId, userId, chunkResult.file, {
      fileName: dto.fileName,
      caseId: dto.caseId,
      clientId: dto.clientId,
      category: dto.category,
      summary: dto.summary,
    });

    return {
      completed: true,
      receivedChunks: dto.totalChunks,
      totalChunks: dto.totalChunks,
      document,
    };
  }

  private async persistUploadedDocument(
    organizationId: string,
    userId: string,
    stored: { storageKey: string; fileName: string; fileSize: number; mimeType: string },
    dto: Pick<CreateDocumentDto, 'caseId' | 'clientId' | 'fileName' | 'category' | 'summary'>,
  ) {
    try {
      const created = await this.prisma.document.create({
        data: {
          organizationId,
          caseId: dto.caseId ?? null,
          clientId: dto.clientId ?? null,
          fileName: dto.fileName?.trim() || stored.fileName,
          fileSize: stored.fileSize,
          mimeType: stored.mimeType,
          storageKey: stored.storageKey,
          category:
            dto.category?.trim() ||
            (dto.caseId ? 'Case Files' : dto.clientId ? 'Client Docs' : 'Templates'),
          summary: dto.summary?.trim() || null,
        },
        include: DOCUMENT_INCLUDE,
      });

      if (created.caseId) {
        await this.prisma.timelineEvent
          .create({
            data: {
              organizationId,
              caseId: created.caseId,
              title: `Document uploaded: ${created.fileName}`,
              description: created.category ?? 'Document attached to case',
              date: new Date(),
              type: TimelineEventType.FILING,
            },
          })
          .catch(() => null);
      }

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'DOCUMENT_UPLOADED',
        entityType: 'Document',
        entityId: created.id,
        details: {
          fileName: created.fileName,
          fileSize: created.fileSize,
          caseId: created.caseId,
          clientId: created.clientId,
        },
      });

      return created;
    } catch (error) {
      await this.storage.deleteFile(stored.storageKey);
      throw mapPrismaKnownError(error, 'Document');
    }
  }

  async createMetadata(organizationId: string, userId: string, dto: CreateDocumentDto) {
    if (!dto.fileName?.trim()) {
      throw new BadRequestException('fileName is required');
    }

    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }
    if (dto.clientId) {
      await assertClientInOrg(this.prisma, organizationId, dto.clientId);
    }

    try {
      const created = await this.prisma.document.create({
        data: {
          organizationId,
          caseId: dto.caseId ?? null,
          clientId: dto.clientId ?? null,
          fileName: dto.fileName.trim(),
          fileSize: dto.fileSize ?? 0,
          mimeType: dto.mimeType?.trim() || 'application/pdf',
          storageKey: dto.storageKey?.trim() || `pending://${organizationId}/${Date.now()}`,
          category: dto.category?.trim() || 'Case Files',
          summary: dto.summary?.trim() || null,
        },
        include: DOCUMENT_INCLUDE,
      });

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'DOCUMENT_CREATED',
        entityType: 'Document',
        entityId: created.id,
        details: { fileName: created.fileName, caseId: created.caseId, clientId: created.clientId },
      });

      return created;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Document');
    }
  }

  async update(organizationId: string, userId: string, documentId: string, dto: UpdateDocumentDto) {
    const existing = await this.prisma.document.findUnique({ where: { id: documentId } });
    assertOrgOwnership(existing, organizationId, 'Document');

    if (dto.caseId) {
      await assertCaseInOrg(this.prisma, organizationId, dto.caseId);
    }
    if (dto.clientId) {
      await assertClientInOrg(this.prisma, organizationId, dto.clientId);
    }

    const data: Prisma.DocumentUpdateInput = {};
    if (dto.fileName !== undefined) data.fileName = dto.fileName.trim();
    if (dto.category !== undefined) data.category = dto.category?.trim() || null;
    if (dto.summary !== undefined) data.summary = dto.summary?.trim() || null;

    if (dto.caseId === null) {
      data.case = { disconnect: true };
    } else if (dto.caseId !== undefined) {
      data.case = { connect: { id: dto.caseId } };
    }

    if (dto.clientId === null) {
      data.client = { disconnect: true };
    } else if (dto.clientId !== undefined) {
      data.client = { connect: { id: dto.clientId } };
    }

    try {
      const updated = await this.prisma.document.update({
        where: { id: documentId },
        data,
        include: DOCUMENT_INCLUDE,
      });

      await writeAuditLog(this.prisma, {
        organizationId,
        userId,
        action: 'DOCUMENT_UPDATED',
        entityType: 'Document',
        entityId: updated.id,
        details: { changes: { ...dto } },
      });

      return updated;
    } catch (error) {
      throw mapPrismaKnownError(error, 'Document');
    }
  }

  async getDownloadFile(organizationId: string, documentId: string) {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    const verified = assertOrgOwnership(doc, organizationId, 'Document');
    const buffer = await this.storage.readFile(verified.storageKey);

    return {
      fileName: verified.fileName,
      mimeType: verified.mimeType,
      buffer,
    };
  }

  async getDownloadFileByToken(documentId: string, token: string) {
    const { docId, orgId } = this.storage.verifySignedDownloadToken(token);
    if (docId !== documentId) {
      throw new BadRequestException('Token does not match requested document');
    }
    return this.getDownloadFile(orgId, documentId);
  }

  async remove(organizationId: string, userId: string, documentId: string) {
    const existing = await this.prisma.document.findUnique({ where: { id: documentId } });
    const verified = assertOrgOwnership(existing, organizationId, 'Document');

    await this.prisma.document.delete({ where: { id: documentId } });
    await this.storage.deleteFile(verified.storageKey);

    await writeAuditLog(this.prisma, {
      organizationId,
      userId,
      action: 'DOCUMENT_DELETED',
      entityType: 'Document',
      entityId: documentId,
      details: { fileName: verified.fileName },
    });

    return { deleted: true, id: documentId };
  }

  getStatus() {
    return { module: 'documents', status: 'ready' };
  }
}
