import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock, Award, CheckCircle2, Radio } from "lucide-react";
import { SLOT_TYPE_OPTIONS, SlotType } from "@/lib/scheduleUtils";

interface ScheduleItem {
  id?: string;
  name: string;
  description?: string | null;
  slot_type?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  max_marks?: number | null;
  is_active?: boolean | number;
  sort_order?: number;
}

interface HackathonScheduleTimelineProps {
  phases: ScheduleItem[];
  title?: string;
  compact?: boolean;
}

function getSlotMeta(type?: string | null) {
  const found = SLOT_TYPE_OPTIONS.find((o) => o.value === (type as SlotType));
  return found || SLOT_TYPE_OPTIONS[0];
}

function getSlotState(item: ScheduleItem, nowMs: number): "live" | "active" | "completed" | "upcoming" {
  const startMs = item.start_date ? new Date(item.start_date).getTime() : NaN;
  const endMs = item.end_date ? new Date(item.end_date).getTime() : NaN;
  if (!isNaN(startMs) && !isNaN(endMs)) {
    if (nowMs >= startMs && nowMs <= endMs) return "live";
    if (nowMs > endMs) return "completed";
    return "upcoming";
  }
  if (!isNaN(endMs) && nowMs > endMs) return "completed";
  if (item.is_active === 1 || item.is_active === true) return "active";
  return "upcoming";
}

export function HackathonScheduleTimeline({
  phases,
  title = "Hackathon Schedule & Slots",
  compact = false,
}: HackathonScheduleTimelineProps) {
  if (!phases || phases.length === 0) return null;

  const sorted = [...phases].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const nowMs = Date.now();

  return (
    <Card className="glass-card">
      <CardHeader className={compact ? "pb-3" : undefined}>
        <CardTitle className="text-lg flex items-center gap-2">
          <Calendar className="h-5 w-5 text-primary" />
          {title}
          <Badge variant="outline" className="ml-auto text-xs">
            {sorted.length} slot{sorted.length === 1 ? "" : "s"}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="relative space-y-3 pl-4 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-border/60">
          {sorted.map((item, idx) => {
            const meta = getSlotMeta(item.slot_type);
            const state = getSlotState(item, nowMs);
            const isHighlighted = state === "live" || item.is_active === 1 || item.is_active === true;

            return (
              <div
                key={item.id || `${item.name}-${idx}`}
                className={`relative p-3 rounded-xl border transition-colors ${
                  isHighlighted
                    ? "bg-primary/10 border-primary/40"
                    : state === "completed"
                    ? "bg-background/20 border-border/30 opacity-75"
                    : "bg-background/35 border-border/40"
                }`}
              >
                <span
                  className={`absolute -left-[13px] top-4 h-2.5 w-2.5 rounded-full border-2 ${
                    isHighlighted
                      ? "bg-primary border-primary animate-pulse"
                      : state === "completed"
                      ? "bg-emerald-500 border-emerald-500"
                      : "bg-background border-muted-foreground"
                  }`}
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono text-muted-foreground">#{item.sort_order ?? idx + 1}</span>
                      <span className="font-semibold text-sm">{item.name}</span>
                      <Badge variant="outline" className={`text-[10px] ${meta.colorClass}`}>
                        {meta.label}
                      </Badge>
                      {(item.is_active === 1 || item.is_active === true || state === "live") && (
                        <Badge className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[10px] gap-1">
                          <Radio className="h-2.5 w-2.5" /> {state === "live" ? "Live Now" : "Active"}
                        </Badge>
                      )}
                      {state === "completed" && !(item.is_active === 1 || item.is_active === true) && (
                        <Badge variant="outline" className="text-[10px] text-emerald-400 border-emerald-500/30 gap-1">
                          <CheckCircle2 className="h-2.5 w-2.5" /> Done
                        </Badge>
                      )}
                    </div>
                    {!compact && item.description && (
                      <p className="text-xs text-muted-foreground">{item.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-xs text-muted-foreground shrink-0 flex-wrap">
                    {(item.start_date || item.end_date) && (
                      <span className="flex items-center gap-1 font-mono bg-background/50 px-2 py-1 rounded-lg border border-border/40">
                        <Clock className="h-3 w-3 text-primary" />
                        {item.start_date ? new Date(item.start_date).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "TBD"}
                        {" → "}
                        {item.end_date ? new Date(item.end_date).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "TBD"}
                      </span>
                    )}
                    {Number(item.max_marks || 0) > 0 && (
                      <span className="flex items-center gap-1 text-primary font-medium">
                        <Award className="h-3 w-3" /> {item.max_marks} pts
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
