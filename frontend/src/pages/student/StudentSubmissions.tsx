import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Lock, RotateCcw, CheckCircle, Circle, AlertCircle, MessageSquare } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import { useMyTeam, useCreateSubmission, usePhases, useSubmissions, useHackathons, useEvaluationsBySubmission } from "@/hooks/useData";
import { isEvaluableSlot } from "@/lib/scheduleUtils";
import { API_URL } from "@/integrations/api";
import { toast } from "sonner";
import { CountdownTimer } from "@/components/CountdownTimer";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";

function RejectedFeedback({ submissionId }: { submissionId: string }) {
  const { data: evaluations } = useEvaluationsBySubmission(submissionId);
  const feedbackItems = (evaluations || []).filter((e: any) => e.feedback);
  if (!feedbackItems.length) return null;
  return (
    <div className="ml-2 pl-2 border-l-2 border-destructive/30 space-y-1">
      {feedbackItems.map((e: any, i: number) => (
        <div key={i} className="flex items-start gap-1.5">
          <MessageSquare className="h-3 w-3 text-destructive mt-0.5 shrink-0" />
          <p className="text-[11px] text-destructive/80">{e.feedback}</p>
        </div>
      ))}
    </div>
  );
}

export default function StudentSubmissions() {
  const [selectedHackathonId, setSelectedHackathonId] = useState<string | undefined>();
  const { data: myTeam } = useMyTeam(selectedHackathonId);
  const teamData = myTeam?.teams;
  const allTeams = myTeam?.allTeams || [];
  const { data: phases } = usePhases(teamData?.hackathon_id);
  const { data: submissions } = useSubmissions(teamData?.id);
  const { data: hackathons } = useHackathons();
  const createSubmission = useCreateSubmission();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const resubmitId = searchParams.get("resubmit");
  const resubmitPhase = searchParams.get("phase");

  const studentHackathonIds: string[] = Array.from(
    new Set<string>(allTeams.map((m: any) => m.teams?.hackathon_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))
  );
  const hasMultipleHackathons = studentHackathonIds.length > 1;
  const currentHackathon = hackathons?.find((h) => h.id === teamData?.hackathon_id);
  const feedbackVisible = (currentHackathon as any)?.feedback_visible ?? true;

  useEffect(() => {
    if (!selectedHackathonId && studentHackathonIds.length > 0) {
      setSelectedHackathonId(studentHackathonIds[0]);
    }
  }, [allTeams, selectedHackathonId, studentHackathonIds]);

  const [selectedPhase, setSelectedPhase] = useState("");
  const [submissionData, setSubmissionData] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState(false);
  const [isResubmit, setIsResubmit] = useState(false);

  // Pre-fill from rejected submission
  useEffect(() => {
    if (resubmitId && submissions) {
      const rejectedSub = submissions.find((s) => s.id === resubmitId && s.status === "rejected");
      if (rejectedSub) {
        setSelectedPhase(rejectedSub.phase_id);
        try {
          if (rejectedSub.submission_data) {
            setSubmissionData(JSON.parse(rejectedSub.submission_data));
          }
        } catch (e) { }
        setIsResubmit(true);
      }
    } else if (resubmitPhase && !resubmitId) {
      setSelectedPhase(resubmitPhase);
    }
  }, [resubmitId, resubmitPhase, submissions]);

  const submittablePhases = (phases || []).filter(
    (p: any) => isEvaluableSlot(p) || submissions?.some((s: any) => s.phase_id === p.id)
  );
  const currentPhase = phases?.find((p) => p.id === selectedPhase);
  const isPhaseExpired = currentPhase?.end_date ? new Date(currentPhase.end_date).getTime() < Date.now() : false;
  const isPhaseActive = currentPhase?.is_active ?? false;

  const existingSubmission = submissions?.find(
    (s) => s.phase_id === selectedPhase && s.status !== "rejected"
  );

  let phaseSchema: any[] = [];
  if (currentPhase?.task_schema) {
    try {
      phaseSchema = JSON.parse(currentPhase.task_schema);
    } catch (e) { }
  }

  const updateField = (label: string, value: any) => {
    setSubmissionData(prev => ({ ...prev, [label]: value }));
  };

  const handleFileUpload = async (label: string, file: File) => {
    if (!teamData?.id || !selectedPhase) return;
    try {
      const formData = new FormData();
      formData.append('file', file);
      const token = localStorage.getItem('access_token');
      const res = await fetch(`${API_URL}/storage/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) throw new Error('Upload failed');
      const result = await res.json();
      updateField(label, result.path);
      toast.success(`Uploaded ${file.name}`);
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamData?.id || !selectedPhase) {
      toast.error("Please select a phase and ensure you're in a team.");
      return;
    }
    if (isPhaseExpired) {
      toast.error("This phase deadline has passed. Submissions are locked.");
      return;
    }
    if (!isPhaseActive && !isResubmit) {
      toast.error("This phase is not active.");
      return;
    }
    if (existingSubmission && !isResubmit) {
      toast.error("You've already submitted for this phase.");
      return;
    }

    // Validate required fields
    for (const field of phaseSchema) {
      if (field.required && !submissionData[field.label]) {
        toast.error(`Please complete the required field: ${field.label}`);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isResubmit && resubmitId) {
        const token = localStorage.getItem('access_token');
        const res = await fetch(`${API_URL}/submissions/${resubmitId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ submission_data: submissionData, status: 'submitted' }),
        });
        if (!res.ok) throw new Error('Resubmission failed');
        toast.success('Resubmission successful! 🎉');
        qc.invalidateQueries({ queryKey: ['submissions'] });
      } else {
        await createSubmission.mutateAsync({
          team_id: teamData.id,
          phase_id: selectedPhase,
          submission_data: submissionData,
        });
        toast.success('Submission created successfully! 🎉');
      }
      setSubmissionData({});
      setSelectedPhase('');
      setIsResubmit(false);
      navigate('/student/submissions', { replace: true });
    } catch (err: any) {
      toast.error(err.message || 'Failed to submit');
    } finally {
      setSubmitting(false);
    }
  };

  if (!teamData) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-64">
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">You need to be in a team to make submissions.</p>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-3xl">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-2xl font-bold">Submission Form</h1>
          <p className="text-muted-foreground text-sm">Submit your project for a phase.</p>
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
        </motion.div>

        {/* Phase Progress Overview */}
        {submittablePhases.length > 0 && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
            <Card className="glass-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Phase Progress</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {submittablePhases.map((p) => {
                    const sub = submissions?.find((s) => s.phase_id === p.id);
                    const status = !sub ? "not_started" : sub.status;
                    const statusConfig: Record<string, { icon: any; className: string; label: string }> = {
                      not_started: { icon: Circle, className: "text-muted-foreground border-border/50", label: "Not Started" },
                      draft: { icon: Circle, className: "text-muted-foreground border-border/50", label: "Draft" },
                      submitted: { icon: CheckCircle, className: "status-completed", label: "Submitted" },
                      onsite: { icon: CheckCircle, className: "border-cyan-500/40 text-cyan-400 bg-cyan-500/10", label: "Evaluated On-Site" },
                      rejected: { icon: AlertCircle, className: "bg-destructive/20 text-destructive border-destructive/30", label: "Rejected" },
                    };
                    const config = statusConfig[status] || statusConfig.not_started;
                    const Icon = config.icon;
                    return (
                      <div key={p.id} className="space-y-1">
                        <Badge variant="outline" className={`gap-1.5 ${config.className}`}>
                          <Icon className="h-3 w-3" />
                          {p.name}: {config.label}
                        </Badge>
                        {status === "rejected" && sub && feedbackVisible && (
                          <RejectedFeedback submissionId={sub.id} />
                        )}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {isResubmit && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex items-center gap-2 p-3 rounded-xl bg-primary/10 border border-primary/30">
              <RotateCcw className="h-4 w-4 text-primary" />
              <p className="text-sm font-medium">Resubmitting — Update your work based on jury feedback and submit again.</p>
            </div>
          </motion.div>
        )}

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle>{isResubmit ? "Resubmit" : "Phase Submission"} — {teamData.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>Phase</Label>
                  <Select value={selectedPhase} onValueChange={(v) => {
                    setSelectedPhase(v);
                    const sub = submissions?.find((s) => s.phase_id === v);
                    if (sub?.submission_data) {
                      try { setSubmissionData(JSON.parse(sub.submission_data)); } catch (_) { setSubmissionData({}); }
                    } else {
                      setSubmissionData({});
                    }
                  }}>
                    <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                      <SelectValue placeholder="Select phase" />
                    </SelectTrigger>
                    <SelectContent className="glass-card">
                      {submittablePhases.map((p) => {
                        const isSubbed = submissions?.some((s) => s.phase_id === p.id && s.status !== "rejected");
                        return (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name} {isSubbed ? " (Submitted - Click to Edit)" : ""}
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>

                {currentPhase && (
                  <div className="p-3 rounded-xl bg-background/30 border border-border/30 text-xs space-y-1">
                    <div className="flex justify-between font-semibold">
                      <span>Deadline</span>
                      <span className={isPhaseExpired ? "text-destructive" : "text-primary"}>
                        {currentPhase.end_date ? new Date(currentPhase.end_date).toLocaleString() : "No deadline"}
                      </span>
                    </div>
                    {existingSubmission && (
                      <p className="text-primary font-medium">
                        ✓ You have an existing submission for this phase. You can edit your details below and click Update Submission.
                      </p>
                    )}
                  </div>
                )}

                {selectedPhase && phaseSchema.length > 0 && (
                  <div className="space-y-4 pt-4 border-t border-border/30">
                    {phaseSchema.map((field, idx) => (
                      <div key={idx} className="space-y-2">
                        <Label>
                          {field.label} {field.required && <span className="text-destructive">*</span>}
                        </Label>
                        {field.type === "text" && (
                          <Input
                            value={submissionData[field.label] || ""}
                            onChange={(e) => updateField(field.label, e.target.value)}
                            disabled={isPhaseExpired}
                            className="bg-background/50 border-border/50"
                          />
                        )}
                        {field.type === "textarea" && (
                          <Textarea
                            value={submissionData[field.label] || ""}
                            onChange={(e) => updateField(field.label, e.target.value)}
                            disabled={isPhaseExpired}
                            className="bg-background/50 border-border/50 min-h-[100px]"
                          />
                        )}
                        {field.type === "link" && (
                          <Input
                            type="url"
                            value={submissionData[field.label] || ""}
                            onChange={(e) => updateField(field.label, e.target.value)}
                            placeholder="https://"
                            disabled={isPhaseExpired}
                            className="bg-background/50 border-border/50"
                          />
                        )}
                        {field.type === "file" && (
                          <div className="flex items-center gap-2">
                            <Input
                              type="file"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleFileUpload(field.label, file);
                              }}
                              disabled={isPhaseExpired}
                              className="bg-background/50 border-border/50"
                            />
                            {submissionData[field.label] && (
                              <Badge variant="outline" className="status-completed whitespace-nowrap">Uploaded</Badge>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {selectedPhase && phaseSchema.length === 0 && (
                  <p className="text-sm text-muted-foreground pt-4 italic">No specific submission fields required for this phase.</p>
                )}

                <Button
                  type="submit"
                  disabled={submitting || isPhaseExpired}
                  className="w-full mt-6 bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl"
                >
                  {submitting ? "Submitting..." : isPhaseExpired ? "Phase Expired" : existingSubmission ? "Update Submission" : isResubmit ? "Resubmit Project" : "Submit Project"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </DashboardLayout>
  );
}
