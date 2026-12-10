import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Trash2, Wand2, FileSpreadsheet, Download, Upload, UtensilsCrossed } from "lucide-react";
import { motion } from "framer-motion";
import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useHackathons, useCreateHackathon, useUpdateHackathon, usePhases } from "@/hooks/useData";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { downloadSampleScheduleXlsx, parseScheduleFile, normalizeDbPhaseToSlot, formatForDateTimeInput } from "@/lib/scheduleUtils";
import { downloadHackathonSetupCsv } from "@/lib/hackathonSetupCsv";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function AdminHackathons() {
  const navigate = useNavigate();
  const { data: hackathons, isLoading } = useHackathons();
  const { data: allPhases } = usePhases();
  const createHackathon = useCreateHackathon();
  const updateHackathon = useUpdateHackathon();
  const qc = useQueryClient();
  const scheduleInputRef = useRef<HTMLInputElement>(null);
  const [scheduleTargetHack, setScheduleTargetHack] = useState<any>(null);
  const [applyingSchedule, setApplyingSchedule] = useState(false);
  const [open, setOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editId, setEditId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [winnerCount, setWinnerCount] = useState(3);
  const [maxTeamSize, setMaxTeamSize] = useState(4);
  const [instructions, setInstructions] = useState("");
  const [registrationDeadline, setRegistrationDeadline] = useState("");
  const INITIAL_DEFAULT_PHASES = [
    { id: "inauguration", name: "Inauguration & Briefing", durationMinutes: 60, maxMarks: 0, enabled: true },
    { id: "ideation", name: "Ideation & Problem Framing", durationMinutes: 60, maxMarks: 20, enabled: true },
    { id: "prototype", name: "Prototype & Code Development", durationMinutes: 240, maxMarks: 50, enabled: true },
    { id: "presentation", name: "Final Project Presentation", durationMinutes: 120, maxMarks: 30, enabled: true },
    { id: "valedictory", name: "Valedictory & Prize Distribution", durationMinutes: 60, maxMarks: 0, enabled: true },
  ];

  const [defaultPhases, setDefaultPhases] = useState(INITIAL_DEFAULT_PHASES);
  const [autoAllocatePhases, setAutoAllocatePhases] = useState(true);

  const INITIAL_FOOD_SLOTS = [
    { id: "breakfast", name: "Morning Breakfast", meal_type: "breakfast", offsetMinutes: 0, durationMinutes: 90, allocated_count: "", enabled: true },
    { id: "lunch", name: "Afternoon Lunch", meal_type: "lunch", offsetMinutes: 240, durationMinutes: 90, allocated_count: "", enabled: true },
    { id: "snacks", name: "Evening Snacks", meal_type: "snacks", offsetMinutes: 480, durationMinutes: 60, allocated_count: "", enabled: true },
    { id: "dinner", name: "Dinner", meal_type: "dinner", offsetMinutes: 690, durationMinutes: 90, allocated_count: "", enabled: true },
  ];
  const [foodTokensEnabled, setFoodTokensEnabled] = useState(false);
  const [foodSlots, setFoodSlots] = useState(INITIAL_FOOD_SLOTS);

  // Recalculate end date and phase times when start date or durations change
  const calculateTimings = (startStr: string, phasesList: typeof INITIAL_DEFAULT_PHASES) => {
    if (!startStr) return { calculatedPhases: [], calculatedEnd: "" };
    let startTime = new Date(startStr).getTime();
    if (isNaN(startTime)) return { calculatedPhases: [], calculatedEnd: "" };

    const calculatedPhases = [];
    for (const p of phasesList) {
      if (!p.enabled) continue;
      const pStart = new Date(startTime);
      const pEnd = new Date(startTime + p.durationMinutes * 60 * 1000);
      startTime = pEnd.getTime();
      calculatedPhases.push({
        id: p.id,
        name: p.name,
        description: `${p.durationMinutes} min round`,
        max_marks: p.maxMarks,
        start_date: pStart.toISOString(),
        end_date: pEnd.toISOString(),
        timer_enabled: true,
        durationMinutes: p.durationMinutes
      });
    }

    const calculatedEnd = startTime ? formatForDateTimeInput(new Date(startTime).toISOString()) : "";
    return { calculatedPhases, calculatedEnd };
  };

  const handleStartDateChange = (newStart: string) => {
    setStartDate(newStart);
    if (autoAllocatePhases && newStart) {
      const { calculatedEnd } = calculateTimings(newStart, defaultPhases);
      if (calculatedEnd) setEndDate(calculatedEnd);
    }
  };

  const togglePhaseEnabled = (idx: number) => {
    const updated = [...defaultPhases];
    updated[idx].enabled = !updated[idx].enabled;
    setDefaultPhases(updated);
    if (autoAllocatePhases && startDate) {
      const { calculatedEnd } = calculateTimings(startDate, updated);
      if (calculatedEnd) setEndDate(calculatedEnd);
    }
  };

  const updatePhaseDuration = (idx: number, mins: number) => {
    const updated = [...defaultPhases];
    updated[idx].durationMinutes = Math.max(15, mins);
    setDefaultPhases(updated);
    if (autoAllocatePhases && startDate) {
      const { calculatedEnd } = calculateTimings(startDate, updated);
      if (calculatedEnd) setEndDate(calculatedEnd);
    }
  };

  const handleCreate = async () => {
    if (!name.trim()) return toast.error("Name is required");
    try {
      const { calculatedPhases } = calculateTimings(startDate, defaultPhases);
      const baseTime = startDate ? new Date(startDate).getTime() : Date.now();
      const validBase = isNaN(baseTime) ? Date.now() : baseTime;
      const preparedFoodSlots = foodTokensEnabled
        ? foodSlots
            .filter((fs) => fs.enabled && fs.name.trim())
            .map((fs, idx) => ({
              sort_order: idx + 1,
              name: fs.name.trim(),
              meal_type: fs.meal_type,
              start_time: new Date(validBase + fs.offsetMinutes * 60000).toISOString(),
              end_time: new Date(validBase + (fs.offsetMinutes + fs.durationMinutes) * 60000).toISOString(),
              allocated_count: fs.allocated_count.trim() === "" ? null : Number(fs.allocated_count),
              is_active: true,
            }))
        : [];
      await createHackathon.mutateAsync({
        name,
        description: description || undefined,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        winner_count: winnerCount,
        max_team_size: maxTeamSize,
        instructions: instructions || undefined,
        registration_deadline: registrationDeadline || undefined,
        phases: autoAllocatePhases ? calculatedPhases : [],
        food_tokens_enabled: foodTokensEnabled,
        food_slots: preparedFoodSlots,
      } as any);
      toast.success("Hackathon created with default phases! 🚀");
      setOpen(false);
      resetForm();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleEdit = (hack: any) => {
    setEditId(hack.id);
    setName(hack.name);
    setDescription(hack.description || "");
    setInstructions(hack.instructions || "");
    setStartDate(formatForDateTimeInput(hack.start_date));
    setEndDate(formatForDateTimeInput(hack.end_date));
    setRegistrationDeadline(formatForDateTimeInput(hack.registration_deadline));
    setWinnerCount(hack.winner_count);
    setMaxTeamSize(hack.max_team_size ?? 4);
    setFoodTokensEnabled(Boolean(hack.food_tokens_enabled));
    setEditOpen(true);
  };

  const handleUpdate = async () => {
    if (!name.trim()) return toast.error("Name is required");
    try {
      await updateHackathon.mutateAsync({
        id: editId,
        name,
        description: description || null,
        instructions: instructions || null,
        start_date: startDate || null,
        end_date: endDate || null,
        registration_deadline: registrationDeadline || null,
        winner_count: winnerCount,
        max_team_size: maxTeamSize,
        food_tokens_enabled: foodTokensEnabled,
      });
      toast.success("Hackathon updated!");
      setEditOpen(false);
      resetForm();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await fetchApi(`/hackathons/${deleteId}`, { method: "DELETE" });
      toast.success("Hackathon deleted");
      qc.invalidateQueries({ queryKey: ["hackathons"] });
      qc.invalidateQueries({ queryKey: ["phases"] });
      qc.invalidateQueries({ queryKey: ["domains"] });
      qc.invalidateQueries({ queryKey: ["teams"] });
      qc.invalidateQueries({ queryKey: ["admin-teams"] });
      qc.invalidateQueries({ queryKey: ["team-jury-assignments"] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleteId(null);
    }
  };

  const handleToggleActive = async (id: string, currentlyActive: boolean) => {
    try {
      await updateHackathon.mutateAsync({ id, is_active: !currentlyActive });
      toast.success(currentlyActive ? "Hackathon deactivated" : "Hackathon activated");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDownloadHackSchedule = (hack: any) => {
    const hackPhases = (allPhases || [])
      .filter((p: any) => p.hackathon_id === hack.id)
      .map((p: any, idx: number) => normalizeDbPhaseToSlot(p, idx));
    downloadSampleScheduleXlsx(hack.name, hackPhases);
    toast.success(`Downloaded schedule sheet for "${hack.name}"`);
  };

  const handleQuickScheduleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !scheduleTargetHack) return;
    setApplyingSchedule(true);
    try {
      const { slots, errors } = await parseScheduleFile(file);
      if (slots.length === 0) {
        toast.error(errors[0] || "No valid slots found in file.");
        return;
      }
      if (errors.length > 0) {
        toast.error(errors[0]);
        return;
      }
      await fetchApi(`/admin/hackathons/${scheduleTargetHack.id}/apply-schedule`, {
        method: "POST",
        body: JSON.stringify({ slots, replace_existing: true, sync_hackathon_dates: true }),
      });
      qc.invalidateQueries({ queryKey: ["hackathons"] });
      qc.invalidateQueries({ queryKey: ["phases"] });
      qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      toast.success(`Schedule applied to "${scheduleTargetHack.name}" across all areas! 🎉`);
    } catch (err: any) {
      toast.error(err.message || "Failed to apply schedule");
    } finally {
      setApplyingSchedule(false);
      setScheduleTargetHack(null);
      if (scheduleInputRef.current) scheduleInputRef.current.value = "";
    }
  };

  const resetForm = () => {
    setName("");
    setDescription("");
    setStartDate("");
    setEndDate("");
    setWinnerCount(3);
    setMaxTeamSize(4);
    setInstructions("");
    setRegistrationDeadline("");
    setEditId("");
    setDefaultPhases(INITIAL_DEFAULT_PHASES);
    setFoodTokensEnabled(false);
    setFoodSlots(INITIAL_FOOD_SLOTS);
  };

  const renderCreateForm = () => {
    const { calculatedPhases } = calculateTimings(startDate, defaultPhases);
    return (
      <div className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
        <div className="space-y-2">
          <Label>Hackathon Name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="HackFest 2026" className="bg-background/50 border-border/50" />
        </div>
        <div className="space-y-2">
          <Label>Description</Label>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your hackathon..." className="bg-background/50 border-border/50" />
        </div>
        <div className="space-y-2">
          <Label>Instructions</Label>
          <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions for participants..." className="bg-background/50 border-border/50" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Hackathon Start Time</Label>
            <Input type="datetime-local" value={startDate} onChange={(e) => handleStartDateChange(e.target.value)} className="bg-background/50 border-border/50" />
          </div>
          <div className="space-y-2">
            <Label>Hackathon End Time (Auto-calculated)</Label>
            <Input type="datetime-local" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="bg-background/50 border-border/50" />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Registration Deadline</Label>
          <Input type="datetime-local" value={registrationDeadline} onChange={(e) => setRegistrationDeadline(e.target.value)} className="bg-background/50 border-border/50" />
        </div>

        {/* Default Phases Auto-Allocation Section */}
        <div className="p-4 rounded-xl bg-background/30 border border-primary/20 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-primary">Default Phases & Auto Timing Allocation</h4>
              <p className="text-xs text-muted-foreground">Select default phases to auto-generate and schedule sequentially from Start Time.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium">Auto-Allocate</span>
              <input
                type="checkbox"
                checked={autoAllocatePhases}
                onChange={(e) => setAutoAllocatePhases(e.target.checked)}
                className="h-4 w-4 rounded accent-primary cursor-pointer"
              />
            </div>
          </div>

          {autoAllocatePhases && (
            <div className="space-y-2 pt-2 border-t border-border/20">
              {defaultPhases.map((p, idx) => {
                const calc = calculatedPhases.find((cp) => cp.id === p.id);
                return (
                  <div key={p.id} className="flex items-center justify-between p-2.5 rounded-lg bg-background/50 border border-border/30 text-xs">
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="checkbox"
                        checked={p.enabled}
                        onChange={() => togglePhaseEnabled(idx)}
                        className="h-3.5 w-3.5 accent-primary cursor-pointer"
                      />
                      <span className={`font-medium ${p.enabled ? "" : "line-through text-muted-foreground"}`}>{p.name}</span>
                    </div>
                    {p.enabled && (
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1">
                          <span className="text-muted-foreground">Duration:</span>
                          <Input
                            type="number"
                            value={p.durationMinutes}
                            onChange={(e) => updatePhaseDuration(idx, Number(e.target.value))}
                            className="w-16 h-6 text-xs p-1 text-center bg-background/80"
                            min={15}
                            step={15}
                          />
                          <span className="text-muted-foreground">min</span>
                        </div>
                        {calc && startDate && (
                          <div className="text-[11px] text-primary font-mono bg-primary/10 px-2 py-0.5 rounded">
                            {new Date(calc.start_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(calc.end_date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Food Token & Meal Slots Configuration */}
        <div className="p-4 rounded-xl bg-background/30 border border-primary/20 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-primary flex items-center gap-1.5">
                <UtensilsCrossed className="h-4 w-4" /> Food Token & QR Pass System
              </h4>
              <p className="text-xs text-muted-foreground">
                Optional: Auto-generate slot-wise food QRs based on checked-in participant count.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium">{foodTokensEnabled ? "Enabled" : "Disabled"}</span>
              <input
                type="checkbox"
                checked={foodTokensEnabled}
                onChange={(e) => setFoodTokensEnabled(e.target.checked)}
                className="h-4 w-4 rounded accent-primary cursor-pointer"
              />
            </div>
          </div>

          {foodTokensEnabled && (
            <div className="space-y-2 pt-2 border-t border-border/20">
              {foodSlots.map((fs, idx) => (
                <div key={fs.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-background/50 border border-border/30 text-xs">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={fs.enabled}
                      onChange={() =>
                        setFoodSlots((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, enabled: !item.enabled } : item))
                        )
                      }
                      className="h-3.5 w-3.5 accent-primary cursor-pointer"
                    />
                    <Input
                      value={fs.name}
                      onChange={(e) =>
                        setFoodSlots((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      className="h-7 w-40 text-xs bg-background/80"
                    />
                  </div>
                  {fs.enabled && (
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">Count:</span>
                      <Input
                        type="number"
                        min={0}
                        placeholder="Auto (Check-in)"
                        value={fs.allocated_count}
                        onChange={(e) =>
                          setFoodSlots((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, allocated_count: e.target.value } : item))
                          )
                        }
                        className="w-28 h-7 text-xs bg-background/80"
                      />
                    </div>
                  )}
                </div>
              ))}
              <p className="text-[11px] text-muted-foreground">
                More meal slots & exact times can also be edited anytime under Food Tokens & QR.
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Winner Count</Label>
            <Input type="number" value={winnerCount} onChange={(e) => setWinnerCount(Number(e.target.value))} min={1} max={20} className="bg-background/50 border-border/50" />
          </div>
          <div className="space-y-2">
            <Label>Max Team Size</Label>
            <Input type="number" value={maxTeamSize} onChange={(e) => setMaxTeamSize(Number(e.target.value))} min={1} max={20} className="bg-background/50 border-border/50" />
          </div>
        </div>
        <Button onClick={handleCreate} disabled={createHackathon.isPending} className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
          {createHackathon.isPending ? "Creating..." : "Create Hackathon"}
        </Button>
      </div>
    );
  };

  const renderEditForm = () => (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label>Name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="HackFest 2026" className="bg-background/50 border-border/50" />
      </div>
      <div className="space-y-2">
        <Label>Description</Label>
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your hackathon..." className="bg-background/50 border-border/50" />
      </div>
      <div className="space-y-2">
        <Label>Instructions</Label>
        <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions for participants..." className="bg-background/50 border-border/50" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Start Date</Label>
          <Input type="datetime-local" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="bg-background/50 border-border/50" />
        </div>
        <div className="space-y-2">
          <Label>End Date</Label>
          <Input type="datetime-local" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="bg-background/50 border-border/50" />
        </div>
      </div>
      <div className="space-y-2">
        <Label>Registration Deadline</Label>
        <Input type="datetime-local" value={registrationDeadline} onChange={(e) => setRegistrationDeadline(e.target.value)} className="bg-background/50 border-border/50" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Winner Count</Label>
          <Input type="number" value={winnerCount} onChange={(e) => setWinnerCount(Number(e.target.value))} min={1} max={20} className="bg-background/50 border-border/50" />
        </div>
        <div className="space-y-2">
          <Label>Max Team Size</Label>
          <Input type="number" value={maxTeamSize} onChange={(e) => setMaxTeamSize(Number(e.target.value))} min={1} max={20} className="bg-background/50 border-border/50" />
        </div>
      </div>
      <div className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
        <div>
          <Label className="text-sm">Enable Food Token System</Label>
          <p className="text-xs text-muted-foreground">Auto-generate meal QR passes for checked-in participants</p>
        </div>
        <input
          type="checkbox"
          checked={foodTokensEnabled}
          onChange={(e) => setFoodTokensEnabled(e.target.checked)}
          className="h-4 w-4 rounded accent-primary cursor-pointer"
        />
      </div>
      <Button onClick={handleUpdate} disabled={updateHackathon.isPending} className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
        {updateHackathon.isPending ? "Saving..." : "Save Changes"}
      </Button>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Hackathons</h1>
            <p className="text-muted-foreground text-sm">Create and manage hackathon events.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => { downloadHackathonSetupCsv(); toast.success("Downloaded Sample Hackathon Setup CSV!"); }} className="rounded-xl gap-2">
              <FileSpreadsheet className="h-4 w-4 text-primary" /> Sample Setup CSV
            </Button>
            <Button variant="outline" onClick={() => navigate("/admin/setup-wizard")} className="rounded-xl gap-2">
              <Wand2 className="h-4 w-4 text-primary" /> Setup Wizard / Upload CSV
            </Button>
            <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) resetForm(); }}>
              <DialogTrigger asChild>
                <Button className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2">
                  <Plus className="h-4 w-4" /> New Hackathon
                </Button>
              </DialogTrigger>
              <DialogContent className="glass-card max-w-xl">
                <DialogHeader>
                  <DialogTitle>Create Hackathon</DialogTitle>
                </DialogHeader>
                {renderCreateForm()}
              </DialogContent>
            </Dialog>
          </div>
        </motion.div>
        <input ref={scheduleInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleQuickScheduleUpload} className="hidden" />

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !hackathons || hackathons.length === 0 ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">No hackathons yet. Create your first one!</p>
          </Card>
        ) : (
          <div className="grid gap-4">
            {hackathons.map((hack, i) => (
              <motion.div key={hack.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card className="glass-card-hover">
                  <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-6">
                    <div>
                      <h3 className="text-lg font-semibold">{hack.name}</h3>
                      <p className="text-sm text-muted-foreground">
                        {hack.start_date ? new Date(hack.start_date).toLocaleDateString() : "No start date"}
                        {hack.end_date ? ` – ${new Date(hack.end_date).toLocaleDateString()}` : ""}
                        {" • "}Top {hack.winner_count} winners
                        {" • "}Max {hack.max_team_size} members/team
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Button variant="outline" size="sm" className="rounded-xl gap-1.5 text-xs" onClick={() => handleDownloadHackSchedule(hack)}>
                        <Download className="h-3.5 w-3.5" /> Schedule Doc
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={applyingSchedule}
                        className="rounded-xl gap-1.5 text-xs"
                        onClick={() => {
                          setScheduleTargetHack(hack);
                          scheduleInputRef.current?.click();
                        }}
                      >
                        <Upload className="h-3.5 w-3.5" /> Upload Schedule
                      </Button>
                      <Button variant="outline" size="sm" className="rounded-xl gap-1.5 text-xs" onClick={() => navigate(`/admin/setup-wizard?hackathonId=${hack.id}`)}>
                        <Wand2 className="h-3.5 w-3.5 text-primary" /> Wizard
                      </Button>
                      <Badge
                        variant="outline"
                        className={`cursor-pointer ${hack.is_active ? "status-completed" : "status-pending"}`}
                        onClick={() => handleToggleActive(hack.id, hack.is_active)}
                      >
                        {hack.is_active ? "Active" : "Inactive"}
                      </Badge>
                      <Button variant="ghost" size="icon" onClick={() => handleEdit(hack)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10" onClick={() => setDeleteId(hack.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={(v) => { setEditOpen(v); if (!v) resetForm(); }}>
        <DialogContent className="glass-card">
          <DialogHeader>
            <DialogTitle>Edit Hackathon</DialogTitle>
          </DialogHeader>
          {renderEditForm()}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent className="glass-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Hackathon</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this hackathon? This action cannot be undone and will remove all associated data.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
