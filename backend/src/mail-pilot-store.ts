import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PilotRecord } from "./mail-pilot";

const root = () => join(process.cwd(), ".syncargo-pilot");
const recordPath = (mode: PilotRecord["mode"], id: string) => join(root(), `${mode}-${id}.json`);

function hasCode(error: unknown, code: string) {
  return error instanceof Error && "code" in error && error.code === code;
}

export async function hasPilotRecord(mode: PilotRecord["mode"], id: string) {
  try {
    await readFile(recordPath(mode, id));
    return true;
  } catch (error) {
    if (hasCode(error, "ENOENT")) return false;
    throw error;
  }
}

export async function savePilotRecord(record: PilotRecord) {
  await mkdir(root(), { recursive: true });
  const temporary = join(root(), `${randomUUID()}.tmp`);
  await writeFile(temporary, JSON.stringify(record), { flag: "wx", mode: 0o600 });
  try {
    // 완성된 파일만 보이게 연결한다. 동일 Message-ID의 동시 요청은 첫 기록만 남긴다.
    await link(temporary, recordPath(record.mode, record.mail.id));
    return true;
  } catch (error) {
    if (hasCode(error, "EEXIST")) return false;
    throw error;
  } finally {
    await unlink(temporary);
  }
}

export async function readPilotRecords(): Promise<PilotRecord[]> {
  try {
    const names = (await readdir(root())).filter((name) => /^(ai|sample)-[a-f0-9]{64}\.json$/.test(name));
    return await Promise.all(names.map(async (name) => JSON.parse(await readFile(join(root(), name), "utf8")) as PilotRecord));
  } catch (error) {
    if (hasCode(error, "ENOENT")) return [];
    throw error;
  }
}
