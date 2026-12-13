"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Card, CardHeader } from "@/components/app/card";
import { Pill } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { WorkbookReviewGroup, WorkbookReviewItem } from "@syncargo/backend/workbook-data";
import type { WorkbookReviewRecord } from "@syncargo/backend/workbook-review-store";
import { caseHref, evidenceHref } from "@/lib/links";
import { submitWorkbookReview } from "./workbook-actions";

const REVIEW_TIME = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short",
});

function ReviewEvidence({ code, refs }: { code: string; refs: WorkbookReviewItem["refs"] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {refs.map((ref) => (
        <Link key={ref.ref} href={evidenceHref({ id: code, code }, ref.ref, { kind: "review" })} className="text-xs font-semibold text-primary hover:underline">
          {ref.ref} · {ref.label}
        </Link>
      ))}
    </div>
  );
}

function WorkbookReviewRow({ code, item }: { code: string; item: WorkbookReviewItem }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.text);
  const [error, submit, pending] = useActionState(submitWorkbookReview, null);
  return (
    <li id={`review-${item.id}`} className="flex scroll-mt-24 flex-col gap-2 py-3 text-sm">
      <p>{item.text}</p>
      <ReviewEvidence code={code} refs={item.refs} />
      <form action={submit} className="flex flex-col gap-2">
        <input type="hidden" name="id" value={item.id} />
        <input type="hidden" name="operation" value={editing ? "revise" : "confirm"} />
        {editing && (
          <label className="flex flex-col gap-1 font-medium">
            수정할 검토 결과
            <Textarea name="revisedText" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={3000} required rows={3} />
          </label>
        )}
        {error && <p role="alert" className="text-xs font-medium text-danger">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" type="submit" disabled={pending}>
            {pending ? "저장 중" : editing ? "수정 후 확정" : "확인 완료"}
          </Button>
          <Button size="sm" type="button" variant="outline" disabled={pending} onClick={() => {
            setDraft(item.text);
            setEditing(!editing);
          }}>
            {editing ? "취소" : "수정"}
          </Button>
        </div>
      </form>
    </li>
  );
}

export function WorkbookReview({ groups }: { groups: WorkbookReviewGroup[] }) {
  return (
    <div className="flex flex-col gap-4">
      {groups.length === 0 && <Card className="text-sm text-muted-foreground">검토가 필요한 업무 항목이 없어요.</Card>}
      {groups.map((group) => (
        <Card key={group.code} className="flex flex-col gap-2">
          <CardHeader
            title={`${group.code} · ${group.shipper}`}
            count={group.items.length}
            action={<Link className="text-sm font-semibold text-primary hover:underline" href={caseHref({ id: group.code, code: group.code })}>업무 상세 →</Link>}
          />
          <ul className="divide-y divide-divider">
            {group.items.map((item) => <WorkbookReviewRow key={item.id} code={group.code} item={item} />)}
          </ul>
        </Card>
      ))}
    </div>
  );
}

export function WorkbookReviewHistory({ records }: { records: WorkbookReviewRecord[] }) {
  if (!records.length) return null;
  return (
    <Card className="flex flex-col gap-2">
      <CardHeader title="업무 검토 이력" count={records.length} />
      <ul className="divide-y divide-divider">
        {records.map(({ code, item, revisedText, reviewer, reviewedAt }) => (
          <li id={`review-${item.id}`} key={item.id} className="flex scroll-mt-24 flex-col gap-2 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Link href={caseHref({ id: code, code })} className="font-semibold text-primary hover:underline">{code}</Link>
              <Pill tone={revisedText ? "blue" : "green"}>{revisedText ? "수정 확정" : "확인 완료"}</Pill>
              <span className="text-xs text-muted-foreground">{reviewer} · <time dateTime={reviewedAt}>{REVIEW_TIME.format(new Date(reviewedAt))}</time></span>
            </div>
            {revisedText && <p className="text-muted-foreground">{`이전 내용 · ${item.text}`}</p>}
            <p className="whitespace-pre-wrap">{revisedText ?? item.text}</p>
            <ReviewEvidence code={code} refs={item.refs} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
