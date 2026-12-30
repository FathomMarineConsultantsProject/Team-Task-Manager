// Who is who. Job titles are typed by hand, so they are tidied before being compared.
const SAME_TITLE: Record<string, string> = { "chief executive officer": "CEO", "hr": "HR", "hr lead": "HR Lead" };

export function jobTitle(value: string | null | undefined) {
  const title = (value ?? "").trim().replace(/\s+/g, " ");
  return SAME_TITLE[title.toLowerCase()] ?? title;
}

/** Accounts that only watch over the system. Their work is not measured. */
export const isMonitoringAccount = (title: string | null | undefined) =>
  ["super admin", "super_admin", "admin"].includes(jobTitle(title).toLowerCase());

/** Our own company's people. Edit this list to change who the "FMC team" switch keeps. */
const FMC_TITLES = new Set(["software engineer", "3d and filmmaking", "designer", "hr lead"]);

/** Our own CEO, who answers due date requests. Other companies' CEOs on the system are told apart by the address. */
export function isFmcCeo(user: { job_role: string | null; email: string | null }) {
  return jobTitle(user.job_role) === "CEO" && /@fmc(\.com)?$/i.test((user.email ?? "").trim());
}

export function isFmcTeam(user: { job_role: string | null; email: string | null }) {
  // A note in brackets, as in "3D and Filmmaking ( Manager Project Implementation)", is not part of the title.
  const title = jobTitle((user.job_role ?? "").replace(/\(.*$/, "")).toLowerCase();
  // Other companies have a CEO too, so ours is told apart by the address.
  return FMC_TITLES.has(title) || (title === "ceo" && /@fmc(\.com)?$/i.test((user.email ?? "").trim()));
}
