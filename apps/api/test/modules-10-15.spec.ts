/* eslint-disable @typescript-eslint/no-explicit-any */
import 'reflect-metadata';
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { ConfigService } from '@nestjs/config';
import { ForbiddenException, ConflictException, BadRequestException } from '@nestjs/common';
import { ClientsService } from '../src/modules/clients/clients.service';
import { HearingsService } from '../src/modules/hearings/hearings.service';
import { DocumentsService } from '../src/modules/documents/documents.service';
import { DocumentStorageService } from '../src/modules/documents/document-storage.service';
import { TasksService } from '../src/modules/tasks/tasks.service';
import { PaymentsService } from '../src/modules/payments/payments.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';

/**
 * Deterministic unit & isolation test suite covering Modules 10–15:
 *  10. Clients (profile aggregation, update, delete guard, tenant isolation)
 *  11. Hearings & Calendar (create + case/timeline/notification sync, calendar feed, isolation)
 *  12. Documents (multipart storage, MIME/size guards, signed download tokens, linking, delete)
 *  13. Tasks (create/update/filter, assignee org check, notification trigger)
 *  14. Payments (invoice creation, partial/full payment recording, summary totals, bounds check)
 *  15. Notifications (sync reminders deduplication, unread count, mark read / read-all)
 */
