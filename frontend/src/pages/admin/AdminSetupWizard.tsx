import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Wand2, ChevronRight, ChevronLeft, Check, Plus, Trash2,
  Upload, Download, Calendar, Layers, Clock, Users, Settings, FileSpreadsheet, Sparkles
} from "lucide-react";
import { motion } from "framer-motion";
import { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useHackathons, useDomains, usePhases, useTeams,
  useApprovedJuryUsers, useTeamJuryAssignments, useAdminFoodSummary,
} from "@/hooks/useData";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import {
  ScheduleSlot, SlotType, TaskField, SLOT_TYPE_OPTIONS,
  buildSampleScheduleSlots, downloadSampleScheduleXlsx,
  parseScheduleFile, normalizeDbPhaseToSlot, formatForDateTimeInput, isEvaluableSlot,
} from "@/lib/scheduleUtils";
import {
  FoodSlotSetupDraft,
  HackathonSetupCsvData,
  downloadHackathonSetupCsv,
  parseHackathonSetupCsv,
} from "@/lib/hackathonSetupCsv";
import { HackathonScheduleTimeline } from "@/components/HackathonScheduleTimeline";

interface DomainDraft {
  id?: string;
  name: string;
  description: string;
  evaluation_schema: { name: string; max_score: number }[];
}

const STEPS = [
  { id: 1, title: "Hackathon", icon: Sparkles },
  { id: 2, title: "Domains", icon: Layers },
  { id: 3, title: "Schedule & Slots", icon: Calendar },
  { id: 4, title: "Forms & Timers", icon: Clock },
  { id: 5, title: "Jury & Teams", icon: Users },
  { id: 6, title: "Review & Apply", icon: Settings },
];

