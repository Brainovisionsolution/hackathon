import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Users, Trophy, FileText, Clock, AlertTriangle, ChevronDown, ChevronUp,
  RotateCcw, MessageSquare, ExternalLink, FileDown, CheckCircle2, Radio,
  Sparkles, Send, Plus, Copy, Check, Link2, EyeOff, Eye, Download
} from "lucide-react";
import { motion } from "framer-motion";
import {
  useMyTeam, useSubmissions, useLeaderboard, usePhases, useHackathons,
  useMyJoinRequests, useCreateJoinRequest, useDomains, useCreateTeam,
  useCreateSubmission, useCreateInviteLink,
} from "@/hooks/useData";
import { CountdownTimer } from "@/components/CountdownTimer";
import { StudentFoodPassCard } from "@/components/student/StudentFoodPassCard";
import { API_URL, fetchApi } from "@/integrations/api";
import { isEvaluableSlot, SLOT_TYPE_OPTIONS, SlotType } from "@/lib/scheduleUtils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import jsPDF from "jspdf";

const fadeIn = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.35 },
};

type JourneyStage = "before" | "during" | "after";

export default function StudentDashboard() {
  const qc = useQueryClient();
  const [selectedHackathonId, setSelectedHackathonId] = useState<string | undefined>();
  const { data: myTeam, isLoading: teamLoading } = useMyTeam(selectedHackathonId);
  const allTeams = myTeam?.allTeams || [];
  const teamData = myTeam?.teams;
  const members = myTeam?.members || [];
  const isLeader = myTeam?.is_leader ?? false;

  const { data: hackathons } = useHackathons();
  const { data: myRequests } = useMyJoinRequests();
  const createRequest = useCreateJoinRequest();
  const createTeam = useCreateTeam();
  const createSubmission = useCreateSubmission();
  const createInvite = useCreateInviteLink();

  const studentHackathonIds: string[] = Array.from(
    new Set<string>(allTeams.map((m: any) => m.teams?.hackathon_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))
  );
  const hasMultipleHackathons = studentHackathonIds.length > 1;

  useEffect(() => {
    if (!selectedHackathonId && studentHackathonIds.length > 0) {
      setSelectedHackathonId(studentHackathonIds[0]);
    }
  }, [allTeams, selectedHackathonId, studentHackathonIds]);

  const activeHackathonId = teamData?.hackathon_id || selectedHackathonId || hackathons?.find((h) => h.is_active)?.id;
  const hackathon = hackathons?.find((h) => h.id === activeHackathonId);

  const { data: submissions } = useSubmissions(teamData?.id);
  const { data: leaderboard } = useLeaderboard(teamData?.hackathon_id);
  const { data: phases } = usePhases(activeHackathonId);

  // Journey stage detection
  const [nowMs, setNowMs] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  const detectedStage: JourneyStage = useMemo(() => {
    if (!hackathon) return "before";
    if (hackathon.leaderboard_published || hackathon.results_locked) return "after";
    const startMs = hackathon.start_date ? new Date(hackathon.start_date).getTime() : NaN;
    const endMs = hackathon.end_date ? new Date(hackathon.end_date).getTime() : NaN;
    if (!isNaN(endMs) && nowMs > endMs) return "after";
    if (!isNaN(startMs) && nowMs < startMs) return "before";
    return "during";
  }, [hackathon, nowMs]);

  const [stageOverride, setStageOverride] = useState<JourneyStage | null>(null);
  const currentStage = stageOverride || detectedStage;

  // Vanishing schedule state
  const [vanishingMode, setVanishingMode] = useState(true);
  const [showCompletedSlots, setShowCompletedSlots] = useState(false);

  const sortedPhases = useMemo(
    () => [...(phases || [])].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [phases]
  );

  const { completedSlots, activeSlot, nextSlot, upcomingSlots } = useMemo(() => {
    const completed: any[] = [];
    let current: any = null;
    const upcoming: any[] = [];

    for (const p of sortedPhases) {
      const startMs = p.start_date ? new Date(p.start_date).getTime() : NaN;
      const endMs = p.end_date ? new Date(p.end_date).getTime() : NaN;
      const isLiveByTime = !isNaN(startMs) && !isNaN(endMs) && nowMs >= startMs && nowMs <= endMs;
      const isDoneByTime = !isNaN(endMs) && nowMs > endMs && !(p.is_active === 1 || p.is_active === true);

      if ((p.is_active === 1 || p.is_active === true || isLiveByTime) && !current) {
        current = p;
      } else if (isDoneByTime) {
        completed.push(p);
      } else {
        upcoming.push(p);
      }
    }

    return {
      completedSlots: completed,
      activeSlot: current,
      nextSlot: upcoming[0] || null,
      upcomingSlots: upcoming,
    };
  }, [sortedPhases, nowMs]);

  // Inline Create Team modal (when student has no team yet)
  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [createHackId, setCreateHackId] = useState("");
  const [newTeamName, setNewTeamName] = useState("");
  const [newDomainId, setNewDomainId] = useState("");
  const { data: createHackDomains } = useDomains(createHackId || undefined);

  // Inline Invite Link state
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const handleGenerateInvite = async () => {
    if (!teamData) return;
    try {
      const { token } = await createInvite.mutateAsync(teamData.id);
      const link = `${window.location.origin}/join/${token}`;
      setInviteLink(link);
      navigator.clipboard.writeText(link);
      setCopiedInvite(true);
      toast.success("Invite link copied to clipboard!");
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate invite");
    }
  };

  // Inline Submission state
  const evaluablePhases = useMemo(
    () => sortedPhases.filter((p: any) => isEvaluableSlot(p) || submissions?.some((s: any) => s.phase_id === p.id)),
    [sortedPhases, submissions]
  );
  const [subPhaseId, setSubPhaseId] = useState("");
  const [subFormData, setSubFormData] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (evaluablePhases.length === 0) return;
    const target = evaluablePhases.find((p: any) => p.is_active) || evaluablePhases[0];
    if (target && (!subPhaseId || !evaluablePhases.some((p: any) => p.id === subPhaseId))) {
      setSubPhaseId(target.id);
      const existing = submissions?.find((s: any) => s.phase_id === target.id);
      if (existing?.submission_data && existing.status !== "onsite") {
        try { setSubFormData(JSON.parse(existing.submission_data)); } catch { setSubFormData({}); }
      } else {
        setSubFormData({});
      }
    }
  }, [evaluablePhases, submissions, subPhaseId]);

  const selectedSubPhase = evaluablePhases.find((p: any) => p.id === subPhaseId);
  const selectedExistingSub = submissions?.find((s: any) => s.phase_id === subPhaseId);
  const selectedPhaseExpired = selectedSubPhase?.end_date ? new Date(selectedSubPhase.end_date).getTime() < nowMs : false;
  const selectedPhaseSchema: any[] = useMemo(() => {
    if (!selectedSubPhase?.task_schema) return [];
    try { return JSON.parse(selectedSubPhase.task_schema); } catch { return []; }
  }, [selectedSubPhase]);

  const handlePhaseSelectChange = (phaseId: string) => {
    setSubPhaseId(phaseId);
    const existing = submissions?.find((s: any) => s.phase_id === phaseId);
    if (existing?.submission_data && existing.status !== "onsite") {
      try { setSubFormData(JSON.parse(existing.submission_data)); } catch { setSubFormData({}); }
    } else {
      setSubFormData({});
    }
  };

  const handleInlineFileUpload = async (label: string, file: File) => {
    try {
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("access_token");
      const res = await fetch(`${API_URL}/storage/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      setSubFormData((prev) => ({ ...prev, [label]: data.path }));
      toast.success(`Uploaded ${file.name}`);
    } catch (err: any) {
      toast.error(err.message || "File upload failed");
    }
  };

  const handleInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamData?.id || !subPhaseId) return toast.error("Select a phase and ensure you have a team.");
    if (selectedPhaseExpired) return toast.error("This phase deadline has passed.");
    if (!selectedSubPhase?.is_active && selectedExistingSub?.status !== "rejected") {
      return toast.error("This phase is not currently active.");
    }
    for (const field of selectedPhaseSchema) {
      if (field.required && !subFormData[field.label]) {
        return toast.error(`Please complete required field: ${field.label}`);
      }
    }
    setSubmitting(true);
    try {
      if (selectedExistingSub?.status === "rejected") {
        await fetchApi(`/submissions/${selectedExistingSub.id}`, {
          method: "PUT",
          body: JSON.stringify({ submission_data: subFormData, status: "submitted" }),
        });
        toast.success("Resubmission saved! 🎉");
      } else {
        await createSubmission.mutateAsync({
          team_id: teamData.id,
          phase_id: subPhaseId,
          submission_data: subFormData,
        });
        toast.success("Submission saved! 🎉");
      }
      qc.invalidateQueries({ queryKey: ["submissions"] });
    } catch (err: any) {
      toast.error(err.message || "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  // Fetch feedback for all submissions (for rejected alerts & After-Hackathon feedback view)
  const submissionIds = (submissions || []).map((s: any) => s.id);
  const { data: allFeedback } = useQuery({
    queryKey: ["student-feedback", submissionIds],
    enabled: submissionIds.length > 0,
    queryFn: async () => {
      const results = await Promise.all(
        submissionIds.map((id: string) => fetchApi(`/evaluations?submission_id=${id}`).catch(() => []))
      );
      return results.flat();
    },
  });

  const getFeedbackForSubmission = (subId: string) =>
    (allFeedback || [])
      .filter((f: any) => f.submission_id === subId && f.feedback)
      .map((f: any) => String(f.feedback).replace(/^\[REJECTED\]\s*/i, ""));

  const [expandedSub, setExpandedSub] = useState<string | null>(null);

  // Communication channel & downloads
  const communicationUrl = (hackathon as any)?.communication_url || null;
  const communicationLabel = (hackathon as any)?.communication_label || "Join Hackathon Discord";
  const resources: { title: string; url: string; description?: string }[] = useMemo(() => {
    if (!(hackathon as any)?.resources_json) return [];
    try {
      const parsed = JSON.parse((hackathon as any).resources_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [hackathon]);

  // Download student's own team summary PDF
  const handleDownloadSummaryPDF = () => {
    if (!teamData) return;
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text(hackathon?.name || "Hackathon Summary", 14, 20);
    doc.setFontSize(11);
    doc.text(`Team: ${teamData.name}`, 14, 30);
    doc.text(`Domain: ${(teamData as any).domain_name || "Unassigned"}`, 14, 37);
    doc.text(`Members: ${members.map((m: any) => m.profiles?.full_name || "Member").join(", ")}`, 14, 44);
    if (rank >= 0 && hackathon?.leaderboard_published) {
      doc.text(`Leaderboard Rank: #${rank + 1} of ${totalTeams}`, 14, 51);
      if ((hackathon as any)?.marks_visible && myLeaderboardEntry) {
        doc.text(`Final Score: ${myLeaderboardEntry.avg_score ?? 0}`, 14, 58);
      }
    }
    let y = 70;
    doc.setFontSize(13);
    doc.text("Submissions", 14, y);
    y += 8;
    doc.setFontSize(10);
    (submissions || []).forEach((s: any) => {
      doc.text(`- ${s.phase_name || "Phase"}: ${s.status}`, 14, y);
      y += 7;
    });
    doc.save(`${teamData.name.toLowerCase().replace(/\s+/g, "-")}-summary.pdf`);
    toast.success("Downloaded Team Summary PDF!");
  };

  const teamName = teamData?.name || "No Team";
  const domainName = (teamData as any)?.domain_name || "Unassigned";
  const submissionCount = submissions?.length || 0;
  const rank = leaderboard?.findIndex((t: any) => t.id === teamData?.id) ?? -1;
  const myLeaderboardEntry = rank >= 0 ? leaderboard?.[rank] : null;
  const rankDisplay = rank >= 0 ? `#${rank + 1}` : "—";
  const totalTeams = leaderboard?.length || 0;
  const marksVisible = Boolean((hackathon as any)?.marks_visible);
  const phaseScoresVisible = Boolean((hackathon as any)?.phase_scores_visible);
  const feedbackVisible = (hackathon as any)?.feedback_visible ?? true;

  const totalScheduleCount = sortedPhases.length;
  const progressPct = totalScheduleCount > 0 ? Math.round((completedSlots.length / totalScheduleCount) * 100) : 0;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header + Journey Stage Selector */}
        <motion.div {...fadeIn} className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Student Hackathon Hub</h1>
            <p className="text-muted-foreground text-sm">
              Everything for your hackathon journey — before, during, and after — right in one dashboard.
            </p>
            {hasMultipleHackathons && (
              <div className="mt-2 w-full sm:w-64">
                <Select value={selectedHackathonId || ""} onValueChange={setSelectedHackathonId}>
                  <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                    <SelectValue placeholder="Select hackathon" />
                  </SelectTrigger>
                  <SelectContent className="glass-card">
                    {studentHackathonIds.map((hId) => {
                      const h = hackathons?.find((hack) => hack.id === hId);
                      return <SelectItem key={hId} value={hId}>{h?.name || hId}</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 bg-background/40 p-1 rounded-xl border border-border/40 w-fit">
            {(["before", "during", "after"] as JourneyStage[]).map((stage) => (
              <Button
                key={stage}
                size="sm"
                variant={currentStage === stage ? "default" : "ghost"}
                onClick={() => setStageOverride(stage)}
                className="rounded-lg text-xs capitalize"
              >
                {stage === "before" ? "Before" : stage === "during" ? "During (Live)" : "After (Results)"}
                {detectedStage === stage && (
                  <span className="ml-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 inline-block" />
                )}
              </Button>
            ))}
          </div>
        </motion.div>

        {/* Top Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { title: "Team", value: teamName, icon: Users, subtitle: domainName },
            { title: "Current Slot", value: activeSlot?.name || nextSlot?.name || "—", icon: Clock, subtitle: activeSlot ? "Live / Active Now" : nextSlot ? "Next Up" : "Schedule complete" },
            { title: "Submissions", value: `${submissionCount}`, icon: FileText, subtitle: `${evaluablePhases.length} evaluable phase(s)` },
            { title: "Rank", value: rankDisplay, icon: Trophy, subtitle: hackathon?.leaderboard_published ? `Out of ${totalTeams} teams` : "Leaderboard not published" },
          ].map((item, i) => (
            <motion.div key={item.title} {...fadeIn} transition={{ delay: 0.05 + i * 0.05 }}>
              <Card className="glass-card-hover">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">{item.title}</CardTitle>
                  <item.icon className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <div className="text-xl font-bold truncate">{item.value}</div>
                  <p className="text-xs text-muted-foreground mt-1 truncate">{item.subtitle}</p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Timers Row: Hackathon Master + Active Slot + Next Up Slot */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {hackathon?.end_date && !!hackathon.timer_enabled && (
            <Card className="glass-card">
              <CardContent className="p-5 space-y-2">
                <div>
                  <h3 className="text-sm font-semibold">{hackathon.name}</h3>
                  <p className="text-xs text-muted-foreground">Master Hackathon Countdown</p>
                </div>
                <CountdownTimer targetDate={hackathon.end_date} />
              </CardContent>
            </Card>
          )}

          {activeSlot?.end_date && !!activeSlot.timer_enabled && (
            <Card className="glass-card border-primary/30">
              <CardContent className="p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-primary">{activeSlot.name}</h3>
                    <p className="text-xs text-muted-foreground">Active Phase Deadline</p>
                  </div>
                  <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/40 text-[10px]">Live</Badge>
                </div>
                <CountdownTimer targetDate={activeSlot.end_date} />
              </CardContent>
            </Card>
          )}

          {nextSlot?.start_date && (
            <Card className="glass-card border-amber-500/25">
              <CardContent className="p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-amber-400">{nextSlot.name}</h3>
                    <p className="text-xs text-muted-foreground">Next Schedule Slot Starts In</p>
                  </div>
                  <Badge variant="outline" className="border-amber-500/40 text-amber-400 text-[10px]">Next Up</Badge>
                </div>
                <CountdownTimer targetDate={nextSlot.start_date} />
              </CardContent>
            </Card>
          )}
        </div>

        {/* Communication Channel & Important Downloads Hub (Always Accessible) */}
        <Card className="glass-card border-primary/20">
          <CardHeader className="pb-3 flex flex-row items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-primary" /> Communication Channel & Important Downloads
            </CardTitle>
            {teamData && (
              <Button variant="outline" size="sm" onClick={handleDownloadSummaryPDF} className="rounded-xl gap-1.5 text-xs">
                <Download className="h-3.5 w-3.5" /> Download My Team Summary (PDF)
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-3 items-center">
              {communicationUrl ? (
                <a href={communicationUrl} target="_blank" rel="noopener noreferrer">
                  <Button className="rounded-xl gap-2 bg-indigo-600 hover:bg-indigo-500 text-white">
                    <MessageSquare className="h-4 w-4" />
                    {communicationLabel}
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Button>
                </a>
              ) : (
                <Badge variant="outline" className="text-xs text-muted-foreground py-1.5 px-3">
                  Communication link not configured yet by admin
                </Badge>
              )}

              {resources.map((res, idx) => (
                <a key={idx} href={res.url} target="_blank" rel="noopener noreferrer" title={res.description || res.title}>
                  <Button variant="outline" className="rounded-xl gap-2">
                    <FileDown className="h-4 w-4 text-primary" />
                    {res.title}
                    <ExternalLink className="h-3 w-3" />
                  </Button>
                </a>
              ))}
            </div>
            {(hackathon as any)?.instructions && (
              <div className="p-3 rounded-xl bg-background/40 border border-border/30 text-xs text-muted-foreground whitespace-pre-wrap">
                <span className="font-semibold text-foreground block mb-1">Important Instructions:</span>
                {(hackathon as any).instructions}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Food Pass QR (shown when enabled by admin) */}
        <StudentFoodPassCard hackathonId={activeHackathonId} />

        {/* BEFORE STAGE: Registration & Team Creation */}
        {(!myTeam && !teamLoading) || currentStage === "before" ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" /> Hackathon Registration & Onboarding
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {(hackathons || []).filter((h) => h.is_active).map((h: any) => {
                  const req = myRequests?.find((r: any) => r.hackathon_id === h.id);
                  const inTeam = allTeams.some((m: any) => m.teams?.hackathon_id === h.id);
                  return (
                    <div key={h.id} className="p-3 rounded-xl bg-background/40 border border-border/40 flex items-center justify-between gap-3 flex-wrap">
                      <div>
                        <p className="font-semibold text-sm">{h.name}</p>
                        <p className="text-xs text-muted-foreground">
                          Max {h.max_team_size} / team {h.registration_deadline ? `• Reg closes ${new Date(h.registration_deadline).toLocaleString()}` : ""}
                        </p>
                      </div>
                      {inTeam ? (
                        <Badge className="status-completed">In Team</Badge>
                      ) : req?.status === "approved" ? (
                        <Button size="sm" onClick={() => { setCreateHackId(h.id); setCreateTeamOpen(true); }} className="rounded-xl gap-1">
                          <Plus className="h-3.5 w-3.5" /> Create Team
                        </Button>
                      ) : req?.status === "pending" ? (
                        <Badge className="status-pending">Pending Approval</Badge>
                      ) : (
                        <Button
                          size="sm"
                          onClick={async () => {
                            try {
                              await createRequest.mutateAsync(h.id);
                              toast.success("Join request sent!");
                            } catch (err: any) {
                              toast.error(err.message);
                            }
                          }}
                          className="rounded-xl gap-1"
                        >
                          <Send className="h-3.5 w-3.5" /> Request to Join
                        </Button>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {teamData && (
              <Card className="glass-card">
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Users className="h-5 w-5 text-primary" /> Team: {teamData.name}
                  </CardTitle>
                  {isLeader && (
                    <Button size="sm" variant="outline" onClick={handleGenerateInvite} className="rounded-xl gap-1.5 text-xs">
                      <Link2 className="h-3.5 w-3.5" /> Copy Invite Link
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  {inviteLink && (
                    <div className="flex items-center gap-2">
                      <Input value={inviteLink} readOnly className="h-8 text-xs font-mono bg-background/50" />
                      <Button
                        size="icon"
                        variant="outline"
                        className="h-8 w-8"
                        onClick={() => { navigator.clipboard.writeText(inviteLink); setCopiedInvite(true); setTimeout(() => setCopiedInvite(false), 1500); }}
                      >
                        {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {members.map((m: any) => (
                      <Badge key={m.id} variant="outline" className="text-xs py-1 px-2.5">
                        {m.profiles?.full_name || "Member"} {m.is_leader ? "👑" : ""}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        ) : null}

        {/* DURING STAGE: Vanishing Schedule Mode + Inline Submissions + Team Quick Card */}
        {currentStage === "during" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Vanishing Schedule Card */}
            <Card className="glass-card">
              <CardHeader className="space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Clock className="h-5 w-5 text-primary" /> Live Schedule
                  </CardTitle>
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <span className="text-muted-foreground">Vanishing Mode</span>
                    <Switch checked={vanishingMode} onCheckedChange={setVanishingMode} />
                  </label>
                </div>
                {totalScheduleCount > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{completedSlots.length} of {totalScheduleCount} slots completed</span>
                      <span>{progressPct}%</span>
                    </div>
                    <Progress value={progressPct} className="h-2" />
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-3">
                {sortedPhases.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Schedule has not been published yet.</p>
                ) : (
                  <>
                    {vanishingMode && completedSlots.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowCompletedSlots((v) => !v)}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-background/30 border border-border/30 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <span className="flex items-center gap-1.5">
                          {showCompletedSlots ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {showCompletedSlots ? "Hide" : "Show"} {completedSlots.length} vanished completed slot(s)
                        </span>
                        {showCompletedSlots ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </button>
                    )}

                    {(!vanishingMode || showCompletedSlots) && completedSlots.map((slot: any) => (
                      <div key={slot.id} className="p-3 rounded-xl bg-background/20 border border-border/20 opacity-65 flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                            <span className="text-sm font-medium line-through">{slot.name}</span>
                          </div>
                          {slot.end_date && (
                            <p className="text-[11px] text-muted-foreground ml-5">
                              Ended {new Date(slot.end_date).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                            </p>
                          )}
                        </div>
                        <Badge variant="outline" className="text-[10px] text-emerald-400 border-emerald-500/30">Done</Badge>
                      </div>
                    ))}

                    {activeSlot && (
                      <div className="p-4 rounded-xl bg-primary/10 border border-primary/40 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Radio className="h-4 w-4 text-primary animate-pulse" />
                            <span className="font-semibold text-sm">{activeSlot.name}</span>
                          </div>
                          <Badge className="bg-emerald-500/20 text-emerald-400 border-emerald-500/40 text-[10px]">Happening Now</Badge>
                        </div>
                        {activeSlot.description && <p className="text-xs text-muted-foreground">{activeSlot.description}</p>}
                        {activeSlot.end_date && (
                          <p className="text-xs font-mono text-primary">
                            Ends: {new Date(activeSlot.end_date).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                          </p>
                        )}
                      </div>
                    )}

                    {upcomingSlots.map((slot: any, idx: number) => {
                      const meta = SLOT_TYPE_OPTIONS.find((o) => o.value === (slot.slot_type as SlotType));
                      return (
                        <div key={slot.id} className={`p-3 rounded-xl border ${idx === 0 ? "bg-amber-500/10 border-amber-500/30" : "bg-background/35 border-border/35"}`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-mono text-muted-foreground">#{slot.sort_order}</span>
                              <span className="text-sm font-medium">{slot.name}</span>
                              {meta && <Badge variant="outline" className={`text-[10px] ${meta.colorClass}`}>{meta.label}</Badge>}
                            </div>
                            {idx === 0 && <Badge variant="outline" className="border-amber-500/40 text-amber-400 text-[10px]">Next Up</Badge>}
                          </div>
                          {(slot.start_date || slot.end_date) && (
                            <p className="text-[11px] text-muted-foreground font-mono mt-1">
                              {slot.start_date ? new Date(slot.start_date).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "TBD"}
                              {" → "}
                              {slot.end_date ? new Date(slot.end_date).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "TBD"}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </>
                )}
              </CardContent>
            </Card>

            {/* Inline Submissions & Team Quick Panel */}
            <div className="space-y-6">
              {teamData && (
                <Card className="glass-card">
                  <CardHeader>
                    <CardTitle className="text-lg flex items-center gap-2">
                      <FileText className="h-5 w-5 text-primary" /> Quick Phase Submission
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {evaluablePhases.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No submission phases configured yet.</p>
                    ) : (
                      <form onSubmit={handleInlineSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs">Select Phase</Label>
                          <Select value={subPhaseId} onValueChange={handlePhaseSelectChange}>
                            <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                              <SelectValue placeholder="Choose phase" />
                            </SelectTrigger>
                            <SelectContent className="glass-card">
                              {evaluablePhases.map((p: any) => {
                                const s = submissions?.find((sub: any) => sub.phase_id === p.id);
                                return (
                                  <SelectItem key={p.id} value={p.id}>
                                    {p.name} {s ? `(${s.status})` : p.is_active ? "(Active)" : ""}
                                  </SelectItem>
                                );
                              })}
                            </SelectContent>
                          </Select>
                        </div>

                        {selectedPhaseSchema.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic">No custom fields required for this phase.</p>
                        ) : (
                          selectedPhaseSchema.map((field: any, idx: number) => (
                            <div key={idx} className="space-y-1.5">
                              <Label className="text-xs">
                                {field.label} {field.required && <span className="text-destructive">*</span>}
                              </Label>
                              {field.type === "text" && (
                                <Input
                                  value={subFormData[field.label] || ""}
                                  onChange={(e) => setSubFormData((p) => ({ ...p, [field.label]: e.target.value }))}
                                  disabled={selectedPhaseExpired}
                                  className="bg-background/50 border-border/50"
                                />
                              )}
                              {field.type === "textarea" && (
                                <Textarea
                                  value={subFormData[field.label] || ""}
                                  onChange={(e) => setSubFormData((p) => ({ ...p, [field.label]: e.target.value }))}
                                  disabled={selectedPhaseExpired}
                                  className="bg-background/50 border-border/50 min-h-[80px]"
                                />
                              )}
                              {field.type === "link" && (
                                <Input
                                  type="url"
                                  placeholder="https://"
                                  value={subFormData[field.label] || ""}
                                  onChange={(e) => setSubFormData((p) => ({ ...p, [field.label]: e.target.value }))}
                                  disabled={selectedPhaseExpired}
                                  className="bg-background/50 border-border/50"
                                />
                              )}
                              {field.type === "file" && (
                                <div className="flex items-center gap-2">
                                  <Input
                                    type="file"
                                    disabled={selectedPhaseExpired}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleInlineFileUpload(field.label, f);
                                    }}
                                    className="bg-background/50 border-border/50"
                                  />
                                  {subFormData[field.label] && (
                                    <Badge variant="outline" className="status-completed whitespace-nowrap">Uploaded</Badge>
                                  )}
                                </div>
                              )}
                            </div>
                          ))
                        )}

                        <Button
                          type="submit"
                          disabled={submitting || selectedPhaseExpired}
                          className="w-full bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl"
                        >
                          {submitting
                            ? "Submitting..."
                            : selectedPhaseExpired
                            ? "Deadline Passed"
                            : selectedExistingSub?.status === "rejected"
                            ? "Resubmit Project"
                            : selectedExistingSub
                            ? "Update Submission"
                            : "Submit Phase Deliverable"}
                        </Button>
                      </form>
                    )}
                  </CardContent>
                </Card>
              )}

              {teamData && (
                <Card className="glass-card">
                  <CardHeader className="flex flex-row items-center justify-between pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" /> Team: {teamData.name}
                    </CardTitle>
                    {isLeader && (
                      <Button size="sm" variant="outline" onClick={handleGenerateInvite} className="rounded-xl gap-1 text-xs">
                        <Link2 className="h-3.5 w-3.5" /> Invite Teammate
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {inviteLink && (
                      <div className="flex items-center gap-2">
                        <Input value={inviteLink} readOnly className="h-8 text-xs font-mono bg-background/50" />
                        <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => { navigator.clipboard.writeText(inviteLink); toast.success("Copied!"); }}>
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {members.map((m: any) => (
                        <Badge key={m.id} variant="outline" className="text-xs">
                          {m.profiles?.full_name || "Member"}{m.is_leader ? " 👑" : ""}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        )}

        {/* AFTER STAGE: Final Results, Integrated Marks & Feedback */}
        {currentStage === "after" && (
          <div className="space-y-6">
            <Card className="glass-card border-primary/30">
              <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-primary" /> Final Results & Integrated Evaluation
                </CardTitle>
                {teamData && (
                  <Button variant="outline" size="sm" onClick={handleDownloadSummaryPDF} className="rounded-xl gap-1.5 text-xs">
                    <Download className="h-3.5 w-3.5" /> Download Results PDF
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                {!hackathon?.leaderboard_published ? (
                  <p className="text-sm text-muted-foreground">
                    Final rankings have not been published yet by the admin. Check back soon!
                  </p>
                ) : (
                  <>
                    {myLeaderboardEntry && (
                      <div className="p-4 rounded-xl bg-primary/10 border border-primary/30 flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="text-xs text-muted-foreground uppercase tracking-wider">Your Team Standing</p>
                          <p className="text-2xl font-bold gradient-text">
                            Rank #{rank + 1} — {teamName}
                          </p>
                        </div>
                        {marksVisible ? (
                          <div className="text-right">
                            <p className="text-2xl font-bold text-primary">{myLeaderboardEntry.avg_score ?? 0}</p>
                            <p className="text-xs text-muted-foreground">Integrated Score</p>
                          </div>
                        ) : (
                          <Badge variant="outline" className="gap-1">
                            <EyeOff className="h-3.5 w-3.5" /> Marks hidden by admin
                          </Badge>
                        )}
                      </div>
                    )}

                    {phaseScoresVisible && marksVisible && myLeaderboardEntry?.phase_scores?.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {myLeaderboardEntry.phase_scores.map((ps: any) => (
                          <div key={ps.phase_id} className="p-3 rounded-xl bg-background/40 border border-border/40 text-center">
                            <p className="text-xs text-muted-foreground">{ps.phase_name}</p>
                            <p className="text-lg font-bold text-primary">{ps.score}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Top Teams</p>
                      {(leaderboard || []).slice(0, hackathon.winner_count || 3).map((t: any, idx: number) => (
                        <div key={t.id} className="p-3 rounded-xl bg-background/35 border border-border/35 flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <span className="text-lg">{idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}</span>
                            <div>
                              <p className="text-sm font-semibold">{t.name}</p>
                              <p className="text-xs text-muted-foreground">{t.domains?.name || "No domain"}</p>
                            </div>
                          </div>
                          {marksVisible && <span className="font-bold text-primary">{t.avg_score ?? 0}</span>}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Submissions & Feedback Tracker */}
        {submissions && submissions.length > 0 && (
          <motion.div {...fadeIn} transition={{ delay: 0.2 }}>
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-lg">Submission Status & Jury Feedback</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {submissions.map((sub: any) => {
                  const feedback = feedbackVisible ? getFeedbackForSubmission(sub.id) : [];
                  const isExpanded = expandedSub === sub.id;
                  return (
                    <div key={sub.id} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">{sub.phase_name || "Phase"}</span>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className={
                              sub.status === "submitted"
                                ? "status-completed"
                                : sub.status === "onsite"
                                ? "border-cyan-500/40 text-cyan-400 bg-cyan-500/10"
                                : sub.status === "rejected"
                                ? "bg-destructive/10 text-destructive border-destructive/30"
                                : "status-pending"
                            }
                          >
                            {sub.status === "onsite" ? "evaluated on-site" : sub.status}
                          </Badge>
                          {feedback.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpandedSub(isExpanded ? null : sub.id)}
                              className="text-muted-foreground hover:text-foreground transition-colors"
                            >
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </button>
                          )}
                        </div>
                      </div>
                      <Progress value={sub.status === "submitted" || sub.status === "onsite" ? 100 : sub.status === "rejected" ? 0 : 30} className="h-2" />
                      {feedback.length > 0 && isExpanded && (
                        <div className="p-3 rounded-lg bg-background/40 border border-border/40 space-y-1.5">
                          <div className="flex items-center gap-2 text-primary text-xs font-medium">
                            <AlertTriangle className="h-3 w-3" />
                            Jury Feedback
                          </div>
                          {feedback.map((fb: string, idx: number) => (
                            <p key={idx} className="text-sm text-muted-foreground">{fb}</p>
                          ))}
                        </div>
                      )}
                      {sub.status === "rejected" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setStageOverride("during");
                            handlePhaseSelectChange(sub.phase_id);
                          }}
                          className="gap-2 text-xs"
                        >
                          <RotateCcw className="h-3 w-3" /> Resubmit Above
                        </Button>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </motion.div>
        )}
      </div>

      {/* Inline Create Team Dialog */}
      <Dialog open={createTeamOpen} onOpenChange={setCreateTeamOpen}>
        <DialogContent className="glass-card">
          <DialogHeader>
            <DialogTitle>Create Your Team</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Team Name</Label>
              <Input value={newTeamName} onChange={(e) => setNewTeamName(e.target.value)} placeholder="Team Alpha" className="bg-background/50 border-border/50" />
            </div>
            <div className="space-y-2">
              <Label>Domain</Label>
              <Select value={newDomainId} onValueChange={setNewDomainId}>
                <SelectTrigger className="bg-background/50 border-border/50">
                  <SelectValue placeholder="Select domain" />
                </SelectTrigger>
                <SelectContent className="glass-card">
                  {(createHackDomains || []).map((d: any) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              onClick={async () => {
                if (!newTeamName.trim() || !createHackId) return toast.error("Team name is required");
                try {
                  await createTeam.mutateAsync({ name: newTeamName.trim(), hackathon_id: createHackId, domain_id: newDomainId || null });
                  toast.success("Team created!");
                  setCreateTeamOpen(false);
                  setNewTeamName("");
                  setNewDomainId("");
                } catch (err: any) {
                  toast.error(err.message);
                }
              }}
              className="w-full rounded-xl"
            >
              Create Team
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
