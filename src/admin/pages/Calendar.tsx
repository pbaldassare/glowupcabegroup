import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { AppointmentForm, type Option } from "@/admin/AppointmentForm";
import { MonthCalendar, WeekCalendar } from "@/admin/calendar/CalendarGrids";
import { addDays, fullDay, shiftMonth, startOfWeek, weekLabel } from "@/admin/calendar/dates";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { cn, formatTime, romeDayKey, romeToISO } from "@/lib/utils";
import { groupByDay, modeLabel, monthGrid, monthName, typeLabel } from "@/lib/calendar";
import type { Appointment } from "@/lib/types";

type Row = Appointment & { companies: { legal_name: string; trade_name: string | null } | null; visitors: { full_name: string; company_name: string | null } | null };
type View = "elenco" | "settimana" | "mese";
type Filter = "tutti" | "da_confermare";

const views: Record<View, string> = { elenco: "Elenco", settimana: "Settimana", mese: "Mese" };
const who = (a: Row) => a.companies ? (a.companies.trade_name ?? a.companies.legal_name) : [a.visitors?.full_name ?? "Visitatore", a.visitors?.company_name].filter(Boolean).join(" · ");

export function AdminCalendar() {
  const today = romeDayKey(new Date().toISOString());
  const [day, setDay] = useState(today);
  const [view, setView] = useState<View>("elenco");
  const [filter, setFilter] = useState<Filter>("tutti");
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const [revision, setRevision] = useState(0);

  const weekly = view === "settimana";
  const monthStart = `${day.slice(0, 7)}-01`;
  const start = weekly ? startOfWeek(day) : monthStart;
  const end = weekly ? addDays(start, 7) : shiftMonth(monthStart, 1);
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7)) - 1;
  const period = weekly ? "Settimana" : "Mese";
  const title = weekly ? weekLabel(start, addDays(end, -1)) : monthName(year, month);
  const shift = (count: number) => setDay((anchor) => weekly ? addDays(anchor, 7 * count) : shiftMonth(anchor, count));

  const options = useQuery(async () => {
    const [companies, team] = await Promise.all([
      supabase.from("companies").select("id, legal_name, trade_name").eq("status", "attivo").order("legal_name"),
      supabase.from("profiles").select("id, full_name").eq("kind", "team").eq("active", true),
    ]);
    return {
      companies: unwrap(companies).map((x): Option => ({ id: x.id, name: x.trade_name ?? x.legal_name })),
      team: unwrap(team).map((x): Option => ({ id: x.id, name: x.full_name ?? "—" })),
    };
  });

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl">Calendario</h1>
        <Button variant="accent" onClick={() => setEditing({})}><Plus /> Nuovo appuntamento</Button>
      </header>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Button type="button" size="sm" variant="outline" onClick={() => setDay(today)}>Oggi</Button>
          <div className="flex items-center gap-1">
            <Button type="button" size="icon" variant="ghost" onClick={() => shift(-1)} aria-label={`${period} precedente`}><ChevronLeft /></Button>
            <Button type="button" size="icon" variant="ghost" onClick={() => shift(1)} aria-label={`${period} successivo`}><ChevronRight /></Button>
          </div>
          <h2 aria-live="polite" className="font-sans text-lg font-semibold first-letter:uppercase text-viola">{title}</h2>
        </div>
        <div className="flex rounded-full border border-border bg-card p-1" role="group" aria-label="Vista calendario">
          {(Object.keys(views) as View[]).map((key) => (
            <button type="button" key={key} aria-pressed={key === view} onClick={() => setView(key)}
              className={cn("rounded-full px-3 py-1.5 text-sm font-medium", key === view ? "bg-viola text-white" : "text-viola hover:bg-secondary")}>{views[key]}</button>
          ))}
        </div>
      </div>

      <CalendarPeriod key={`${start}/${end}/${revision}`} start={start} end={end}
        today={today} year={year} month={month} view={view} filter={filter} onFilter={setFilter} onOpen={setEditing} />

      <Modal open={!!editing} onClose={() => setEditing(null)}>
        {editing && (options.loading ? <Spinner /> : options.error ? (
          <div className="space-y-3">
            <ErrorText>{options.error}</ErrorText>
            <Button variant="outline" onClick={options.reload}>Riprova</Button>
          </div>
        ) : options.data && (
          <AppointmentForm initial={editing} companies={options.data.companies} team={options.data.team} visitorName={editing.visitors?.full_name}
            onDone={() => { setEditing(null); setRevision((value) => value + 1); }} />
        ))}
      </Modal>
    </>
  );
}

