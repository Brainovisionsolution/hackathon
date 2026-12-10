import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Lock, Unlock, Download, FileText, Pencil, RotateCcw, FileSpreadsheet } from "lucide-react";
import { motion } from "framer-motion";
import { useLeaderboard, useHackathons, useUpdateHackathon } from "@/hooks/useData";
import { useState } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { exportLeaderboardPDF } from "@/lib/exportPDF";
import { downloadMasterExcel } from "@/lib/exportMasterExcel";
import { fetchApi } from "@/integrations/api";
import { useQueryClient } from "@tanstack/react-query";

export default function AdminLeaderboard() {
  const qc = useQueryClient();
  const { data: hackathons } = useHackathons();
  const [selectedHackathon, setSelectedHackathon] = useState<string>("");
  const hackathonId = selectedHackathon || hackathons?.[0]?.id;
  const { data: leaderboard, isLoading } = useLeaderboard(hackathonId);
  const updateHackathon = useUpdateHackathon();
  const currentHackathon = hackathons?.find((h) => h.id === hackathonId);

  const [editTeam, setEditTeam] = useState<any>(null);
  const [manualScore, setManualScore] = useState("");
  const [manualRank, setManualRank] = useState("");
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [savingOverride, setSavingOverride] = useState(false);

  const medals = ["🥇", "🥈", "🥉"];
  const winnerCount = currentHackathon?.winner_count || 3;

  const handleTogglePublish = async () => {
    if (!hackathonId) return;
    try {
      await updateHackathon.mutateAsync({ id: hackathonId, leaderboard_published: !currentHackathon?.leaderboard_published });
      toast.success(currentHackathon?.leaderboard_published ? "Leaderboard unpublished" : "Leaderboard published! 🎉");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleLock = async () => {
    if (!hackathonId) return;
    try {
      await updateHackathon.mutateAsync({ id: hackathonId, results_locked: !currentHackathon?.results_locked });
      toast.success(currentHackathon?.results_locked ? "Results unlocked" : "Results locked 🔒");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleMarksVisible = async (checked: boolean) => {
    if (!hackathonId) return;
    try {
      await updateHackathon.mutateAsync({ id: hackathonId, marks_visible: checked });
      toast.success(checked ? "Student marks visibility enabled" : "Student marks hidden");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openOverrideDialog = (team: any) => {
    setEditTeam(team);
    setManualScore(team.manual_score !== null && team.manual_score !== undefined ? String(team.manual_score) : "");
    setManualRank(team.manual_rank !== null && team.manual_rank !== undefined ? String(team.manual_rank) : "");
    setAdjustmentNote(team.admin_adjustment_note || "");
  };

  const handleSaveOverride = async (reset = false) => {
    if (!editTeam) return;
    setSavingOverride(true);
    try {
      await fetchApi(`/admin/leaderboard/${editTeam.id}/override`, {
        method: "PUT",
        body: JSON.stringify(
          reset
            ? { reset: true }
            : {
                manual_score: manualScore.trim() === "" ? null : Number(manualScore),
                manual_rank: manualRank.trim() === "" ? null : Number(manualRank),
                admin_adjustment_note: adjustmentNote.trim() || null,
              }
        ),
      });
      qc.invalidateQueries({ queryKey: ["leaderboard"] });
      toast.success(reset ? "Override cleared — using auto integrated score" : "Manual ranking/score saved!");
      setEditTeam(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to update override");
    } finally {
      setSavingOverride(false);
    }
  };

  const handleMasterDownload = async () => {
    try {
      const res = await downloadMasterExcel(hackathonId, currentHackathon?.name);
      toast.success(`Exported ${res.participantsCount} participants & ${res.teamsCount} teams!`);
    } catch (err: any) {
      toast.error(err.message || "Master export failed");
    }
  };

  const exportCSV = () => {
    if (!leaderboard) return;
    const header = "Rank,Team,Domain,Integrated Score,Calculated Score,Manual Score,Manual Rank,Evaluations\n";
    const rows = leaderboard.map((t: any, i: number) =>
      `${i + 1},"${t.name}","${t.domains?.name || ""}",${t.avg_score ?? 0},${t.calculated_score ?? 0},${t.manual_score ?? ""},${t.manual_rank ?? ""},${t.eval_count}`
    ).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "leaderboard.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV exported!");
  };

  const exportPDF = () => {
    if (!leaderboard || !currentHackathon) return;
    exportLeaderboardPDF(leaderboard as any, currentHackathon.name, winnerCount);
    toast.success("PDF exported!");
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold">Leaderboard Control</h1>
            <p className="text-muted-foreground text-sm">
              Integrated scores across all rounds & jury, manual score/rank overrides, and publishing controls.
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {hackathons && hackathons.length > 1 && (
              <Select value={hackathonId} onValueChange={setSelectedHackathon}>
                <SelectTrigger className="w-full sm:w-48 bg-background/50 border-border/50 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="glass-card">
                  {hackathons.map((h) => (
                    <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Button variant="outline" className="rounded-xl gap-2 border-border/50" onClick={handleMasterDownload}>
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Master Excel
            </Button>
            <Button variant="outline" className="rounded-xl gap-2 border-border/50" onClick={exportCSV}>
              <Download className="h-4 w-4" /> CSV
            </Button>
            <Button variant="outline" className="rounded-xl gap-2 border-border/50" onClick={exportPDF}>
              <FileText className="h-4 w-4" /> PDF
            </Button>
            <Button variant="outline" className="rounded-xl gap-2 border-warning/50 text-warning hover:bg-warning/10" onClick={handleToggleLock}>
              <Lock className="h-4 w-4" /> {currentHackathon?.results_locked ? "Unlock" : "Lock"}
            </Button>
            <Button className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2" onClick={handleTogglePublish}>
              <Unlock className="h-4 w-4" /> {currentHackathon?.leaderboard_published ? "Unpublish" : "Publish"}
            </Button>
          </div>
        </motion.div>

        {currentHackathon && (
          <Card className="glass-card">
            <CardContent className="p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <Badge variant="outline" className={currentHackathon.leaderboard_published ? "status-completed" : "status-pending"}>
                  {currentHackathon.leaderboard_published ? "Published to Students" : "Hidden from Students"}
                </Badge>
                <Badge variant="outline" className={(currentHackathon as any).marks_visible ? "status-completed" : "status-pending"}>
                  {(currentHackathon as any).marks_visible ? "Marks Visible" : "Marks Hidden"}
                </Badge>
                <Badge variant="outline" className={currentHackathon.results_locked ? "bg-destructive/15 text-destructive border-destructive/30" : ""}>
                  {currentHackathon.results_locked ? "Results Locked" : "Evaluations Open"}
                </Badge>
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <span>Show Marks to Students</span>
                <Switch
                  checked={Boolean((currentHackathon as any).marks_visible)}
                  onCheckedChange={handleToggleMarksVisible}
                />
              </label>
            </CardContent>
          </Card>
        )}

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-lg">Rankings & Integrated Scores</CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : !leaderboard || leaderboard.length === 0 ? (
                <p className="text-sm text-muted-foreground">No teams to rank yet.</p>
              ) : (
                <div className="space-y-3">
                  {leaderboard.map((team: any, i: number) => (
                    <motion.div
                      key={team.id}
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.05 + i * 0.03 }}
                      className={`p-4 rounded-xl border space-y-2 ${
                        i < winnerCount ? "bg-primary/5 border-primary/20 neon-glow" : "bg-background/30 border-border/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-4">
                          <span className="text-2xl w-10 text-center">
                            {i < 3 ? medals[i] : `#${i + 1}`}
                          </span>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold">{team.name}</p>
                              {team.is_overridden && (
                                <Badge variant="outline" className="text-[10px] border-amber-500/40 text-amber-400 bg-amber-500/10">
                                  Manual Override
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {team.domains?.name || "No domain"} • Auto Integrated: {team.calculated_score ?? 0} ({team.eval_count} eval{team.eval_count !== 1 ? "s" : ""})
                            </p>
                            {team.admin_adjustment_note && (
                              <p className="text-[11px] text-amber-400/90 mt-0.5">Note: {team.admin_adjustment_note}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <p className="text-lg font-bold gradient-text">{team.avg_score ?? 0}</p>
                            <p className="text-xs text-muted-foreground">final score</p>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openOverrideDialog(team)}
                            className="rounded-xl gap-1 text-xs"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit Score / Rank
                          </Button>
                        </div>
                      </div>

                      {team.phase_scores && team.phase_scores.length > 0 && (
                        <div className="pt-2 border-t border-border/20 flex flex-wrap gap-2">
                          {team.phase_scores.map((ps: any) => (
                            <Badge key={ps.phase_id} variant="outline" className="text-[11px] bg-background/40">
                              {ps.phase_name}: <span className="ml-1 font-bold text-primary">{ps.score}</span>
                            </Badge>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      <Dialog open={!!editTeam} onOpenChange={(open) => !open && setEditTeam(null)}>
        <DialogContent className="glass-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Manual Score / Rank Override — {editTeam?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-xs text-muted-foreground">
              Auto Integrated Score across all rounds & jury: <strong>{editTeam?.calculated_score ?? 0}</strong>.
              Leave fields blank to rely on the automatic value.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Manual Final Score</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={manualScore}
                  onChange={(e) => setManualScore(e.target.value)}
                  placeholder={String(editTeam?.calculated_score ?? 0)}
                  className="bg-background/50 border-border/50 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Pin Manual Rank (#)</Label>
                <Input
                  type="number"
                  min={1}
                  value={manualRank}
                  onChange={(e) => setManualRank(e.target.value)}
                  placeholder="Auto"
                  className="bg-background/50 border-border/50 rounded-xl"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Adjustment Note (Optional)</Label>
              <Input
                value={adjustmentNote}
                onChange={(e) => setAdjustmentNote(e.target.value)}
                placeholder="e.g. Tie-breaker bonus or jury panel adjustment"
                className="bg-background/50 border-border/50 rounded-xl"
              />
            </div>
            <div className="flex gap-2 pt-2">
              {editTeam?.is_overridden && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingOverride}
                  onClick={() => handleSaveOverride(true)}
                  className="rounded-xl gap-1"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset Auto
                </Button>
              )}
              <Button
                type="button"
                disabled={savingOverride}
                onClick={() => handleSaveOverride(false)}
                className="flex-1 bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl"
              >
                {savingOverride ? "Saving..." : "Save Override"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
