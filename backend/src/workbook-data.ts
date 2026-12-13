import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Case, CaseEvent, CaseEventKind, CaseStatus, CaseTask, Shipper, TradeType, User } from "./types";

type CaseFields = {
  code: string;
  day: string;
  time?: string | null;
  status: string;
  summary: string;
  need?: string | null;
  nextAction?: string | null;
  dateNote?: string | null;
  refs?: string | null;
  source?: string | null;
};

type WorkflowRow = CaseFields & {
  transport: string;
  stage: string;
  dueDate?: string | null;
  shipper: string;
};

export type WorkbookCheck = {
  code: string;
  category: string;
  text: string;
  ownerRole?: string | null;
  dateNote?: string | null;
  refs?: string | null;
};

export type WorkbookFact = {
  code: string;
  label: string;
  text?: string | null;
  assessment?: string | null;
  refs?: string | null;
};

export type WorkbookDocument = {
  code: string;
  ref: string;
  label: string;
  assessment?: string | null;
  text?: string | null;
  check?: string | null;
  location?: string | null;
  refs?: string | null;
};

export type WorkbookEvent = {
  code: string;
  ref: string;
  day?: string | null;
  time?: string | null;
  category: string;
  actor?: string | null;
  text: string;
  location?: string | null;
  supersedes?: string | null;
};

type WorkbookSource = {
  ref: string;
  category: string;
  code?: string | null;
  day?: string | null;
  label: string;
  note?: string | null;
};

type WorkbookInput = {
  version: 1;
  cases: WorkflowRow[];
  snapshots: CaseFields[];
  checks: WorkbookCheck[];
  facts: WorkbookFact[];
  events: WorkbookEvent[];
  documents: WorkbookDocument[];
  sources: WorkbookSource[];
};

type Decision = "status" | "need" | "next";
type ReferenceSelection = { ref: string; label?: string };
type EvidenceSelections = Partial<Record<Decision, ReferenceSelection[]>>;
type EvidenceOverrides = Record<string, Record<string, EvidenceSelections>>;

export type WorkbookEvidenceRef = { ref: string; label: string; location: string | null };
type DecisionEvidence = Record<Decision, { related: boolean; refs: WorkbookEvidenceRef[] }>;
export type WorkbookSnapshot = Omit<CaseFields, "status"> & { at: string; status: CaseStatus; evidence: DecisionEvidence };
export type WorkbookReviewGroup = {
  code: string;
  shipper: string;
  items: { text: string; refs: WorkbookEvidenceRef[] }[];
};
export type WorkbookCaseInfo = {
  asOf: string;
  source?: string | null;
  evidence: DecisionEvidence;
  snapshots: WorkbookSnapshot[];
  checks: WorkbookCheck[];
  facts: WorkbookFact[];
  events: WorkbookEvent[];
  documents: WorkbookDocument[];
  sources: WorkbookSource[];
};

const STATUSES: Record<string, CaseStatus> = {
  "확인 필요": "needs_check", "답변 대기": "awaiting_reply", "진행 중": "in_progress", "완료": "done",
};
const STAGES: Record<string, Case["stage"]> = {
  "부킹": "booking", "서류": "docs", "선적": "shipping", "도착": "arrival", "정산": "settlement",
};
const EVENT_KINDS: Record<string, CaseEventKind> = {
  "요청": "request", "승인·확인": "confirm", "확인 필요": "issue",
};
const REVIEW_CUE = /불일치|충돌|상충|차이|미확인|확인 불가|미확보|단정할 수 없|명시되지 않/;

function referenceCodes(text?: string | null): string[] {
  return [...new Set(text?.match(/\b[ED]\d+\b/g) ?? [])];
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function at(day: string, time: string | null | undefined) {
  const clock = time?.match(/^\d{2}:\d{2}(?::\d{2})?$/)?.[0];
  return clock ? `${day}T${clock.length === 5 ? `${clock}:00` : clock}+09:00` : day;
}

function tradeType(transport: string): TradeType {
  if (transport.startsWith("항공")) return transport.endsWith("수출") ? "air_export" : "air_import";
  if (transport.startsWith("해상")) return transport.endsWith("수출") ? "sea_export" : "sea_import";
  if (transport === "국내 운송") return "domestic";
  throw new Error(`Unknown transport type: ${transport}`);
}

function groupByCode<T extends { code: string }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.code);
    if (group) group.push(row);
    else groups.set(row.code, [row]);
  }
  return groups;
}

function readWorkbook(): { data: WorkbookInput; overrides: EvidenceOverrides } | null {
  // The imported data may contain business information. Serve it only in the local dev app.
  if (process.env.NODE_ENV !== "development") return null;
  for (const folder of [process.cwd(), resolve(process.cwd(), "..")]) {
    try {
      const path = resolve(folder, ".syncargo-import", "workbook.json");
      const data = JSON.parse(readFileSync(path, "utf8")) as WorkbookInput;
      if (data.version !== 1) throw new Error("Unsupported SynCargo workbook import version");
      const overrides = (() => {
        try {
          return JSON.parse(readFileSync(resolve(folder, ".syncargo-import", "field-evidence.json"), "utf8")) as EvidenceOverrides;
        } catch (error) {
          if (!isMissingFile(error)) throw error;
          return {};
        }
      })();
      return { data, overrides };
    } catch (error) {
      if (!isMissingFile(error)) throw error;
    }
  }
  return null;
}

