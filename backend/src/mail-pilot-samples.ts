const code = "SC-2611-901";

export const pilotSamples = {
  booking: { label: "1. 부킹 확정", day: 25, body: "단계: booking\n확정 선적일: 2026-12-04\n변경 내용: 부킹과 선적일이 확정됐습니다.", attachment: null },
  request: { label: "2. 변경 요청", day: 26, body: "단계: booking\n요청 선적일: 2026-12-06\n변경 내용: 화주가 선적일 변경을 요청했습니다.\n다음 할 일: 선사 변경 회신 확인", attachment: null },
  confirm: {
    label: "3. 변경 확정 및 첨부 수신", day: 27,
    body: "단계: docs\n확정 선적일: 2026-12-06\n변경 내용: 선사가 변경된 선적일을 확정했습니다.",
    attachment: "다음 할 일: 패킹리스트 수정본 회신 확인\n작업 기한: 2026-12-02",
  },
  ambiguous: {
    label: "4. 업무 번호 충돌", day: 28,
    body: "SC-2611-902의 서류가 도착했습니다. 제목의 업무 번호와 일치하는지 확인해 주세요.", attachment: null,
  },
} as const;

export function pilotSampleEml(key: keyof typeof pilotSamples) {
  const sample = pilotSamples[key];
  const boundary = "syncargo-sample-part";
  const date = new Date(Date.UTC(2026, 10, sample.day, 1)).toUTCString();
  const encode = (text: string) => Buffer.from(text).toString("base64");
  const parts = [
    `From: Demo Forwarder <forwarder@example.test>`,
    `To: Demo Shipper <shipper@example.test>`,
    `Subject: ${code} ${key}`,
    `Date: ${date}`,
    `Message-ID: <${key}@syncargo-pilot.example.test>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encode(sample.body),
  ];
  if (sample.attachment) {
    parts.push(`--${boundary}`, 'Content-Type: text/plain; charset="UTF-8"', 'Content-Disposition: attachment; filename="packing-list-note.txt"', "Content-Transfer-Encoding: base64", "", encode(sample.attachment));
  }
  return Buffer.from([...parts, `--${boundary}--`, ""].join("\r\n"));
}
