import Link from "next/link";
import { Card, CardHeader, ListItem } from "@/components/app/card";
import { Pill } from "@/components/app/status-pill";
import { evidenceHref } from "@/lib/links";
import type { CaseEvidence } from "@syncargo/backend/data";

export function WorkbookEvidence({ data, reference }: { data: CaseEvidence; reference?: string }) {
  const book = data.workbook;
  if (!book) return null;

  const event = book.events.find((item) => item.ref === reference);
  const doc = book.documents.find((item) => item.ref === reference);
  const source = [event?.location ?? doc?.location, book.source].filter(Boolean).join(" · ");

  return (
    <>
      <Card className="flex flex-col gap-2">
        <CardHeader title="가져온 근거 자료" description="엑셀의 정리 내용과 원문 위치를 표시합니다. 메일 본문과 원본 파일은 연결 전입니다." />
        {reference && (event || doc) && (
          <div className="flex flex-col gap-2 rounded-lg bg-subtle px-4 py-3">
            <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
              {reference}
              <Pill tone="blue">{event?.category ?? doc?.assessment ?? "첨부 기록"}</Pill>
            </p>
            {doc && <p className="font-semibold">{doc.label}</p>}
            <p className="text-sm leading-relaxed">{event?.text ?? doc?.text}</p>
            {source && <p className="text-sm text-muted-foreground">원문 위치 {source}</p>}
            {event?.supersedes && <p className="text-sm text-muted-foreground">대체한 기록 {event.supersedes}</p>}
            {doc?.check && <p className="text-sm text-muted-foreground">남은 확인 {doc.check}</p>}
          </div>
        )}
      </Card>
      <Card className="flex flex-col gap-2">
        <CardHeader title="최신 조건" count={book.facts.length} />
        {book.facts.map((fact, index) => (
          <ListItem key={index} title={fact.label}
            subtitle={(
              <>
                <p>{fact.text}</p>
                <p>{[fact.assessment, fact.refs].filter(Boolean).join(" · ")}</p>
              </>
            )}
          />
        ))}
      </Card>
      <Card className="flex flex-col gap-2">
        <CardHeader title="변경 기록의 근거 위치" count={book.events.length} />
        {book.events.map((item) => (
          <ListItem key={item.ref} title={`${item.ref} · ${item.category}`}
            subtitle={`[${item.day ?? "날짜 미확인"}${item.time ? " " + item.time : ""}] ${item.location ?? "위치 미확인"}`}
            action={<Link className="text-sm font-semibold text-primary hover:underline" href={evidenceHref(data.case, item.ref)}>{item.ref} 보기 →</Link>}
          />
        ))}
      </Card>
      <Card className="flex flex-col gap-2">
        <CardHeader title="자료 메일 목록" count={book.sources.length} />
        {book.sources.map((item, index) => (
          <ListItem key={index} title={`${item.ref} · ${item.label}`} subtitle={[item.category, item.day, item.note].filter(Boolean).join(" · ")} />
        ))}
      </Card>
    </>
  );
}
