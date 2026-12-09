// Pure logic: which applications need a follow-up today?
import { ApplicationRecord, OPEN_STATUSES } from "./jobs";
import { daysBetween, parseDate } from "./dates";

export interface FollowUp {
  app: ApplicationRecord;
  reason: string;
  daysOverdue: number;
}

export interface FollowUpOptions {
  /** Days without contact before a flagged (follow_up: true) application is due. */
  staleDays: number;
  /** Also remind about `applied` applications with no reply after staleDays. */
  remindUnanswered: boolean;
}

export function computeFollowUps(apps: ApplicationRecord[], todayIso: string, opts: FollowUpOptions): FollowUp[] {
  const today = parseDate(todayIso)!;
  const out: FollowUp[] = [];
  for (const app of apps) {
    if (!OPEN_STATUSES.includes(app.status)) continue;

    const next = parseDate(app.nextStepDate);
    if (next && next <= today) {
      out.push({ app, reason: `Next step due: ${app.nextStep || "(no description)"}`, daysOverdue: daysBetween(next, today) });
      continue;
    }
    if (next) continue; // a future next step is scheduled — nothing to do yet

    const last = parseDate(app.lastContact) ?? parseDate(app.applied) ?? parseDate(app.created);
    if (!last) continue;
    const since = daysBetween(last, today);
    if (since < opts.staleDays) continue;

    if (app.followUp) {
      out.push({ app, reason: `Marked for follow-up · no contact in ${since} days`, daysOverdue: since - opts.staleDays });
    } else if (opts.remindUnanswered && app.status === "applied" && !app.lastContact) {
      out.push({ app, reason: `No reply ${since} days after applying`, daysOverdue: since - opts.staleDays });
    }
  }
  return out.sort((a, b) => b.daysOverdue - a.daysOverdue || a.app.name.localeCompare(b.app.name));
}