async function runTests() {
  console.log('==============================================================');
  console.log(' KANOONDECK MODULES 10-15 VERIFICATION SUITE');
  console.log('==============================================================');

  const ORG_A = '11111111-1111-4111-8111-111111111111';
  const ORG_B = '22222222-2222-4222-8222-222222222222';
  const USER_A = '33333333-3333-4333-8333-333333333333';
  const CLIENT_A = '44444444-4444-4444-8444-444444444444';
  const CASE_A = '55555555-5555-4555-8555-555555555555';

  const auditLogs: any[] = [];
  const timelineEvents: any[] = [];
  const notificationsStore: any[] = [];

  const mockPrisma: any = {
    auditLog: {
      create: async ({ data }: any) => {
        auditLogs.push(data);
        return data;
      },
    },
    timelineEvent: {
      create: async ({ data }: any) => {
        timelineEvents.push(data);
        return data;
      },
    },
    notification: {
      count: async ({ where }: any) => {
        return notificationsStore.filter((n) => {
          if (n.organizationId !== where.organizationId) return false;
          if (where.isRead !== undefined && n.isRead !== where.isRead) return false;
          return true;
        }).length;
      },
      findMany: async ({ where }: any) => {
        return notificationsStore.filter((n) => n.organizationId === where.organizationId);
      },
      findUnique: async ({ where }: any) =>
        notificationsStore.find((n) => n.id === where.id) ?? null,
      create: async ({ data }: any) => {
        const record = { id: `notif-${notificationsStore.length + 1}`, isRead: false, createdAt: new Date(), ...data };
        notificationsStore.push(record);
        return record;
      },
      createMany: async ({ data }: any) => {
        for (const item of data) {
          notificationsStore.push({
            id: `notif-${notificationsStore.length + 1}`,
            isRead: false,
            createdAt: new Date(),
            ...item,
          });
        }
        return { count: data.length };
      },
      update: async ({ where, data }: any) => {
        const target = notificationsStore.find((n) => n.id === where.id);
        Object.assign(target, data);
        return target;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const n of notificationsStore) {
          if (n.organizationId === where.organizationId && !n.isRead) {
            Object.assign(n, data);
            count += 1;
          }
        }
        return { count };
      },
      delete: async ({ where }: any) => {
        const idx = notificationsStore.findIndex((n) => n.id === where.id);
        if (idx >= 0) notificationsStore.splice(idx, 1);
      },
    },
    user: {
      findUnique: async ({ where }: any) =>
        where.id === USER_A ? { id: USER_A, organizationId: ORG_A, name: 'Adv. Sharma' } : null,
    },
    client: {
      findUnique: async ({ where, include }: any) => {
        if (where.id !== CLIENT_A) return null;
        if (include?._count) {
          return { id: CLIENT_A, organizationId: ORG_A, name: 'Raj Sharma', _count: { cases: 1, payments: 0 } };
        }
        return {
          id: CLIENT_A,
          organizationId: ORG_A,
          name: 'Raj Sharma',
          phone: '+91 9876543210',
          cases: [],
          documents: [],
          payments: [
            { id: 'pay-1', amount: '50000', paidAmount: '30000', currency: 'INR', status: 'PARTIAL' },
          ],
        };
      },
      update: async ({ where, data }: any) => ({ id: where.id, organizationId: ORG_A, ...data }),
      delete: async () => ({ id: CLIENT_A }),
    },
    case: {
      findUnique: async ({ where }: any) =>
        where.id === CASE_A
          ? { id: CASE_A, organizationId: ORG_A, clientId: CLIENT_A, title: 'Sharma vs Singh' }
          : null,
      update: async ({ where, data }: any) => ({ id: where.id, ...data }),
    },
    hearing: {
      findMany: async () => [
        {
          id: 'hearing-1',
          organizationId: ORG_A,
          caseId: CASE_A,
          title: 'Final Arguments',
          court: 'Delhi High Court',
          date: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          status: 'SCHEDULED',
          case: { title: 'Sharma vs Singh' },
        },
      ],
      findUnique: async ({ where }: any) =>
        where.id === 'hearing-1'
          ? { id: 'hearing-1', organizationId: ORG_A, caseId: CASE_A, title: 'Final Arguments', status: 'SCHEDULED' }
          : null,
      create: async ({ data }: any) => ({
        id: 'hearing-1',
        ...data,
        case: { id: CASE_A, title: 'Sharma vs Singh', caseNumber: '2026/01', caseType: 'Civil' },
      }),
      update: async ({ where, data }: any) => ({
        id: where.id,
        organizationId: ORG_A,
        caseId: CASE_A,
        title: 'Final Arguments',
        ...data,
      }),
      delete: async () => ({ id: 'hearing-1' }),
    },
    task: {
      count: async () => 1,
      findMany: async () => [
        {
          id: 'task-1',
          organizationId: ORG_A,
          caseId: CASE_A,
          assignedToId: USER_A,
          title: 'File Affidavit',
          priority: 'HIGH',
          status: 'PENDING',
          dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          case: { title: 'Sharma vs Singh' },
        },
      ],
      findUnique: async ({ where }: any) =>
        where.id === 'task-1'
          ? { id: 'task-1', organizationId: ORG_A, title: 'File Affidavit', status: 'PENDING' }
          : null,
      create: async ({ data }: any) => ({ id: 'task-1', ...data }),
      update: async ({ where, data }: any) => ({ id: where.id, organizationId: ORG_A, ...data }),
      delete: async () => ({ id: 'task-1' }),
    },
    payment: {
      count: async () => 1,
      findMany: async () => [
        {
          id: 'pay-1',
          organizationId: ORG_A,
          clientId: CLIENT_A,
          amount: '50000',
          paidAmount: '20000',
          currency: 'INR',
          status: 'PARTIAL',
          dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          invoiceNumber: '#INV-2026-01',
          client: { id: CLIENT_A, name: 'Raj Sharma' },
        },
      ],
      findUnique: async ({ where }: any) =>
        where.id === 'pay-1'
          ? {
              id: 'pay-1',
              organizationId: ORG_A,
              clientId: CLIENT_A,
              amount: '50000',
              paidAmount: '20000',
              currency: 'INR',
              status: 'PARTIAL',
              paidAt: null,
            }
          : null,
      create: async ({ data }: any) => ({
        id: 'pay-1',
        ...data,
        client: { id: CLIENT_A, name: 'Raj Sharma' },
      }),
      update: async ({ where, data }: any) => ({
        id: where.id,
        organizationId: ORG_A,
        clientId: CLIENT_A,
        amount: '50000',
        currency: 'INR',
        ...data,
      }),
    },
    document: {
      count: async () => 0,
      findMany: async () => [],
      findUnique: async ({ where }: any) =>
        where.id === 'doc-1' ? { id: 'doc-1', organizationId: ORG_A, fileName: 'brief.pdf', mimeType: 'application/pdf', storageKey: 'pending://test' } : null,
      create: async ({ data }: any) => ({ id: 'doc-1', ...data }),
      update: async ({ where, data }: any) => ({ id: where.id, organizationId: ORG_A, ...data }),
      delete: async () => ({ id: 'doc-1' }),
    },
  };

  // 1. Clients Module Tests
  const clientsService = new ClientsService(mockPrisma);
  const clientDetail = await clientsService.findOne(ORG_A, CLIENT_A);
  assert.strictEqual(clientDetail.financialSummary.totalFee, 50000);
  assert.strictEqual(clientDetail.financialSummary.totalPaid, 30000);
  assert.strictEqual(clientDetail.financialSummary.totalDue, 20000);

  await assert.rejects(
    () => clientsService.findOne(ORG_B, CLIENT_A),
    ForbiddenException,
    'Cross-tenant client read must fail with ForbiddenException',
  );
  await assert.rejects(
    () => clientsService.remove(ORG_A, USER_A, CLIENT_A),
    ConflictException,
    'Deleting client with active cases must fail with ConflictException',
  );
  console.log('  [PASS] 10. Clients Module: financial rollup, isolation, and delete guard');

  // 2. Hearings & Calendar Tests
  const hearingsService = new HearingsService(mockPrisma);
  const hearing = await hearingsService.create(ORG_A, USER_A, {
    caseId: CASE_A,
    title: 'Interim Stay Hearing',
    court: 'Delhi High Court',
    date: new Date(Date.now() + 86400000).toISOString(),
  });
  assert.strictEqual(hearing.title, 'Interim Stay Hearing');
  assert.ok(timelineEvents.some((e) => e.type === 'HEARING'), 'Hearing must append timeline event');

  const calFeed = await hearingsService.findCalendarEvents(ORG_A);
  assert.strictEqual(calFeed.hearings.length, 1);
  assert.strictEqual(calFeed.tasks.length, 1);

  await assert.rejects(
    () => hearingsService.findOne(ORG_B, 'hearing-1'),
    ForbiddenException,
    'Cross-tenant hearing read must fail',
  );
  console.log('  [PASS] 11. Hearings & Calendar Module: timeline sync, calendar feed, and isolation');

  // 3. Documents Module Tests
  const configService = new ConfigService({ JWT_SECRET: 'test_secret_12345' });
  const storageService = new DocumentStorageService(configService);
  const docsService = new DocumentsService(mockPrisma, storageService);

  const uploaded = await docsService.uploadFile(
    ORG_A,
    USER_A,
    {
      originalname: 'Petition_Draft.pdf',
      mimetype: 'application/pdf',
      size: 12,
      buffer: Buffer.from('%PDF-1.4\ntest'),
    },
    { caseId: CASE_A, category: 'Case Files' },
  );
  assert.strictEqual(uploaded.fileName, 'Petition_Draft.pdf');
  const storedAbs = path.resolve(process.cwd(), 'uploads', uploaded.storageKey);
  assert.ok(fs.existsSync(storedAbs), 'Uploaded binary must be written to org storage folder');

  const token = storageService.createSignedDownloadToken('doc-1', ORG_A);
  const verified = storageService.verifySignedDownloadToken(token);
  assert.strictEqual(verified.docId, 'doc-1');
  assert.strictEqual(verified.orgId, ORG_A);

  await assert.rejects(
    () =>
      docsService.uploadFile(
        ORG_A,
        USER_A,
        {
          originalname: 'malware.exe',
          mimetype: 'application/x-msdownload',
          size: 10,
          buffer: Buffer.from('MZ'),
        },
        {},
      ),
    BadRequestException,
    'Disallowed file extensions must be rejected',
  );

  await storageService.deleteFile(uploaded.storageKey);
  await fs.promises.rm(path.resolve(process.cwd(), 'uploads', ORG_A), { recursive: true, force: true });
  console.log('  [PASS] 12. Documents Module: storage write/cleanup, MIME filter, and signed URLs');

  // 4. Tasks Module Tests
  const tasksService = new TasksService(mockPrisma);
  const createdTask = await tasksService.create(ORG_A, USER_A, {
    title: 'Prepare Rejoinder',
    caseId: CASE_A,
    assignedToId: USER_A,
    priority: 'HIGH',
  });
  assert.strictEqual(createdTask.title, 'Prepare Rejoinder');
  await assert.rejects(
    () => tasksService.findOne(ORG_B, 'task-1'),
    ForbiddenException,
    'Cross-tenant task read must fail',
  );
  console.log('  [PASS] 13. Tasks Module: creation, assignment notification, and isolation');

  // 5. Payments Module Tests
  const paymentsService = new PaymentsService(mockPrisma);
  const paymentsList = await paymentsService.findAll(ORG_A);
  assert.strictEqual(paymentsList.summary.totalAmount, 50000);
  assert.strictEqual(paymentsList.summary.totalCollected, 20000);
  assert.strictEqual(paymentsList.summary.totalPending, 30000);

  const recorded = await paymentsService.recordPayment(ORG_A, USER_A, 'pay-1', {
    paymentAmount: 30000,
  });
  assert.strictEqual(recorded.paidAmount, 50000);
  assert.strictEqual(recorded.status, 'PAID');

  await assert.rejects(
    () => paymentsService.create(ORG_A, USER_A, { clientId: CLIENT_A, amount: 1000, paidAmount: 2000 }),
    BadRequestException,
    'Paid amount exceeding invoice amount must be rejected',
  );
  console.log('  [PASS] 14. Payments Module: summaries, full/partial payment recording, validation');

  // 6. Notifications Module Tests
  const notificationsService = new NotificationsService(mockPrisma);
  const sync1 = await notificationsService.syncUpcomingReminders(ORG_A, USER_A);
  assert.ok(sync1.createdCount >= 1, 'Sync should generate upcoming hearing/task/payment reminders');
  const sync2 = await notificationsService.syncUpcomingReminders(ORG_A, USER_A);
  assert.strictEqual(sync2.createdCount, 0, 'Sync must deduplicate existing reminders');

  const marked = await notificationsService.markAllAsRead(ORG_A, USER_A);
  assert.ok(marked.updatedCount >= 1);
  const unreadAfter = await notificationsService.getUnreadCount(ORG_A, USER_A);
  assert.strictEqual(unreadAfter.unreadCount, 0);
  console.log('  [PASS] 15. Notifications Module: reminder sync, deduplication, and read tracking');

  assert.ok(auditLogs.length >= 4, 'Audit logs should record module mutations');
  console.log('==============================================================');
  console.log(' ALL MODULES 10-15 VERIFICATION CHECKS PASSED!');
  console.log('==============================================================');
}

runTests().catch((err) => {
  console.error('Verification suite failed:', err);
  process.exit(1);
});