function CalendarPeriod({ start, end, today, view, year, month, filter, onFilter, onOpen }: {
  start: string; end: string; today: string; view: View; year: number; month: number; filter: Filter;
  onFilter: (filter: Filter) => void; onOpen: (appointment: Row) => void;
}) {
  const weekly = view === "settimana";
  const q = useQuery(async () => {
    const from = romeToISO(start, "00:00");
    // Una durata di 600 minuti è il massimo consentito dal database.
    const earliest = weekly ? new Date(Date.parse(from) - 600 * 60_000).toISOString() : from;
    const rows = unwrap(await supabase.from("appointments").select("*, companies(legal_name, trade_name), visitors(full_name, company_name)")
      .gte("starts_at", earliest).lt("starts_at", romeToISO(end, "00:00")).order("starts_at")) as unknown as Row[];
    return rows.filter((a) => !weekly || Date.parse(a.starts_at) + a.duration_min * 60_000 > Date.parse(from));
  }, [start, end, weekly]);
  const list = q.data ?? [];
  const pending = list.filter((a) => a.status === "da_confermare");
  const visible = filter === "tutti" ? list : pending;
  const days = groupByDay(visible);
  const openById = (id: string) => {
    const appointment = visible.find((a) => a.id === id);
    if (appointment) onOpen(appointment);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtra gli appuntamenti">
        {(["tutti", "da_confermare"] as const).map((key) => (
          <button type="button" key={key} aria-pressed={filter === key} onClick={() => onFilter(key)}
            className={cn("rounded-full px-4 py-2 text-sm", filter === key ? "bg-viola text-white" : "border border-border text-viola")}>
            {key === "tutti" ? "Tutti" : `Da confermare${q.data ? ` (${pending.length})` : ""}`}
          </button>
        ))}
      </div>

      {q.loading ? <Spinner /> : q.error ? (
        <div className="space-y-3"><ErrorText>Non riusciamo a caricare gli appuntamenti. {q.error}</ErrorText><Button variant="outline" onClick={q.reload}>Riprova</Button></div>
      ) : view === "settimana" ? (
        <WeekCalendar dates={Array.from({ length: 7 }, (_, i) => addDays(start, i))} appointments={visible} today={today} onOpen={openById} />
      ) : view === "mese" ? (
        <MonthCalendar cells={monthGrid(year, month)} days={days} today={today} onOpen={openById} />
      ) : !days.size ? (
        <EmptyState title="Nessun appuntamento in questo mese" />
      ) : (
        <div className="space-y-6">
          {[...days.entries()].map(([day, items]) => (
            <section key={day}>
              <h3 className={cn("mb-3 font-sans text-lg font-semibold first-letter:uppercase", day === today && "text-arancione")}>
                {fullDay(day)}{day === today ? " · oggi" : ""}
              </h3>
              <div className="grid gap-3 xl:grid-cols-2">
                {items.map((a) => (
                  <button key={a.id} onClick={() => onOpen(a)} className="text-left">
                    <Card className={cn("flex gap-4 p-4 hover:border-violetto", a.status === "annullato" && "opacity-50")}>
                      <span className={cn("w-1.5 shrink-0 rounded-full", a.status === "da_confermare" ? "bg-lilla" : "bg-arancione")} />
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-sm text-violetto">{formatTime(a.starts_at)} · {a.duration_min} min</p>
                        <p className={cn("font-semibold text-viola", a.status === "annullato" && "line-through")}>{a.title}</p>
                        <p className="truncate text-sm text-violetto">{who(a)} · {typeLabel[a.type]}{modeLabel(a) ? ` · ${modeLabel(a)}` : ""}</p>
                      </div>
                      {a.status === "da_confermare" && <Badge variant="lilla">Da confermare</Badge>}
                      {a.status === "annullato" && <Badge variant="outline">Annullato</Badge>}
                    </Card>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
