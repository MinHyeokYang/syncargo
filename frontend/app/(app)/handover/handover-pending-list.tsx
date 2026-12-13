import type { HandoverPendingItem } from "@syncargo/backend/data";
import { Pill } from "@/components/app/status-pill";
import { formatMD } from "@/lib/date";

export function HandoverPendingList({ items }: { items: HandoverPendingItem[] }) {
  if (items.length === 0) {
    return <p className="py-4 text-sm text-muted-foreground">남은 미결 사항이 없어요.</p>;
  }

  return (
    <ul>
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 border-b border-divider py-3.5 last:border-b-0">
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[15px] font-semibold text-foreground">{item.title}</span>
            <span className="text-[13px] text-muted-foreground">
              {item.caseCode ?? item.shipperName}
              {item.dueDate ? ` · 기한 ${formatMD(item.dueDate)}` : ""}
            </span>
          </span>
          <Pill tone={item.done ? "green" : "red"}>{item.done ? "완료" : "미결"}</Pill>
        </li>
      ))}
    </ul>
  );
}
