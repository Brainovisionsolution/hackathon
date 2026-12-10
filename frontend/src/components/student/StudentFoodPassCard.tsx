import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { UtensilsCrossed, QrCode, CheckCircle2, Clock, AlertCircle, Lock } from "lucide-react";
import { useStudentFoodPass } from "@/hooks/useData";
import { QrCodeDisplay } from "@/components/QrCodeDisplay";

interface StudentFoodPassCardProps {
  hackathonId?: string;
}

export function StudentFoodPassCard({ hackathonId }: StudentFoodPassCardProps) {
  const { data: foodPass, isLoading } = useStudentFoodPass(hackathonId);

  if (isLoading || !foodPass || !foodPass.enabled) {
    return null;
  }

  const slots = foodPass.slots || [];
  const current = foodPass.current_token;

  return (
    <Card className="glass-card border-emerald-500/25">
      <CardHeader className="pb-3 flex flex-row items-center justify-between flex-wrap gap-2">
        <div>
          <CardTitle className="text-lg flex items-center gap-2">
            <UtensilsCrossed className="h-5 w-5 text-emerald-400" />
            Hackathon Food Pass & Meal QR
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            {foodPass.hackathon_name} • Automatically unlocks after check-in and advances to the next meal slot after scanning.
          </p>
        </div>
        {foodPass.checked_in ? (
          <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1">
            <CheckCircle2 className="h-3 w-3" /> Checked In • Food Pass Active
          </Badge>
        ) : (
          <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1">
            <Lock className="h-3 w-3" /> Awaiting Venue Check-In
          </Badge>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {!foodPass.checked_in ? (
          <div className="p-4 rounded-xl bg-background/40 border border-border/40 text-sm text-muted-foreground flex items-center gap-3">
            <Clock className="h-5 w-5 text-amber-400 shrink-0" />
            <span>
              Your QR food pass will be generated automatically as soon as an Event Organizer checks you in at the venue.
            </span>
          </div>
        ) : slots.length === 0 ? (
          <p className="text-sm text-muted-foreground">No meal slots configured yet by the admin.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Active / Next Slot QR Box */}
            <div className="lg:col-span-5 p-4 rounded-xl bg-background/50 border border-primary/25 flex flex-col items-center text-center space-y-3">
              {current && current.qr_token ? (
                <>
                  <div className="flex items-center gap-2">
                    <QrCode className="h-4 w-4 text-primary" />
                    <span className="font-semibold text-sm">{current.slot_name}</span>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      current.token_status === "active"
                        ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[11px]"
                        : "bg-amber-500/10 text-amber-400 border-amber-500/30 text-[11px]"
                    }
                  >
                    {current.token_status === "active" ? "Active Now • Show at Food Counter" : "Upcoming Slot QR"}
                  </Badge>
                  <QrCodeDisplay value={current.qr_token} size={176} />
                  <div className="space-y-0.5">
                    <p className="font-mono text-sm font-bold tracking-widest text-primary">
                      {current.qr_token}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {current.participant_name || "Participant"} • {foodPass.team_name}
                    </p>
                    {(current.start_time || current.end_time) && (
                      <p className="text-[11px] text-muted-foreground font-mono">
                        {current.start_time ? new Date(current.start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                        {current.start_time && current.end_time ? " – " : ""}
                        {current.end_time ? new Date(current.end_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div className="py-8 space-y-2">
                  <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
                  <p className="text-sm font-medium">All meal slots completed or expired</p>
                  <p className="text-xs text-muted-foreground">
                    Your food tokens for all configured slots have been redeemed or ended.
                  </p>
                </div>
              )}
            </div>

            {/* Slot-by-Slot Timeline */}
            <div className="lg:col-span-7 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Meal Slots & Auto-Expiration Status
              </p>
              {slots.map((slot: any) => {
                const isCurrent = current?.slot_id === slot.slot_id;
                return (
                  <div
                    key={slot.slot_id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 flex-wrap ${
                      isCurrent
                        ? "bg-primary/10 border-primary/40"
                        : slot.token_status === "used"
                        ? "bg-background/25 border-border/30 opacity-80"
                        : "bg-background/40 border-border/40"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{slot.slot_name}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {slot.meal_type}
                        </Badge>
                      </div>
                      {(slot.start_time || slot.end_time) && (
                        <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                          {slot.start_time ? new Date(slot.start_time).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "Anytime"}
                          {slot.end_time ? ` → ${new Date(slot.end_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}
                        </p>
                      )}
                    </div>

                    <div>
                      {slot.token_status === "used" ? (
                        <div className="text-right">
                          <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Served • QR Expired
                          </Badge>
                          {slot.redeemed_at && (
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              {new Date(slot.redeemed_at).toLocaleTimeString()}
                            </p>
                          )}
                        </div>
                      ) : slot.token_status === "expired" ? (
                        <Badge variant="outline" className="text-destructive border-destructive/30 text-[10px] gap-1">
                          <AlertCircle className="h-3 w-3" /> Time Expired
                        </Badge>
                      ) : slot.token_status === "active" ? (
                        <Badge className="bg-primary/20 text-primary border border-primary/40 text-[10px] gap-1">
                          <QrCode className="h-3 w-3" /> Active QR Ready
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-amber-400 border-amber-500/30 text-[10px] gap-1">
                          <Clock className="h-3 w-3" /> Upcoming
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