export function loadWorkbookData(owner: User) {
  const loaded = readWorkbook();
  if (!loaded) return null;
  const { data: input, overrides } = loaded;

  const details = new Map<string, WorkbookCaseInfo>();
  const shippers: Shipper[] = [];
  const cases: Case[] = [];
  const caseTasks: CaseTask[] = [];
  const caseEvents: CaseEvent[] = [];
  const reviews: WorkbookReviewGroup[] = [];
  const snapshots = groupByCode(input.snapshots);
  const checks = groupByCode(input.checks);
  const facts = groupByCode(input.facts);
  const events = groupByCode(input.events);
  const documents = groupByCode(input.documents);

  for (const row of input.cases) {
    const id = row.code;
    const shipperId = `workbook-${id}`;
    const status = STATUSES[row.status];
    const stage = STAGES[row.stage];
    if (!status || !stage || !row.day) throw new Error(`Invalid case status, stage or date: ${id}`);
    const asOf = at(row.day, row.time);
    const trade = tradeType(row.transport);
    const relatedEvents = events.get(id) ?? [];
    const relatedDocs = documents.get(id) ?? [];
    const relatedChecks = checks.get(id) ?? [];
    const references = new Map<string, WorkbookEvidenceRef>(
      relatedEvents.map((event) => [event.ref, { ref: event.ref, label: event.category, location: event.location ?? null }]),
    );
    for (const doc of relatedDocs) references.set(doc.ref, { ref: doc.ref, label: doc.label, location: doc.location ?? null });
    const resolveRefs = (selection: ReferenceSelection[]) => selection.flatMap(({ ref, label }) => {
      const item = references.get(ref);
      return item ? [{ ...item, label: label ?? item.label }] : [];
    });
    const fromIds = (refs?: string | null) => referenceCodes(refs).map((ref) => ({ ref }));
    const decisionEvidence = (fields: CaseFields, key: string): DecisionEvidence => {
      const common = resolveRefs(fromIds(fields.refs));
      const allowed = new Set(common.map((item) => item.ref));
      const selections = overrides[id]?.[key];
      const choice = (field: Decision) => {
        const exact = resolveRefs((selections?.[field] ?? []).filter(({ ref }) => allowed.has(ref)));
        return exact.length ? { related: false, refs: exact } : { related: true, refs: common };
      };
      return { status: choice("status"), need: choice("need"), next: choice("next") };
    };
    if (status !== "done") {
      const items = relatedChecks.flatMap((check) => {
        if (check.category !== "검토 포인트" || !REVIEW_CUE.test(check.text)) return [];
        const refs = resolveRefs(fromIds(check.refs));
        return refs.length > 0 ? [{ text: check.text, refs }] : [];
      });
      if (items.length) reviews.push({ code: id, shipper: row.shipper, items });
    }
    const datedEvents: CaseEvent[] = relatedEvents.flatMap((event) =>
      event.day ? [{
        id: `${id}-${event.ref}`,
        caseId: id,
        kind: EVENT_KINDS[event.category] ?? "reply",
        sourceLabel: event.category,
        workbookRef: event.ref,
        title: event.text,
        actorLabel: event.actor ?? "",
        at: at(event.day, event.time),
        mailId: null,
        extractedItemId: null,
        offMailInfoId: null,
        reviewItemId: null,
      }] : [],
    );
    const latest = datedEvents.at(-1);
    const deadline = row.dueDate ? { label: "확인 기한", date: row.dueDate, detail: row.dateNote ?? null } : null;
    const nextAction = row.nextAction || null;

    shippers.push({
      id: shipperId, companyId: owner.companyId, name: row.shipper || `화주 ${id}`,
      tradeType: trade, route: row.transport, ownerId: owner.id, emailDomains: [],
      memo: "", memoUpdatedAt: null, memoUpdatedBy: null, lastReviewedAt: null, lastChangedAt: asOf,
    });
    cases.push({
      id, code: id, companyId: owner.companyId, kind: trade === "domestic" ? "domestic" : "shipment",
      shipperId, ownerId: owner.id, tradeType: trade, route: row.transport, stage, status,
      stateSummary: row.summary, stateNote: row.dateNote || "기한 미확인", blNo: null, bookingNo: null,
      nextDeadline: deadline, need: row.need ? { title: row.need, note: "" } : null, nextAction,
      latestChange: latest ? { text: latest.title, at: latest.at } : null,
      blocked: status === "needs_check" || status === "awaiting_reply"
        ? { kind: status === "needs_check" ? "check" : "reply", reason: nextAction ?? row.summary, since: row.day }
        : null,
      createdAt: datedEvents[0]?.at ?? asOf, updatedAt: asOf, closedAt: status === "done" ? asOf : null,
    });
    if (nextAction && status !== "done") {
      caseTasks.push({ id: `${id}-next`, caseId: id, ownerId: owner.id, title: nextAction, dueDate: deadline?.date ?? null, done: false });
    }
    caseEvents.push(...datedEvents);
    details.set(id, {
      asOf, source: row.source, evidence: decisionEvidence(row, `latest:${asOf}`),
      snapshots: (snapshots.get(id) ?? []).map((snapshot) => {
        const snapshotAt = at(snapshot.day, snapshot.time);
        return {
          ...snapshot, status: STATUSES[snapshot.status] ?? status, at: snapshotAt,
          evidence: decisionEvidence(snapshot, snapshotAt),
        };
      }),
      checks: relatedChecks,
      facts: facts.get(id) ?? [],
      events: relatedEvents,
      documents: relatedDocs,
      sources: input.sources.filter((source) => source.code === id || (source.ref === row.source && !source.code)),
    });
  }

  return { shippers, cases, caseTasks, caseEvents, details, reviews };
}
