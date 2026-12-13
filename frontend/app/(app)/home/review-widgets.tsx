"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, ListItem } from "@/components/app/card";
import { Pill } from "@/components/app/status-pill";
import { useDemoState } from "@/lib/demo-state";
import { reviewHref } from "@/lib/links";

/** 홈 오른쪽: 검토함 카드 (검토함에서 확정하면 숫자가 바로 줄어든다) */
export function ReviewCard({ imported, workbookReviewCount }: { imported: boolean; workbookReviewCount: number }) {
  const { openReviewCount, openLinkCheckCount, openUnclassifiedCount } = useDemoState();
  return (
    <Card className="flex flex-col gap-1">
      <CardHeader
        title="검토함"
        description={`메일 검토 ${openReviewCount}건`}
      />
      {imported && (
        <Link href={reviewHref("workbook")} className="block hover:bg-subtle/60">
          <ListItem title="업무 검토" subtitle="가져온 자료에서 근거를 대조할 업무 건"
            action={<Pill tone={workbookReviewCount > 0 ? "yellow" : "gray"}>{workbookReviewCount}건</Pill>}
          />
        </Link>
      )}
      <Link href={reviewHref("links")} className="block hover:bg-subtle/60">
        <ListItem
          title="메일 연결 확인"
          subtitle="어느 화주·건인지 애매한 메일"
          action={<Pill tone={openLinkCheckCount > 0 ? "red" : "gray"}>{openLinkCheckCount}건</Pill>}
        />
      </Link>
      <Link href={reviewHref("unclassified")} className="block hover:bg-subtle/60">
        <ListItem
          title="미분류 메일"
          subtitle="어느 건에도 붙지 않은 메일"
          action={<Pill tone="gray">{openUnclassifiedCount}건</Pill>}
        />
      </Link>
      <Button asChild variant="outline" className="mt-1 w-full">
        <Link href="/review">검토함으로 이동 →</Link>
      </Button>
    </Card>
  );
}
