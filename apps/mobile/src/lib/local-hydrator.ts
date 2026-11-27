import type {
  LocalDatabase,
  StoredCase,
  StoredClient,
  StoredDocument,
  StoredHearing,
  StoredNotification,
  StoredPayment,
  StoredTask,
} from './local-storage';
import type {
  CaseDetail,
  CaseListItem,
  CaseTimelineEvent,
} from '../services/cases.service';
import type {
  ClientDetail,
  ClientListItem,
} from '../services/clients.service';
import type { HearingItem } from '../services/hearings.service';
import type { TaskItem } from '../services/tasks.service';
import type { PaymentItem } from '../services/payments.service';
import type { DocumentItem } from '../services/documents.service';
import type { NotificationItem } from '../services/notifications.service';

export function toStoredClient(c: ClientListItem): StoredClient {
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email ?? null,
    address: c.address ?? null,
    companyName: c.companyName ?? null,
    notes: c.notes ?? null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export function hydrateClientListItem(db: LocalDatabase, c: StoredClient): ClientListItem {
  const activeCasesCount = Object.values(db.cases).filter(
    (k) => k.clientId === c.id && k.status !== 'ARCHIVED',
  ).length;
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email ?? null,
    address: c.address ?? null,
    companyName: c.companyName ?? null,
    notes: c.notes ?? null,
    activeCasesCount,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export function hydrateClientDetail(db: LocalDatabase, c: StoredClient): ClientDetail {
  const cases = Object.values(db.cases)
    .filter((k) => k.clientId === c.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((k) => ({
      id: k.id,
      title: k.title,
      caseNumber: k.caseNumber,
      court: k.court,
      status: k.status,
      nextHearingDate: k.nextHearingDate ?? null,
      createdAt: k.createdAt,
    }));

  const documents = Object.values(db.documents)
    .filter((d) => d.clientId === c.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((d) => ({
      id: d.id,
      fileName: d.fileName,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      category: d.category ?? null,
      caseId: d.caseId ?? null,
      createdAt: d.createdAt,
    }));

  const payments = Object.values(db.payments)
    .filter((p) => p.clientId === c.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((p) => {
      const k = p.caseId ? db.cases[p.caseId] : undefined;
      return {
        id: p.id,
        caseId: p.caseId ?? null,
        amount: p.amount,
        paidAmount: p.paidAmount,
        currency: p.currency,
        status: p.status,
        dueDate: p.dueDate ?? null,
        paidAt: p.paidAt ?? null,
        invoiceNumber: p.invoiceNumber ?? null,
        createdAt: p.createdAt,
        case: k
          ? { id: k.id, title: k.title, caseNumber: k.caseNumber }
          : p.caseTitleFallback
            ? { id: p.caseId ?? '', title: p.caseTitleFallback, caseNumber: p.caseNumberFallback ?? '' }
            : null,
      };
    });

  const totalFee = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const totalPaid = payments.reduce((sum, p) => sum + (p.paidAmount || 0), 0);

  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email ?? null,
    address: c.address ?? null,
    companyName: c.companyName ?? null,
    notes: c.notes ?? null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    cases,
    documents,
    payments,
    financialSummary: {
      totalFee,
      totalPaid,
      totalDue: Math.max(0, totalFee - totalPaid),
      currency: payments[0]?.currency ?? 'INR',
    },
  };
}

export function toStoredCase(c: CaseListItem, defaultOrgId: string): StoredCase {
  return {
    id: c.id,
    organizationId: c.organizationId !== defaultOrgId ? c.organizationId : undefined,
    clientId: c.clientId,
    caseNumber: c.caseNumber,
    caseType: c.caseType,
    court: c.court,
    judge: c.judge ?? null,
    status: c.status,
    title: c.title,
    summary: c.summary ?? null,
    nextHearingDate: c.nextHearingDate ?? null,
    assignedLawyerId: c.assignedLawyerId ?? null,
    assignedLawyerName: c.assignedLawyer?.name ?? null,
    clientNameFallback: c.client?.name,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export function hydrateCaseListItem(db: LocalDatabase, c: StoredCase): CaseListItem {
  const client = db.clients[c.clientId];
  return {
    id: c.id,
    organizationId: c.organizationId ?? db.defaultOrgId,
    clientId: c.clientId,
    caseNumber: c.caseNumber,
    caseType: c.caseType,
    court: c.court,
    judge: c.judge ?? null,
    status: c.status,
    title: c.title,
    summary: c.summary ?? null,
    nextHearingDate: c.nextHearingDate ?? null,
    assignedLawyerId: c.assignedLawyerId ?? null,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    client: client
      ? {
          id: client.id,
          name: client.name,
          email: client.email ?? null,
          phone: client.phone,
        }
      : {
          id: c.clientId,
          name: c.clientNameFallback || 'Client',
        },
    assignedLawyer:
      c.assignedLawyerId && c.assignedLawyerName
        ? { id: c.assignedLawyerId, name: c.assignedLawyerName }
        : null,
  };
}

export function hydrateCaseDetail(db: LocalDatabase, c: StoredCase): CaseDetail {
  const base = hydrateCaseListItem(db, c);
  const client = db.clients[c.clientId];

  const hearings = Object.values(db.hearings)
    .filter((h) => h.caseId === c.id)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .map((h) => ({
      id: h.id,
      title: h.title,
      court: h.court,
      courtroom: h.courtroom ?? null,
      judge: h.judge ?? null,
      date: h.date,
      status: h.status,
      purpose: h.purpose ?? null,
      outcome: h.outcome ?? null,
    }));

  const documents = Object.values(db.documents)
    .filter((d) => d.caseId === c.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((d) => ({
      id: d.id,
      fileName: d.fileName,
      mimeType: d.mimeType,
      fileSize: d.fileSize,
      category: d.category ?? null,
      createdAt: d.createdAt,
    }));

  const tasks = Object.values(db.tasks)
    .filter((t) => t.caseId === c.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description ?? null,
      dueDate: t.dueDate ?? null,
      priority: t.priority,
      status: t.status,
      createdAt: t.createdAt,
    }));

  const payments = Object.values(db.payments).filter((p) => p.caseId === c.id);
  const totalFee = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  const paid = payments.reduce((sum, p) => sum + (p.paidAmount || 0), 0);

  const storedEvents = Object.values(db.timelineEvents)
    .filter((ev) => ev.caseId === c.id)
    .map((ev) => ({
      id: ev.id,
      title: ev.title,
      description: ev.description ?? null,
      date: ev.date,
      type: ev.type,
    }));

  const timelineEvents: CaseTimelineEvent[] = [
    ...(storedEvents.length === 0
      ? [
          {
            id: `tl_case_${c.id}`,
            title: 'Case Registered',
            description: `${c.caseType} · ${c.court}`,
            date: c.createdAt,
            type: 'NOTE' as const,
          },
        ]
      : storedEvents),
    ...documents.map((d) => ({
      id: `tl_doc_${d.id}`,
      title: `Document uploaded: ${d.fileName}`,
      description: d.category ?? 'Case document',
      date: d.createdAt,
      type: 'FILING' as const,
    })),
    ...hearings.map((h) => ({
      id: `tl_hr_${h.id}`,
      title: h.title,
      description: h.purpose ?? h.court,
      date: h.date,
      type: 'HEARING' as const,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  return {
    ...base,
    client: {
      ...base.client,
      companyName: client?.companyName ?? null,
      address: client?.address ?? null,
    },
    assignedLawyer:
      c.assignedLawyerId && c.assignedLawyerName
        ? { id: c.assignedLawyerId, name: c.assignedLawyerName, email: '' }
        : null,
    hearings,
    documents,
    tasks,
    timelineEvents,
    financials: {
      totalFee,
      paid,
      pending: Math.max(0, totalFee - paid),
      currency: payments[0]?.currency ?? 'INR',
      paymentCount: payments.length,
    },
  };
}

export function toStoredHearing(h: HearingItem, defaultOrgId: string): StoredHearing {
  return {
    id: h.id,
    organizationId: h.organizationId !== defaultOrgId ? h.organizationId : undefined,
    caseId: h.caseId,
    title: h.title,
    court: h.court,
    courtroom: h.courtroom ?? null,
    judge: h.judge ?? null,
    date: h.date,
    status: h.status,
    purpose: h.purpose ?? null,
    outcome: h.outcome ?? null,
    nextHearingDate: h.nextHearingDate ?? null,
    caseTitleFallback: h.case?.title,
    caseNumberFallback: h.case?.caseNumber,
    caseTypeFallback: h.case?.caseType,
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
  };
}

export function hydrateHearingItem(db: LocalDatabase, h: StoredHearing): HearingItem {
  const k = db.cases[h.caseId];
  const client = k ? db.clients[k.clientId] : undefined;
  return {
    id: h.id,
    organizationId: h.organizationId ?? db.defaultOrgId,
    caseId: h.caseId,
    title: h.title,
    court: h.court,
    courtroom: h.courtroom ?? null,
    judge: h.judge ?? null,
    date: h.date,
    status: h.status,
    purpose: h.purpose ?? null,
    outcome: h.outcome ?? null,
    nextHearingDate: h.nextHearingDate ?? null,
    createdAt: h.createdAt,
    updatedAt: h.updatedAt,
    case: k
      ? {
          id: k.id,
          title: k.title,
          caseNumber: k.caseNumber,
          caseType: k.caseType,
          client: client ? { id: client.id, name: client.name, phone: client.phone } : null,
        }
      : {
          id: h.caseId,
          title: h.caseTitleFallback || 'Case',
          caseNumber: h.caseNumberFallback || '',
          caseType: h.caseTypeFallback || '',
          client: null,
        },
  };
}

export function toStoredTask(t: TaskItem, defaultOrgId: string): StoredTask {
  return {
    id: t.id,
    organizationId: t.organizationId !== defaultOrgId ? t.organizationId : undefined,
    caseId: t.caseId ?? null,
    assignedToId: t.assignedToId ?? null,
    assignedToName: t.assignedTo?.name ?? null,
    title: t.title,
    description: t.description ?? null,
    dueDate: t.dueDate ?? null,
    priority: t.priority,
    status: t.status,
    caseTitleFallback: t.case?.title,
    caseNumberFallback: t.case?.caseNumber,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

export function hydrateTaskItem(db: LocalDatabase, t: StoredTask): TaskItem {
  const k = t.caseId ? db.cases[t.caseId] : undefined;
  return {
    id: t.id,
    organizationId: t.organizationId ?? db.defaultOrgId,
    caseId: t.caseId ?? null,
    assignedToId: t.assignedToId ?? null,
    title: t.title,
    description: t.description ?? null,
    dueDate: t.dueDate ?? null,
    priority: t.priority,
    status: t.status,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
    case: k
      ? { id: k.id, title: k.title, caseNumber: k.caseNumber }
      : t.caseId && t.caseTitleFallback
        ? { id: t.caseId, title: t.caseTitleFallback, caseNumber: t.caseNumberFallback ?? '' }
        : null,
    assignedTo:
      t.assignedToId && t.assignedToName
        ? { id: t.assignedToId, name: t.assignedToName, email: '' }
        : null,
  };
}

export function toStoredPayment(p: PaymentItem, defaultOrgId: string): StoredPayment {
  return {
    id: p.id,
    organizationId: p.organizationId !== defaultOrgId ? p.organizationId : undefined,
    clientId: p.clientId,
    caseId: p.caseId ?? null,
    amount: p.amount,
    paidAmount: p.paidAmount,
    currency: p.currency,
    status: p.status,
    dueDate: p.dueDate ?? null,
    paidAt: p.paidAt ?? null,
    invoiceNumber: p.invoiceNumber ?? null,
    clientNameFallback: p.client?.name,
    caseTitleFallback: p.case?.title,
    caseNumberFallback: p.case?.caseNumber,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export function hydratePaymentItem(db: LocalDatabase, p: StoredPayment): PaymentItem {
  const client = db.clients[p.clientId];
  const k = p.caseId ? db.cases[p.caseId] : undefined;
  return {
    id: p.id,
    organizationId: p.organizationId ?? db.defaultOrgId,
    clientId: p.clientId,
    caseId: p.caseId ?? null,
    amount: p.amount,
    paidAmount: p.paidAmount,
    currency: p.currency,
    status: p.status,
    dueDate: p.dueDate ?? null,
    paidAt: p.paidAt ?? null,
    invoiceNumber: p.invoiceNumber ?? null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    client: client
      ? {
          id: client.id,
          name: client.name,
          email: client.email ?? null,
          phone: client.phone,
        }
      : {
          id: p.clientId,
          name: p.clientNameFallback || 'Client',
        },
    case: k
      ? { id: k.id, title: k.title, caseNumber: k.caseNumber }
      : p.caseId && p.caseTitleFallback
        ? { id: p.caseId, title: p.caseTitleFallback, caseNumber: p.caseNumberFallback ?? '' }
        : null,
  };
}

export function toStoredDocument(d: DocumentItem, defaultOrgId: string, existingLocalUri?: string): StoredDocument {
  return {
    id: d.id,
    organizationId: d.organizationId !== defaultOrgId ? d.organizationId : undefined,
    caseId: d.caseId ?? null,
    clientId: d.clientId ?? null,
    fileName: d.fileName,
    fileSize: d.fileSize,
    mimeType: d.mimeType,
    storageKey: d.storageKey,
    category: d.category ?? null,
    summary: d.summary ?? null,
    localUri: d.localUri ?? existingLocalUri,
    caseTitleFallback: d.case?.title,
    caseNumberFallback: d.case?.caseNumber,
    clientNameFallback: d.client?.name,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

export function hydrateDocumentItem(db: LocalDatabase, d: StoredDocument): DocumentItem {
  const k = d.caseId ? db.cases[d.caseId] : undefined;
  const client = d.clientId ? db.clients[d.clientId] : undefined;
  return {
    id: d.id,
    organizationId: d.organizationId ?? db.defaultOrgId,
    caseId: d.caseId ?? null,
    clientId: d.clientId ?? null,
    fileName: d.fileName,
    fileSize: d.fileSize,
    mimeType: d.mimeType,
    storageKey: d.storageKey,
    category: d.category ?? null,
    summary: d.summary ?? null,
    localUri: d.localUri,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    case: k
      ? { id: k.id, title: k.title, caseNumber: k.caseNumber }
      : d.caseId && d.caseTitleFallback
        ? { id: d.caseId, title: d.caseTitleFallback, caseNumber: d.caseNumberFallback ?? '' }
        : null,
    client: client
      ? { id: client.id, name: client.name }
      : d.clientId && d.clientNameFallback
        ? { id: d.clientId, name: d.clientNameFallback }
        : null,
  };
}

export function toStoredNotification(n: NotificationItem, defaultOrgId: string): StoredNotification {
  return {
    id: n.id,
    organizationId: n.organizationId !== defaultOrgId ? n.organizationId : undefined,
    userId: n.userId ?? null,
    type: n.type,
    title: n.title,
    body: n.body,
    entityType: n.entityType ?? null,
    entityId: n.entityId ?? null,
    isRead: n.isRead,
    readAt: n.readAt ?? null,
    scheduledFor: n.scheduledFor ?? null,
    createdAt: n.createdAt,
  };
}

export function hydrateNotificationItem(db: LocalDatabase, n: StoredNotification): NotificationItem {
  return {
    id: n.id,
    organizationId: n.organizationId ?? db.defaultOrgId,
    userId: n.userId ?? null,
    type: n.type,
    title: n.title,
    body: n.body,
    entityType: n.entityType ?? null,
    entityId: n.entityId ?? null,
    isRead: n.isRead,
    readAt: n.readAt ?? null,
    scheduledFor: n.scheduledFor ?? null,
    createdAt: n.createdAt,
  };
}
