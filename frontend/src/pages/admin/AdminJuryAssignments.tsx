import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Trash2,
  ClipboardCheck,
  Plus,
  Users,
  UserCheck,
  AlertCircle,
  Layers,
  ListChecks,
  Search,
  Sparkles,
  CheckCircle2,
  Shuffle,
} from "lucide-react";
import { motion } from "framer-motion";
import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  useHackathons,
  useTeams,
  useDomains,
  usePhases,
  useApprovedJuryUsers,
  useTeamJuryAssignments,
  useDeleteTeamJuryAssignment,
} from "@/hooks/useData";
import { isEvaluableSlot } from "@/lib/scheduleUtils";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type DistributeMode = "blocks" | "round_robin" | "all_each";

export default function AdminJuryAssignments() {
  const qc = useQueryClient();
  const { data: hackathons } = useHackathons();
  const [selectedHackathon, setSelectedHackathon] = useState("");
  const hackathonId = selectedHackathon || hackathons?.[0]?.id || "";

  const { data: teams } = useTeams(hackathonId || undefined);
  const { data: domains } = useDomains(hackathonId || undefined);
  const { data: phases } = usePhases(hackathonId || undefined);
  const { data: juryUsers } = useApprovedJuryUsers();
  const { data: assignments, isLoading } = useTeamJuryAssignments(hackathonId || undefined);
  const deleteAssignment = useDeleteTeamJuryAssignment();

  // Tab 1: Single-Jury Manual Assignment State
  const [selectedJury, setSelectedJury] = useState("");
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [selectedPhaseIds, setSelectedPhaseIds] = useState<string[]>([]);
  const [selectedCriteriaIndices, setSelectedCriteriaIndices] = useState<number[]>([]);
  const [teamDomainFilter, setTeamDomainFilter] = useState("all");
  const [teamSearch, setTeamSearch] = useState("");
  const [saving, setSaving] = useState(false);

  // Tab 2: Multi-Jury Auto-Distribute State
  const [distJuryIds, setDistJuryIds] = useState<string[]>([]);
  const [distDomainFilter, setDistDomainFilter] = useState("all");
  const [distMode, setDistMode] = useState<DistributeMode>("blocks");
  const [distPhaseIds, setDistPhaseIds] = useState<string[]>([]);
  const [distCriteriaIndices, setDistCriteriaIndices] = useState<number[]>([]);
  const [distReplaceExisting, setDistReplaceExisting] = useState(false);
  const [applyingDist, setApplyingDist] = useState(false);

  // Per-Jury Directory filter & delete dialog
  const [directorySearch, setDirectorySearch] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const evaluablePhases = useMemo(
    () => (phases || []).filter((p: any) => isEvaluableSlot(p)),
    [phases]
  );

  const domainNames = useMemo(() => {
    const set = new Set<string>();
    (domains || []).forEach((d: any) => d.name && set.add(d.name));
    (teams || []).forEach((t: any) => t.domain_name && set.add(t.domain_name));
    return Array.from(set).sort();
  }, [domains, teams]);

  const filteredTeamsForSelect = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return (teams || []).filter((t: any) => {
      const dom = t.domain_name || "Unassigned";
      if (teamDomainFilter !== "all" && dom !== teamDomainFilter) return false;
      if (!q) return true;
      return (
        (t.name || "").toLowerCase().includes(q) ||
        (t.team_code || "").toLowerCase().includes(q) ||
        dom.toLowerCase().includes(q)
      );
    });
  }, [teams, teamDomainFilter, teamSearch]);

  const alreadyAssignedMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const a of assignments || []) {
      if (a.jury_user_id === selectedJury) map.set(a.team_id, a);
    }
    return map;
  }, [assignments, selectedJury]);

  const assignedTeamIdsGlobal = useMemo(
    () => new Set((assignments || []).map((a: any) => a.team_id)),
    [assignments]
  );

  const unassignedTeamsCount = useMemo(
    () => (teams || []).filter((t: any) => !assignedTeamIdsGlobal.has(t.id)).length,
    [teams, assignedTeamIdsGlobal]
  );

  // Directory grouped by EVERY approved jury member (shows 0-team juries too!)
  const juryDirectory = useMemo(() => {
    const byId = new Map<string, { jury: any; teams: any[] }>();
    for (const j of juryUsers || []) {
      byId.set(j.user_id, { jury: j, teams: [] });
    }
    for (const a of assignments || []) {
      if (!byId.has(a.jury_user_id)) {
        byId.set(a.jury_user_id, {
          jury: {
            user_id: a.jury_user_id,
            full_name: a.jury_name || a.jury_user_id,
            jury_code: a.jury_code || null,
          },
          teams: [],
        });
      }
      byId.get(a.jury_user_id)!.teams.push(a);
    }
    const q = directorySearch.trim().toLowerCase();
    return Array.from(byId.values()).filter(({ jury, teams: assigned }) => {
      if (!q) return true;
      const juryMatch =
        (jury.full_name || "").toLowerCase().includes(q) ||
        (jury.jury_code || "").toLowerCase().includes(q) ||
        (jury.email || "").toLowerCase().includes(q);
      const teamMatch = assigned.some(
        (t: any) =>
          (t.team_name || "").toLowerCase().includes(q) ||
          (t.team_code || "").toLowerCase().includes(q) ||
          (t.domain_name || "").toLowerCase().includes(q)
      );
      return juryMatch || teamMatch;
    });
  }, [juryUsers, assignments, directorySearch]);

  // Tab 2 Distribution Preview Calculation
  const distFilteredTeams = useMemo(() => {
    return (teams || []).filter((t: any) => {
      const dom = t.domain_name || "Unassigned";
      return distDomainFilter === "all" || dom === distDomainFilter;
    });
  }, [teams, distDomainFilter]);

  const distributionPlan = useMemo(() => {
    const selectedJuries = (juryUsers || []).filter((j: any) => distJuryIds.includes(j.user_id));
    if (selectedJuries.length === 0 || distFilteredTeams.length === 0) return [];

    const buckets = new Map<string, { jury: any; teams: any[] }>();
    for (const j of selectedJuries) buckets.set(j.user_id, { jury: j, teams: [] });

    if (distMode === "all_each") {
      for (const j of selectedJuries) {
        buckets.get(j.user_id)!.teams = [...distFilteredTeams];
      }
    } else if (distMode === "round_robin") {
      distFilteredTeams.forEach((team: any, idx: number) => {
        const j = selectedJuries[idx % selectedJuries.length];
        buckets.get(j.user_id)!.teams.push(team);
      });
    } else {
      // Even sequential blocks
      const total = distFilteredTeams.length;
      const k = selectedJuries.length;
      let cursor = 0;
      selectedJuries.forEach((j: any, jIdx: number) => {
        const size = Math.floor(total / k) + (jIdx < total % k ? 1 : 0);
        buckets.get(j.user_id)!.teams = distFilteredTeams.slice(cursor, cursor + size);
        cursor += size;
      });
    }
    return Array.from(buckets.values());
  }, [juryUsers, distJuryIds, distFilteredTeams, distMode]);

  const toggleTeam = (teamId: string) => {
    setSelectedTeams((prev) =>
      prev.includes(teamId) ? prev.filter((t) => t !== teamId) : [...prev, teamId]
    );
  };

  const togglePhase = (phaseId: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) =>
      prev.includes(phaseId) ? prev.filter((id) => id !== phaseId) : [...prev, phaseId]
    );
  };

  const toggleCriterion = (idx: number, setter: React.Dispatch<React.SetStateAction<number[]>>) => {
    setter((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  };

  const handleAssignSingleJury = async () => {
    if (!hackathonId || !selectedJury) return toast.error("Select hackathon and jury member.");
    if (selectedTeams.length === 0) return toast.error("Select at least one team.");
    setSaving(true);
    try {
      const payloadAssignments = selectedTeams.map((teamId) => ({
        jury_user_id: selectedJury,
        team_id: teamId,
        phase_ids: selectedPhaseIds.length > 0 ? selectedPhaseIds : null,
        criteria_indices: selectedCriteriaIndices.length > 0 ? selectedCriteriaIndices : null,
      }));
      const res = await fetchApi("/team-jury-assignments/batch", {
        method: "POST",
        body: JSON.stringify({
          hackathon_id: hackathonId,
          assignments: payloadAssignments,
          replace_for_juries: false,
        }),
      });
      await qc.invalidateQueries({ queryKey: ["team-jury-assignments"] });
      await qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      toast.success(`Saved assignments for ${res.total || payloadAssignments.length} team(s) (${res.created || 0} new, ${res.updated || 0} updated)!`);
      setSelectedTeams([]);
    } catch (e: any) {
      toast.error(e.message || "Failed to assign teams");
    } finally {
      setSaving(false);
    }
  };

  const handleApplyDistribution = async () => {
    if (!hackathonId) return toast.error("Select a hackathon first.");
    if (distributionPlan.length === 0) return toast.error("Select at least one jury and matching teams.");
    setApplyingDist(true);
    try {
      const payloadAssignments: any[] = [];
      for (const bucket of distributionPlan) {
        for (const team of bucket.teams) {
          payloadAssignments.push({
            jury_user_id: bucket.jury.user_id,
            team_id: team.id,
            phase_ids: distPhaseIds.length > 0 ? distPhaseIds : null,
            criteria_indices: distCriteriaIndices.length > 0 ? distCriteriaIndices : null,
          });
        }
      }
      const res = await fetchApi("/team-jury-assignments/batch", {
        method: "POST",
        body: JSON.stringify({
          hackathon_id: hackathonId,
          assignments: payloadAssignments,
          replace_for_juries: distReplaceExisting,
        }),
      });
      await qc.invalidateQueries({ queryKey: ["team-jury-assignments"] });
      await qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      toast.success(
        `Distributed ${res.total || payloadAssignments.length} team assignments across ${distributionPlan.length} jury member(s)!`
      );
    } catch (e: any) {
      toast.error(e.message || "Failed to distribute teams");
    } finally {
      setApplyingDist(false);
    }
  };

  const handleClearJuryTeams = async (juryUserId: string, juryLabel: string) => {
    const rows = (assignments || []).filter((a: any) => a.jury_user_id === juryUserId);
    if (rows.length === 0) return;
    if (!confirm(`Remove all ${rows.length} assigned team(s) from ${juryLabel}?`)) return;
    try {
      for (const row of rows) {
        await deleteAssignment.mutateAsync(row.id);
      }
      await qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      toast.success(`Cleared ${rows.length} team assignment(s) for ${juryLabel}.`);
    } catch (e: any) {
      toast.error(e.message || "Failed to clear assignments");
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await deleteAssignment.mutateAsync(deleteId);
      await qc.invalidateQueries({ queryKey: ["my-assigned-teams"] });
      toast.success("Assignment removed.");
    } catch (e: any) {
      toast.error(e.message);
    }
    setDeleteId(null);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Jury Team Assignment Center</h1>
            <p className="text-muted-foreground text-sm">
              Assign teams individually per Jury or auto-distribute domain teams across multiple Juries with Phase &amp; Criteria scoping.
            </p>
          </div>
          <Select
            value={hackathonId}
            onValueChange={(v) => {
              setSelectedHackathon(v);
              setSelectedJury("");
              setSelectedTeams([]);
              setSelectedPhaseIds([]);
              setDistJuryIds([]);
              setDistPhaseIds([]);
            }}
          >
            <SelectTrigger className="w-full sm:w-64 bg-background/50 border-border/50 rounded-xl">
              <SelectValue placeholder="Select hackathon" />
            </SelectTrigger>
            <SelectContent className="glass-card">
              {(hackathons || []).map((h) => (
                <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </motion.div>

        {/* Overview KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="glass-card">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Approved Jury Panel</p>
              <p className="text-2xl font-bold text-primary mt-1">{(juryUsers || []).length}</p>
            </CardContent>
          </Card>
          <Card className="glass-card">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Registered Teams</p>
              <p className="text-2xl font-bold mt-1">{(teams || []).length}</p>
            </CardContent>
          </Card>
          <Card className="glass-card">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Active Assignments</p>
              <p className="text-2xl font-bold text-emerald-400 mt-1">{(assignments || []).length}</p>
            </CardContent>
          </Card>
          <Card className="glass-card">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Teams Without Any Jury</p>
              <p className={`text-2xl font-bold mt-1 ${unassignedTeamsCount > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                {unassignedTeamsCount}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Assignment Builder Tabs */}
        <Tabs defaultValue="single" className="space-y-4">
          <TabsList className="flex flex-wrap h-auto gap-1">
            <TabsTrigger value="single" className="gap-1.5">
              <ClipboardCheck className="h-3.5 w-3.5" /> Assign Teams for One Jury
            </TabsTrigger>
            <TabsTrigger value="distribute" className="gap-1.5">
              <Shuffle className="h-3.5 w-3.5" /> Auto-Distribute Across Multiple Juries
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: ASSIGN FOR EACH INDIVIDUAL JURY */}
          <TabsContent value="single">
            <Card className="glass-card">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <ClipboardCheck className="h-5 w-5 text-primary" /> Assign Teams, Phases &amp; Criteria for Selected Jury
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Select Jury Member *</Label>
                    {(!juryUsers || juryUsers.length === 0) && (
                      <Link to="/admin/users" className="text-xs text-amber-400 hover:underline flex items-center gap-1">
                        <AlertCircle className="h-3 w-3" /> Approve Jury in Users
                      </Link>
                    )}
                  </div>
                  <Select value={selectedJury} onValueChange={(v) => { setSelectedJury(v); setSelectedTeams([]); }} disabled={!hackathonId}>
                    <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                      <SelectValue placeholder={juryUsers && juryUsers.length > 0 ? "Pick a Jury member to assign teams..." : "No approved jury members"} />
                    </SelectTrigger>
                    <SelectContent className="glass-card">
                      {(juryUsers || []).map((j: any) => (
                        <SelectItem key={j.user_id} value={j.user_id}>
                          {j.jury_code ? `[${j.jury_code}] ` : ""}{j.full_name || j.email || j.user_id} {j.email ? `(${j.email})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {hackathonId && selectedJury && (
                  <>
                    {/* Phase & Criteria Scoping */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 rounded-xl bg-primary/5 border border-primary/20">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                            <Layers className="h-3.5 w-3.5" /> Assign Phase(s) / Round(s)
                          </Label>
                          {selectedPhaseIds.length > 0 && (
                            <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setSelectedPhaseIds([])}>
                              All Phases
                            </Button>
                          )}
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                          {evaluablePhases.map((p: any) => {
                            const checked = selectedPhaseIds.includes(p.id);
                            return (
                              <label
                                key={p.id}
                                className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                                  checked ? "bg-primary/15 border-primary/40" : "bg-background/40 border-border/40"
                                }`}
                              >
                                <Checkbox checked={checked} onCheckedChange={() => togglePhase(p.id, setSelectedPhaseIds)} />
                                <span className="flex-1 truncate font-medium">{p.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <Label className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                            <ListChecks className="h-3.5 w-3.5" /> Criteria Allowed
                          </Label>
                          <div className="flex gap-1">
                            <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setSelectedCriteriaIndices([0, 1])}>
                              1 &amp; 2
                            </Button>
                            <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setSelectedCriteriaIndices([2, 3, 4])}>
                              3, 4 &amp; 5
                            </Button>
                            <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setSelectedCriteriaIndices([])}>
                              All
                            </Button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {[0, 1, 2, 3, 4].map((idx) => {
                            const checked = selectedCriteriaIndices.includes(idx);
                            return (
                              <label
                                key={idx}
                                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                                  checked ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300" : "bg-background/40 border-border/40"
                                }`}
                              >
                                <Checkbox checked={checked} onCheckedChange={() => toggleCriterion(idx, setSelectedCriteriaIndices)} />
                                <span>Criterion {idx + 1}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Team Filters + Multi-Select Checklist */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-primary" />
                          Teams ({filteredTeamsForSelect.length} shown of {(teams || []).length})
                        </Label>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs rounded-lg"
                            onClick={() => setSelectedTeams(filteredTeamsForSelect.map((t: any) => t.id))}
                          >
                            Select All Shown ({filteredTeamsForSelect.length})
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs rounded-lg"
                            onClick={() =>
                              setSelectedTeams(
                                filteredTeamsForSelect
                                  .filter((t: any) => !alreadyAssignedMap.has(t.id))
                                  .map((t: any) => t.id)
                              )
                            }
                          >
                            Select New Only
                          </Button>
                          {selectedTeams.length > 0 && (
                            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs rounded-lg" onClick={() => setSelectedTeams([])}>
                              Clear ({selectedTeams.length})
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="relative">
                          <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                          <Input
                            value={teamSearch}
                            onChange={(e) => setTeamSearch(e.target.value)}
                            placeholder="Filter teams by Team ID (MS26-101) or name..."
                            className="pl-9 bg-background/50 border-border/50 rounded-xl text-xs"
                          />
                        </div>
                        <Select value={teamDomainFilter} onValueChange={setTeamDomainFilter}>
                          <SelectTrigger className="bg-background/50 border-border/50 rounded-xl text-xs">
                            <SelectValue placeholder="All Domains" />
                          </SelectTrigger>
                          <SelectContent className="glass-card">
                            <SelectItem value="all">All Domains</SelectItem>
                            {domainNames.map((d) => (
                              <SelectItem key={d} value={d}>{d}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {filteredTeamsForSelect.length === 0 ? (
                        <p className="text-sm text-muted-foreground italic">No matching teams found.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                          {filteredTeamsForSelect.map((team: any) => {
                            const existingAssign = alreadyAssignedMap.get(team.id);
                            const isSelected = selectedTeams.includes(team.id);
                            return (
                              <div
                                key={team.id}
                                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                                  isSelected
                                    ? "bg-primary/15 border-primary/50"
                                    : existingAssign
                                    ? "bg-emerald-500/5 border-emerald-500/25 hover:border-primary/40"
                                    : "bg-background/30 border-border/30 hover:border-primary/30"
                                }`}
                                onClick={() => toggleTeam(team.id)}
                              >
                                <Checkbox checked={isSelected} onCheckedChange={() => toggleTeam(team.id)} />
                                <div className="flex-1 min-w-0">
                                  <p className="text-sm font-medium truncate">
                                    {team.name}{team.team_code ? ` (${team.team_code})` : ""}
                                  </p>
                                  {team.domain_name && (
                                    <p className="text-[10px] text-muted-foreground truncate">{team.domain_name}</p>
                                  )}
                                </div>
                                {existingAssign && (
                                  <Badge variant="outline" className="text-[9px] status-completed shrink-0">
                                    Assigned
                                  </Badge>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <Button
                      onClick={handleAssignSingleJury}
                      disabled={!hackathonId || !selectedJury || selectedTeams.length === 0 || saving}
                      className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                    >
                      <Plus className="h-4 w-4" />
                      {saving ? "Saving..." : `Save / Assign ${selectedTeams.length} Team(s) to Jury`}
                    </Button>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: AUTO-DISTRIBUTE ACROSS MULTIPLE JURIES */}
          <TabsContent value="distribute">
            <Card className="glass-card border-primary/25">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" /> Auto-Distribute Teams Across Multiple Juries
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Quickly split all teams (or teams from a single domain) across your chosen Jury members for a selected Round &amp; Criteria set.
                </p>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Filter Teams by Domain</Label>
                    <Select value={distDomainFilter} onValueChange={setDistDomainFilter}>
                      <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="glass-card">
                        <SelectItem value="all">All Domains ({(teams || []).length} teams)</SelectItem>
                        {domainNames.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d} ({(teams || []).filter((t: any) => t.domain_name === d).length} teams)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>Distribution Method</Label>
                    <Select value={distMode} onValueChange={(v) => setDistMode(v as DistributeMode)}>
                      <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="glass-card">
                        <SelectItem value="blocks">Even Block Split (e.g. Teams 1–4 → Jury A, 5–8 → Jury B)</SelectItem>
                        <SelectItem value="round_robin">Round-Robin Split (Alternate 1 by 1)</SelectItem>
                        <SelectItem value="all_each">Assign ALL Matching Teams to EVERY Selected Jury</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Multi-Jury Picker */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <Label>Select Participating Juries ({distJuryIds.length} selected)</Label>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => setDistJuryIds((juryUsers || []).map((j: any) => j.user_id))}
                      >
                        Select All ({(juryUsers || []).length})
                      </Button>
                      {distJuryIds.length > 0 && (
                        <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setDistJuryIds([])}>
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {(juryUsers || []).map((j: any) => {
                      const checked = distJuryIds.includes(j.user_id);
                      return (
                        <label
                          key={j.user_id}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer ${
                            checked ? "bg-primary/15 border-primary/50" : "bg-background/40 border-border/40"
                          }`}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() =>
                              setDistJuryIds((prev) =>
                                prev.includes(j.user_id) ? prev.filter((id) => id !== j.user_id) : [...prev, j.user_id]
                              )
                            }
                          />
                          <div className="min-w-0">
                            <p className="font-medium truncate">
                              {j.jury_code ? `[${j.jury_code}] ` : ""}{j.full_name || j.email}
                            </p>
                            {j.expertise && <p className="text-[10px] text-muted-foreground truncate">{j.expertise}</p>}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Phase & Criteria for Distribution */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 rounded-xl bg-primary/5 border border-primary/20">
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-primary">Phase(s) Scope for Batch (Optional)</Label>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {evaluablePhases.map((p: any) => {
                        const checked = distPhaseIds.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                              checked ? "bg-primary/15 border-primary/40" : "bg-background/40 border-border/40"
                            }`}
                          >
                            <Checkbox checked={checked} onCheckedChange={() => togglePhase(p.id, setDistPhaseIds)} />
                            <span className="truncate">{p.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-primary">Criteria Scope (Optional)</Label>
                      <div className="flex gap-1">
                        <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setDistCriteriaIndices([0, 1])}>
                          1 &amp; 2
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => setDistCriteriaIndices([2, 3, 4])}>
                          3, 4 &amp; 5
                        </Button>
                        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-[10px]" onClick={() => setDistCriteriaIndices([])}>
                          All
                        </Button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {[0, 1, 2, 3, 4].map((idx) => {
                        const checked = distCriteriaIndices.includes(idx);
                        return (
                          <label
                            key={idx}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                              checked ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300" : "bg-background/40 border-border/40"
                            }`}
                          >
                            <Checkbox checked={checked} onCheckedChange={() => toggleCriterion(idx, setDistCriteriaIndices)} />
                            <span>Criterion {idx + 1}</span>
                          </label>
                        );
                      })}
                    </div>
                    <label className="flex items-center gap-2 pt-3 text-xs cursor-pointer text-muted-foreground">
                      <Checkbox checked={distReplaceExisting} onCheckedChange={(v) => setDistReplaceExisting(!!v)} />
                      <span>Replace existing team assignments for these selected juries</span>
                    </label>
                  </div>
                </div>

                {/* Live Distribution Preview */}
                {distributionPlan.length > 0 && (
                  <div className="p-4 rounded-xl bg-background/40 border border-border/40 space-y-2">
                    <p className="text-xs font-semibold text-primary flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Distribution Preview ({distFilteredTeams.length} teams → {distributionPlan.length} juries)
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {distributionPlan.map(({ jury, teams: bucketTeams }) => (
                        <div key={jury.user_id} className="p-2.5 rounded-lg bg-background/60 border border-border/40 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">
                              {jury.jury_code ? `[${jury.jury_code}] ` : ""}{jury.full_name || jury.email}
                            </span>
                            <Badge variant="outline" className="text-[10px]">{bucketTeams.length} team(s)</Badge>
                          </div>
                          <p className="text-[11px] text-muted-foreground line-clamp-2">
                            {bucketTeams.map((t) => t.team_code ? `${t.name} (${t.team_code})` : t.name).join(", ") || "None"}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <Button
                  onClick={handleApplyDistribution}
                  disabled={applyingDist || distributionPlan.length === 0}
                  className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                >
                  <Shuffle className="h-4 w-4" />
                  {applyingDist ? "Distributing..." : "Apply Team Distribution to Selected Juries"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Per-Jury Directory (Every Jury Member's Assigned Teams) */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
          <Card className="glass-card">
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-primary" />
                Teams Assigned Per Jury ({juryDirectory.length} Jury Members)
              </CardTitle>
              <div className="relative w-full sm:w-72">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={directorySearch}
                  onChange={(e) => setDirectorySearch(e.target.value)}
                  placeholder="Search Jury ID, name, or team..."
                  className="pl-9 bg-background/50 border-border/50 rounded-xl text-xs"
                />
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : juryDirectory.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-8">No jury members or assignments match your filter.</p>
              ) : (
                <div className="space-y-5">
                  {juryDirectory.map(({ jury, teams: assignedList }) => {
                    const juryLabel = `${jury.jury_code ? `[${jury.jury_code}] ` : ""}${jury.full_name || jury.email || jury.user_id}`;
                    return (
                      <div key={jury.user_id} className="p-4 rounded-xl bg-background/30 border border-border/40 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <div className="h-8 w-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                              <span className="text-xs font-bold text-primary">{(jury.full_name || jury.email || "J").charAt(0).toUpperCase()}</span>
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-semibold text-sm">{jury.full_name || jury.email || jury.user_id}</h3>
                                {jury.jury_code && (
                                  <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary">
                                    {jury.jury_code}
                                  </Badge>
                                )}
                                <Badge variant="outline" className="text-[11px]">{assignedList.length} team(s)</Badge>
                              </div>
                              {jury.expertise && (
                                <p className="text-[11px] text-muted-foreground">{jury.expertise}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-xs rounded-lg gap-1"
                              onClick={() => {
                                setSelectedJury(jury.user_id);
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                            >
                              <Plus className="h-3 w-3" /> Assign Teams
                            </Button>
                            {assignedList.length > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 rounded-lg"
                                onClick={() => handleClearJuryTeams(jury.user_id, juryLabel)}
                              >
                                Clear All
                              </Button>
                            )}
                          </div>
                        </div>

                        {assignedList.length === 0 ? (
                          <p className="text-xs text-muted-foreground italic pl-1">
                            No teams assigned specifically to this jury yet.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {assignedList.map((a: any) => (
                              <div key={a.id} className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-background/50 border border-border/30 group">
                                <div className="min-w-0 space-y-1">
                                  <p className="text-sm font-medium truncate">
                                    {a.team_name}{a.team_code ? ` (${a.team_code})` : ""}
                                  </p>
                                  {a.domain_name && <p className="text-[10px] text-muted-foreground">{a.domain_name}</p>}
                                  <div className="flex flex-wrap gap-1">
                                    {a.phase_names && a.phase_names.length > 0 ? (
                                      a.phase_names.map((pn: string) => (
                                        <Badge key={pn} variant="outline" className="text-[9px] border-primary/40 text-primary">
                                          {pn}
                                        </Badge>
                                      ))
                                    ) : (
                                      <Badge variant="outline" className="text-[9px] text-muted-foreground">All Open Phases</Badge>
                                    )}
                                    {a.criteria_indices && a.criteria_indices.length > 0 && (
                                      <Badge variant="outline" className="text-[9px] border-cyan-500/40 text-cyan-400">
                                        Criteria: {a.criteria_indices.map((idx: number) => idx + 1).join(", ")}
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:bg-destructive/10 transition-opacity shrink-0"
                                  onClick={() => setDeleteId(a.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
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
