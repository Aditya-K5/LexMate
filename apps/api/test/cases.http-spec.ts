/* eslint-disable @typescript-eslint/no-explicit-any */
import 'reflect-metadata';
import * as path from 'path';
import * as fs from 'fs';

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath) && typeof (process as any).loadEnvFile === 'function') {
  (process as any).loadEnvFile(envPath);
}

import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module';
import { ValidationPipe } from '@nestjs/common';
import { HttpExceptionFilter } from '../dist/common/filters/http-exception.filter';
import { TransformInterceptor } from '../dist/common/interceptors/transform.interceptor';
import { PrismaService } from '../dist/prisma/prisma.service';

/**
 * Phase 6 acceptance coverage for the Cases module:
 *  - authentication is required
 *  - create/read/update payloads are validated
 *  - cases are always scoped to the authenticated organization
 *  - a second organization can neither read nor mutate foreign cases
 *  - client association is rejected across tenant boundaries
 *  - search and status filtering behave as the mobile client expects
 */
async function runCasesApiTest() {
  console.log('==============================================================');
  console.log(' KANOONDECK PHASE 6: CASES API VERIFICATION SUITE');
  console.log('==============================================================');

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new TransformInterceptor());

  await app.listen(0);
  const server = app.getHttpServer();
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 4011;
  const baseUrl = `http://localhost:${port}/api/v1`;

  const prisma = app.get(PrismaService);
  const createdOrgs: string[] = [];
  const stamp = Date.now();
  const password = 'Password2026!';

  const call = async (method: string, path: string, token: string | null, body?: unknown) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, body: json };
  };

  const registerOrg = async (label: string) => {
    const res = await call('POST', '/auth/register', null, {
      email: `cases.${label}.${stamp}@kanoondecktest.com`,
      password,
      name: `Advocate ${label}`,
      organizationName: `${label} Chambers`,
    });

    if (res.status !== 201) {
      throw new Error(`Failed to register org "${label}": ${res.status}`);
    }

    const orgId = res.body.data.organization.id;
    createdOrgs.push(orgId);
    return { token: res.body.data.tokens.accessToken as string, orgId };
  };

  const cleanupOrg = async (orgId: string) => {
    await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
    await prisma.document.deleteMany({ where: { case: { organizationId: orgId } } });
    await prisma.task.deleteMany({ where: { case: { organizationId: orgId } } });
    await prisma.timelineEvent.deleteMany({ where: { case: { organizationId: orgId } } });
    await prisma.hearing.deleteMany({ where: { case: { organizationId: orgId } } });
    await prisma.payment.deleteMany({ where: { case: { organizationId: orgId } } });
    await prisma.case.deleteMany({ where: { organizationId: orgId } });
    await prisma.client.deleteMany({ where: { organizationId: orgId } });
    await prisma.session.deleteMany({ where: { user: { organizationId: orgId } } });
    await prisma.user.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.deleteMany({ where: { id: orgId } });
  };

  let checks = 0;
  const assert = (condition: unknown, message: string) => {
    if (!condition) {
      throw new Error(`Assertion failed: ${message}`);
    }
    checks += 1;
    console.log(`   PASS  ${message}`);
  };

  /**
   * The Cases list endpoint returns `{ data, meta }` from the service, which the
   * TransformInterceptor then wraps in `{ success, data, timestamp }`. So on the
   * wire a list response is `body.data.data` / `body.data.meta`. The mobile
   * client unwraps the envelope once and reads `response.data`, so the helpers
   * below mirror exactly what `casesService.list()` receives.
   */
  const listOf = (res: { body: any }): any[] => {
    const inner = res.body?.data;
    if (Array.isArray(inner)) {
      return inner;
    }
    if (Array.isArray(inner?.data)) {
      return inner.data;
    }
    throw new Error(`Unexpected list payload: ${JSON.stringify(res.body)}`);
  };

  const metaOf = (res: { body: any }): any => res.body?.data?.meta ?? res.body?.meta;

  try {
    // ---------------------------------------------------------------------
    console.log('\n[1/12] Authentication: unauthenticated access to cases is blocked');
    const noAuthList = await call('GET', '/cases', null);
    assert(noAuthList.status === 401, 'GET /cases without a token returns 401');

    const noAuthCreate = await call('POST', '/cases', null, {});
    assert(noAuthCreate.status === 401, 'POST /cases without a token returns 401');

    // ---------------------------------------------------------------------
    console.log('\n[2/12] Setup: two isolated organizations, each with a client');
    const orgA = await registerOrg('Alpha');
    const orgB = await registerOrg('Beta');
    console.log(`   Org A = ${orgA.orgId}`);
    console.log(`   Org B = ${orgB.orgId}`);

    const clientA = await call('POST', '/clients', orgA.token, {
      name: 'Raj Sharma',
      phone: '+91 90000 00001',
    });
    if (clientA.status !== 201) {
      throw new Error(`Client creation failed: ${clientA.status}`);
    }
    const clientAId = clientA.body.data.id as string;

    const clientB = await call('POST', '/clients', orgB.token, {
      name: 'Priya Nair',
      phone: '+91 90000 00002',
    });
    const clientBId = clientB.body.data.id as string;

    assert(Boolean(clientAId) && Boolean(clientBId), 'Each organization created its own client');

    // ---------------------------------------------------------------------
    console.log('\n[3/12] Validation: malformed case payloads are rejected with 400');
    const missingFields = await call('POST', '/cases', orgA.token, { title: 'No client' });
    assert(missingFields.status === 400, 'Create without required fields returns 400');

    const badUuid = await call('POST', '/cases', orgA.token, {
      clientId: 'not-a-uuid',
      caseNumber: 'BAD/1',
      caseType: 'Civil Suit',
      court: 'District Court',
      title: 'Bad client reference',
    });
    assert(badUuid.status === 400, 'Create with a non-UUID clientId returns 400');

    const shortTitle = await call('POST', '/cases', orgA.token, {
      clientId: clientAId,
      caseNumber: 'VAL/1',
      caseType: 'Civil Suit',
      court: 'District Court',
      title: 'ab',
    });
    assert(shortTitle.status === 400, 'Create with a title under 3 characters returns 400');

    const badStatus = await call('POST', '/cases', orgA.token, {
      clientId: clientAId,
      caseNumber: 'VAL/2',
      caseType: 'Civil Suit',
      court: 'District Court',
      title: 'Bad status case',
      status: 'NOT_A_STATUS',
    });
    assert(badStatus.status === 400, 'Create with an unknown status returns 400');

    const badDate = await call('POST', '/cases', orgA.token, {
      clientId: clientAId,
      caseNumber: 'VAL/3',
      caseType: 'Civil Suit',
      court: 'District Court',
      title: 'Bad hearing date case',
      nextHearingDate: 'not-a-date',
    });
    assert(badDate.status === 400, 'Create with an invalid nextHearingDate returns 400');

    const badId = await call('GET', '/cases/not-a-uuid', orgA.token);
    assert(badId.status === 400, 'GET /cases/:id with a non-UUID id returns 400');

    // ---------------------------------------------------------------------
    console.log('\n[4/12] Create: a valid case is persisted and returned');
    const created = await call('POST', '/cases', orgA.token, {
      clientId: clientAId,
      caseNumber: '2026/00042',
      caseType: 'Civil Suit',
      court: 'District Court, Wardha',
      judge: 'Justice Verma',
      title: 'Sharma vs Singh',
      summary: 'Property boundary dispute pending before the district court.',
      status: 'ACTIVE',
      nextHearingDate: '2026-10-24',
    });

    if (created.status !== 201) {
      throw new Error(`Case creation failed: ${created.status} ${JSON.stringify(created.body)}`);
    }

    const caseId = created.body.data.id as string;
    assert(created.body.data.title === 'Sharma vs Singh', 'Created case echoes the title');
    assert(
      created.body.data.organizationId === orgA.orgId,
      'Created case is bound to the calling organization',
    );
    assert(created.body.data.client?.id === clientAId, 'Created case embeds the client relation');
    assert(
      typeof created.body.data.nextHearingDate === 'string' &&
        created.body.data.nextHearingDate.startsWith('2026-10-24'),
      'nextHearingDate is stored and returned',
    );

    // ---------------------------------------------------------------------
    console.log('\n[5/12] Tenant isolation: Org B cannot see Org A cases in the list');
    const listB = await call('GET', '/cases', orgB.token);
    if (listB.status !== 200) {
      throw new Error(`GET /cases failed: ${listB.status} ${JSON.stringify(listB.body)}`);
    }
    const orgBCases = listOf(listB);
    const listBIds = orgBCases.map((c) => c.id);
    assert(!listBIds.includes(caseId), 'Org A case is absent from Org B case list');
    assert(
      orgBCases.every((c) => c.organizationId === orgB.orgId),
      'Every listed case belongs to the requesting organization',
    );

    // ---------------------------------------------------------------------
    console.log('\n[6/12] Tenant isolation: Org B cannot read or mutate Org A case by ID');
    const readCross = await call('GET', `/cases/${caseId}`, orgB.token);
    assert(
      readCross.status === 404 || readCross.status === 403,
      `GET /cases/:id across tenants is blocked (got ${readCross.status})`,
    );

    const patchCross = await call('PATCH', `/cases/${caseId}`, orgB.token, {
      title: 'Hijacked by Org B',
    });
    assert(
      patchCross.status === 404 || patchCross.status === 403,
      `PATCH /cases/:id across tenants is blocked (got ${patchCross.status})`,
    );

    const stillOriginal = await call('GET', `/cases/${caseId}`, orgA.token);
    assert(
      stillOriginal.body?.data?.title === 'Sharma vs Singh',
      'Cross-tenant PATCH did not modify the record',
    );

    // ---------------------------------------------------------------------
    console.log('\n[7/12] Client association: cross-tenant clientId is rejected');
    const foreignClient = await call('POST', '/cases', orgB.token, {
      clientId: clientAId,
      caseNumber: 'X/1',
      caseType: 'Criminal',
      court: 'High Court',
      title: 'Foreign client case',
    });
    assert(
      foreignClient.status === 403 || foreignClient.status === 404,
      `Creating a case with another org's client is blocked (got ${foreignClient.status})`,
    );

    const ownCaseForB = await call('POST', '/cases', orgB.token, {
      clientId: clientBId,
      caseNumber: 'B/1',
      caseType: 'Criminal',
      court: 'High Court',
      title: 'Org B own case',
    });
    const ownCaseBId = ownCaseForB.body?.data?.id as string;
    const foreignReparent = await call('PATCH', `/cases/${ownCaseBId}`, orgB.token, {
      clientId: clientAId,
    });
    assert(
      foreignReparent.status === 403 || foreignReparent.status === 404,
      `Reassigning a case to another org client is blocked (got ${foreignReparent.status})`,
    );

    // ---------------------------------------------------------------------
    console.log('\n[8/12] Duplicate case number within an organization conflicts');
    const duplicate = await call('POST', '/cases', orgA.token, {
      clientId: clientAId,
      caseNumber: '2026/00042',
      caseType: 'Civil Suit',
      court: 'District Court',
      title: 'Duplicate number case',
    });
    assert(duplicate.status === 409, `Duplicate case number returns 409 (got ${duplicate.status})`);

    // ---------------------------------------------------------------------
    console.log('\n[9/12] Read: detail payload powers every Case Details tab');
    const detail = await call('GET', `/cases/${caseId}`, orgA.token);
    if (detail.status !== 200) {
      throw new Error(`Detail fetch failed: ${detail.status}`);
    }
    const d = detail.body.data;
    assert(Array.isArray(d.hearings), 'Detail includes a hearings array for the Timeline tab');
    assert(Array.isArray(d.documents), 'Detail includes a documents array for the Documents tab');
    assert(Array.isArray(d.tasks), 'Detail includes a tasks array for the Tasks tab');
    assert(Array.isArray(d.timelineEvents), 'Detail includes timelineEvents for the timeline feed');
    assert(
      d.financials && typeof d.financials.totalFee === 'number',
      'Detail includes the financials summary block',
    );
    assert(
      typeof d.summary === 'string' && d.summary.length > 0,
      'Detail returns the case summary text',
    );
    assert(d.court === 'District Court, Wardha', 'Detail returns court information');
    assert(d.caseNumber === '2026/00042', 'Detail returns the case number');

    // ---------------------------------------------------------------------
    console.log('\n[10/12] Search and status filtering');
    await call('POST', '/cases', orgA.token, {
      clientId: clientAId,
      caseNumber: '2026/00043',
      caseType: 'Criminal',
      court: 'High Court, Nagpur',
      title: 'Nair vs Corporation',
      status: 'PENDING',
    });

    const bySearch = await call('GET', '/cases?search=Nair', orgA.token);
    const searchResults = listOf(bySearch);
    assert(
      searchResults.length >= 1 && searchResults.every((c) => /nair/i.test(c.title)),
      'Search by title returns only matching cases',
    );

    const byCaseNumber = await call('GET', '/cases?search=2026%2F00042', orgA.token);
    assert(
      listOf(byCaseNumber).some((c) => c.caseNumber === '2026/00042'),
      'Search by case number matches',
    );

    const byCourt = await call('GET', '/cases?search=High%20Court', orgA.token);
    assert(listOf(byCourt).length >= 1, 'Search by court matches');

    const byClient = await call('GET', '/cases?search=Sharma', orgA.token);
    assert(listOf(byClient).length >= 1, 'Search matches via the related client name');

    const active = await call('GET', '/cases?status=ACTIVE', orgA.token);
    assert(
      listOf(active).every((c) => c.status === 'ACTIVE'),
      'status=ACTIVE filter returns only active cases',
    );

    const pending = await call('GET', '/cases?status=PENDING', orgA.token);
    const pendingCases = listOf(pending);
    assert(
      pendingCases.every((c) => c.status === 'PENDING'),
      'status=PENDING filter returns only pending cases',
    );
    assert(
      !pendingCases.some((c) => c.id === caseId),
      'Filtered result excludes cases in other statuses',
    );

    const badStatusFilter = await call('GET', '/cases?status=NOPE', orgA.token);
    assert(badStatusFilter.status === 400, 'An invalid status filter is rejected with 400');

    const paginated = await call('GET', '/cases?page=1&limit=1', orgA.token);
    const meta = metaOf(paginated);
    assert(
      meta && meta.limit === 1 && listOf(paginated).length === 1,
      'Pagination metadata and page size are honoured',
    );
    assert(
      typeof meta.total === 'number' && meta.total >= 2,
      'Pagination reports the organization total',
    );

    // ---------------------------------------------------------------------
    console.log('\n[11/12] Update: edits persist and status transitions are validated');
    const patched = await call('PATCH', `/cases/${caseId}`, orgA.token, {
      title: 'Sharma vs Singh (Amended)',
      status: 'DISPOSED',
      nextHearingDate: null,
    });

    if (patched.status !== 200) {
      throw new Error(`Case update failed: ${patched.status} ${JSON.stringify(patched.body)}`);
    }
    assert(patched.body.data.title === 'Sharma vs Singh (Amended)', 'PATCH updates the case title');
    assert(patched.body.data.status === 'DISPOSED', 'PATCH updates the case status');
    assert(
      patched.body.data.nextHearingDate === null,
      'PATCH with null clears the next hearing date',
    );

    const reread = await call('GET', `/cases/${caseId}`, orgA.token);
    assert(
      reread.body.data.title === 'Sharma vs Singh (Amended)' &&
        reread.body.data.status === 'DISPOSED' &&
        reread.body.data.nextHearingDate === null,
      'Updates persist across a fresh read',
    );

    const invalidPatch = await call('PATCH', `/cases/${caseId}`, orgA.token, { status: 'BOGUS' });
    assert(invalidPatch.status === 400, 'PATCH with an invalid status returns 400');

    const emptyPatch = await call('PATCH', `/cases/${caseId}`, orgA.token, { title: '' });
    assert(emptyPatch.status === 400, 'PATCH with an empty required field returns 400');

    const missingCase = await call('GET', `/cases/${crypto.randomUUID()}`, orgA.token);
    assert(missingCase.status === 404, 'GET for a non-existent case returns 404');

    const patchMissing = await call('PATCH', `/cases/${crypto.randomUUID()}`, orgA.token, {
      title: 'Ghost case update',
    });
    assert(patchMissing.status === 404, 'PATCH for a non-existent case returns 404');

    const previewNext = await call('GET', '/cases/next-number', orgB.token);
    const currentYear = new Date().getFullYear();
    assert(
      previewNext.status === 200 &&
        typeof previewNext.body?.data?.caseNumber === 'string' &&
        previewNext.body.data.caseNumber.startsWith(`${currentYear}-`),
      'GET /cases/next-number returns a YYYY-NNN formatted auto case number',
    );
    const autoCreated = await call('POST', '/cases', orgB.token, {
      clientId: clientBId,
      caseType: 'Writ Petition',
      court: 'High Court',
      title: 'Auto Numbered Case',
    });
    assert(
      autoCreated.status === 201 &&
        autoCreated.body?.data?.caseNumber === previewNext.body?.data?.caseNumber,
      'POST /cases without caseNumber auto-generates the expected sequential YYYY-NNN number',
    );
    const previewAfter = await call('GET', '/cases/next-number', orgB.token);
    const prevSeq = Number.parseInt(String(previewNext.body?.data?.caseNumber).split('-')[1], 10);
    const nextSeq = Number.parseInt(String(previewAfter.body?.data?.caseNumber).split('-')[1], 10);
    assert(
      previewAfter.status === 200 && nextSeq === prevSeq + 1,
      'Subsequent auto case number increments by +1',
    );

    // Bidirectional Case <-> Calendar Hearing sync & Case Deletion
    const syncCaseRes = await call('POST', '/cases', orgA.token, {
      clientId: clientAId,
      caseType: 'Civil Revision',
      court: 'District Court',
      title: 'Sync Hearing Verification',
      nextHearingDate: '2026-12-20T10:00:00.000Z',
    });
    const syncCaseId = syncCaseRes.body?.data?.id as string;
    const syncHearings = syncCaseRes.body?.data?.hearings as Array<{ id: string; date: string; status: string }>;
    assert(
      syncCaseRes.status === 201 && Array.isArray(syncHearings) && syncHearings.length === 1,
      'POST /cases returns auto-created Calendar hearing when nextHearingDate is provided',
    );

    const calAfterCreate = await call(
      'GET',
      '/hearings/calendar?fromDate=2026-12-19T00:00:00.000Z&toDate=2026-12-21T23:59:59.999Z',
      orgA.token,
    );
    assert(
      calAfterCreate.status === 200 &&
        calAfterCreate.body?.data?.hearings?.some((h: { caseId: string }) => h.caseId === syncCaseId),
      'Auto-created case hearing appears in Calendar feed',
    );

    const rescheduledCase = await call('PATCH', `/cases/${syncCaseId}`, orgA.token, {
      nextHearingDate: '2026-12-22',
    });
    assert(
      rescheduledCase.status === 200 &&
        String(rescheduledCase.body?.data?.hearings?.[0]?.date ?? '').startsWith('2026-12-22'),
      'PATCH /cases/:id with YYYY-MM-DD moves the linked Calendar hearing',
    );

    const hearingId = syncHearings[0].id;
    const hearingPatch = await call('PATCH', `/hearings/${hearingId}`, orgA.token, {
      date: '2026-12-24T11:30:00.000Z',
    });
    const rereadAfterHearingMove = await call('GET', `/cases/${syncCaseId}`, orgA.token);
    assert(
      hearingPatch.status === 200 &&
        String(rereadAfterHearingMove.body?.data?.nextHearingDate ?? '').startsWith('2026-12-24'),
      'PATCH /hearings/:id updates parent Case.nextHearingDate',
    );

    const hearingDelete = await call('DELETE', `/hearings/${hearingId}`, orgA.token);
    const rereadAfterHearingDelete = await call('GET', `/cases/${syncCaseId}`, orgA.token);
    assert(
      hearingDelete.status === 200 && rereadAfterHearingDelete.body?.data?.nextHearingDate === null,
      'DELETE /hearings/:id clears Case.nextHearingDate when no scheduled hearings remain',
    );

    const crossOrgDeleteCase = await call('DELETE', `/cases/${syncCaseId}`, orgB.token);
    assert(crossOrgDeleteCase.status === 403, 'Cross-org DELETE /cases/:id is rejected with 403');

    const deleteSyncCase = await call('DELETE', `/cases/${syncCaseId}`, orgA.token);
    assert(
      deleteSyncCase.status === 200 && deleteSyncCase.body?.data?.deleted === true,
      'DELETE /cases/:id removes the case in the caller org',
    );
    const afterDeleteRead = await call('GET', `/cases/${syncCaseId}`, orgA.token);
    assert(afterDeleteRead.status === 404, 'Deleted case returns 404 on subsequent GET');

    // ---------------------------------------------------------------------
    console.log('\n[12/12] Response envelope matches what the mobile client parses');
    assert(
      listB.body.success === true && Array.isArray(listOf(listB)) && Boolean(metaOf(listB)),
      'List responses use the { success, data: { data, meta } } envelope',
    );
    assert(
      detail.body.success === true && typeof detail.body.timestamp === 'string',
      'Detail responses carry success and timestamp',
    );
    assert(
      detail.body.data && Array.isArray(detail.body.data.hearings) && !('success' in detail.body.data),
      'Single-resource payloads are unwrapped exactly once by the mobile client',
    );

    console.log('\n==============================================================');
    console.log(` ALL ${checks} CASES API CHECKS PASSED!`);
    console.log('==============================================================\n');
  } catch (error) {
    console.error('\n❌ Cases API test failed:', error);
    process.exitCode = 1;
  } finally {
    for (const orgId of createdOrgs) {
      await cleanupOrg(orgId).catch(() => undefined);
    }
    console.log('🧹 Cleaned up Cases API test artifacts from PostgreSQL.');
    await app.close();
  }
}

runCasesApiTest();
