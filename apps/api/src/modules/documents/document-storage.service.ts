import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export interface StoredFileResult {
  storageKey: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.zip',
]);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
]);

@Injectable()
export class DocumentStorageService {
  private readonly rootDir: string;

  constructor(private readonly configService: ConfigService) {
    this.rootDir = path.resolve(process.cwd(), 'uploads');
  }

  /**
   * Validates file size, extension, and MIME type, then persists the file
   * under an organization-isolated storage directory.
   */
  async saveFile(
    organizationId: string,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  ): Promise<StoredFileResult> {
    if (!file || !file.buffer) {
      throw new BadRequestException('No file provided');
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException('File size exceeds the 25 MB limit');
    }

    const originalName = path.basename(file.originalname || 'document');
    const ext = path.extname(originalName).toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_MIME_TYPES.has(file.mimetype)) {
      throw new BadRequestException(
        'Unsupported file type. Allowed formats: PDF, DOC, DOCX, TXT, PNG, JPG, WEBP, ZIP',
      );
    }

    const safeBase = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniqueName = `${crypto.randomUUID()}_${safeBase}`;
    const storageKey = `${organizationId}/${uniqueName}`;
    const absolutePath = this.resolveStoragePath(storageKey);

    await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.promises.writeFile(absolutePath, file.buffer);

    return {
      storageKey,
      fileName: originalName,
      fileSize: file.size,
      mimeType: file.mimetype || 'application/octet-stream',
    };
  }

  /**
   * Appends/writes a binary chunk for an in-flight chunked upload session.
   * When all chunks (`0 .. totalChunks - 1`) are present, assembles and persists
   * the final file via `saveFile` and cleans up temporary chunk storage.
   */
  async saveChunk(params: {
    organizationId: string;
    uploadId: string;
    chunkIndex: number;
    totalChunks: number;
    dataBase64: string;
    fileName: string;
    mimeType?: string;
  }): Promise<{ completed: boolean; receivedChunks: number; file?: StoredFileResult }> {
    const { organizationId, uploadId, chunkIndex, totalChunks, dataBase64, fileName, mimeType } = params;
    if (chunkIndex < 0 || chunkIndex >= totalChunks) {
      throw new BadRequestException('Invalid chunk index');
    }

    const chunkDir = this.resolveStoragePath(`_chunks/${organizationId}/${uploadId}`);
    await fs.promises.mkdir(chunkDir, { recursive: true });

    const chunkBuffer = Buffer.from(dataBase64, 'base64');
    if (chunkBuffer.length === 0) {
      throw new BadRequestException('Empty chunk payload');
    }

    const chunkPath = path.join(chunkDir, `chunk_${String(chunkIndex).padStart(5, '0')}`);
    await fs.promises.writeFile(chunkPath, chunkBuffer);

    const existingChunks = await fs.promises.readdir(chunkDir);
    if (existingChunks.length < totalChunks) {
      return { completed: false, receivedChunks: existingChunks.length };
    }

    // Verify contiguous chunks 0..totalChunks-1
    const parts: Buffer[] = [];
    let totalSize = 0;
    try {
      for (let i = 0; i < totalChunks; i += 1) {
        const partPath = path.join(chunkDir, `chunk_${String(i).padStart(5, '0')}`);
        if (!fs.existsSync(partPath)) {
          return { completed: false, receivedChunks: existingChunks.length };
        }
        const buf = await fs.promises.readFile(partPath);
        totalSize += buf.length;
        if (totalSize > MAX_FILE_SIZE_BYTES) {
          throw new BadRequestException('File size exceeds the 25 MB limit');
        }
        parts.push(buf);
      }

      const assembled = Buffer.concat(parts);
      const saved = await this.saveFile(organizationId, {
        originalname: fileName,
        mimetype: mimeType || 'application/octet-stream',
        size: assembled.length,
        buffer: assembled,
      });

      return { completed: true, receivedChunks: totalChunks, file: saved };
    } finally {
      await fs.promises.rm(chunkDir, { recursive: true, force: true }).catch(() => null);
    }
  }

  /**
   * Opens a readable stream or reads file bytes for an existing storage key.
   */
  async readFile(storageKey: string): Promise<Buffer> {
    const absolutePath = this.resolveStoragePath(storageKey);
    if (!fs.existsSync(absolutePath)) {
      throw new NotFoundException('Stored document file could not be found');
    }
    return fs.promises.readFile(absolutePath);
  }

  /**
   * Removes a stored file if present on disk.
   */
  async deleteFile(storageKey: string): Promise<void> {
    if (!storageKey || storageKey.startsWith('pending://')) {
      return;
    }
    const absolutePath = this.resolveStoragePath(storageKey);
    if (fs.existsSync(absolutePath)) {
      await fs.promises.unlink(absolutePath).catch(() => null);
    }
  }

  /**
   * Generates a short-lived signed download token (15 min) bound to documentId + organizationId.
   */
  createSignedDownloadToken(documentId: string, organizationId: string, ttlSeconds = 900): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payload = Buffer.from(JSON.stringify({ docId: documentId, orgId: organizationId, exp })).toString(
      'base64url',
    );
    const sig = this.sign(payload);
    return `${payload}.${sig}`;
  }

  /**
   * Verifies a signed download token and returns its documentId and organizationId.
   */
  verifySignedDownloadToken(token: string): { docId: string; orgId: string } {
    const parts = token.split('.');
    const payload = parts[0];
    const signature = parts[1];
    if (parts.length !== 2 || !payload || !signature) {
      throw new UnauthorizedException('Invalid download token');
    }
    const expectedSig = this.sign(payload);
    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);

    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      throw new UnauthorizedException('Invalid download token signature');
    }

    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      docId?: string;
      orgId?: string;
      exp?: number;
    };

    if (!decoded.docId || !decoded.orgId || !decoded.exp || decoded.exp < Date.now() / 1000) {
      throw new UnauthorizedException('Download token has expired');
    }

    return { docId: decoded.docId, orgId: decoded.orgId };
  }

  private sign(payload: string): string {
    const secret = this.configService.get<string>('JWT_SECRET', 'kanoondeck_default_secret_dev');
    return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  }

  private resolveStoragePath(storageKey: string): string {
    const resolved = path.resolve(this.rootDir, storageKey);
    if (!resolved.startsWith(this.rootDir + path.sep)) {
      throw new BadRequestException('Invalid storage path');
    }
    return resolved;
  }
}
