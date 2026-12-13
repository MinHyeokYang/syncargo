"use server";

import { redirect } from "next/navigation";
import { analyzePilotMail, MAX_PILOT_MAIL_BYTES, parsePilotMail, pilotAIReady } from "@syncargo/backend/mail-pilot";
import { pilotSampleEml, pilotSamples } from "@syncargo/backend/mail-pilot-samples";
import { hasPilotRecord, savePilotRecord } from "@syncargo/backend/mail-pilot-store";
import { requireLocalMailPilot } from "./access";

export async function importPilotMail(form: FormData) {
  await requireLocalMailPilot();
  const sample = form.get("sample");
  const sampleKey = typeof sample === "string" && Object.hasOwn(pilotSamples, sample) ? sample as keyof typeof pilotSamples : null;
  const upload = form.get("mail");
  const selectedCase = form.get("caseCode");
  const caseCode = typeof selectedCase === "string" && !sampleKey ? selectedCase.trim().toUpperCase() : undefined;
  const useAI = !sampleKey || form.get("useAI") === "1";
  const mode = useAI ? "ai" : "sample";
  if (useAI && !pilotAIReady()) redirect("/mail-pilot?result=unconfigured");
  if (!sampleKey && (!(upload instanceof File) || !/\.(eml|msg)$/i.test(upload.name) || upload.size > MAX_PILOT_MAIL_BYTES || upload.size === 0)) {
    redirect("/mail-pilot?result=invalid");
  }
  if (caseCode && !/^SC-\d{4}-\d{3}$/.test(caseCode)) redirect("/mail-pilot?result=invalidCase");

  let result;
  try {
    const file = upload as File;
    const data = sampleKey ? pilotSampleEml(sampleKey) : Buffer.from(await file.arrayBuffer());
    const format = !sampleKey && /\.msg$/i.test(file.name) ? "msg" : "eml";
    const mail = await parsePilotMail(data, format);
    if (await hasPilotRecord(mode, mail.id)) {
      result = "duplicate";
    } else {
      const record = await analyzePilotMail(mail, mode, caseCode);
      const saved = await savePilotRecord(record);
      result = saved ? (record.analysis.review ? "review" : "saved") : "duplicate";
    }
  } catch {
    result = "failed";
  }
  redirect(`/mail-pilot?result=${result}`);
}
