import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { WorkbookReviewItem } from "./workbook-data";

export type WorkbookReviewRecord = {
  code: string;
  item: WorkbookReviewItem;
  revisedText: string | null;
  reviewer: string;
  reviewedAt: string;
};

function hasCode(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}

export async function readWorkbookReviewRecords(folder: string): Promise<WorkbookReviewRecord[]> {
  const directory = join(folder, "review-results");
  let files: string[];
  try {
    files = await readdir(directory);
  } catch (error) {
    if (hasCode(error, "ENOENT")) return [];
    throw error;
  }
  return Promise.all(files.filter((name) => /^[a-f0-9]{64}\.json$/.test(name)).map(async (name) =>
    JSON.parse(await readFile(join(directory, name), "utf8")) as WorkbookReviewRecord,
  ));
}

export async function saveWorkbookReviewRecord(folder: string, record: WorkbookReviewRecord): Promise<boolean> {
  const directory = join(folder, "review-results");
  await mkdir(directory, { recursive: true });
  const pending = join(directory, `${randomUUID()}.tmp`);
  await writeFile(pending, JSON.stringify(record), { flag: "wx", mode: 0o600 });
  try {
    // 검토 결과는 한 항목당 한 번만 저장한다. 완전히 쓴 파일만 이력에 나타난다.
    await link(pending, join(directory, `${record.item.id}.json`));
    return true;
  } catch (error) {
    if (hasCode(error, "EEXIST")) return false;
    throw error;
  } finally {
    await unlink(pending);
  }
}
