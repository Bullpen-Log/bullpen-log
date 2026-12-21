// Evidence is local to a read turn. A missing row describes the query result,
// never a negative observation about the athlete.
export type Source = 'confirmed' | 'reported' | 'inference' | 'unknown';
export type Activity = 'pitch' | 'workout' | 'meal';
export type Report = {
  day: string;
  activity: Activity;
  done: boolean;
  count?: number;
};
export type Observation = {
  day: string;
  activity: Activity;
  status: 'present' | 'empty' | 'unavailable';
  count?: number;
};
export type Finding = {
  source: Source;
  record: Observation;
  statement?: Report;
  conflict: boolean;
  done?: boolean;
};
export function resolveActivity(
  record: Observation,
  reports: readonly Report[]
): Finding {
  const statement = reports
    .filter((x) => x.activity === record.activity && x.day === record.day)
    .at(-1);
  const logged = record.status === 'present';
  const conflict =
    logged &&
    !!statement &&
    (!statement.done ||
      (record.count != null &&
        statement.count != null &&
        record.count !== statement.count));
  if (conflict) return { source: 'unknown', record, statement, conflict };
  if (logged) return { source: 'confirmed', record, statement, done: true, conflict };
  if (statement)
    return { source: 'reported', record, statement, done: statement.done, conflict };
  return { source: 'unknown', record, conflict };
}
// Only directly supported premises can be used. A conclusion cannot be
// chained into a new observation, nor promoted to a completed activity.
export function interpretation(...premises: Finding[]): Source {
  return premises.length &&
    premises.every(
      (p) => !p.conflict && (p.source === 'confirmed' || p.source === 'reported')
    )
    ? 'inference'
    : 'unknown';
}
