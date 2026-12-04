import { Card } from "@/components/ui/card";
import { cn, formatTime, isoToRome, romeToISO } from "@/lib/utils";
import type { Appointment } from "@/lib/types";
import { addDays, fullDay, weekdays } from "./dates";

type EventProps = { today: string; onOpen: (appointmentId: string) => void };

function eventStyle(status: Appointment["status"]) {
  switch (status) {
    case "da_confermare": return "border-lilla bg-lilla/20 text-viola";
    case "annullato": return "border-border bg-avorio text-violetto line-through";
    default: return "border-arancione bg-orange-50 text-viola";
  }
}

function eventLabel(a: Appointment) {
  const status = a.status === "da_confermare" ? ", da confermare" : a.status === "annullato" ? ", annullato" : "";
  return `${a.title}, ${formatTime(a.starts_at)}, ${a.duration_min} min${status}`;
}

export function MonthCalendar({ cells, days, today, onOpen }: EventProps & {
  cells: (string | null)[]; days: ReadonlyMap<string, Appointment[]>;
}) {
  return (
    <Card className="overflow-x-auto">
      <div className="grid min-w-[35rem] grid-cols-7" aria-label="Calendario mensile">
        {weekdays.map((name) => <div key={name} className="bg-white px-2 py-3 text-center text-xs font-semibold text-violetto">{name}</div>)}
        {cells.map((day, i) => (
          <section key={day ?? i} aria-label={day ? fullDay(day) : undefined}
            className={cn("min-h-24 min-w-0 border-r border-t border-border p-1.5 sm:min-h-28 sm:p-2", i % 7 === 6 && "border-r-0", (!day || i % 7 >= 5) && "bg-avorio/70", day === today && "bg-lilla/10")}>
            {day && (
              <>
                <span aria-current={day === today ? "date" : undefined} className={cn("mb-1 inline-flex size-7 items-center justify-center rounded-full text-sm font-medium", day === today && "bg-viola text-white")}>
                  {Number(day.slice(8))}
                </span>
                <div className="space-y-1">
                  {days.get(day)?.map((a) => (
                    <button key={a.id} type="button" aria-label={eventLabel(a)} title={eventLabel(a)} onClick={() => onOpen(a.id)}
                      className={cn("block w-full truncate rounded-md border-l-2 px-1.5 py-1 text-left text-xs hover:ring-1 hover:ring-violetto", eventStyle(a.status))}>
                      <span className="mr-1 tabular-nums">{formatTime(a.starts_at)}</span><span className="font-medium">{a.title}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        ))}
      </div>
    </Card>
  );
}

type Segment = { appointment: Appointment; start: number; end: number };
type Positioned = Segment & { lane: number; lanes: number };
const hourHeight = 56;
const minEventHeight = 20;
const minEventMinutes = minEventHeight * 60 / hourHeight;

function minutes(ms: number) {
  const [h, m] = isoToRome(new Date(ms).toISOString()).time.split(":").map(Number);
  return h * 60 + m;
}

function segmentsForDay(day: string, appointments: Appointment[]): Segment[] {
  const from = Date.parse(romeToISO(day, "00:00"));
  const to = Date.parse(romeToISO(addDays(day, 1), "00:00"));
  return appointments.flatMap((appointment) => {
    const begin = Date.parse(appointment.starts_at);
    const finish = begin + appointment.duration_min * 60_000;
    if (begin >= to || finish <= from) return [];
    const start = begin <= from ? 0 : minutes(begin);
    const end = finish >= to ? 1440 : minutes(finish);
    return [{ appointment, start, end: end > start ? end : Math.min(start + appointment.duration_min, 1440) }];
  }).sort((a, b) => a.start - b.start || b.end - a.end);
}

/** Divide ogni gruppo sovrapposto in colonne e riusa quelle che si sono liberate. */
function positionEvents(events: Segment[]) {
  const positioned: Positioned[] = [];
  let group: (Segment & { lane: number })[] = [];
  let laneEnds: number[] = [];
  function finishGroup() {
    positioned.push(...group.map((event) => ({ ...event, lanes: laneEnds.length })));
    group = [];
    laneEnds = [];
  }
  for (const event of events) {
    if (laneEnds.every((end) => end <= event.start)) finishGroup();
    const available = laneEnds.findIndex((end) => end <= event.start);
    const lane = available === -1 ? laneEnds.length : available;
    laneEnds[lane] = Math.max(event.end, event.start + minEventMinutes);
    group.push({ ...event, lane });
  }
  finishGroup();
  return positioned;
}

export function WeekCalendar({ dates, appointments, today, onOpen }: EventProps & {
  dates: string[]; appointments: Appointment[];
}) {
  const columns = dates.map((day) => positionEvents(segmentsForDay(day, appointments)));
  const segments = columns.flat();
  const firstHour = Math.floor(Math.min(8 * 60, ...segments.map((event) => event.start)) / 60);
  const lastHour = Math.min(24, Math.ceil(Math.max(20 * 60, ...segments.map((event) => Math.max(event.end, event.start + minEventMinutes))) / 60));
  const hours = Array.from({ length: lastHour - firstHour }, (_, i) => firstHour + i);
  const height = hours.length * hourHeight;

  return (
    <Card className="max-h-[70vh] overflow-auto">
      <div className="grid min-w-[53rem] grid-cols-[3.5rem_repeat(7,minmax(0,1fr))]" aria-label="Calendario settimanale">
        <div className="sticky left-0 top-0 z-30 border-b border-r border-border bg-white" />
        {dates.map((day, i) => (
          <div key={day} aria-label={fullDay(day)} aria-current={day === today ? "date" : undefined}
            className={cn("sticky top-0 z-20 border-b border-r border-border bg-white px-2 py-2 text-center last:border-r-0", day === today && "bg-violet-50")}>
            <span className="block text-xs font-medium text-violetto">{weekdays[i]}</span>
            <span className={cn("mx-auto flex size-8 items-center justify-center rounded-full text-lg font-semibold text-viola", day === today && "bg-viola text-white")}>{Number(day.slice(8))}</span>
          </div>
        ))}
        <div className="sticky left-0 z-10 border-r border-border bg-white">
          {hours.map((hour) => <div key={hour} style={{ height: hourHeight }} className="px-2 pt-1 text-right text-xs tabular-nums text-violetto">{String(hour).padStart(2, "0")}:00</div>)}
        </div>
        {dates.map((day, i) => (
          <section key={day} aria-label={fullDay(day)} className={cn("relative border-r border-border last:border-r-0", i >= 5 && "bg-avorio/70", day === today && "bg-lilla/10")} style={{ height }}>
            {hours.map((hour) => <div key={hour} className="border-b border-border" style={{ height: hourHeight }} />)}
            {columns[i].map(({ appointment, start, end, lane, lanes }) => {
              const top = (start / 60 - firstHour) * hourHeight;
              return (
                <button key={appointment.id} type="button" title={eventLabel(appointment)} aria-label={eventLabel(appointment)}
                  onClick={() => onOpen(appointment.id)}
                  style={{
                    top, height: Math.min(height - top, Math.max(minEventHeight, (end - start) / 60 * hourHeight)),
                    left: `calc(${100 * lane / lanes}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`,
                  }}
                  className={cn("absolute flex min-w-0 flex-col overflow-hidden rounded-md border-l-2 px-1.5 py-0.5 text-left text-xs hover:z-10 hover:ring-1 hover:ring-violetto focus-visible:z-10", eventStyle(appointment.status))}>
                  <span className="w-full truncate font-semibold">{appointment.title}</span>
                  <span className="w-full truncate tabular-nums">{formatTime(appointment.starts_at)}</span>
                </button>
              );
            })}
          </section>
        ))}
      </div>
    </Card>
  );
}
