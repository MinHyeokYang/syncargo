"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { completeWorkbookReview } from "@syncargo/backend/data";

export async function submitWorkbookReview(_previous: string | null, form: FormData): Promise<string | null> {
  const host = (await headers()).get("host") ?? "";
  if (process.env.NODE_ENV !== "development" || !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) {
    return "로컬 개발 화면에서 업무 검토를 저장할 수 있어요.";
  }

  const id = form.get("id");
  const operation = form.get("operation");
  const revised = form.get("revisedText");
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) || (operation !== "confirm" && operation !== "revise")) {
    return "검토 항목을 다시 열어 주세요.";
  }
  if (operation === "revise" && typeof revised !== "string") return "수정 내용을 입력해 주세요.";

  try {
    const result = await completeWorkbookReview(id, operation === "revise" && typeof revised === "string" ? revised.trim() : null);
    if (result === "invalid") return "기존 내용과 다른 검토 결과를 입력해 주세요.";
    if (result === "missing") return "검토 항목을 다시 열어 주세요.";
  } catch {
    return "검토 결과를 저장하지 못했어요. 다시 시도해 주세요.";
  }

  revalidatePath("/review");
  revalidatePath("/home");
  revalidatePath("/cases/[code]", "page");
  return null;
}
