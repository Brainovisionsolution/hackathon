import { useEffect, useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  UtensilsCrossed, QrCode, CheckCircle2, AlertTriangle, Users, Clock, Search, ScanLine,
} from "lucide-react";
import { motion } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useFoodDistributorOverview, useRedeemFoodToken } from "@/hooks/useData";
import { QrScannerCamera } from "@/components/QrScannerCamera";
import { toast } from "sonner";

export default function FoodDistributorDashboard() {
  const { user } = useAuth();
  const [selectedHackathonId, setSelectedHackathonId] = useState<string>("");
  const [selectedSlotId, setSelectedSlotId] = useState<string>("");
  const [manualCode, setManualCode] = useState("");
  const [search, setSearch] = useState("");
  const [lastScanResult, setLastScanResult] = useState<{
    ok: boolean;
    message: string;
    nextSlotName?: string;
  } | null>(null);

  const { data: overview, isLoading } = useFoodDistributorOverview(selectedHackathonId || undefined);
  const redeemToken = useRedeemFoodToken();

  const hackathons = overview?.hackathons || [];
  const summary = overview?.summary;
  const slots = summary?.slots || [];
  const tokens = summary?.tokens || [];
  const stats = summary?.stats || {
    total_registered_participants: 0,
    total_checked_in_participants: 0,
    pending_checkin_participants: 0,
  };

  useEffect(() => {
    if (!selectedHackathonId && overview?.selected_hackathon_id) {
      setSelectedHackathonId(overview.selected_hackathon_id);
    }
  }, [overview?.selected_hackathon_id, selectedHackathonId]);

  useEffect(() => {
    if (slots.length > 0 && (!selectedSlotId || !slots.some((s: any) => s.id === selectedSlotId))) {
      setSelectedSlotId(summary?.active_slot_id || slots[0].id);
    }
  }, [slots, summary?.active_slot_id, selectedSlotId]);

  const currentSlot = slots.find((s: any) => s.id === selectedSlotId) || slots[0] || null;

  const handleRedeemCode = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    try {
      const res = await redeemToken.mutateAsync({
        qr_token: clean,
        expected_slot_id: currentSlot?.id,
      });
      setLastScanResult({
        ok: true,
        message: res.message,
        nextSlotName: res.next_slot?.name,
      });
      setManualCode("");
      toast.success(res.message);
    } catch (err: any) {
      const msg = err.message || "Unable to redeem token";
      setLastScanResult({ ok: false, message: msg });
      toast.error(msg);
    }
  };

  const handleMarkServedRow = async (tokenRow: any) => {
    try {
      const res = await redeemToken.mutateAsync({
        token_id: tokenRow.id,
        expected_slot_id: currentSlot?.id,
      });
      setLastScanResult({
        ok: true,
        message: res.message,
        nextSlotName: res.next_slot?.name,
      });
      toast.success(res.message);
    } catch (err: any) {
      const msg = err.message || "Failed to mark meal served";
      setLastScanResult({ ok: false, message: msg });
      toast.error(msg);
    }
  };

  const slotTokens = tokens.filter((t: any) => {
    if (currentSlot && t.food_slot_id !== currentSlot.id) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (t.participant_name || "").toLowerCase().includes(q) ||
      (t.team_name || "").toLowerCase().includes(q) ||
      (t.qr_token || "").toLowerCase().includes(q) ||
      (t.participant_email || "").toLowerCase().includes(q)
    );
  });

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400 mb-1">
              <UtensilsCrossed className="h-3.5 w-3.5" />
              Food Counter Desk
              {user?.distributor_code && (
                <Badge className="font-mono tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  {user.distributor_code}
                </Badge>
              )}
            </div>
            <h1 className="text-2xl font-bold">Food Token Scanner & Distribution</h1>
            <p className="text-muted-foreground text-sm">
              Scan participant QRs or mark meals served. Redeeming a slot immediately expires that QR and unlocks the participant's next meal slot.
            </p>
          </div>

          {hackathons.length > 0 && (
            <Select value={selectedHackathonId || overview?.selected_hackathon_id || ""} onValueChange={setSelectedHackathonId}>
              <SelectTrigger className="w-full sm:w-64 bg-background/50 border-border/50 rounded-xl">
                <SelectValue placeholder="Select Hackathon" />
              </SelectTrigger>
              <SelectContent className="glass-card">
                {hackathons.map((h: any) => (
                  <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </motion.div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : hackathons.length === 0 ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">
              No active hackathons currently have the Food Token System enabled by Admin.
            </p>
          </Card>
        ) : (
          <>
            {/* Meal Slot Selector Pills */}
            <div className="flex flex-wrap gap-2">
              {slots.map((slot: any) => {
                const isSelected = currentSlot?.id === slot.id;
                return (
                  <Button
                    key={slot.id}
                    type="button"
                    variant={isSelected ? "default" : "outline"}
                    onClick={() => setSelectedSlotId(slot.id)}
                    className={`rounded-xl gap-2 text-xs ${
                      isSelected ? "bg-gradient-to-r from-emerald-600 to-primary text-white" : ""
                    }`}
                  >
                    <UtensilsCrossed className="h-3.5 w-3.5" />
                    {slot.name}
                    <Badge variant="secondary" className="text-[10px] px-1.5">
                      {slot.used_tokens}/{slot.target_food_count}
                    </Badge>
                  </Button>
                );
              })}
            </div>

            {/* Auto Food Count & Slot KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card className="glass-card-hover">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Checked-In Count</CardTitle>
                  <Users className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{stats.total_checked_in_participants}</div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Out of {stats.total_registered_participants} registered
                  </p>
                </CardContent>
              </Card>

              <Card className="glass-card-hover border-primary/20">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Slot Allocation</CardTitle>
                  <UtensilsCrossed className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-primary">
                    {currentSlot?.target_food_count ?? 0}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {currentSlot?.is_manual_count ? "Admin slot limit" : "Auto from check-in count"}
                  </p>
                </CardContent>
              </Card>

              <Card className="glass-card-hover border-emerald-500/20">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Served ({currentSlot?.name || "Slot"})</CardTitle>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-emerald-400">
                    {currentSlot?.used_tokens ?? 0}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">QR tokens redeemed & expired</p>
                </CardContent>
              </Card>

              <Card className="glass-card-hover border-amber-500/20">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Remaining Meals</CardTitle>
                  <Clock className="h-4 w-4 text-amber-400" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-amber-400">
                    {currentSlot?.remaining_count ?? 0}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">Unredeemed for this slot</p>
                </CardContent>
              </Card>
            </div>

            {/* Scanner & Manual Code Entry */}
            <Card className="glass-card border-primary/25">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <ScanLine className="h-5 w-5 text-primary" />
                  Scan or Enter Participant QR Token {currentSlot ? `— ${currentSlot.name}` : ""}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  <div className="p-4 rounded-xl bg-background/40 border border-border/40">
                    <QrScannerCamera
                      onScan={(code) => handleRedeemCode(code)}
                      disabled={redeemToken.isPending || !currentSlot}
                    />
                  </div>

                  <div className="space-y-4">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleRedeemCode(manualCode);
                      }}
                      className="space-y-3 p-4 rounded-xl bg-background/40 border border-border/40"
                    >
                      <p className="text-xs font-medium text-muted-foreground">
                        USB Scanner or Manual Token Code Entry
                      </p>
                      <div className="flex gap-2">
                        <Input
                          placeholder="Enter code e.g. FD-A1B2C3D4E5"
                          value={manualCode}
                          onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                          className="bg-background/60 rounded-xl font-mono uppercase"
                        />
                        <Button
                          type="submit"
                          disabled={redeemToken.isPending || !manualCode.trim() || !currentSlot}
                          className="bg-gradient-to-r from-emerald-600 to-primary text-white rounded-xl gap-1.5 shrink-0"
                        >
                          <QrCode className="h-4 w-4" />
                          {redeemToken.isPending ? "Serving..." : "Verify & Serve"}
                        </Button>
                      </div>
                    </form>

                    {lastScanResult && (
                      <div
                        className={`p-4 rounded-xl border flex items-start gap-3 ${
                          lastScanResult.ok
                            ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300"
                            : "bg-destructive/10 border-destructive/35 text-destructive"
                        }`}
                      >
                        {lastScanResult.ok ? (
                          <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                        ) : (
                          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-1 text-sm">
                          <p className="font-medium">{lastScanResult.message}</p>
                          {lastScanResult.ok && lastScanResult.nextSlotName && (
                            <p className="text-xs opacity-90">
                              Participant's Food Pass automatically advanced to next slot:{" "}
                              <strong>{lastScanResult.nextSlotName}</strong>
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Participant List for Manual Marking */}
            <Card className="glass-card">
              <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
                <CardTitle className="text-lg">
                  {currentSlot?.name || "Slot"} — Checked-In Participants ({slotTokens.length})
                </CardTitle>
                <div className="relative w-full sm:w-72">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Search name, team, or token..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9 bg-background/50 rounded-xl"
                  />
                </div>
              </CardHeader>
              <CardContent>
                {slotTokens.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-8">
                    No checked-in participant tokens found for this meal slot yet.
                  </p>
                ) : (
                  <>
                    {/* Mobile Card List */}
                    <div className="md:hidden space-y-3">
                      {slotTokens.map((tok: any) => (
                        <div key={tok.id} className="p-3.5 rounded-2xl bg-background/50 border border-border/50 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold text-sm truncate">{tok.participant_name}</p>
                              <p className="text-xs text-muted-foreground truncate">
                                {tok.team_name || "—"} • <span className="font-mono">{tok.qr_token}</span>
                              </p>
                            </div>
                            {tok.status === "used" ? (
                              <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] shrink-0">
                                Served
                              </Badge>
                            ) : tok.status === "expired" ? (
                              <Badge variant="outline" className="text-destructive border-destructive/30 text-[10px] shrink-0">
                                Expired
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-primary border-primary/30 bg-primary/10 text-[10px] shrink-0">
                                Active
                              </Badge>
                            )}
                          </div>
                          {tok.status === "active" && (
                            <Button
                              size="sm"
                              disabled={redeemToken.isPending}
                              onClick={() => handleMarkServedRow(tok)}
                              className="w-full h-9 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl gap-1.5"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Mark Served
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block rounded-xl overflow-hidden border border-border/50">
                      <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead>Participant</TableHead>
                          <TableHead>Team</TableHead>
                          <TableHead>Token Code</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {slotTokens.map((tok: any) => (
                          <TableRow key={tok.id} className="hover:bg-muted/30">
                            <TableCell>
                              <p className="font-medium text-sm">{tok.participant_name}</p>
                              <p className="text-[11px] text-muted-foreground">{tok.participant_email || "—"}</p>
                            </TableCell>
                            <TableCell className="text-xs">{tok.team_name || "—"}</TableCell>
                            <TableCell className="font-mono text-xs">{tok.qr_token}</TableCell>
                            <TableCell>
                              {tok.status === "used" ? (
                                <div className="space-y-0.5">
                                  <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px]">
                                    Served • QR Expired
                                  </Badge>
                                  {tok.redeemed_at && (
                                    <p className="text-[10px] text-muted-foreground">
                                      {new Date(tok.redeemed_at).toLocaleTimeString()}
                                    </p>
                                  )}
                                </div>
                              ) : tok.status === "expired" ? (
                                <Badge variant="outline" className="text-destructive border-destructive/30 text-[10px]">
                                  Slot Expired
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-primary border-primary/30 bg-primary/10 text-[10px]">
                                  Active / Ready
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {tok.status === "active" ? (
                                <Button
                                  size="sm"
                                  disabled={redeemToken.isPending}
                                  onClick={() => handleMarkServedRow(tok)}
                                  className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg gap-1"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Mark Served
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">
                                  {tok.status === "used" ? "Completed" : "Expired"}
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
