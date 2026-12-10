import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Lock, CheckCircle, Circle, Users, ChevronDown, ChevronUp,
  Download, FileText, ExternalLink, Star, Send, RotateCcw, Search, EyeOff
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useMemo } from "react";
import { useMyAssignedTeams, useCreateEvaluation, useHackathons } from "@/hooks/useData";
import { isEvaluableSlot } from "@/lib/scheduleUtils";
import { API_URL } from "@/integrations/api";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

// ---------- helpers ----------
function SubmissionDataView({ rawJson, taskSchema }: { rawJson: string | null; taskSchema?: string | null }) {
  if (!rawJson) return <p className="text-xs text-muted-foreground italic">No submission data.</p>;
  let data: Record<string, any> = {};
  try { data = JSON.parse(rawJson); } catch { return <p className="text-xs text-destructive">Invalid submission data</p>; }

  const fieldTypes: Record<string, string> = {};
  if (taskSchema) {
    try {
      const parsed = JSON.parse(taskSchema);
      if (Array.isArray(parsed)) {
        parsed.forEach((f: any) => {
          if (f?.label && f?.type) fieldTypes[f.label] = f.type;
        });
      }
    } catch { /* ignore */ }
  }

  const entries = Object.entries(data);
  if (entries.length === 0) return <p className="text-xs text-muted-foreground italic">Empty submission.</p>;
  return (
    <div className="space-y-2">
      {entries.map(([key, val]) => {
        const strVal = typeof val === "string" ? val : "";
        const isLink = fieldTypes[key] === "link" || strVal.startsWith("http://") || strVal.startsWith("https://") || strVal.startsWith("www.");
        const isFile = fieldTypes[key] === "file" || /^\d{10,}-\d+-/.test(strVal);
        return (
          <div key={key} className="space-y-0.5">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{key}</p>
            {isLink ? (
              <a href={strVal.startsWith("www.") ? `https://${strVal}` : strVal} target="_blank" rel="noopener noreferrer"
                className="text-sm text-primary hover:underline flex items-center gap-1">
                <ExternalLink className="h-3 w-3" /> {strVal.slice(0, 60)}{strVal.length > 60 ? "…" : ""}
              </a>
            ) : isFile ? (
              <button
                type="button"
                onClick={async () => {
                  const token = localStorage.getItem("access_token");
                  const res = await fetch(`${API_URL}/storage/createSignedUrl`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                    body: JSON.stringify({ path: strVal }),
                  });
                  const d = await res.json();
                  if (d.signedUrl) window.open(d.signedUrl, "_blank");
                  else toast.error(d.error || "File not found");
                }}
                className="text-sm text-primary hover:underline flex items-center gap-1"
              >
                <Download className="h-3 w-3" /> Download File
              </button>
            ) : (
              <p className="text-sm whitespace-pre-wrap">{String(val)}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Evaluation Form for one phase ----------
interface EvalFormProps {
  team: any;
  phase: any;
  onSaved: () => void;
  isLocked: boolean;
  teamIdOnly?: boolean;
}

function PhaseEvalForm({ team, phase, onSaved, isLocked, teamIdOnly }: EvalFormProps) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const createEval = useCreateEvaluation();

  // Parse evaluation_schema from domain and filter by allowed_criteria_indices if scoped for this phase/assignment
  const criteria: { key: string; name: string; max: number }[] = useMemo(() => {
    let allCriteria: { key: string; name: string; max: number }[] = [];
    if (team.evaluation_schema) {
      try {
        const parsed = JSON.parse(team.evaluation_schema);
        if (Array.isArray(parsed) && parsed.length > 0) {
          allCriteria = parsed.map((c: any) => ({
            key: c.name.toLowerCase().replace(/[^a-z0-9]/g, "_"),
            name: c.name,
            max: parseInt(c.max_score) || 10,
          }));
        }
      } catch (_) {}
    }
    if (allCriteria.length === 0) {
      allCriteria = [
        { key: "innovation", name: "Innovation", max: 25 },
        { key: "technical", name: "Technical Depth", max: 25 },
        { key: "feasibility", name: "Feasibility", max: 25 },
        { key: "presentation", name: "Presentation", max: 25 },
      ];
    }

    let allowedIndices: number[] | null = null;
    if (Array.isArray(phase.allowed_criteria_indices) && phase.allowed_criteria_indices.length > 0) {
      allowedIndices = phase.allowed_criteria_indices.map(Number);
    } else if (phase.criteria_indices) {
      try {
        const parsedIdx = typeof phase.criteria_indices === "string"
          ? JSON.parse(phase.criteria_indices)
          : phase.criteria_indices;
        if (Array.isArray(parsedIdx) && parsedIdx.length > 0) {
          allowedIndices = parsedIdx.map(Number);
        }
      } catch { /* ignore */ }
    }

    if (allowedIndices && allowedIndices.length > 0) {
      const scoped = allCriteria.filter((_, idx) => allowedIndices!.includes(idx));
      if (scoped.length > 0) return scoped;
    }

    return allCriteria;
  }, [team.evaluation_schema, phase.allowed_criteria_indices, phase.criteria_indices]);

  const maxTotal = criteria.reduce((s, c) => s + c.max, 0);
  const initScores = () => {
    const s: Record<string, number> = {};
    criteria.forEach(c => s[c.key] = phase.scores_json?.[c.key] ?? 0);
    return s;
  };

  const [scores, setScores] = useState<Record<string, number>>(initScores);
  const [feedback, setFeedback] = useState(phase.evaluation?.feedback || "");
  const [saving, setSaving] = useState(false);

  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const alreadyEvaluated = !!phase.evaluation;

  const handleSave = async (rejectSubmission = false) => {
    if (isLocked) return toast.error("Results are locked. Evaluations disabled.");
    if (rejectSubmission && !phase.submission) {
      return toast.error("Cannot reject when no online submission exists.");
    }
    if (rejectSubmission && !feedback.trim()) {
      return toast.error("Please provide feedback explaining why the submission is rejected.");
    }
    setSaving(true);
    try {
      await createEval.mutateAsync({
        ...(phase.submission?.id ? { submission_id: phase.submission.id } : { team_id: team.team_id }),
        phase_id: phase.id,
        scores_json: scores,
        total_score: rejectSubmission ? 0 : total,
        feedback,
        submission_status: rejectSubmission ? "rejected" : "submitted",
      });
      const teamLabel = teamIdOnly ? (team.team_code || team.team_id) : team.team_name;
      toast.success(
        rejectSubmission
          ? `Submission rejected for ${teamLabel} — ${phase.name}`
          : `✅ Evaluation saved for ${teamLabel} — ${phase.name}`
      );
      qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      qc.invalidateQueries({ queryKey: ["leaderboard"] });
      onSaved();
    } catch (e: any) {
      toast.error(e.message || "Failed to save evaluation");
    } finally {
      setSaving(false);
    }
  };

  const isDirectVisit = !phase.submission || phase.submission.status === "onsite";

  return (
    <div className="space-y-4 p-4 rounded-xl bg-background/20 border border-border/20">
      {/* Submission content or Direct Visit notice */}
      {isDirectVisit ? (
        <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-cyan-400 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-cyan-300">Direct Team Visit / On-Site Evaluation</p>
              <p className="text-[11px] text-muted-foreground">
                No online submission uploaded yet — you can directly evaluate and submit marks for this slot.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs text-muted-foreground flex items-center gap-1">
              <FileText className="h-3 w-3" /> Submission
            </Label>
            {phase.submission.status === "rejected" && (
              <Badge variant="outline" className="bg-destructive/15 text-destructive border-destructive/30 text-[10px]">
                Rejected (Awaiting Resubmission)
              </Badge>
            )}
          </div>
          <SubmissionDataView rawJson={phase.submission.submission_data} taskSchema={phase.task_schema} />
        </div>
      )}

      {/* Already evaluated banner */}
      {alreadyEvaluated && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-primary/10 border border-primary/20">
          <CheckCircle className="h-4 w-4 text-primary" />
          <p className="text-xs font-medium text-primary">
            Already evaluated — Score: {phase.evaluation.total_score}/{maxTotal}. You can update below.
          </p>
        </div>
      )}

      {/* Scoring sliders */}
      <div className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
            <Star className="h-3 w-3" /> Scoring ({criteria.length} criteria assigned for this round)
          </Label>
          <span className="text-lg font-bold gradient-text">{total}<span className="text-muted-foreground text-xs font-normal">/{maxTotal}</span></span>
        </div>
        {criteria.map((c) => (
          <div key={c.key} className="space-y-1.5">
            <div className="flex justify-between">
              <Label className="text-xs">{c.name}</Label>
              <span className="text-xs font-medium text-primary">{scores[c.key] || 0}/{c.max}</span>
            </div>
            <Slider
              value={[scores[c.key] || 0]}
              max={c.max}
              step={1}
              disabled={isLocked}
              onValueChange={([v]) => setScores(s => ({ ...s, [c.key]: v }))}
              className="[&_[role=slider]]:bg-primary"
            />
          </div>
        ))}
      </div>

      {/* Feedback */}
      <div className="space-y-1.5">
        <Label className="text-xs">Feedback / Comments</Label>
        <Textarea
          value={feedback}
          onChange={e => setFeedback(e.target.value)}
          placeholder="Optional feedback for this team's submission..."
          disabled={isLocked}
          className="bg-background/50 border-border/50 min-h-[70px] text-sm"
        />
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <Button
          onClick={() => handleSave(false)}
          disabled={saving || isLocked}
          className="flex-1 bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
        >
          <Send className="h-4 w-4" />
          {saving ? "Saving..." : isLocked ? "Results Locked" : alreadyEvaluated ? "Update Evaluation" : "Submit Evaluation"}
        </Button>
        {!isLocked && phase.submission && phase.submission.status !== "onsite" && (
          <Button
            type="button"
            variant="outline"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="border-destructive/40 text-destructive hover:bg-destructive/10 rounded-xl gap-2"
          >
            <RotateCcw className="h-4 w-4" />
            Reject & Request Resubmit
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------- Team card (expandable) ----------
function TeamCard({ team, teamIdOnly }: { team: any; teamIdOnly: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [activePhase, setActivePhase] = useState<string | null>(null);
  const isLocked = !!team.results_locked;
  const displayTeamCode = team.team_code || String(team.team_id || "").slice(0, 8).toUpperCase();

  const evaluablePhases = (team.phases || []).filter((p: any) => isEvaluableSlot(p) || p.submission || p.evaluation);
  const evaluatedPhases = evaluablePhases.filter((p: any) => p.evaluation);
  const pendingPhases = evaluablePhases.filter((p: any) => !p.evaluation);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl border border-border/40 bg-background/30 overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center justify-between p-4 hover:bg-background/20 transition-colors"
      >
        <div className="flex items-center gap-3 text-left min-w-0">
          <div className="h-9 w-9 rounded-full bg-gradient-to-br from-primary/30 to-neon-blue/30 flex items-center justify-center shrink-0">
            <span className="text-sm font-bold font-mono text-primary">
              {teamIdOnly ? "#" : team.team_name?.charAt(0)}
            </span>
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-sm flex items-center gap-1.5 flex-wrap">
              {teamIdOnly ? (
                <span className="font-mono text-primary tracking-wide">Team ID: {displayTeamCode}</span>
              ) : (
                <>
                  <span>{team.team_name}</span>
                  <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary">
                    {displayTeamCode}
                  </Badge>
                </>
              )}
            </p>
            <p className="text-xs text-muted-foreground">{team.domain_name || "No domain"} • {team.hackathon_name}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {pendingPhases.length > 0 && (
            <Badge variant="outline" className="status-pending text-xs">{pendingPhases.length} to score</Badge>
          )}
          {evaluatedPhases.length > 0 && (
            <Badge variant="outline" className="status-completed text-xs">{evaluatedPhases.length} done</Badge>
          )}
          {evaluablePhases.length === 0 && (
            <Badge variant="outline" className="text-xs text-muted-foreground">No slots</Badge>
          )}
          {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </div>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-4 pb-4 space-y-4 border-t border-border/30">
              {/* Team members (hidden in Team ID Only blind mode) */}
              {!teamIdOnly && team.members?.length > 0 && (
                <div className="pt-3 flex flex-wrap gap-1.5">
                  <Label className="w-full text-xs text-muted-foreground flex items-center gap-1 mb-1">
                    <Users className="h-3 w-3" /> Members
                  </Label>
                  {team.members.map((m: any, i: number) => (
                    <Badge key={i} variant="outline" className="text-xs">
                      {m.full_name || "Unknown"}{m.is_leader ? " 👑" : ""}
                    </Badge>
                  ))}
                </div>
              )}

              {/* Phase tabs */}
              {(team.phases || []).filter((p: any) => isEvaluableSlot(p) || p.submission || p.evaluation).length > 0 ? (
                <div className="space-y-3">
                  <div className="flex gap-1.5 flex-wrap">
                    {team.phases
                      .filter((p: any) => isEvaluableSlot(p) || p.submission || p.evaluation)
                      .map((p: any) => {
                      const hasSubmission = !!p.submission;
                      const hasEval = !!p.evaluation;
                      return (
                        <button
                          key={p.id}
                          onClick={() => setActivePhase(prev => prev === p.id ? null : p.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors border ${
                            activePhase === p.id
                              ? "bg-primary text-primary-foreground border-primary"
                              : hasEval
                              ? "bg-primary/10 text-primary border-primary/30"
                              : hasSubmission
                              ? "bg-warning/10 text-warning border-warning/30"
                              : "bg-background/30 text-muted-foreground border-border/30"
                          }`}
                        >
                          {p.name}
                          {hasEval ? " ✓" : hasSubmission ? " ●" : ""}
                        </button>
                      );
                    })}
                  </div>

                  {activePhase && (() => {
                    const phase = team.phases.find((p: any) => p.id === activePhase);
                    if (!phase) return null;
                    return (
                      <PhaseEvalForm
                        key={`${team.team_id}-${phase.id}`}
                        team={team}
                        phase={phase}
                        isLocked={isLocked}
                        teamIdOnly={teamIdOnly}
                        onSaved={() => {}}
                      />
                    );
                  })()}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground italic pt-2">No phases configured for this hackathon.</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ---------- Main page ----------
export default function JuryEvaluations() {
  const { data: teams, isLoading } = useMyAssignedTeams();
  const { data: hackathons } = useHackathons();
  const [search, setSearch] = useState("");
  const [teamIdOnly, setTeamIdOnly] = useState<boolean>(() => {
    try {
      return localStorage.getItem("jury_team_id_only_mode") === "1";
    } catch {
      return false;
    }
  });

  const handleToggleTeamIdOnly = (checked: boolean) => {
    setTeamIdOnly(checked);
    try {
      localStorage.setItem("jury_team_id_only_mode", checked ? "1" : "0");
    } catch { /* ignore */ }
  };

  const lockedHackathonIds = useMemo(
    () => new Set((hackathons || []).filter((h: any) => h.results_locked).map((h: any) => h.id)),
    [hackathons]
  );
  const hasLockedAssignedTeam = useMemo(
    () => (teams || []).some((t: any) => t.results_locked || lockedHackathonIds.has(t.hackathon_id)),
    [teams, lockedHackathonIds]
  );

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (teams || []).filter((t: any) => {
      if (!q) return true;
      const idMatch =
        (t.team_code || "").toLowerCase().includes(q) ||
        (t.team_id || "").toLowerCase().includes(q);
      const domainMatch = (t.domain_name || "").toLowerCase().includes(q);
      if (teamIdOnly) return idMatch || domainMatch;
      return idMatch || domainMatch || (t.team_name || "").toLowerCase().includes(q);
    });
  }, [teams, search, teamIdOnly]);

  const totalPending = useMemo(() =>
    (teams || []).reduce((sum: number, t: any) =>
      sum + (t.phases || []).filter((p: any) => isEvaluableSlot(p) && !p.evaluation).length, 0),
    [teams]);

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-64">
          <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Evaluation Panel</h1>
            <p className="text-muted-foreground text-sm">
              {(teams || []).length} team(s) assigned · {totalPending} assigned round(s) pending · Showing only phases &amp; rubric criteria assigned to you
            </p>
          </div>
          {totalPending > 0 && (
            <Badge className="bg-warning/20 text-warning border-warning/40 text-sm px-3 py-1.5">
              {totalPending} pending
            </Badge>
          )}
        </motion.div>

        {hasLockedAssignedTeam && (
          <Card className="glass-card border-destructive/30">
            <CardContent className="p-4 flex items-center gap-3">
              <Lock className="h-5 w-5 text-destructive" />
              <div>
                <p className="text-sm font-medium text-destructive">Results Locked</p>
                <p className="text-xs text-muted-foreground">Evaluations are currently disabled for one or more locked hackathons.</p>
              </div>
            </CardContent>
          </Card>
        )}

        {!teams || teams.length === 0 ? (
          <Card className="glass-card p-10 text-center">
            <Users className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground font-medium">No teams assigned to you yet.</p>
            <p className="text-sm text-muted-foreground mt-1">Ask your admin to assign teams for evaluation.</p>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px] max-w-md">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder={teamIdOnly ? "Search by Team ID (e.g. MS26-101) or domain..." : "Search by Team ID (MS26-101), team name, or domain..."}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="pl-9 bg-background/50 border-border/50 rounded-xl"
                />
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer bg-background/50 border border-border/50 px-3 py-2 rounded-xl">
                <EyeOff className="h-3.5 w-3.5 text-primary" />
                <span>View by Team ID Only</span>
                <Switch checked={teamIdOnly} onCheckedChange={handleToggleTeamIdOnly} />
              </label>
            </div>
            <div className="space-y-3">
              {filteredTeams.length === 0 ? (
                <Card className="glass-card p-6 text-center text-sm text-muted-foreground">
                  No assigned teams match &ldquo;{search}&rdquo;.
                </Card>
              ) : (
                filteredTeams.map((team: any) => (
                  <TeamCard
                    key={team.team_id}
                    team={{ ...team, results_locked: team.results_locked || lockedHackathonIds.has(team.hackathon_id) }}
                    teamIdOnly={teamIdOnly}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
