import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Trash2, ClipboardCheck, Plus, Users, UserCheck, AlertCircle } from "lucide-react";
import { motion } from "framer-motion";
import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import {
  useHackathons, useTeams, useApprovedJuryUsers,
  useTeamJuryAssignments, useCreateTeamJuryAssignment, useDeleteTeamJuryAssignment,
} from "@/hooks/useData";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export default function AdminJuryAssignments() {
  const { data: hackathons } = useHackathons();
  const [selectedHackathon, setSelectedHackathon] = useState("");
  const [selectedJury, setSelectedJury] = useState("");
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const hackathonId = selectedHackathon || hackathons?.[0]?.id || "";
  const { data: teams } = useTeams(hackathonId || undefined);
  const { data: juryUsers } = useApprovedJuryUsers();
  const { data: assignments, isLoading } = useTeamJuryAssignments(hackathonId || undefined);
  const createAssignment = useCreateTeamJuryAssignment();
  const deleteAssignment = useDeleteTeamJuryAssignment();

  // Teams already assigned to the selected jury in this hackathon
  const alreadyAssigned = useMemo(() =>
    new Set((assignments || []).filter((a: any) => a.jury_user_id === selectedJury).map((a: any) => a.team_id)),
    [assignments, selectedJury]
  );

  // Group assignments by jury for display
  const byJury = useMemo(() => {
    const map: Record<string, { jury_name: string; teams: any[] }> = {};
    (assignments || []).forEach((a: any) => {
      if (!map[a.jury_user_id]) map[a.jury_user_id] = { jury_name: a.jury_name || a.jury_user_id, teams: [] };
      map[a.jury_user_id].teams.push(a);
    });
    return Object.values(map);
  }, [assignments]);

  const toggleTeam = (teamId: string) => {
    setSelectedTeams(prev => prev.includes(teamId) ? prev.filter(t => t !== teamId) : [...prev, teamId]);
  };

  const handleAssign = async () => {
    if (!hackathonId || !selectedJury) return toast.error("Select hackathon and jury member.");
    if (selectedTeams.length === 0) return toast.error("Select at least one team.");
    setSaving(true);
    let successCount = 0, skipCount = 0;
    for (const teamId of selectedTeams) {
      if (alreadyAssigned.has(teamId)) { skipCount++; continue; }
      try {
        await createAssignment.mutateAsync({ hackathon_id: hackathonId, jury_user_id: selectedJury, team_id: teamId });
        successCount++;
      } catch (e: any) {
        if (e.message?.includes("already assigned")) skipCount++;
        else toast.error(`Failed to assign team: ${e.message}`);
      }
    }
    if (successCount > 0) toast.success(`✅ Assigned ${successCount} team(s) to jury.`);
    if (skipCount > 0) toast.info(`${skipCount} team(s) were already assigned — skipped.`);
    setSelectedTeams([]);
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await deleteAssignment.mutateAsync(deleteId);
      toast.success("Assignment removed.");
    } catch (e: any) { toast.error(e.message); }
    setDeleteId(null);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-2xl font-bold">Jury Team Assignments</h1>
          <p className="text-muted-foreground text-sm">Directly assign specific teams to each jury member for evaluation.</p>
        </motion.div>

        {/* Assignment Form */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <ClipboardCheck className="h-5 w-5 text-primary" /> Assign Teams to Jury
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Hackathon</Label>
                  <Select value={hackathonId} onValueChange={(v) => { setSelectedHackathon(v); setSelectedJury(""); setSelectedTeams([]); }}>
                    <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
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
                  <div className="flex items-center justify-between">
                    <Label>Jury Member</Label>
                    {(!juryUsers || juryUsers.length === 0) && (
                      <Link to="/admin/users" className="text-xs text-amber-400 hover:underline flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" /> Approve Jury in Users
                      </Link>
                    )}
                  </div>
                  <Select value={selectedJury} onValueChange={(v) => { setSelectedJury(v); setSelectedTeams([]); }} disabled={!hackathonId}>
                    <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                      <SelectValue placeholder={juryUsers && juryUsers.length > 0 ? "Select jury member" : "No approved jury members"} />
                    </SelectTrigger>
                    <SelectContent className="glass-card">
                      {(juryUsers || []).map((j: any) => (
                        <SelectItem key={j.user_id} value={j.user_id}>
                          {j.full_name || j.email || j.user_id} {j.email ? `(${j.email})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {(!juryUsers || juryUsers.length === 0) && (
                    <p className="text-xs text-amber-400/90 mt-1">
                      No approved jury members yet. Go to <Link to="/admin/users" className="underline font-semibold">User Management</Link> to approve or add jury members.
                    </p>
                  )}
                </div>
              </div>

              {/* Team Checklist */}
              {hackathonId && selectedJury && (
                <div className="space-y-3">
                  <Label className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    Select Teams ({(teams || []).length} registered)
                  </Label>
                  {!teams || teams.length === 0 ? (
                    <p className="text-sm text-muted-foreground italic">No teams registered for this hackathon yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                      {teams.map((team: any) => {
                        const isAssigned = alreadyAssigned.has(team.id);
                        const isSelected = selectedTeams.includes(team.id);
                        return (
                          <div
                            key={team.id}
                            className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                              isAssigned ? "bg-primary/10 border-primary/30 opacity-60 cursor-not-allowed"
                              : isSelected ? "bg-primary/10 border-primary/50"
                              : "bg-background/30 border-border/30 hover:border-primary/30"
                            }`}
                            onClick={() => !isAssigned && toggleTeam(team.id)}
                          >
                            <Checkbox
                              checked={isSelected || isAssigned}
                              disabled={isAssigned}
                              onCheckedChange={() => !isAssigned && toggleTeam(team.id)}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{team.name}</p>
                              {team.domain_name && (
                                <p className="text-[10px] text-muted-foreground truncate">{team.domain_name}</p>
                              )}
                            </div>
                            {isAssigned && <Badge variant="outline" className="text-[9px] status-completed shrink-0">Assigned</Badge>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {selectedTeams.length > 0 && (
                    <p className="text-xs text-muted-foreground">{selectedTeams.length} team(s) selected</p>
                  )}
                </div>
              )}

              <Button
                onClick={handleAssign}
                disabled={!hackathonId || !selectedJury || selectedTeams.length === 0 || saving}
                className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
              >
                <Plus className="h-4 w-4" />
                {saving ? "Assigning..." : `Assign ${selectedTeams.length > 0 ? `${selectedTeams.length} Team(s)` : "Teams"}`}
              </Button>
            </CardContent>
          </Card>
        </motion.div>

        {/* Current Assignments grouped by Jury */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-primary" /> Current Assignments
                <Badge variant="outline" className="ml-auto">{(assignments || []).length} total</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : byJury.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-8">No assignments yet. Assign teams above.</p>
              ) : (
                <div className="space-y-6">
                  {byJury.map((juryGroup) => (
                    <div key={juryGroup.jury_name} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                          <span className="text-xs font-bold text-primary">{juryGroup.jury_name.charAt(0).toUpperCase()}</span>
                        </div>
                        <h3 className="font-semibold text-sm">{juryGroup.jury_name}</h3>
                        <Badge variant="outline" className="text-xs">{juryGroup.teams.length} team(s)</Badge>
                      </div>
                      <div className="ml-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {juryGroup.teams.map((a: any) => (
                          <div key={a.id} className="flex items-center justify-between p-2.5 rounded-xl bg-background/30 border border-border/30 group">
                            <div>
                              <p className="text-sm font-medium">{a.team_name}</p>
                              {a.domain_name && <p className="text-[10px] text-muted-foreground">{a.domain_name}</p>}
                            </div>
                            <Button
                              variant="ghost" size="icon"
                              className="h-7 w-7 text-destructive opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-destructive/10 transition-opacity"
                              onClick={() => setDeleteId(a.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent className="glass-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Assignment</AlertDialogTitle>
            <AlertDialogDescription>This jury member will no longer evaluate this team.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
