import { runCron, type ScheduledConfig } from '../shared/run-cron.mjs';

// The monthly summary email to named Tarkett recipients. Does nothing unless
// CONSOLE_SUMMARY_EMAILS=on and TARKETT_CONSOLE_ENABLED=on. The 2nd, after the
// shops' own reports on the 1st; once a month per recipient (claimed first).
export default async () => runCron('console-summary');

export const config: ScheduledConfig = { schedule: '0 9 2 * *' };
