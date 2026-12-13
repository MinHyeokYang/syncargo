import type {
  Attachment,
  Case,
  CaseEvent,
  CaseTask,
  CompanyContract,
  CompanyMailbox,
  CompanyMailSettings,
  CorrectionLog,
  ExtractedItem,
  Handover,
  HandoverItem,
  Mail,
  MailCaseLink,
  MailboxConnection,
  OffMailInfo,
  ReviewItem,
  Shipper,
  ShipperChange,
  ShipperPattern,
  User,
} from "../types";

// Local role views remain available while authentication is not connected.
// These identities are not company members.
const localIdentity = {
  companyId: "local",
  email: "",
  status: "active",
  leavingAt: null,
} satisfies Partial<User>;

export const localStaff: User = {
  ...localIdentity,
  id: "local-staff",
  name: "실무자",
  role: "staff",
  isAdmin: false,
};

export const localOwner: User = {
  ...localIdentity,
  id: "local-owner",
  name: "대표",
  role: "ceo",
  isAdmin: true,
};

export const CURRENT_USER_ID = localStaff.id;

export const users: User[] = [];
export const mailboxConnections: MailboxConnection[] = [];
export const companyMailboxes: CompanyMailbox[] = [];
export const companyContract: CompanyContract | null = null;
export const companyMailSettings: CompanyMailSettings = {
  companyId: localIdentity.companyId,
  syncFrom: "",
  retentionYears: 0,
  ceoMailAccess: "evidence_only",
};

export const handovers: Handover[] = [];
export const handoverItems: HandoverItem[] = [];
export const shippers: Shipper[] = [];
export const shipperPatterns: ShipperPattern[] = [];
export const shipperChanges: ShipperChange[] = [];
export const cases: Case[] = [];
export const caseTasks: CaseTask[] = [];
export const mails: Mail[] = [];
export const attachments: Attachment[] = [];
export const mailCaseLinks: MailCaseLink[] = [];
export const extractedItems: ExtractedItem[] = [];
export const offMailInfos: OffMailInfo[] = [];
export const caseEvents: CaseEvent[] = [];
export const reviewItems: ReviewItem[] = [];
export const correctionLogs: CorrectionLog[] = [];
