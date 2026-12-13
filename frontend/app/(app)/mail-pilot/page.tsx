import { pilotAIReady, summarizePilotCases, type PilotRecord } from "@syncargo/backend/mail-pilot";
import { pilotSamples } from "@syncargo/backend/mail-pilot-samples";
import { readPilotRecords } from "@syncargo/backend/mail-pilot-store";
import { Card, CardHeader } from "@/components/app/card";
import { FlowArrow, FlowTile } from "@/components/app/flow-tile";
import { Page } from "@/components/app/page-header";
import { Pill } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";
import { requireLocalMailPilot } from "./access";
import { importPilotMail } from "./actions";

const stages = { booking: "부킹", docs: "서류", shipping: "선적", arrival: "도착", settlement: "정산" };
const messages = {
  saved: "메일을 분석해 저장했습니다.",
  duplicate: "이미 가져온 메일입니다. 같은 메일을 두 번 저장하지 않았습니다.",
  review: "메일을 저장했습니다. 검토가 필요한 항목을 확인해 주세요.",
  invalid: "750KB 이하의 .eml 또는 .msg 파일을 선택해 주세요.",
  invalidCase: "업무 건 번호를 SC-YYMM-NNN 형식으로 작성해 주세요.",
  unconfigured: "외부 AI 연결이 설정되지 않았습니다.",
  failed: "메일을 분석하지 못했습니다. 원본 형식과 AI 연결 설정을 확인해 주세요.",
};
const time = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" });

type ItemEvidence = NonNullable<PilotRecord["analysis"]["change"]>["evidence"];

function MailEvidence({ record, evidence }: { record: PilotRecord; evidence: ItemEvidence }) {
  const source = record.mail.sources.find(({ id }) => id === evidence.sourceId);
  if (!source) return null;
  return (
    <details className="mt-1 text-muted-foreground">
      <summary className="cursor-pointer font-medium text-primary">{source.label} 근거 보기</summary>
      <blockquote className="mt-2 whitespace-pre-wrap border-l-2 border-border pl-3 [overflow-wrap:anywhere]">{evidence.quote}</blockquote>
    </details>
  );
}

function MailEntry({ record }: { record: PilotRecord }) {
  const { mail, analysis } = record;
  return (
    <li className="flex flex-col gap-2 border-b border-divider py-3 text-sm last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold [overflow-wrap:anywhere]">{mail.subject}</span>
        <Pill tone="gray">{record.mode === "ai" ? "AI 분석" : "샘플 판독"}</Pill>
      </div>
      <p className="text-muted-foreground">{time.format(new Date(mail.at))}</p>
      {analysis.sailing && (
        <div>
          <p>{analysis.sailing.status === "requested" ? "선적일 변경 요청" : "선적일 확정"} {analysis.sailing.date}</p>
          <MailEvidence record={record} evidence={analysis.sailing.evidence} />
        </div>
      )}
      {analysis.change && <div><p>{analysis.change.value}</p><MailEvidence record={record} evidence={analysis.change.evidence} /></div>}
      {analysis.nextAction && <div><p>다음 할 일 {analysis.nextAction.value}</p><MailEvidence record={record} evidence={analysis.nextAction.evidence} /></div>}
      {analysis.deadline && <div><p>작업 기한 {analysis.deadline.date}</p><MailEvidence record={record} evidence={analysis.deadline.evidence} /></div>}
      {analysis.review && <p className="text-danger">{analysis.review}</p>}
      {mail.unreadAttachments.length > 0 && <p className="text-muted-foreground">읽지 못한 첨부 · {mail.unreadAttachments.join(", ")}</p>}
    </li>
  );
}

export default async function MailPilotPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  await requireLocalMailPilot();
  const [{ result }, records] = await Promise.all([searchParams, readPilotRecords()]);
  const cases = summarizePilotCases(records);
  const review = records.filter((record) => record.analysis.review);
  const status = result && Object.hasOwn(messages, result) ? messages[result as keyof typeof messages] : null;
  const aiReady = pilotAIReady();

  return (
    <Page crumbs={[{ label: "홈", href: "/home" }, { label: "메일 분석 테스트" }]}>
      <h1 className="text-[26px] font-bold">메일 분석 테스트</h1>
      {status && <p role="status" className="rounded-xl border border-border bg-card px-4 py-3 text-sm">{status}</p>}
      <Card className="flex flex-col gap-4">
        <CardHeader title="메일 가져오기" description="공개 가능한 합성 메일로 부킹, 변경 요청, 확정, 검토 흐름을 순서대로 확인할 수 있어요." />
        <form action={importPilotMail} className="flex flex-wrap gap-2">
          {Object.entries(pilotSamples).map(([key, sample]) => <Button key={key} variant="outline" type="submit" name="sample" value={key}>{sample.label}</Button>)}
          {aiReady && <label className="flex items-center gap-2 px-2 text-sm"><input type="checkbox" name="useAI" value="1" /> 외부 AI로 샘플 분석</label>}
        </form>
        {aiReady ? (
          <form action={importPilotMail} className="flex flex-wrap items-center gap-3 border-t border-divider pt-4">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              외부 AI 처리에 사용할 수 있는 메일(.eml 또는 .msg, 최대 750KB)
              <input name="mail" type="file" accept=".eml,.msg,message/rfc822,application/vnd.ms-outlook" required className="text-foreground" />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              메일에 업무 건 번호가 없을 때
              <input name="caseCode" placeholder="SC-YYMM-NNN" maxLength={12} className="rounded-lg border border-field-border px-3 py-1.5 text-foreground" />
            </label>
            <Button type="submit">선택한 메일을 외부 AI로 분석</Button>
          </form>
        ) : <p className="text-sm text-muted-foreground">외부 AI 연결이 꺼져 있습니다. 합성 메일은 파일 읽기와 저장 검증용으로 처리됩니다.</p>}
      </Card>

      {cases.map(({ key, caseCode, history, latest, currentStage, sailing }) => (
        <Card key={key} className="flex flex-col gap-4">
          <CardHeader title={caseCode} count={history.length} description={`${latest.mode === "ai" ? "AI 분석" : "샘플 판독"} · 최근 메일 ${latest.mail.subject}`} />
          <div className="flex items-stretch gap-2">
            <FlowTile no={1} label="현재 단계" value={currentStage ? stages[currentStage.value] : "확인 필요"} sub={sailing ? `확정 선적일 ${sailing.date}` : "확정된 선적일 없음"} />
            <FlowArrow />
            <FlowTile no={2} label="바뀐 내용" value={latest.analysis.review ? "검토 필요" : latest.analysis.change?.value ?? "확인된 변경 없음"} sub={latest.analysis.review ?? "최근 메일 기준"} />
            <FlowArrow />
            <FlowTile no={3} label="다음 할 일" value={latest.analysis.review ? "메일 검토" : latest.analysis.nextAction?.value ?? "확인된 작업 없음"} sub={!latest.analysis.review && latest.analysis.deadline ? `기한 ${latest.analysis.deadline.date}` : "—"} tone="blue" />
          </div>
          <ul aria-label="메일 타임라인">{history.map((record) => <MailEntry key={record.mail.id} record={record} />)}</ul>
        </Card>
      ))}
      <Card>
        <CardHeader title="검토 필요" count={review.length} />
        {review.length > 0 ? <ul>{review.map((record) => <MailEntry key={`${record.mode}:${record.mail.id}`} record={record} />)}</ul> : <p className="mt-2 text-sm text-muted-foreground">검토할 메일이 없어요.</p>}
      </Card>
    </Page>
  );
}
