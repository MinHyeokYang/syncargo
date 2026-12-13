"use client";

import Link from "next/link";
import { useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, ListItem } from "@/components/app/card";
import { ProgressSteps } from "@/components/app/progress-steps";
import { StatusPill } from "@/components/app/status-pill";
import { Timeline, type TimelineEntry } from "@/components/app/timeline";
import type { CaseDetail } from "@syncargo/backend/data";
import type { WorkbookEvidenceRef } from "@syncargo/backend/workbook-data";
import { useDemoState } from "@/lib/demo-state";
import { daysUntil, ddayLabel, formatMD, formatMDW } from "@/lib/date";
import { CASE_KIND_LABEL, NO_CODE_LABEL, OFF_MAIL_SOURCE_LABEL, STAGES, TRADE_TYPE_LABEL } from "@/lib/labels";
import { evidenceHref, reviewHref, shipperHref, type EvidenceFrom } from "@/lib/links";
import type { OffMailInfo } from "@syncargo/backend/types";
import { FlowArrow, FlowTile } from "@/components/app/flow-tile";
import { OffMailDialog } from "./off-mail-dialog";

const offMailTitle = (o: OffMailInfo) => `${o.field} ${o.value}`.trim();

/** W-05 건 상세 (+ W-06 메일 밖 정보 입력 모달) */
export function CaseDetailView({
  detail,
  initialAsOf,
  itemIdByMail,
  userId,
}: {
  detail: CaseDetail;
  initialAsOf: string;
  /** 첨부 "열기"가 원문 보기의 어떤 항목으로 갈지 */
  itemIdByMail: Record<string, string>;
  userId: string;
}) {
  const { case: c, events, attachments, workbook } = detail;
  const { savedOffMail, openReviews } = useDemoState();
  const [dialog, setDialog] = useState<{ open: boolean; editing: OffMailInfo | null }>({ open: false, editing: null });
  const [asOf, setAsOf] = useState(initialAsOf);
  const snapshot = workbook?.snapshots.find((entry) => entry.at === asOf);
  const from: EvidenceFrom | undefined = snapshot ? { kind: "snapshot", at: snapshot.at } : undefined;
  const evidence = snapshot?.evidence ?? workbook?.evidence;
  const showCommonEvidence = evidence && evidence.common.length > 0 &&
    [evidence.status, evidence.need, evidence.next].some((refs) => refs.length === 0);
  const status = snapshot?.status ?? c.status;

  // 메일 밖 정보: 서버 값 + 이번 세션에서 입력·수정한 값
  const offMail = [
    ...Object.values(savedOffMail).filter((o) => o.caseId === c.id && !detail.offMailInfos.some((s) => s.id === o.id)),
    ...detail.offMailInfos.map((o) => savedOffMail[o.id] ?? o),
  ].sort((a, b) => (a.confirmedAt < b.confirmedAt ? 1 : -1));
  const offMailById = new Map(offMail.map((o) => [o.id, o]));

  const openReviewIds = new Set(openReviews.map((r) => r.id));
  const caseLabel = c.code ?? `${c.shipperName} ${CASE_KIND_LABEL[c.kind]}`;
  const stageNo = STAGES.findIndex((s) => s.key === c.stage) + 1;
  const deadline = snapshot ? null : c.nextDeadline;
  const remainingDays = deadline ? daysUntil(deadline.date) : null;
  const urgent = remainingDays !== null && remainingDays >= 0 && remainingDays <= 2;
  const timing = snapshot ? snapshot.dateNote : deadline ? `${deadlineDetail(deadline)} 전` : workbook ? "기한 미확인" : null;

  const edit = (o: OffMailInfo) => setDialog({ open: true, editing: o });
  const editButton = (o: OffMailInfo) => (
    <Button variant="outline" onClick={() => edit(o)}>
      수정
    </Button>
  );

  // 타임라인: 서버 이벤트 + 세션에서 새로 입력한 메일 밖 정보, 오래된 순
  const entries: (TimelineEntry & { at: string })[] = events.map((e) => {
    const off = e.offMailInfoId ? offMailById.get(e.offMailInfoId) : undefined;
    let action: React.ReactNode = null;
    if (e.kind === "issue" && e.reviewItemId) {
      action = openReviewIds.has(e.reviewItemId) ? (
        <Button variant="outline" asChild>
          <Link href={reviewHref("links", e.reviewItemId)}>검토함에서 확인 →</Link>
        </Button>
      ) : (
        <span className="text-[13px] font-semibold text-success">검토 완료</span>
      );
    } else if (off) {
      action = editButton(off);
    } else if (e.workbookRef) {
      action = <Link href={evidenceHref(c, e.workbookRef, from)} className="text-[13px] font-semibold text-primary hover:underline">근거 위치 ↗</Link>;
    } else if (e.extractedItemId) {
      action = (
        <Link href={evidenceHref(c, e.extractedItemId)} className="text-[13px] font-semibold text-primary hover:underline">
          원문 ↗
        </Link>
      );
    }
    return {
      id: e.id,
      at: e.at,
      kind: e.kind,
      label: e.sourceLabel,
      title: off ? offMailTitle(off) : e.title,
      meta: `${formatMD(e.at)}${e.workbookRef && e.at.length > 10 ? " " + e.at.slice(11, 16) : ""} · ${off ? `${OFF_MAIL_SOURCE_LABEL[off.source]} · 직접 입력` : e.actorLabel}`,
      action,
    };
  });
  // 이번 세션에서 새로 입력한 메일 밖 정보는 타임라인에도 바로 보이게
  for (const o of offMail) {
    if (detail.offMailInfos.some((s) => s.id === o.id)) continue;
    entries.push({
      id: o.id,
      at: o.createdAt,
      kind: "off_mail",
      title: offMailTitle(o),
      meta: `${formatMD(o.createdAt)} · ${OFF_MAIL_SOURCE_LABEL[o.source]} · 직접 입력`,
      action: editButton(o),
    });
  }
  entries.sort((a, b) => (a.at < b.at ? -1 : 1));

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {c.code ? (
            <h1 className="font-mono text-[28px] font-semibold text-foreground">{c.code}</h1>
          ) : (
            <h1 className="text-[26px] font-bold text-foreground">
              {NO_CODE_LABEL} <span className="text-muted-foreground">· {CASE_KIND_LABEL[c.kind]}</span>
            </h1>
          )}
          {/* 마감일을 건 번호 옆으로 */}
          {deadline && (
            <span
              className={cn(
                "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-semibold",
                urgent ? "bg-danger-soft text-danger" : "bg-neutral-soft text-neutral",
              )}
            >
              <span className="font-mono">{remainingDays !== null && remainingDays < 0 ? "기한 지남" : ddayLabel(deadline.date)}</span>
              {formatMDW(deadline.date)} {deadline.label}
            </span>
          )}
          <Link href={shipperHref(c.shipperId)} className="text-base font-semibold text-primary hover:underline">
            {c.shipperName} ↗
          </Link>
          <StatusPill status={status} />
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href={evidenceHref(c, null, from)}>{workbook ? "근거 자료 보기" : "원문 보기"}</Link>
          </Button>
          <Button onClick={() => setDialog({ open: true, editing: null })}>+ 메일 밖 정보 입력</Button>
        </div>
      </div>

      {workbook && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>가져온 업무 자료 · 기준 {(snapshot?.at ?? workbook.asOf).slice(0, 10)} {(snapshot?.at ?? workbook.asOf).slice(11, 16)}</span>
          {workbook.snapshots.length > 0 && (
            <select
              aria-label="자료 기준 시점"
              value={asOf}
              onChange={(event) => setAsOf(event.target.value)}
              className="rounded-lg border border-field-border bg-card px-3 py-2 text-foreground"
            >
              <option value="">최신 정리</option>
              {workbook.snapshots.map((entry) => <option key={entry.at} value={entry.at}>{entry.day} {entry.time}</option>)}
            </select>
          )}
        </div>
      )}

      {/* 현재 상황 → 필요한 것 → 다음 행동 순서로 읽히게 */}
      <div className="flex items-stretch gap-2">
        <FlowTile no={1} label="현재 상황" value={snapshot?.summary ?? c.stateSummary}
          sub={workbook ? undefined : c.stateNote}
          evidence={evidence && <CardEvidence caseData={c} from={from} refs={evidence.status} label="현재 상황의 근거" />}
        />
        <FlowArrow />
        <FlowTile
          no={2}
          label="필요한 것"
          value={(snapshot ? snapshot.need : c.need?.title) ?? "지금 필요한 것 없음"}
          sub={workbook ? undefined : c.need?.note || "—"}
          tone={status === "needs_check" ? "red" : "white"}
          evidence={evidence && <CardEvidence caseData={c} from={from} refs={evidence.need} label="필요한 것의 근거" />}
        />
        <FlowArrow />
        <FlowTile
          no={3}
          label="다음 행동"
          value={(snapshot ? snapshot.nextAction : c.nextAction) ?? "—"}
          sub={[`담당 ${c.ownerName}`, timing, workbook && !snapshot ? deadline?.detail ?? (c.stateNote !== "기한 미확인" ? c.stateNote : null) : null].filter(Boolean).join(" · ")}
          tone="blue"
          evidence={evidence && <CardEvidence caseData={c} from={from} refs={evidence.next} label="기한과 다음 행동의 근거" />}
        />
      </div>

      {showCommonEvidence && (
        <Card className="flex flex-col gap-2">
          <CardHeader title="업무 건 공통 근거" />
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {evidence.common.map((item) => (
              <Link key={item.ref} href={evidenceHref(c, item.ref, from)} className="text-primary hover:underline">{item.ref} · {item.label}</Link>
            ))}
          </div>
        </Card>
      )}

      {!snapshot && <Card className="flex flex-col gap-[18px]">
        <CardHeader
          title="진행 단계"
          description={`${TRADE_TYPE_LABEL[c.tradeType]} · ${c.route} · 5단계 중 ${stageNo}단계`}
        />
        <ProgressSteps stage={c.stage} alert={c.status === "needs_check"} done={c.status === "done"} />
      </Card>}

      <div className="flex items-start gap-5">
        <Card className="flex min-w-0 flex-1 flex-col gap-1">
          <CardHeader title="변경 타임라인" description={workbook ? "엑셀에 정리된 변경 기록 · 오래된 순" : "메일과 직접 입력에서 모은 변화 · 오래된 순"} />
          <Timeline entries={snapshot ? entries.filter((entry) =>
            entry.at.length === 10 ? entry.at < snapshot.day : entry.at <= snapshot.at
          ) : entries} />
        </Card>

        <div className="flex w-[400px] shrink-0 flex-col gap-5">
          {workbook && !snapshot && (
            <>
              <Card className="flex flex-col gap-2">
                <CardHeader title="확인할 일" count={workbook.checks.length} />
                {workbook.checks.map((check, index) => (
                  <ListItem key={index} title={check.review?.revisedText ?? check.text} subtitle={[check.category, check.dateNote, check.refs].filter(Boolean).join(" · ")}
                    action={check.reviewId && (
                      <Link className="shrink-0 text-xs font-semibold text-primary hover:underline" href={`${reviewHref(check.review ? "history" : "workbook")}#review-${check.reviewId}`}>
                        {check.review ? (check.review.revisedText ? "수정 확정" : "검토 완료") : "검토 대기"}
                      </Link>
                    )}
                  />
                ))}
              </Card>
              <Card className="flex flex-col gap-2">
                <CardHeader title="서류·첨부 기록" count={workbook.documents.length} />
                {workbook.documents.map((doc) => (
                  <ListItem key={doc.ref} title={doc.label} subtitle={[doc.assessment, doc.ref].filter(Boolean).join(" · ")}
                    action={<Link className="text-sm font-semibold text-primary hover:underline" href={evidenceHref(c, doc.ref)}>근거 위치 ↗</Link>}
                  />
                ))}
              </Card>
            </>
          )}
          {!workbook && <Card className="flex flex-col gap-2">
            <CardHeader title="첨부" count={attachments.length} />
            {attachments.length === 0 && <p className="py-3 text-sm text-muted-foreground">첨부가 없어요.</p>}
            {attachments.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{a.docType}</span>
                  {a.note && (
                    <span className={cn("truncate text-xs", a.note.tone === "danger" ? "text-danger" : "text-muted-foreground")}>
                      {a.note.text}
                    </span>
                  )}
                </div>
                <Link
                  href={evidenceHref(c, itemIdByMail[a.mailId])}
                  title={a.fileName}
                  className="shrink-0 text-[13px] font-semibold text-primary hover:underline"
                >
                  열기 ↗
                </Link>
              </div>
            ))}
          </Card>}

          {!snapshot && <Card className="flex flex-col gap-1">
            <CardHeader
              title="메일 밖 정보"
              description="메일에 없는 정보 · 출처와 함께"
              action={
                <Button variant="outline" onClick={() => setDialog({ open: true, editing: null })}>
                  + 입력
                </Button>
              }
            />
            {offMail.length === 0 && <p className="py-3 text-sm text-muted-foreground">아직 입력한 정보가 없어요.</p>}
            {offMail.map((o) => (
              <ListItem
                key={o.id}
                title={offMailTitle(o)}
                subtitle={`출처 ${OFF_MAIL_SOURCE_LABEL[o.source]} · ${formatMD(o.confirmedAt)} 확인`}
                action={
                  <button onClick={() => edit(o)} className="text-[13px] font-semibold text-primary hover:underline">
                    수정
                  </button>
                }
              />
            ))}
          </Card>}
        </div>
      </div>

      <OffMailDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        caseId={c.id}
        caseLabel={caseLabel}
        editing={dialog.editing}
        userId={userId}
      />
    </>
  );
}

function CardEvidence({ caseData, from, refs, label }: {
  caseData: CaseDetail["case"];
  from?: EvidenceFrom;
  refs: WorkbookEvidenceRef[];
  label: string;
}) {
  return (
    <div className="mt-1 space-y-1 border-t border-border pt-2 text-xs" role="group" aria-label={label}>
      <p className="font-semibold text-muted-foreground">
        {refs.length > 0 ? "판단 근거" : "판단 근거 미지정"}
      </p>
      {refs.map((item) => (
        <Link key={item.ref} href={evidenceHref(caseData, item.ref, from)} className="block break-keep [overflow-wrap:anywhere] text-primary underline-offset-2 hover:underline">
          {item.label} · {item.ref}
          {item.location && <span className="block text-muted-foreground">원문 위치 {item.location}</span>}
        </Link>
      ))}
    </div>
  );
}

/** "11/18 17시 서류 마감" — detail에 시각이 있으면 붙인다 */
function deadlineDetail(d: NonNullable<CaseDetail["case"]["nextDeadline"]>): string {
  const hour = d.detail?.match(/(\d{1,2}시)/)?.[1];
  return `${formatMD(d.date)}${hour ? ` ${hour}` : ""} ${d.label}`;
}
