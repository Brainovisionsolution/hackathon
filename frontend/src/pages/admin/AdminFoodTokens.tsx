import { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  UtensilsCrossed, Users, CheckCircle2, Clock, QrCode, Plus, Trash2, Sparkles, Save, Search,
} from "lucide-react";
import { motion } from "framer-motion";
import {
  useHackathons,
  useAdminFoodSummary,
  useSyncHackathonFoodSlots,
} from "@/hooks/useData";
import { formatForDateTimeInput } from "@/lib/scheduleUtils";
import { FoodDistributorsPanel } from "@/components/admin/FoodDistributorsPanel";
import { QrCodeDisplay } from "@/components/QrCodeDisplay";
import { toast } from "sonner";

interface FoodSlotDraft {
  id?: string;
  sort_order: number;
  name: string;
  meal_type: string;
  start_time: string;
  end_time: string;
  allocated_count: string;
  is_active: boolean;
}

const MEAL_TYPE_OPTIONS = [
  { value: "breakfast", label: "Morning Breakfast" },
  { value: "snacks", label: "Snacks / Tea" },
  { value: "lunch", label: "Afternoon Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "meal", label: "Custom Meal" },
];

export default function AdminFoodTokens() {
  const { data: hackathons } = useHackathons();
  const [selectedHackId, setSelectedHackId] = useState<string>("");
  const activeHackId = selectedHackId || hackathons?.[0]?.id || "";

  const { data: summary, isLoading } = useAdminFoodSummary(activeHackId || undefined);
  const syncFoodSlots = useSyncHackathonFoodSlots();

  const [foodEnabled, setFoodEnabled] = useState(false);
  const [slotDrafts, setSlotDrafts] = useState<FoodSlotDraft[]>([]);
  const [slotFilter, setSlotFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [previewToken, setPreviewToken] = useState<any | null>(null);

  useEffect(() => {
    if (!summary) return;
    setFoodEnabled(Boolean(summary.hackathon?.food_tokens_enabled));
    setSlotDrafts(
      (summary.slots || []).map((s: any, idx: number) => ({
        id: s.id,
        sort_order: s.sort_order ?? idx + 1,
        name: s.name || "",
        meal_type: s.meal_type || "meal",
        start_time: formatForDateTimeInput(s.start_time),
        end_time: formatForDateTimeInput(s.end_time),
        allocated_count:
          s.allocated_count !== null && s.allocated_count !== undefined
            ? String(s.allocated_count)
            : "",
        is_active: s.is_active !== false && s.is_active !== 0,
      }))
    );
  }, [summary]);

  const handleToggleEnabled = async (nextEnabled: boolean) => {
    if (!activeHackId) return;
    setFoodEnabled(nextEnabled);
    try {
      await syncFoodSlots.mutateAsync({
        hackathonId: activeHackId,
        food_tokens_enabled: nextEnabled,
      });
      toast.success(
        nextEnabled
          ? "Food Token System enabled for this hackathon!"
          : "Food Token System disabled for this hackathon."
      );
    } catch (err: any) {
      setFoodEnabled(!nextEnabled);
      toast.error(err.message || "Failed to toggle food token system");
    }
  };

  const loadStandardMealSlots = () => {
    const baseStart = summary?.hackathon?.start_date
      ? new Date(summary.hackathon.start_date)
      : new Date();
    const makeWindow = (offsetHours: number, durationMins: number) => {
      const s = new Date(baseStart.getTime() + offsetHours * 3600000);
      const e = new Date(s.getTime() + durationMins * 60000);
      return {
        start_time: formatForDateTimeInput(s.toISOString()),
        end_time: formatForDateTimeInput(e.toISOString()),
      };
    };

    const defaults: FoodSlotDraft[] = [
      { sort_order: 1, name: "Morning Breakfast", meal_type: "breakfast", ...makeWindow(0, 90), allocated_count: "", is_active: true },
      { sort_order: 2, name: "Afternoon Lunch", meal_type: "lunch", ...makeWindow(4, 90), allocated_count: "", is_active: true },
      { sort_order: 3, name: "Evening Snacks", meal_type: "snacks", ...makeWindow(8, 60), allocated_count: "", is_active: true },
      { sort_order: 4, name: "Dinner", meal_type: "dinner", ...makeWindow(11.5, 90), allocated_count: "", is_active: true },
    ];
    setSlotDrafts(defaults);
    toast.info("Loaded 4 standard meal slots. Click 'Save & Sync Food Slots' to apply.");
  };

  const addSlot = () => {
    setSlotDrafts((prev) => [
      ...prev,
      {
        sort_order: prev.length + 1,
        name: `Meal Slot ${prev.length + 1}`,
        meal_type: "meal",
        start_time: "",
        end_time: "",
        allocated_count: "",
        is_active: true,
      },
    ]);
  };

  const updateSlot = (idx: number, patch: Partial<FoodSlotDraft>) => {
    setSlotDrafts((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const removeSlot = (idx: number) => {
    setSlotDrafts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveSlots = async () => {
    if (!activeHackId) return;
    const valid = slotDrafts.filter((s) => s.name.trim());
    try {
      await syncFoodSlots.mutateAsync({
        hackathonId: activeHackId,
        food_tokens_enabled: foodEnabled,
        slots: valid.map((s, idx) => ({
          id: s.id,
          sort_order: Number(s.sort_order) || idx + 1,
          name: s.name.trim(),
          meal_type: s.meal_type,
          start_time: s.start_time || null,
          end_time: s.end_time || null,
          allocated_count: s.allocated_count.trim() === "" ? null : Number(s.allocated_count),
          is_active: s.is_active,
        })),
      });
      toast.success("Food slots & participant QR tokens synced!");
    } catch (err: any) {
      toast.error(err.message || "Failed to sync food slots");
    }
  };

  const stats = summary?.stats || {
    total_teams: 0,
    total_registered_participants: 0,
    total_checked_in_participants: 0,
    pending_checkin_participants: 0,
  };
  const liveSlots = summary?.slots || [];
  const allTokens = summary?.tokens || [];
  const totalMealsServed = allTokens.filter((t: any) => t.status === "used").length;

  const filteredTokens = allTokens.filter((tok: any) => {
    if (slotFilter !== "all" && tok.food_slot_id !== slotFilter) return false;
    if (statusFilter !== "all" && tok.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (tok.participant_name || "").toLowerCase().includes(q) ||
      (tok.team_name || "").toLowerCase().includes(q) ||
      (tok.qr_token || "").toLowerCase().includes(q) ||
      (tok.participant_email || "").toLowerCase().includes(q)
    );
  });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-4"
        >
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <UtensilsCrossed className="h-6 w-6 text-primary" />
              Food Tokens, Meal Slots & Distributors
            </h1>
            <p className="text-muted-foreground text-sm">
              Automatically tracks food counts from checked-in participants, configures time-wise meal slots, generates participant QRs, and manages Food Distributor logins.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {hackathons && hackathons.length > 0 && (
              <Select value={activeHackId} onValueChange={setSelectedHackId}>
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

            {activeHackId && (
              <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-background/50 border border-border/50">
                <span className="text-xs font-medium">
                  Food Token System: {foodEnabled ? "Enabled" : "Disabled"}
                </span>
                <Switch checked={foodEnabled} onCheckedChange={handleToggleEnabled} />
              </div>
            )}
          </div>
        </motion.div>

        {!activeHackId ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">Create a hackathon first to configure Food Tokens and Meal Slots.</p>
          </Card>
        ) : (
          <Tabs defaultValue="slots" className="space-y-6">
            <TabsList className="glass-card p-1">
              <TabsTrigger value="slots">Meal Slots & Live Counts</TabsTrigger>
              <TabsTrigger value="tokens">Participant QR Tokens ({allTokens.length})</TabsTrigger>
              <TabsTrigger value="distributors">Food Distributors</TabsTrigger>
            </TabsList>

            <TabsContent value="slots" className="space-y-6">
              {/* Auto Food Count KPIs from Organizer Check-In */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="glass-card-hover">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Registered Participants</CardTitle>
                    <Users className="h-4 w-4 text-primary" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{stats.total_registered_participants}</div>
                    <p className="text-xs text-muted-foreground mt-1">Across {stats.total_teams} teams</p>
                  </CardContent>
                </Card>

                <Card className="glass-card-hover border-emerald-500/20">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Auto Food Count (Checked-In)</CardTitle>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-emerald-400">{stats.total_checked_in_participants}</div>
                    <p className="text-xs text-muted-foreground mt-1">Based on Organizer Check-In</p>
                  </CardContent>
                </Card>

                <Card className="glass-card-hover border-amber-500/20">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Pending Check-In</CardTitle>
                    <Clock className="h-4 w-4 text-amber-400" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-amber-400">{stats.pending_checkin_participants}</div>
                    <p className="text-xs text-muted-foreground mt-1">Not yet arrived</p>
                  </CardContent>
                </Card>

                <Card className="glass-card-hover border-cyan-500/20">
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Meals Served</CardTitle>
                    <UtensilsCrossed className="h-4 w-4 text-cyan-400" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-cyan-400">{totalMealsServed}</div>
                    <p className="text-xs text-muted-foreground mt-1">Scanned/marked across all slots</p>
                  </CardContent>
                </Card>
              </div>

              {/* Live Slot-wise Count Breakdown */}
              {liveSlots.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {liveSlots.map((slot: any) => (
                    <Card key={slot.id} className="glass-card border-primary/20">
                      <CardContent className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm truncate">{slot.name}</span>
                          <Badge
                            variant="outline"
                            className={`text-[10px] capitalize ${
                              slot.window_status === "active"
                                ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                : slot.window_status === "expired"
                                ? "bg-destructive/15 text-destructive border-destructive/30"
                                : "bg-amber-500/10 text-amber-400 border-amber-500/30"
                            }`}
                          >
                            {slot.window_status}
                          </Badge>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center pt-1">
                          <div className="p-2 rounded-lg bg-background/50">
                            <p className="text-[10px] text-muted-foreground">Target</p>
                            <p className="text-sm font-bold text-primary">{slot.target_food_count}</p>
                          </div>
                          <div className="p-2 rounded-lg bg-background/50">
                            <p className="text-[10px] text-muted-foreground">Served</p>
                            <p className="text-sm font-bold text-emerald-400">{slot.used_tokens}</p>
                          </div>
                          <div className="p-2 rounded-lg bg-background/50">
                            <p className="text-[10px] text-muted-foreground">Left</p>
                            <p className="text-sm font-bold text-amber-400">{slot.remaining_count}</p>
                          </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {slot.is_manual_count
                            ? `Custom cap: ${slot.allocated_count} (Checked-in: ${slot.auto_food_count})`
                            : `Auto-synced to ${slot.auto_food_count} checked-in`}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              {/* Meal Slot Configuration Editor */}
              <Card className="glass-card">
                <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg">Configure Time-Wise Meal Slots</CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Leave "Slot Count" empty for automatic count (= checked-in participants), or enter a particular count for that time slot.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={loadStandardMealSlots} className="rounded-xl gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-primary" /> Load Standard Meals
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={addSlot} className="rounded-xl gap-1.5">
                      <Plus className="h-3.5 w-3.5" /> Add Slot
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={syncFoodSlots.isPending}
                      onClick={handleSaveSlots}
                      className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-1.5"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {syncFoodSlots.isPending ? "Syncing..." : "Save & Sync Slots & QRs"}
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {isLoading ? (
                    <div className="flex justify-center py-8">
                      <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : slotDrafts.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8 border border-dashed border-border/40 rounded-xl">
                      No meal slots configured yet. Click "Load Standard Meals" or "Add Slot" above.
                    </p>
                  ) : (
                    slotDrafts.map((slot, idx) => (
                      <div key={slot.id || idx} className="p-4 rounded-xl bg-background/40 border border-border/40 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                          <div className="md:col-span-1 space-y-1">
                            <Label className="text-[11px]">#</Label>
                            <Input
                              type="number"
                              value={slot.sort_order}
                              onChange={(e) => updateSlot(idx, { sort_order: Number(e.target.value) })}
                              className="h-9 bg-background/60 text-center"
                            />
                          </div>
                          <div className="md:col-span-3 space-y-1">
                            <Label className="text-[11px]">Slot Name *</Label>
                            <Input
                              value={slot.name}
                              onChange={(e) => updateSlot(idx, { name: e.target.value })}
                              placeholder="e.g. Morning Breakfast"
                              className="h-9 bg-background/60"
                            />
                          </div>
                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">Meal Type</Label>
                            <Select value={slot.meal_type} onValueChange={(v) => updateSlot(idx, { meal_type: v })}>
                              <SelectTrigger className="h-9 bg-background/60 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent className="glass-card">
                                {MEAL_TYPE_OPTIONS.map((opt) => (
                                  <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">Start Time</Label>
                            <Input
                              type="datetime-local"
                              value={slot.start_time}
                              onChange={(e) => updateSlot(idx, { start_time: e.target.value })}
                              className="h-9 bg-background/60 text-xs"
                            />
                          </div>
                          <div className="md:col-span-2 space-y-1">
                            <Label className="text-[11px]">End Time</Label>
                            <Input
                              type="datetime-local"
                              value={slot.end_time}
                              onChange={(e) => updateSlot(idx, { end_time: e.target.value })}
                              className="h-9 bg-background/60 text-xs"
                            />
                          </div>
                          <div className="md:col-span-2 flex items-end gap-2">
                            <div className="flex-1 space-y-1">
                              <Label className="text-[11px]">Count (Auto if blank)</Label>
                              <Input
                                type="number"
                                min={0}
                                placeholder={`Auto (${stats.total_checked_in_participants})`}
                                value={slot.allocated_count}
                                onChange={(e) => updateSlot(idx, { allocated_count: e.target.value })}
                                className="h-9 bg-background/60 text-xs"
                              />
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 text-destructive shrink-0"
                              onClick={() => removeSlot(idx)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="tokens" className="space-y-4">
              <Card className="glass-card">
                <CardHeader className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <QrCode className="h-5 w-5 text-primary" />
                      Generated Participant Food Tokens ({filteredTokens.length})
                    </CardTitle>
                    <div className="flex flex-wrap gap-2 w-full sm:w-auto">
                      <Select value={slotFilter} onValueChange={setSlotFilter}>
                        <SelectTrigger className="w-full sm:w-48 h-9 bg-background/50 rounded-xl text-xs">
                          <SelectValue placeholder="All Slots" />
                        </SelectTrigger>
                        <SelectContent className="glass-card">
                          <SelectItem value="all">All Meal Slots</SelectItem>
                          {liveSlots.map((s: any) => (
                            <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select value={statusFilter} onValueChange={setStatusFilter}>
                        <SelectTrigger className="w-full sm:w-36 h-9 bg-background/50 rounded-xl text-xs">
                          <SelectValue placeholder="All Status" />
                        </SelectTrigger>
                        <SelectContent className="glass-card">
                          <SelectItem value="all">All Status</SelectItem>
                          <SelectItem value="active">Active</SelectItem>
                          <SelectItem value="used">Served (Expired)</SelectItem>
                          <SelectItem value="expired">Time Expired</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="relative max-w-md">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      placeholder="Search participant, team, email, or QR token..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-9 bg-background/50 rounded-xl"
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  {filteredTokens.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No food tokens generated yet. Ensure Food Token System is enabled, meal slots exist, and Organizer has checked in participants.
                    </p>
                  ) : (
                    <>
                      {/* Mobile Token Cards */}
                      <div className="md:hidden space-y-3">
                        {filteredTokens.map((tok: any) => {
                          const slot = liveSlots.find((s: any) => s.id === tok.food_slot_id);
                          return (
                            <div key={tok.id} className="p-3.5 rounded-2xl bg-background/50 border border-border/50 space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-semibold text-sm truncate">{tok.participant_name}</p>
                                  <p className="text-xs text-muted-foreground truncate">
                                    {tok.team_name || "—"} • {slot?.name || "—"}
                                  </p>
                                  <p className="font-mono text-[11px] text-primary mt-0.5">{tok.qr_token}</p>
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
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setPreviewToken({ ...tok, slotName: slot?.name })}
                                className="w-full h-8 text-xs rounded-xl gap-1.5"
                              >
                                <QrCode className="h-3.5 w-3.5" /> View QR
                              </Button>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Table */}
                      <div className="hidden md:block rounded-xl overflow-hidden border border-border/50">
                        <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/50">
                            <TableHead>Participant</TableHead>
                            <TableHead>Team</TableHead>
                            <TableHead>Meal Slot</TableHead>
                            <TableHead>Token Code</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">QR</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredTokens.map((tok: any) => {
                            const slot = liveSlots.find((s: any) => s.id === tok.food_slot_id);
                            return (
                              <TableRow key={tok.id} className="hover:bg-muted/30">
                                <TableCell>
                                  <p className="font-medium text-sm">{tok.participant_name}</p>
                                  <p className="text-[11px] text-muted-foreground">{tok.participant_email || "—"}</p>
                                </TableCell>
                                <TableCell className="text-xs">{tok.team_name || "—"}</TableCell>
                                <TableCell className="text-xs">{slot?.name || "—"}</TableCell>
                                <TableCell className="font-mono text-xs">{tok.qr_token}</TableCell>
                                <TableCell>
                                  {tok.status === "used" ? (
                                    <div className="space-y-0.5">
                                      <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px]">
                                        Served (Expired)
                                      </Badge>
                                      {tok.redeemed_at && (
                                        <p className="text-[10px] text-muted-foreground">
                                          {new Date(tok.redeemed_at).toLocaleTimeString()}
                                          {tok.redeemed_by_name ? ` by ${tok.redeemed_by_name}` : ""}
                                        </p>
                                      )}
                                    </div>
                                  ) : tok.status === "expired" ? (
                                    <Badge variant="outline" className="text-destructive border-destructive/30 text-[10px]">
                                      Time Expired
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-primary border-primary/30 bg-primary/10 text-[10px]">
                                      Active / Ready
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell className="text-right">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setPreviewToken({ ...tok, slotName: slot?.name })}
                                    className="h-7 text-xs rounded-lg gap-1"
                                  >
                                    <QrCode className="h-3.5 w-3.5" /> View QR
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="distributors">
              <FoodDistributorsPanel />
            </TabsContent>
          </Tabs>
        )}
      </div>

      <Dialog open={!!previewToken} onOpenChange={(o) => !o && setPreviewToken(null)}>
        <DialogContent className="glass-card sm:max-w-sm text-center">
          <DialogHeader>
            <DialogTitle>{previewToken?.participant_name}</DialogTitle>
          </DialogHeader>
          {previewToken && (
            <div className="flex flex-col items-center space-y-3 py-2">
              <Badge variant="outline">{previewToken.slotName}</Badge>
              {previewToken.status === "active" ? (
                <QrCodeDisplay value={previewToken.qr_token} size={200} />
              ) : (
                <div className="p-6 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-sm font-medium">
                  QR Expired ({previewToken.status === "used" ? "Already Served" : "Slot Ended"})
                </div>
              )}
              <p className="font-mono text-sm font-bold tracking-wider">{previewToken.qr_token}</p>
              <p className="text-xs text-muted-foreground">{previewToken.team_name}</p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