export default function AdminSetupWizard() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const scheduleFileRef = useRef<HTMLInputElement>(null);
  const setupCsvRef = useRef<HTMLInputElement>(null);

  const { data: hackathons } = useHackathons();
  const { data: juryUsers } = useApprovedJuryUsers();

  const [step, setStep] = useState(1);
  const [mode, setMode] = useState<"existing" | "new">(searchParams.get("hackathonId") ? "existing" : "new");
  const [selectedHackathonId, setSelectedHackathonId] = useState<string>(searchParams.get("hackathonId") || "");

  // Step 1: Hackathon fields (support pre-fill from college inquiry via query params)
  const [hackName, setHackName] = useState(searchParams.get("title") || "");
  const [description, setDescription] = useState(
    searchParams.get("college") ? `Hosted in partnership with ${searchParams.get("college")}` : ""
  );
  const [instructions, setInstructions] = useState("");
  const [startDate, setStartDate] = useState(
    searchParams.get("startDate") ? formatForDateTimeInput(searchParams.get("startDate")) : ""
  );
  const [endDate, setEndDate] = useState("");
  const [registrationDeadline, setRegistrationDeadline] = useState("");
  const [winnerCount, setWinnerCount] = useState(3);
  const [maxTeamSize, setMaxTeamSize] = useState(4);
  const [isActive, setIsActive] = useState(true);
  const [timerEnabled, setTimerEnabled] = useState(true);

  // Step 2: Domains
  const [domains, setDomains] = useState<DomainDraft[]>([
    { name: "AI / Machine Learning", description: "", evaluation_schema: [{ name: "Innovation", max_score: 25 }, { name: "Technical Depth", max_score: 25 }, { name: "Feasibility", max_score: 25 }, { name: "Presentation", max_score: 25 }] },
  ]);
  const [replaceDomains, setReplaceDomains] = useState(false);

  // Step 3 & 4: Schedule Slots / Phases
  const [slots, setSlots] = useState<ScheduleSlot[]>(() => buildSampleScheduleSlots());
  const [replaceSlots, setReplaceSlots] = useState(true);
  const [syncHackathonDates, setSyncHackathonDates] = useState(true);
  const [parseErrors, setParseErrors] = useState<string[]>([]);

  // Step 5: Team-to-Jury Assignments (preserving phase_ids & criteria_indices)
  const [assignments, setAssignments] = useState<
    { jury_user_id: string; team_id: string; phase_ids?: string[] | null; criteria_indices?: number[] | null }[]
  >([]);
  const [replaceAssignments, setReplaceAssignments] = useState(false);

  // Step 6: Visibility Settings & Communication
  const [leaderboardPublished, setLeaderboardPublished] = useState(false);
  const [marksVisible, setMarksVisible] = useState(false);
  const [feedbackVisible, setFeedbackVisible] = useState(true);
  const [phaseScoresVisible, setPhaseScoresVisible] = useState(false);
  const [resultsLocked, setResultsLocked] = useState(false);
  const [foodTokensEnabled, setFoodTokensEnabled] = useState(false);
  const [foodSlots, setFoodSlots] = useState<FoodSlotSetupDraft[]>([]);
  const [foodSlotsLoaded, setFoodSlotsLoaded] = useState(false);
  const [resources, setResources] = useState<{ title: string; url: string; description?: string }[]>([]);
  const [csvLoadedName, setCsvLoadedName] = useState<string | null>(null);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const [communicationLabel, setCommunicationLabel] = useState("Join Hackathon Discord");
  const [communicationUrl, setCommunicationUrl] = useState("");
  const [saving, setSaving] = useState(false);

  // Fetch existing data when selecting an existing hackathon
  const activeId = mode === "existing" ? selectedHackathonId : undefined;
  const { data: existingDomains } = useDomains(activeId);
  const { data: existingPhases } = usePhases(activeId);
  const { data: existingTeams } = useTeams(activeId);
  const { data: existingAssignments } = useTeamJuryAssignments(activeId);
  const { data: existingFoodSummary } = useAdminFoodSummary(activeId);

  useEffect(() => {
    if (mode === "existing" && !selectedHackathonId && hackathons && hackathons.length > 0) {
      setSelectedHackathonId(hackathons[0].id);
    }
  }, [mode, selectedHackathonId, hackathons]);

  // Hydrate form when existing hackathon is selected
  useEffect(() => {
    if (mode !== "existing" || !selectedHackathonId || !hackathons) return;
    const h = hackathons.find((x: any) => x.id === selectedHackathonId);
    if (!h) return;
    setHackName(h.name || "");
    setDescription(h.description || "");
    setInstructions(h.instructions || "");
    setStartDate(formatForDateTimeInput(h.start_date));
    setEndDate(formatForDateTimeInput(h.end_date));
    setRegistrationDeadline(formatForDateTimeInput(h.registration_deadline));
    setWinnerCount(h.winner_count ?? 3);
    setMaxTeamSize(h.max_team_size ?? 4);
    setIsActive(Boolean(h.is_active));
    setTimerEnabled(Boolean(h.timer_enabled));
    setLeaderboardPublished(Boolean(h.leaderboard_published));
    setMarksVisible(Boolean(h.marks_visible));
    setFeedbackVisible(h.feedback_visible !== undefined ? Boolean(h.feedback_visible) : true);
    setPhaseScoresVisible(Boolean(h.phase_scores_visible));
    setResultsLocked(Boolean(h.results_locked));
    setFoodTokensEnabled(Boolean(h.food_tokens_enabled));
    setCommunicationLabel((h as any).communication_label || "Join Hackathon Discord");
    setCommunicationUrl((h as any).communication_url || "");
    try {
      const parsedRes = (h as any).resources_json ? JSON.parse((h as any).resources_json) : [];
      setResources(Array.isArray(parsedRes) ? parsedRes : []);
    } catch {
      setResources([]);
    }
  }, [mode, selectedHackathonId, hackathons]);

  useEffect(() => {
    if (mode !== "existing" || !selectedHackathonId) return;
    if (existingDomains) {
      setDomains(
        existingDomains.map((d: any) => {
          let schema = [];
          try { schema = d.evaluation_schema ? JSON.parse(d.evaluation_schema) : []; } catch { schema = []; }
          return { id: d.id, name: d.name, description: d.description || "", evaluation_schema: Array.isArray(schema) ? schema : [] };
        })
      );
      setReplaceDomains(true);
    }
  }, [mode, selectedHackathonId, existingDomains]);

  useEffect(() => {
    if (mode !== "existing" || !selectedHackathonId) return;
    if (existingPhases && existingPhases.length > 0) {
      setSlots(existingPhases.map((p: any, idx: number) => normalizeDbPhaseToSlot(p, idx)));
    }
  }, [mode, selectedHackathonId, existingPhases]);

  useEffect(() => {
    if (mode !== "existing" || !selectedHackathonId) return;
    if (existingAssignments) {
      setAssignments(
        existingAssignments.map((a: any) => ({
          jury_user_id: a.jury_user_id,
          team_id: a.team_id,
          phase_ids: a.phase_ids || null,
          criteria_indices: a.criteria_indices || null,
        }))
      );
      setReplaceAssignments(true);
    }
  }, [mode, selectedHackathonId, existingAssignments]);

  useEffect(() => {
    if (mode !== "existing" || !selectedHackathonId) return;
    if (existingFoodSummary?.slots) {
      setFoodSlotsLoaded(true);
      setFoodSlots(
        existingFoodSummary.slots.map((s: any, idx: number) => ({
          id: s.id,
          sort_order: s.sort_order ?? idx + 1,
          name: s.name || "",
          meal_type: s.meal_type || "meal",
          start_time: formatForDateTimeInput(s.start_time),
          end_time: formatForDateTimeInput(s.end_time),
          allocated_count:
            s.allocated_count !== null && s.allocated_count !== undefined ? String(s.allocated_count) : "",
          is_active: s.is_active !== false && s.is_active !== 0,
        }))
      );
    }
  }, [mode, selectedHackathonId, existingFoodSummary]);

  // Switch to fresh defaults when choosing "Create New"
  const switchToNewMode = () => {
    setMode("new");
    setFoodSlotsLoaded(false);
    setSelectedHackathonId("");
    setHackName("");
    setDescription("");
    setInstructions("");
    setStartDate("");
    setEndDate("");
    setRegistrationDeadline("");
    setWinnerCount(3);
    setMaxTeamSize(4);
    setIsActive(true);
    setTimerEnabled(true);
    setDomains([{ name: "Open Innovation", description: "", evaluation_schema: [{ name: "Innovation", max_score: 25 }, { name: "Technical Depth", max_score: 25 }, { name: "Feasibility", max_score: 25 }, { name: "Presentation", max_score: 25 }] }]);
    setReplaceDomains(false);
    setSlots(buildSampleScheduleSlots());
    setAssignments([]);
    setReplaceAssignments(false);
    setLeaderboardPublished(false);
    setMarksVisible(false);
    setFeedbackVisible(true);
    setPhaseScoresVisible(false);
    setResultsLocked(false);
    setFoodTokensEnabled(false);
    setFoodSlots([]);
    setResources([]);
    setCsvLoadedName(null);
    setCsvErrors([]);
  };

  const buildCurrentCsvData = (): HackathonSetupCsvData => ({
    hackathon: {
      name: hackName.trim(),
      description,
      instructions,
      start_date: startDate,
      end_date: endDate,
      registration_deadline: registrationDeadline,
      winner_count: winnerCount,
      max_team_size: maxTeamSize,
      is_active: isActive,
      timer_enabled: timerEnabled,
      food_tokens_enabled: foodTokensEnabled,
      leaderboard_published: leaderboardPublished,
      marks_visible: marksVisible,
      feedback_visible: feedbackVisible,
      phase_scores_visible: phaseScoresVisible,
      results_locked: resultsLocked,
      communication_label: communicationLabel,
      communication_url: communicationUrl,
      resources,
    },
    domains,
    slots,
    food_slots: foodSlots,
  });

  const handleFullSetupCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { data: parsed, errors } = await parseHackathonSetupCsv(file);
      setCsvErrors(errors);
      if (!parsed.hackathon.name) {
        toast.error(errors[0] || "Could not find Hackathon Name in the uploaded CSV.");
        return;
      }

      setHackName(parsed.hackathon.name);
      setDescription(parsed.hackathon.description);
      setInstructions(parsed.hackathon.instructions);
      setStartDate(parsed.hackathon.start_date);
      setEndDate(parsed.hackathon.end_date);
      setRegistrationDeadline(parsed.hackathon.registration_deadline);
      setWinnerCount(parsed.hackathon.winner_count);
      setMaxTeamSize(parsed.hackathon.max_team_size);
      setIsActive(parsed.hackathon.is_active);
      setTimerEnabled(parsed.hackathon.timer_enabled);
      setFoodTokensEnabled(parsed.hackathon.food_tokens_enabled);
      setLeaderboardPublished(parsed.hackathon.leaderboard_published);
      setMarksVisible(parsed.hackathon.marks_visible);
      setFeedbackVisible(parsed.hackathon.feedback_visible);
      setPhaseScoresVisible(parsed.hackathon.phase_scores_visible);
      setResultsLocked(parsed.hackathon.results_locked);
      setCommunicationLabel(parsed.hackathon.communication_label || "Join Hackathon Discord");
      setCommunicationUrl(parsed.hackathon.communication_url || "");
      setResources(parsed.hackathon.resources || []);
      setDomains(parsed.domains);
      setReplaceDomains(true);
      if (parsed.slots.length > 0) {
        setSlots(parsed.slots);
        setReplaceSlots(true);
      }
      setFoodSlots(parsed.food_slots);
      setCsvLoadedName(file.name);

      toast.success(
        `Loaded "${parsed.hackathon.name}" from CSV (${parsed.domains.length} domains, ${parsed.slots.length} slots, ${parsed.food_slots.length} food slots)!`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to parse setup CSV");
    } finally {
      if (setupCsvRef.current) setupCsvRef.current.value = "";
    }
  };

  // Auto-sync hackathon dates from slots when enabled
  const syncWindowFromSlots = (nextSlots: ScheduleSlot[]) => {
    if (!syncHackathonDates) return;
    const starts = nextSlots.map((s) => s.start_date ? new Date(s.start_date).getTime() : NaN).filter((t) => !isNaN(t));
    const ends = nextSlots.map((s) => s.end_date ? new Date(s.end_date).getTime() : NaN).filter((t) => !isNaN(t));
    if (starts.length > 0) setStartDate(formatForDateTimeInput(new Date(Math.min(...starts)).toISOString()));
    if (ends.length > 0) setEndDate(formatForDateTimeInput(new Date(Math.max(...ends)).toISOString()));
  };

  const handleScheduleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { slots: parsed, errors } = await parseScheduleFile(file);
      setParseErrors(errors);
      if (parsed.length > 0) {
        setSlots(parsed);
        syncWindowFromSlots(parsed);
        toast.success(`Loaded ${parsed.length} schedule slot(s) from ${file.name}!`);
      } else {
        toast.error("No valid schedule rows found.");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to read schedule file");
    } finally {
      if (scheduleFileRef.current) scheduleFileRef.current.value = "";
    }
  };

  const addSlot = () => {
    const last = slots[slots.length - 1];
    const nextStart = last?.end_date || startDate || formatForDateTimeInput(new Date().toISOString());
    const startMs = new Date(nextStart).getTime();
    const nextEnd = !isNaN(startMs) ? formatForDateTimeInput(new Date(startMs + 60 * 60000).toISOString()) : "";
    const updated: ScheduleSlot[] = [
      ...slots,
      {
        sort_order: slots.length + 1,
        name: `Slot ${slots.length + 1}`,
        slot_type: "submission_phase",
        start_date: nextStart,
        end_date: nextEnd,
        max_marks: 50,
        timer_enabled: true,
        is_active: false,
        description: "",
        task_schema: [],
        assigned_jury_ids: [],
      },
    ];
    setSlots(updated);
    syncWindowFromSlots(updated);
  };

  const updateSlot = (idx: number, patch: Partial<ScheduleSlot>) => {
    const updated = slots.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    setSlots(updated);
    if (patch.start_date !== undefined || patch.end_date !== undefined) {
      syncWindowFromSlots(updated);
    }
  };

  const removeSlot = (idx: number) => {
    const updated = slots.filter((_, i) => i !== idx).map((s, i) => ({ ...s, sort_order: i + 1 }));
    setSlots(updated);
    syncWindowFromSlots(updated);
  };

  const setActiveSlotOnly = (idx: number) => {
    setSlots((prev) => prev.map((s, i) => ({ ...s, is_active: i === idx ? !s.is_active : false })));
  };

  // Task field helpers for Step 4
  const addTaskField = (slotIdx: number) => {
    const nextFields: TaskField[] = [...(slots[slotIdx].task_schema || []), { label: "", type: "text", required: true }];
    updateSlot(slotIdx, { task_schema: nextFields });
  };
  const updateTaskField = (slotIdx: number, fieldIdx: number, patch: Partial<TaskField>) => {
    const nextFields = (slots[slotIdx].task_schema || []).map((f, i) => (i === fieldIdx ? { ...f, ...patch } : f));
    updateSlot(slotIdx, { task_schema: nextFields });
  };
  const removeTaskField = (slotIdx: number, fieldIdx: number) => {
    const nextFields = (slots[slotIdx].task_schema || []).filter((_, i) => i !== fieldIdx);
    updateSlot(slotIdx, { task_schema: nextFields });
  };

  // Jury assignment helpers for Step 5
  const toggleTeamJury = (juryUserId: string, teamId: string) => {
    const exists = assignments.some((a) => a.jury_user_id === juryUserId && a.team_id === teamId);
    if (exists) {
      setAssignments(assignments.filter((a) => !(a.jury_user_id === juryUserId && a.team_id === teamId)));
    } else {
      setAssignments([...assignments, { jury_user_id: juryUserId, team_id: teamId }]);
    }
  };

  const autoDistributeTeams = () => {
    if (!existingTeams || existingTeams.length === 0 || !juryUsers || juryUsers.length === 0) {
      return toast.error("Need both teams and approved jury members to auto-assign.");
    }
    const distributed = existingTeams.map((team: any, idx: number) => ({
      team_id: team.id,
      jury_user_id: juryUsers[idx % juryUsers.length].user_id,
    }));
    setAssignments(distributed);
    setReplaceAssignments(true);
    toast.success(`Auto-assigned ${distributed.length} team(s) evenly across ${juryUsers.length} jury member(s).`);
  };

  const handleNext = () => {
    if (step === 1 && !hackName.trim()) return toast.error("Hackathon name is required.");
    if (step === 3 && slots.length === 0) return toast.error("Add or upload at least one schedule slot.");
    setStep((s) => Math.min(6, s + 1));
  };

  const handleSaveAll = async () => {
    if (!hackName.trim()) return toast.error("Hackathon name is required.");
    setSaving(true);
    try {
      const payload = {
        hackathon: {
          ...(mode === "existing" && selectedHackathonId ? { id: selectedHackathonId } : {}),
          name: hackName.trim(),
          description: description || null,
          instructions: instructions || null,
          start_date: startDate || null,
          end_date: endDate || null,
          registration_deadline: registrationDeadline || null,
          winner_count: winnerCount,
          max_team_size: maxTeamSize,
          is_active: isActive,
          timer_enabled: timerEnabled,
          leaderboard_published: leaderboardPublished,
          marks_visible: marksVisible,
          feedback_visible: feedbackVisible,
          phase_scores_visible: phaseScoresVisible,
          results_locked: resultsLocked,
          food_tokens_enabled: foodTokensEnabled,
          communication_label: communicationLabel.trim() || "Join Hackathon Discord",
          communication_url: communicationUrl.trim() || null,
          resources_json: resources.length > 0 ? JSON.stringify(resources) : null,
        },
        domains: domains.filter((d) => d.name.trim()),
        replace_domains: replaceDomains,
        slots,
        replace_slots: replaceSlots,
        sync_hackathon_dates: syncHackathonDates,
        team_jury_assignments: assignments,
        replace_assignments: replaceAssignments,
        ...(mode === "new" || foodSlotsLoaded || csvLoadedName || foodSlots.length > 0
          ? {
              food_slots: foodSlots
                .filter((fs) => fs.name.trim())
                .map((fs, idx) => ({
                  id: fs.id,
                  sort_order: Number(fs.sort_order) || idx + 1,
                  name: fs.name.trim(),
                  meal_type: fs.meal_type || "meal",
                  start_time: fs.start_time || null,
                  end_time: fs.end_time || null,
                  allocated_count: fs.allocated_count.trim() === "" ? null : Number(fs.allocated_count),
                  is_active: fs.is_active,
                })),
            }
          : {}),
      };

      const res = await fetchApi("/admin/hackathon-setup", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      qc.invalidateQueries({ queryKey: ["hackathons"] });
      qc.invalidateQueries({ queryKey: ["domains"] });
      qc.invalidateQueries({ queryKey: ["phases"] });
      qc.invalidateQueries({ queryKey: ["team-jury-assignments"] });
      qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      qc.invalidateQueries({ queryKey: ["admin-food-summary"] });

      setCsvLoadedName(null);
      if (res.hackathon_id) {
        setMode("existing");
        setSelectedHackathonId(res.hackathon_id);
      }
      toast.success("Hackathon saved & synced! You can continue re-editing any step right here in the Wizard. 🎉");
    } catch (err: any) {
      toast.error(err.message || "Failed to save hackathon setup");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-5xl mx-auto">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Wand2 className="h-6 w-6 text-primary" />
              Hackathon Setup & Schedule Wizard
            </h1>
            <p className="text-muted-foreground text-sm">
              Configure everything step-by-step in one flow—or download, edit, and re-upload your schedule document to sync all areas.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                downloadHackathonSetupCsv();
                toast.success("Downloaded Sample Hackathon Setup CSV!");
              }}
              className="gap-1.5 rounded-xl text-xs"
            >
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              Sample Setup CSV
            </Button>
            {mode === "existing" && hackName.trim() && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  downloadHackathonSetupCsv(buildCurrentCsvData());
                  toast.success(`Exported "${hackName.trim()}" Setup CSV!`);
                }}
                className="gap-1.5 rounded-xl text-xs"
              >
                <Download className="h-4 w-4" />
                Export Current CSV
              </Button>
            )}
            <Button
              type="button"
              onClick={() => setupCsvRef.current?.click()}
              className="gap-1.5 rounded-xl text-xs bg-gradient-to-r from-primary to-neon-blue text-primary-foreground"
            >
              <Upload className="h-4 w-4" />
              Upload Setup CSV
            </Button>
            <input
              ref={setupCsvRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFullSetupCsvUpload}
              className="hidden"
            />
          </div>
        </motion.div>

        {csvLoadedName && (
          <Card className="glass-card border-emerald-500/35 bg-emerald-500/5">
            <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-emerald-400">
                  CSV Loaded: "{hackName}" ({domains.length} domains, {slots.length} schedule slots, {foodSlots.length} food slots)
                </p>
                <p className="text-xs text-muted-foreground">
                  Create the hackathon immediately from this CSV, or step through 1–6 to review and edit details first. You can re-edit anytime in this wizard after creation.
                </p>
                {csvErrors.length > 0 && (
                  <p className="text-xs text-amber-400">Notes: {csvErrors.join(" • ")}</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  disabled={saving}
                  onClick={handleSaveAll}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  {saving ? "Creating..." : mode === "existing" ? "Update Hackathon Now" : "Create Hackathon Now"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setCsvLoadedName(null)}
                  className="rounded-xl"
                >
                  Edit in Wizard
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Stepper Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const isCurrent = step === s.id;
            const isDone = step > s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition-all ${
                  isCurrent
                    ? "bg-primary/15 border-primary/50 text-primary font-semibold"
                    : isDone
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    : "bg-background/30 border-border/40 text-muted-foreground hover:border-border"
                }`}
              >
                <div className={`h-6 w-6 rounded-lg flex items-center justify-center text-xs shrink-0 ${
                  isCurrent ? "bg-primary text-primary-foreground" : isDone ? "bg-emerald-500/20 text-emerald-400" : "bg-muted"
                }`}>
                  {isDone ? <Check className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider opacity-70">Step {s.id}</p>
                  <p className="text-xs truncate">{s.title}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Step Content */}
        <Card className="glass-card">
          <CardContent className="p-6 space-y-6">
            {/* STEP 1: Select / Create Hackathon */}
            {step === 1 && (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    variant={mode === "existing" ? "default" : "outline"}
                    onClick={() => setMode("existing")}
                    className="rounded-xl"
                  >
                    Select Existing Hackathon
                  </Button>
                  <Button
                    type="button"
                    variant={mode === "new" ? "default" : "outline"}
                    onClick={switchToNewMode}
                    className="rounded-xl gap-1"
                  >
                    <Plus className="h-4 w-4" /> Create New Hackathon
                  </Button>
                </div>

                {mode === "existing" && (
                  <div className="space-y-2">
                    <Label>Choose Hackathon to Configure</Label>
                    <Select value={selectedHackathonId} onValueChange={setSelectedHackathonId}>
                      <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                        <SelectValue placeholder="Select a hackathon..." />
                      </SelectTrigger>
                      <SelectContent className="glass-card">
                        {(hackathons || []).map((h: any) => (
                          <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Hackathon Name *</Label>
                    <Input value={hackName} onChange={(e) => setHackName(e.target.value)} placeholder="e.g. BrainoHack 2026" className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label>Registration Deadline</Label>
                    <Input type="datetime-local" value={registrationDeadline} onChange={(e) => setRegistrationDeadline(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Overall Start Date & Time</Label>
                    <Input type="datetime-local" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label>Overall End Date & Time</Label>
                    <Input type="datetime-local" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Description</Label>
                    <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short overview for participants..." className="bg-background/50 border-border/50 rounded-xl min-h-[80px]" />
                  </div>
                  <div className="space-y-2">
                    <Label>Participant Instructions</Label>
                    <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Rules, judging guidelines, Wi-Fi/submission rules..." className="bg-background/50 border-border/50 rounded-xl min-h-[80px]" />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                  <div className="space-y-2">
                    <Label>Max Team Size</Label>
                    <Input type="number" min={1} max={20} value={maxTeamSize} onChange={(e) => setMaxTeamSize(Number(e.target.value))} className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label>Winner Count</Label>
                    <Input type="number" min={1} max={50} value={winnerCount} onChange={(e) => setWinnerCount(Number(e.target.value))} className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                    <Label className="text-xs">Hackathon Active</Label>
                    <Switch checked={isActive} onCheckedChange={setIsActive} />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                    <Label className="text-xs">Global Timer</Label>
                    <Switch checked={timerEnabled} onCheckedChange={setTimerEnabled} />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-border/30">
                  <div className="space-y-2">
                    <Label>Communication Channel Label (e.g. Discord)</Label>
                    <Input value={communicationLabel} onChange={(e) => setCommunicationLabel(e.target.value)} placeholder="Join Hackathon Discord" className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                  <div className="space-y-2">
                    <Label>Communication Channel URL (Discord / Slack / WhatsApp)</Label>
                    <Input type="url" value={communicationUrl} onChange={(e) => setCommunicationUrl(e.target.value)} placeholder="https://discord.gg/..." className="bg-background/50 border-border/50 rounded-xl" />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: Domains & Evaluation Criteria */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="text-lg font-semibold">Domains & Evaluation Rubrics</h3>
                    <p className="text-xs text-muted-foreground">Add tracks/domains and customize jury scoring criteria for each.</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setDomains([...domains, { name: "", description: "", evaluation_schema: [{ name: "Innovation", max_score: 25 }, { name: "Execution", max_score: 25 }] }])}
                    className="rounded-xl gap-1"
                  >
                    <Plus className="h-4 w-4" /> Add Domain
                  </Button>
                </div>

                <div className="space-y-4">
                  {domains.map((dom, dIdx) => (
                    <div key={dIdx} className="p-4 rounded-xl bg-background/40 border border-border/40 space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                          <div className="space-y-1">
                            <Label className="text-xs">Domain Name *</Label>
                            <Input
                              value={dom.name}
                              onChange={(e) => setDomains(domains.map((d, i) => (i === dIdx ? { ...d, name: e.target.value } : d)))}
                              placeholder="e.g. Agentic AI"
                              className="bg-background/60 h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Description</Label>
                            <Input
                              value={dom.description}
                              onChange={(e) => setDomains(domains.map((d, i) => (i === dIdx ? { ...d, description: e.target.value } : d)))}
                              placeholder="Optional description"
                              className="bg-background/60 h-9"
                            />
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive mt-5"
                          onClick={() => setDomains(domains.filter((_, i) => i !== dIdx))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="space-y-2 pl-2 border-l-2 border-primary/30">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-muted-foreground">Jury Scoring Criteria</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 text-xs gap-1"
                            onClick={() => {
                              const next = [...dom.evaluation_schema, { name: "", max_score: 20 }];
                              setDomains(domains.map((d, i) => (i === dIdx ? { ...d, evaluation_schema: next } : d)));
                            }}
                          >
                            <Plus className="h-3 w-3" /> Add Criterion
                          </Button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {dom.evaluation_schema.map((c, cIdx) => (
                            <div key={cIdx} className="flex items-center gap-2">
                              <Input
                                value={c.name}
                                placeholder="Criterion"
                                onChange={(e) => {
                                  const next = dom.evaluation_schema.map((item, j) => (j === cIdx ? { ...item, name: e.target.value } : item));
                                  setDomains(domains.map((d, i) => (i === dIdx ? { ...d, evaluation_schema: next } : d)));
                                }}
                                className="h-8 text-xs bg-background/60"
                              />
                              <Input
                                type="number"
                                value={c.max_score}
                                onChange={(e) => {
                                  const next = dom.evaluation_schema.map((item, j) => (j === cIdx ? { ...item, max_score: Number(e.target.value) } : item));
                                  setDomains(domains.map((d, i) => (i === dIdx ? { ...d, evaluation_schema: next } : d)));
                                }}
                                className="w-20 h-8 text-xs bg-background/60"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive shrink-0"
                                onClick={() => {
                                  const next = dom.evaluation_schema.filter((_, j) => j !== cIdx);
                                  setDomains(domains.map((d, i) => (i === dIdx ? { ...d, evaluation_schema: next } : d)));
                                }}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 3: Schedule & Time Slots (Excel Download/Upload + Slot Builder) */}
            {step === 3 && (
              <div className="space-y-5">
                <div className="p-4 rounded-xl bg-primary/5 border border-primary/25 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold flex items-center gap-2 text-primary">
                      <FileSpreadsheet className="h-4 w-4" />
                      Import / Export Schedule Document (.xlsx / .csv)
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Download the sample (or current) schedule spreadsheet, edit slot names, timings, and marks in Excel, then re-upload here to apply across all pages.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => downloadSampleScheduleXlsx(hackName || undefined, slots)}
                      className="rounded-xl gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" /> Download Sample / Current
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => scheduleFileRef.current?.click()}
                      className="rounded-xl gap-1.5"
                    >
                      <Upload className="h-3.5 w-3.5" /> Upload Edited Schedule
                    </Button>
                    <input
                      ref={scheduleFileRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleScheduleUpload}
                      className="hidden"
                    />
                  </div>
                </div>

                {parseErrors.length > 0 && (
                  <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 space-y-1">
                    <p className="text-xs font-semibold text-destructive">Schedule Validation Notes:</p>
                    {parseErrors.map((err, i) => (
                      <p key={i} className="text-xs text-destructive/90">• {err}</p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox checked={syncHackathonDates} onCheckedChange={(v) => setSyncHackathonDates(!!v)} />
                      Auto-update Hackathon Start/End from slots
                    </label>
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <Checkbox checked={replaceSlots} onCheckedChange={(v) => setReplaceSlots(!!v)} />
                      Replace removed slots on save
                    </label>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={addSlot} className="rounded-xl gap-1">
                    <Plus className="h-4 w-4" /> Add Time Slot
                  </Button>
                </div>

                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                  {slots.map((slot, idx) => (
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
                        <div className="md:col-span-4 space-y-1">
                          <Label className="text-[11px]">Slot / Phase Name *</Label>
                          <Input
                            value={slot.name}
                            onChange={(e) => updateSlot(idx, { name: e.target.value })}
                            placeholder="Slot name"
                            className="h-9 bg-background/60"
                          />
                        </div>
                        <div className="md:col-span-3 space-y-1">
                          <Label className="text-[11px]">Slot Type</Label>
                          <Select value={slot.slot_type} onValueChange={(v) => updateSlot(idx, { slot_type: v as SlotType })}>
                            <SelectTrigger className="h-9 bg-background/60"><SelectValue /></SelectTrigger>
                            <SelectContent className="glass-card">
                              {SLOT_TYPE_OPTIONS.map((opt) => (
                                <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="md:col-span-2 space-y-1">
                          <Label className="text-[11px]">Max Marks</Label>
                          <Input
                            type="number"
                            min={0}
                            value={slot.max_marks}
                            onChange={(e) => updateSlot(idx, { max_marks: Number(e.target.value) })}
                            className="h-9 bg-background/60"
                          />
                        </div>
                        <div className="md:col-span-2 flex items-center justify-end gap-1">
                          <Button type="button" variant="ghost" size="icon" className="text-destructive" onClick={() => removeSlot(idx)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label className="text-[11px]">Start Date & Time</Label>
                          <Input
                            type="datetime-local"
                            value={slot.start_date}
                            onChange={(e) => updateSlot(idx, { start_date: e.target.value })}
                            className="h-9 bg-background/60 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">End Date & Time</Label>
                          <Input
                            type="datetime-local"
                            value={slot.end_date}
                            onChange={(e) => updateSlot(idx, { end_date: e.target.value })}
                            className="h-9 bg-background/60 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px]">Description</Label>
                          <Input
                            value={slot.description}
                            onChange={(e) => updateSlot(idx, { description: e.target.value })}
                            placeholder="Brief slot instructions..."
                            className="h-9 bg-background/60 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 4: Slot Timers, Active Phase & Submission Fields */}
            {step === 4 && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-lg font-semibold">Slot Timers, Active Slot & Submission Forms</h3>
                  <p className="text-xs text-muted-foreground">
                    Choose which slot is currently Active, toggle countdown timers, and define required student submission fields per phase.
                  </p>
                </div>

                <div className="space-y-4 max-h-[500px] overflow-y-auto pr-1">
                  {slots.map((slot, sIdx) => {
                    const evaluable = isEvaluableSlot(slot);
                    return (
                      <div key={slot.id || sIdx} className="p-4 rounded-xl bg-background/40 border border-border/40 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs text-muted-foreground">#{slot.sort_order}</span>
                            <span className="font-semibold text-sm">{slot.name}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {SLOT_TYPE_OPTIONS.find((o) => o.value === slot.slot_type)?.label || slot.slot_type}
                            </Badge>
                          </div>
                          <div className="flex items-center gap-4">
                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <Switch checked={slot.timer_enabled} onCheckedChange={(v) => updateSlot(sIdx, { timer_enabled: v })} />
                              Timer
                            </label>
                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <Switch checked={slot.is_active} onCheckedChange={() => setActiveSlotOnly(sIdx)} />
                              Active Now
                            </label>
                          </div>
                        </div>

                        {evaluable ? (
                          <div className="space-y-2 pt-2 border-t border-border/30">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium text-muted-foreground">
                                Student Submission Fields ({slot.task_schema.length})
                              </span>
                              <Button type="button" size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => addTaskField(sIdx)}>
                                <Plus className="h-3 w-3" /> Add Field
                              </Button>
                            </div>
                            {slot.task_schema.map((field, fIdx) => (
                              <div key={fIdx} className="flex flex-wrap items-center gap-2">
                                <Input
                                  value={field.label}
                                  placeholder="Field Label (e.g. GitHub URL)"
                                  onChange={(e) => updateTaskField(sIdx, fIdx, { label: e.target.value })}
                                  className="flex-1 min-w-[180px] h-8 text-xs bg-background/60"
                                />
                                <Select value={field.type} onValueChange={(v) => updateTaskField(sIdx, fIdx, { type: v as TaskField["type"] })}>
                                  <SelectTrigger className="w-32 h-8 text-xs bg-background/60"><SelectValue /></SelectTrigger>
                                  <SelectContent className="glass-card">
                                    <SelectItem value="text">Short Text</SelectItem>
                                    <SelectItem value="textarea">Long Text</SelectItem>
                                    <SelectItem value="link">URL / Link</SelectItem>
                                    <SelectItem value="file">File Upload</SelectItem>
                                  </SelectContent>
                                </Select>
                                <label className="flex items-center gap-1 text-xs">
                                  <Checkbox checked={field.required} onCheckedChange={(v) => updateTaskField(sIdx, fIdx, { required: !!v })} />
                                  Req
                                </label>
                                <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeTaskField(sIdx, fIdx)}>
                                  <Trash2 className="h-3 w-3" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">Schedule milestone slot (no student submission form required).</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STEP 5: Team & Jury Assignments */}
            {step === 5 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">Assign Jury to Teams & Evaluation Slots</h3>
                    <p className="text-xs text-muted-foreground">
                      {mode === "new"
                        ? "You can assign jury members once teams register, or assign slot-level jury panels below."
                        : "Select which jury members evaluate each team, or auto-distribute teams evenly."}
                    </p>
                  </div>
                  {mode === "existing" && (existingTeams?.length || 0) > 0 && (juryUsers?.length || 0) > 0 && (
                    <Button type="button" size="sm" variant="outline" onClick={autoDistributeTeams} className="rounded-xl gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-primary" /> Auto-Assign Evenly
                    </Button>
                  )}
                </div>

                {/* Slot-level Jury Assignment */}
                <div className="space-y-2">
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Evaluation Slot Panels (Optional)</Label>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {slots.filter(isEvaluableSlot).map((slot, idx) => {
                      const originalIdx = slots.indexOf(slot);
                      return (
                        <div key={slot.id || idx} className="p-3 rounded-xl bg-background/40 border border-border/40 space-y-2">
                          <p className="text-sm font-medium">{slot.name}</p>
                          {!juryUsers || juryUsers.length === 0 ? (
                            <p className="text-xs text-amber-400">No approved jury users found.</p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {juryUsers.map((j: any) => {
                                const checked = (slot.assigned_jury_ids || []).includes(j.user_id);
                                return (
                                  <button
                                    key={j.user_id}
                                    type="button"
                                    onClick={() => {
                                      const cur = slot.assigned_jury_ids || [];
                                      const next = checked ? cur.filter((id) => id !== j.user_id) : [...cur, j.user_id];
                                      updateSlot(originalIdx, { assigned_jury_ids: next });
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                                      checked ? "bg-primary/20 border-primary/50 text-primary font-medium" : "bg-background/40 border-border/40 text-muted-foreground"
                                    }`}
                                  >
                                    {j.full_name || j.email}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Direct Team-to-Jury Assignments */}
                {mode === "existing" && (
                  <div className="space-y-3 pt-3 border-t border-border/30">
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                      Direct Team-to-Jury Assignments ({existingTeams?.length || 0} teams)
                    </Label>
                    {!existingTeams || existingTeams.length === 0 ? (
                      <p className="text-sm text-muted-foreground italic">No teams registered for this hackathon yet.</p>
                    ) : !juryUsers || juryUsers.length === 0 ? (
                      <p className="text-sm text-amber-400">Approve at least one Jury user in User Management to assign teams.</p>
                    ) : (
                      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                        {existingTeams.map((team: any) => (
                          <div key={team.id} className="p-3 rounded-xl bg-background/40 border border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold">{team.name}</p>
                              <p className="text-xs text-muted-foreground">{team.domain_name || "No domain"}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {juryUsers.map((j: any) => {
                                const assigned = assignments.some((a) => a.team_id === team.id && a.jury_user_id === j.user_id);
                                return (
                                  <button
                                    key={j.user_id}
                                    type="button"
                                    onClick={() => toggleTeamJury(j.user_id, team.id)}
                                    className={`px-3 py-1 rounded-lg text-xs border transition-colors ${
                                      assigned ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-400 font-medium" : "bg-background/50 border-border/40 text-muted-foreground hover:border-primary/40"
                                    }`}
                                  >
                                    {assigned ? "✓ " : "+ "}
                                    {j.full_name || j.email}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* STEP 6: Settings & Final Review */}
            {step === 6 && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[
                    { label: "Publish Leaderboard", val: leaderboardPublished, set: setLeaderboardPublished },
                    { label: "Show Marks to Students", val: marksVisible, set: setMarksVisible },
                    { label: "Show Jury Feedback", val: feedbackVisible, set: setFeedbackVisible },
                    { label: "Show Phase-Wise Scores", val: phaseScoresVisible, set: setPhaseScoresVisible },
                    { label: "Lock Evaluation Results", val: resultsLocked, set: setResultsLocked },
                    { label: "Enable Food Token & QR System", val: foodTokensEnabled, set: setFoodTokensEnabled },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                      <span className="text-xs font-medium">{item.label}</span>
                      <Switch checked={item.val} onCheckedChange={item.set} />
                    </div>
                  ))}
                </div>

                {foodTokensEnabled && (
                  <div className="p-4 rounded-xl bg-background/40 border border-emerald-500/25 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-emerald-400">Food Meal Slots ({foodSlots.length})</p>
                        <p className="text-xs text-muted-foreground">Auto-synced from checked-in count (leave Count blank for auto).</p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs rounded-xl gap-1"
                        onClick={() =>
                          setFoodSlots((prev) => [
                            ...prev,
                            {
                              sort_order: prev.length + 1,
                              name: `Meal Slot ${prev.length + 1}`,
                              meal_type: "meal",
                              start_time: startDate || "",
                              end_time: endDate || "",
                              allocated_count: "",
                              is_active: true,
                            },
                          ])
                        }
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Meal Slot
                      </Button>
                    </div>
                    {foodSlots.map((fs, fIdx) => (
                      <div key={fs.id || fIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-lg bg-background/60 border border-border/40">
                        <Input
                          value={fs.name}
                          onChange={(e) =>
                            setFoodSlots((prev) => prev.map((x, i) => (i === fIdx ? { ...x, name: e.target.value } : x)))
                          }
                          placeholder="Meal Name"
                          className="sm:col-span-4 h-8 text-xs"
                        />
                        <Input
                          type="datetime-local"
                          value={fs.start_time}
                          onChange={(e) =>
                            setFoodSlots((prev) => prev.map((x, i) => (i === fIdx ? { ...x, start_time: e.target.value } : x)))
                          }
                          className="sm:col-span-3 h-8 text-xs"
                        />
                        <Input
                          type="datetime-local"
                          value={fs.end_time}
                          onChange={(e) =>
                            setFoodSlots((prev) => prev.map((x, i) => (i === fIdx ? { ...x, end_time: e.target.value } : x)))
                          }
                          className="sm:col-span-3 h-8 text-xs"
                        />
                        <div className="sm:col-span-2 flex items-center gap-1">
                          <Input
                            type="number"
                            min={0}
                            placeholder="Auto"
                            value={fs.allocated_count}
                            onChange={(e) =>
                              setFoodSlots((prev) =>
                                prev.map((x, i) => (i === fIdx ? { ...x, allocated_count: e.target.value } : x))
                              )
                            }
                            className="h-8 text-xs"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive shrink-0"
                            onClick={() => setFoodSlots((prev) => prev.filter((_, i) => i !== fIdx))}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-background/30 border border-border/40">
                    <p className="text-[11px] text-muted-foreground">Hackathon</p>
                    <p className="font-semibold text-sm truncate">{hackName}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-background/30 border border-border/40">
                    <p className="text-[11px] text-muted-foreground">Domains</p>
                    <p className="font-semibold text-sm">{domains.filter((d) => d.name.trim()).length}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-background/30 border border-border/40">
                    <p className="text-[11px] text-muted-foreground">Schedule Slots</p>
                    <p className="font-semibold text-sm">{slots.length}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-background/30 border border-border/40">
                    <p className="text-[11px] text-muted-foreground">Team-Jury Links</p>
                    <p className="font-semibold text-sm">{assignments.length}</p>
                  </div>
                </div>

                <HackathonScheduleTimeline phases={slots} title="Schedule Preview (Will Sync Across All Pages)" compact />
              </div>
            )}

            {/* Navigation Footer */}
            <div className="flex items-center justify-between pt-4 border-t border-border/40">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                disabled={step === 1}
                className="rounded-xl gap-1"
              >
                <ChevronLeft className="h-4 w-4" /> Previous
              </Button>

              {step < 6 ? (
                <Button
                  type="button"
                  onClick={handleNext}
                  className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-1"
                >
                  Next Step <ChevronRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={handleSaveAll}
                  disabled={saving}
                  className="bg-gradient-to-r from-emerald-600 to-primary text-white rounded-xl gap-2"
                >
                  <Check className="h-4 w-4" />
                  {saving ? "Applying Schedule & Setup..." : "Save & Apply Full Hackathon Setup"}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
