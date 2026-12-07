export type CommitmentRecord = {
  id: string;
  activity_type: string;
  title?: string | null;
  tracking_method?: string | null;
  scheduled_days: number[];
  daily_target: number | null;
  target_unit: string | null;
  step_increment?: number | null;
  active: boolean;
  created_at: string;
};

export type ActivityLogRecord = {
  id: string;
  commitment_id: string;
  local_date: string; // YYYY-MM-DD
  status: string;
  originally_missed: boolean;
  duration_minutes: number | null;
  amount: number | null;
  notes: string | null;
  logged_at?: string;
  updated_at?: string;
};

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function dayOfWeekForIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function isCompletedStatus(status: string | undefined): boolean {
  return status === "completed" || status === "recovered";
}
