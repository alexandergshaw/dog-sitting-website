import type { ScheduleDay, ScheduleHandoff, ScheduleStay } from "./admin-schedule";

type DatedStay = ScheduleStay & { dates: NonNullable<ScheduleStay["dates"]> };
type BoardingHandoff = { stay: DatedStay; column: number; visit: ScheduleHandoff };

type BoardingSpan = {
  stay: DatedStay;
  start: number;
  end: number;
  lane: number;
  dropoff?: BoardingHandoff;
  pickup?: BoardingHandoff;
};

export function boardingTimeline(days: ScheduleDay[]) {
  const spans = new Map<string, BoardingSpan>();
  const pickups = new Map<string, BoardingHandoff>();
  const dropoffs = new Map<string, BoardingHandoff>();
  const key = (stay: ScheduleStay) => stay.source + ":" + stay.id;

  days.forEach((day, index) => {
    const column = index + 1;
    for (const stay of day.stays) {
      if (stay.service !== "boarding" || !stay.dates) continue;
      const existing = spans.get(key(stay));
      if (existing) existing.end = column;
      else spans.set(key(stay), { stay: { ...stay, dates: stay.dates }, start: column, end: column, lane: 0 });
    }
    for (const visit of day.handoffs) {
      const { stay, kind } = visit;
      if (stay.service !== "boarding" || !stay.dates) continue;
      const group = kind === "pickup" ? pickups : dropoffs;
      group.set(key(stay), { stay: { ...stay, dates: stay.dates }, column, visit });
    }
  });

  const bars = [...spans.values()].sort((a, b) => a.start - b.start || b.end - a.end ||
    a.stay.name.localeCompare(b.stay.name) || key(a.stay).localeCompare(key(b.stay)));
  const laneEnds: number[] = [];
  for (const bar of bars) {
    bar.dropoff = dropoffs.get(key(bar.stay));
    bar.pickup = pickups.get(key(bar.stay));
    const lane = laneEnds.findIndex(end => end < bar.start);
    bar.lane = lane === -1 ? laneEnds.length : lane;
    laneEnds[bar.lane] = Math.max(bar.pickup?.column ?? bar.end, bar.end);
  }

  return { bars, pickupsOnly: [...pickups.entries()].filter(([id]) => !spans.has(id)).map(([, visit]) => visit) };
}
