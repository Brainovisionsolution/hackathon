import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Plus, Timer, Trash2, ListChecks, Download, Upload, Wand2 } from "lucide-react";
import { motion } from "framer-motion";
import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { usePhases, useCreatePhase, useUpdatePhase, useDeletePhase, useHackathons, useApprovedJuryUsers } from "@/hooks/useData";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  SLOT_TYPE_OPTIONS,
  downloadSampleScheduleXlsx,
  parseScheduleFile,
  normalizeDbPhaseToSlot,
  formatForDateTimeInput,
} from "@/lib/scheduleUtils";
import { HackathonScheduleTimeline } from "@/components/HackathonScheduleTimeline";

function PhaseSchemaDialog({ phase, onClose }: { phase: any; onClose: () => void }) {
  const updatePhase = useUpdatePhase();
  const [fields, setFields] = useState<{ label: string, type: string, required: boolean }[]>(
    () => {
      if (phase?.task_schema) {
        try { return JSON.parse(phase.task_schema); } catch (e) { return []; }
      }
      return [];
    }
  );

  const addField = () => setFields([...fields, { label: "", type: "text", required: true }]);
  const removeField = (index: number) => setFields(fields.filter((_, i) => i !== index));
  const updateField = (index: number, key: string, value: any) => {
    const updated = [...fields];
    (updated[index] as any)[key] = value;
    setFields(updated);
  };

  const handleSave = async () => {
    try {
      await updatePhase.mutateAsync({
        id: phase.id,
        task_schema: JSON.stringify(fields)
      });
      toast.success("Submission form schema saved!");
      onClose();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4 pt-4">
      <p className="text-sm text-muted-foreground">Define the custom submission fields required from teams for <strong>{phase.name}</strong>.</p>

      <div className="space-y-3 max-h-64 overflow-y-auto pr-2">
        {fields.map((f, idx) => (
          <div key={idx} className="flex gap-2 items-start p-3 rounded-lg bg-background/30 border border-border/30">
            <div className="flex-1 space-y-2">
              <Label className="text-xs">Field Label</Label>
              <Input value={f.label} onChange={(e) => updateField(idx, 'label', e.target.value)} placeholder="e.g. GitHub Link" className="bg-background/50 h-8 text-sm" />
            </div>
            <div className="w-32 space-y-2">
              <Label className="text-xs">Type</Label>
              <Select value={f.type} onValueChange={(v) => updateField(idx, 'type', v)}>
                <SelectTrigger className="bg-background/50 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent className="glass-card">
                  <SelectItem value="text">Short Text</SelectItem>
                  <SelectItem value="textarea">Long Text</SelectItem>
                  <SelectItem value="link">URL / Link</SelectItem>
                  <SelectItem value="file">File Upload</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col items-center justify-center gap-2 pt-1">
              <div className="flex items-center gap-1 pt-4">
                <Checkbox checked={f.required} onCheckedChange={(v) => updateField(idx, 'required', !!v)} id={`req-${idx}`} />
                <Label htmlFor={`req-${idx}`} className="text-[10px]">Req</Label>
              </div>
            </div>
            <div className="pt-6 pl-2">
              <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive" onClick={() => removeField(idx)}>
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </div>
        ))}
        {fields.length === 0 && (
          <p className="text-xs text-muted-foreground text-center py-4">No custom fields defined. The submission form will be empty.</p>
        )}
      </div>

      <Button variant="outline" size="sm" onClick={addField} className="w-full border-dashed gap-2">
        <Plus className="h-4 w-4" /> Add Field
      </Button>

      <div className="flex gap-2 pt-2">
        <Button onClick={onClose} variant="ghost" className="w-full">Cancel</Button>
        <Button onClick={handleSave} disabled={updatePhase.isPending} className="w-full bg-gradient-to-r from-primary to-neon-blue text-primary-foreground">
          Save Form Schema
        </Button>
      </div>
    </div>
  );
}

export default function AdminPhases() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const scheduleFileRef = useRef<HTMLInputElement>(null);
  const { data: hackathons } = useHackathons();
  const { data: phases, isLoading } = usePhases();
  const { data: juryUsers } = useApprovedJuryUsers();
  const createPhase = useCreatePhase();
  const updatePhase = useUpdatePhase();
  const deletePhase = useDeletePhase();
  const [open, setOpen] = useState(false);
  const [hackathonFilter, setHackathonFilter] = useState<string>("all");
  const [uploadingSchedule, setUploadingSchedule] = useState(false);
  const [tasksPhase, setTasksPhase] = useState<any>(null);
  const [editPhaseItem, setEditPhaseItem] = useState<any>(null);
  const [name, setName] = useState("");
  const [hackathonId, setHackathonId] = useState("");
  const [maxMarks, setMaxMarks] = useState(100);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [timerEnabled, setTimerEnabled] = useState(true);

  // Edit phase form states
  const [editName, setEditName] = useState("");
  const [editMaxMarks, setEditMaxMarks] = useState(100);
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editTimerEnabled, setEditTimerEnabled] = useState(true);
  const [editCriteriaIndices, setEditCriteriaIndices] = useState<number[]>([]);
  const [editAssignedJuryIds, setEditAssignedJuryIds] = useState<string[]>([]);

  const handleCreate = async () => {
    if (!name.trim() || !hackathonId) return toast.error("Name and hackathon are required");
    const hackathonPhaseCount = (phases || []).filter((p: any) => p.hackathon_id === hackathonId).length;
    try {
      await createPhase.mutateAsync({
        name,
        hackathon_id: hackathonId,
        max_marks: maxMarks,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        timer_enabled: timerEnabled,
        sort_order: hackathonPhaseCount + 1,
      });
      toast.success("Phase created!");
      setOpen(false);
      setName("");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleEditClick = (phase: any) => {
    setEditPhaseItem(phase);
    setEditName(phase.name);
    setEditMaxMarks(phase.max_marks);
    setEditStartDate(formatForDateTimeInput(phase.start_date));
    setEditEndDate(formatForDateTimeInput(phase.end_date));
    setEditTimerEnabled(phase.timer_enabled === 1 || phase.timer_enabled === true);
    try {
      const parsedCrit = phase.criteria_indices ? JSON.parse(phase.criteria_indices) : [];
      setEditCriteriaIndices(Array.isArray(parsedCrit) ? parsedCrit.map(Number) : []);
    } catch {
      setEditCriteriaIndices([]);
    }
    try {
      const parsedJury = phase.assigned_jury_ids ? JSON.parse(phase.assigned_jury_ids) : [];
      setEditAssignedJuryIds(Array.isArray(parsedJury) ? parsedJury.map(String) : []);
    } catch {
      setEditAssignedJuryIds([]);
    }
  };

  const toggleEditCriteria = (idx: number) => {
    setEditCriteriaIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const toggleEditJury = (uid: string) => {
    setEditAssignedJuryIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSaveEdit = async () => {
    if (!editPhaseItem) return;
    try {
      await updatePhase.mutateAsync({
        id: editPhaseItem.id,
        name: editName,
        max_marks: editMaxMarks,
        start_date: editStartDate || null,
        end_date: editEndDate || null,
        timer_enabled: editTimerEnabled ? 1 : 0,
        criteria_indices: editCriteriaIndices.length > 0 ? JSON.stringify(editCriteriaIndices) : null,
        assigned_jury_ids: editAssignedJuryIds.length > 0 ? JSON.stringify(editAssignedJuryIds) : null,
      });
      qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      toast.success("Phase updated successfully!");
      setEditPhaseItem(null);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const toggleActive = async (id: string, current: boolean) => {
    try {
      await updatePhase.mutateAsync({ id, is_active: !current });
      toast.success(`Phase ${!current ? "activated" : "deactivated"}`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDownloadScheduleDoc = () => {
    const targetHackId = hackathonFilter !== "all" ? hackathonFilter : hackathons?.[0]?.id;
    const targetHack = hackathons?.find((h: any) => h.id === targetHackId);
    const matchingPhases = targetHackId
      ? (phases || []).filter((p: any) => p.hackathon_id === targetHackId).map((p: any, idx: number) => normalizeDbPhaseToSlot(p, idx))
      : [];
    downloadSampleScheduleXlsx(targetHack?.name, matchingPhases);
    toast.success(matchingPhases.length > 0 ? `Downloaded schedule for "${targetHack?.name}"` : "Downloaded sample schedule template!");
  };

  const handleUploadScheduleDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetHackId = hackathonFilter !== "all" ? hackathonFilter : hackathons?.[0]?.id;
    if (!targetHackId) {
      toast.error("Create or select a hackathon filter first before uploading a schedule.");
      if (scheduleFileRef.current) scheduleFileRef.current.value = "";
      return;
    }
    setUploadingSchedule(true);
    try {
      const { slots, errors } = await parseScheduleFile(file);
      if (slots.length === 0 || errors.length > 0) {
        toast.error(errors[0] || "Invalid schedule file");
        return;
      }
      await fetchApi(`/admin/hackathons/${targetHackId}/apply-schedule`, {
        method: "POST",
        body: JSON.stringify({ slots, replace_existing: true, sync_hackathon_dates: true }),
      });
      qc.invalidateQueries({ queryKey: ["phases"] });
      qc.invalidateQueries({ queryKey: ["hackathons"] });
      qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      const targetHack = hackathons?.find((h: any) => h.id === targetHackId);
      toast.success(`Schedule applied to "${targetHack?.name || "hackathon"}" across all areas! 🎉`);
    } catch (err: any) {
      toast.error(err.message || "Failed to apply schedule");
    } finally {
      setUploadingSchedule(false);
      if (scheduleFileRef.current) scheduleFileRef.current.value = "";
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Phases & Schedule</h1>
            <p className="text-muted-foreground text-sm">Configure hackathon phases, schedule slots, timers, and tasks.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={hackathonFilter} onValueChange={setHackathonFilter}>
              <SelectTrigger className="w-52 bg-background/50 border-border/50 rounded-xl">
                <SelectValue placeholder="All Hackathons" />
              </SelectTrigger>
              <SelectContent className="glass-card">
                <SelectItem value="all">All Hackathons</SelectItem>
                {(hackathons || []).map((h) => (
                  <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={handleDownloadScheduleDoc} className="rounded-xl gap-1.5 h-10">
              <Download className="h-4 w-4" /> Sample / Export (.xlsx)
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={uploadingSchedule}
              onClick={() => {
                if (hackathonFilter === "all" && (hackathons?.length || 0) > 1) {
                  toast.info("Select a specific hackathon in the dropdown first so we know which hackathon to update.");
                  return;
                }
                scheduleFileRef.current?.click();
              }}
              className="rounded-xl gap-1.5 h-10"
            >
              <Upload className="h-4 w-4" /> {uploadingSchedule ? "Applying..." : "Upload Schedule"}
            </Button>
            <input ref={scheduleFileRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleUploadScheduleDoc} className="hidden" />
            <Button variant="outline" size="sm" onClick={() => navigate(hackathonFilter !== "all" ? `/admin/setup-wizard?hackathonId=${hackathonFilter}` : "/admin/setup-wizard")} className="rounded-xl gap-1.5 h-10">
              <Wand2 className="h-4 w-4 text-primary" /> Setup Wizard
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2">
                <Plus className="h-4 w-4" /> Add Phase
              </Button>
            </DialogTrigger>
            <DialogContent className="glass-card">
              <DialogHeader>
                <DialogTitle>Create Phase</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Hackathon</Label>
                  <Select value={hackathonId} onValueChange={setHackathonId}>
                    <SelectTrigger className="bg-background/50 border-border/50">
                      <SelectValue placeholder="Select hackathon" />
                    </SelectTrigger>
                    <SelectContent className="glass-card">
                      {(hackathons || []).map((h) => (
                        <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Phase Name</Label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Phase 1: Ideation" className="bg-background/50 border-border/50" />
                </div>
                <div className="space-y-2">
                  <Label>Max Marks</Label>
                  <Input type="number" value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value))} className="bg-background/50 border-border/50 w-24" />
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
                <div className="flex items-center justify-between">
                  <Label>Enable Timer</Label>
                  <Switch checked={timerEnabled} onCheckedChange={setTimerEnabled} />
                </div>
                <Button onClick={handleCreate} disabled={createPhase.isPending} className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
                  Create
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          </div>
        </motion.div>

        {hackathonFilter !== "all" && phases && phases.filter((p: any) => p.hackathon_id === hackathonFilter).length > 0 && (
          <HackathonScheduleTimeline
            phases={phases.filter((p: any) => p.hackathon_id === hackathonFilter)}
            title="Live Schedule Timeline"
            compact
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !phases || phases.filter((p: any) => hackathonFilter === "all" || p.hackathon_id === hackathonFilter).length === 0 ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">No phases yet. Create your first one or upload a schedule document!</p>
          </Card>
        ) : (
          <div className="space-y-4">
            {phases
              .filter((p: any) => hackathonFilter === "all" || p.hackathon_id === hackathonFilter)
              .map((phase: any, i: number) => (
              <motion.div key={phase.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <Card className="glass-card-hover">
                  <CardContent className="flex items-center justify-between flex-wrap gap-3 p-6">
                    <div className="flex items-center gap-4">
                      <Timer className="h-5 w-5 text-primary" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold">{phase.name}</h3>
                          {phase.hackathon_name && (
                            <Badge variant="outline" className="text-[10px] border-primary/30 text-primary">
                              {phase.hackathon_name}
                            </Badge>
                          )}
                          {phase.slot_type && (
                            <Badge variant="outline" className={`text-[10px] ${SLOT_TYPE_OPTIONS.find((o) => o.value === phase.slot_type)?.colorClass || ""}`}>
                              {SLOT_TYPE_OPTIONS.find((o) => o.value === phase.slot_type)?.label || phase.slot_type}
                            </Badge>
                          )}
                          {(() => {
                            try {
                              const cArr = phase.criteria_indices ? JSON.parse(phase.criteria_indices) : [];
                              if (Array.isArray(cArr) && cArr.length > 0) {
                                return (
                                  <Badge variant="outline" className="text-[10px] border-cyan-500/40 text-cyan-400 bg-cyan-500/10">
                                    Criteria: {cArr.map((idx: number) => idx + 1).join(", ")}
                                  </Badge>
                                );
                              }
                            } catch { /* ignore */ }
                            return null;
                          })()}
                          {(() => {
                            try {
                              const jArr = phase.assigned_jury_ids ? JSON.parse(phase.assigned_jury_ids) : [];
                              if (Array.isArray(jArr) && jArr.length > 0) {
                                return (
                                  <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-400 bg-amber-500/10">
                                    {jArr.length} Jury Assigned
                                  </Badge>
                                );
                              }
                            } catch { /* ignore */ }
                            return null;
                          })()}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Max: {phase.max_marks} marks
                          {phase.start_date && ` • Start: ${new Date(phase.start_date).toLocaleString()}`}
                          {phase.end_date && ` • End: ${new Date(phase.end_date).toLocaleString()}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-xl gap-1.5 text-xs"
                        onClick={() => setTasksPhase(phase)}
                      >
                        <ListChecks className="h-3.5 w-3.5" /> Setup Form
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-xl gap-1 text-xs"
                        onClick={() => handleEditClick(phase)}
                      >
                        Edit
                      </Button>
                      <Badge
                        variant="outline"
                        className={phase.is_active ? "status-evaluated cursor-pointer" : "status-pending cursor-pointer"}
                        onClick={() => toggleActive(phase.id, phase.is_active)}
                      >
                        {phase.is_active ? "Active" : "Inactive"}
                      </Badge>
                      <Badge variant="outline" className={phase.timer_enabled ? "status-completed" : "status-pending"}>
                        Timer {phase.timer_enabled ? "On" : "Off"}
                      </Badge>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-destructive hover:bg-destructive/20"
                        onClick={async () => {
                          if (!confirm("Delete this phase?")) return;
                          try {
                            await deletePhase.mutateAsync(phase.id);
                            toast.success("Phase deleted");
                          } catch (err: any) {
                            toast.error(err.message);
                          }
                        }}
                      >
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

      {/* Edit Phase Dialog */}
      <Dialog open={!!editPhaseItem} onOpenChange={(v) => !v && setEditPhaseItem(null)}>
        <DialogContent className="glass-card sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Phase — {editPhaseItem?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>Phase Name</Label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="bg-background/50 border-border/50" />
            </div>
            <div className="space-y-2">
              <Label>Max Marks</Label>
              <Input type="number" value={editMaxMarks} onChange={(e) => setEditMaxMarks(Number(e.target.value))} className="bg-background/50 border-border/50 w-24" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Start Date & Time</Label>
                <Input type="datetime-local" value={editStartDate} onChange={(e) => setEditStartDate(e.target.value)} className="bg-background/50 border-border/50" />
              </div>
              <div className="space-y-2">
                <Label>End Date & Time</Label>
                <Input type="datetime-local" value={editEndDate} onChange={(e) => setEditEndDate(e.target.value)} className="bg-background/50 border-border/50" />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <Label>Enable Timer</Label>
              <Switch checked={editTimerEnabled} onCheckedChange={setEditTimerEnabled} />
            </div>

            <div className="space-y-2 pt-2 border-t border-border/30">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <Label className="text-xs font-semibold">Rubric Criteria Evaluated in This Phase</Label>
                <div className="flex gap-1.5">
                  <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setEditCriteriaIndices([0, 1])}>
                    1 & 2 (20m)
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setEditCriteriaIndices([2, 3, 4])}>
                    3, 4 & 5 (30m)
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setEditCriteriaIndices([])}>
                    All
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2, 3, 4].map((idx) => {
                  const checked = editCriteriaIndices.includes(idx);
                  return (
                    <label
                      key={idx}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        checked ? "bg-primary/15 border-primary/40 text-primary" : "bg-background/40 border-border/40"
                      }`}
                    >
                      <Checkbox checked={checked} onCheckedChange={() => toggleEditCriteria(idx)} />
                      <span>Criterion {idx + 1}</span>
                    </label>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Leave unchecked to allow all domain rubric criteria.
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/30">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Restrict to Specific Jury Panel (Optional)</Label>
                {editAssignedJuryIds.length > 0 && (
                  <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setEditAssignedJuryIds([])}>
                    Clear (Allow All Assigned Jury)
                  </Button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto">
                {(juryUsers || []).map((j: any) => {
                  const checked = editAssignedJuryIds.includes(j.user_id);
                  return (
                    <label
                      key={j.user_id}
                      className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                        checked ? "bg-primary/15 border-primary/40" : "bg-background/40 border-border/40"
                      }`}
                    >
                      <Checkbox checked={checked} onCheckedChange={() => toggleEditJury(j.user_id)} />
                      <span className="truncate">{j.full_name || j.email}{j.jury_code ? ` (${j.jury_code})` : ""}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <Button onClick={handleSaveEdit} disabled={updatePhase.isPending} className="w-full bg-gradient-to-r from-primary to-neon-blue text-primary-foreground">
              Save Phase Schedule
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Manage Tasks Dialog */}
      <Dialog open={!!tasksPhase} onOpenChange={(v) => !v && setTasksPhase(null)}>
        <DialogContent className="glass-card">
          <DialogHeader>
            <DialogTitle>Submission Form — {tasksPhase?.name}</DialogTitle>
          </DialogHeader>
          {tasksPhase && <PhaseSchemaDialog phase={tasksPhase} onClose={() => setTasksPhase(null)} />}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
