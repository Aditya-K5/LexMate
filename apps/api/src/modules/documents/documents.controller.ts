import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Permission } from '@kanoondeck/types';
import { DocumentsService, UploadedBinaryFile } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { QueryDocumentsDto } from './dto/query-documents.dto';
import { UploadChunkDto } from './dto/upload-chunk.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import { CurrentTenant } from '../auth/decorators/current-tenant.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';

interface BinaryResponse {
  setHeader(name: string, value: string): void;
  send(body: Buffer): void;
}

@Controller('documents')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @RequirePermissions(Permission.DOCUMENT_READ)
  @Get()
  async findAll(@CurrentTenant() organizationId: string, @Query() query: QueryDocumentsDto) {
    return this.documentsService.findAll(organizationId, query);
  }

  @Public()
  @Get('status')
  getStatus() {
    return this.documentsService.getStatus();
  }

  @RequirePermissions(Permission.DOCUMENT_READ)
  @Get(':id')
  async findOne(
    @CurrentTenant() organizationId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.documentsService.findOne(organizationId, id);
  }

  /**
   * Supports either a standard JWT Bearer header (handled via JwtAuthGuard when no token query)
   * or a short-lived signed download token (`?token=...`) for mobile viewers/downloaders.
   */
  @Public()
  @Get(':id/download')
  async download(
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Query('token') token: string | undefined,
    @Res() res: BinaryResponse,
  ) {
    if (!token) {
      throw new UnauthorizedException('A signed download token is required');
    }

    const file = await this.documentsService.getDownloadFileByToken(id, token);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.fileName)}"`);
    res.send(file.buffer);
  }

  @RequirePermissions(Permission.DOCUMENT_CREATE)
  @Post('upload')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async upload(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @UploadedFile() file: UploadedBinaryFile,
    @Body() dto: CreateDocumentDto,
  ) {
    return this.documentsService.uploadFile(organizationId, userId, file, dto);
  }

  @RequirePermissions(Permission.DOCUMENT_CREATE)
  @Post('upload-chunk')
  @HttpCode(HttpStatus.OK)
  async uploadChunk(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UploadChunkDto,
  ) {
    return this.documentsService.uploadChunk(organizationId, userId, dto);
  }

  @RequirePermissions(Permission.DOCUMENT_CREATE)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createMetadata(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateDocumentDto,
  ) {
    return this.documentsService.createMetadata(organizationId, userId, dto);
  }

  @RequirePermissions(Permission.DOCUMENT_CREATE)
  @Patch(':id')
  async update(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
    @Body() dto: UpdateDocumentDto,
  ) {
    return this.documentsService.update(organizationId, userId, id, dto);
  }

  @RequirePermissions(Permission.DOCUMENT_DELETE)
  @Delete(':id')
  async remove(
    @CurrentTenant() organizationId: string,
    @CurrentUser('id') userId: string,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.BAD_REQUEST })) id: string,
  ) {
    return this.documentsService.remove(organizationId, userId, id);
  }
}
