import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { motion, AnimatePresence } from "framer-motion";
import { Download, Trash2, Users, ChevronDown, ChevronUp, FileSpreadsheet, Plus, CheckCircle2, Clock } from "lucide-react";
import {
  useAdminTeams,
  useAdminDeleteTeam,
  useRemoveTeamMember,
  useHackathons,
  useDomains,
  useCreateTeam,
} from "@/hooks/useData";
import { toast } from "sonner";
import React, { useState } from "react";
import * as XLSX from "xlsx";
import { downloadMasterExcel } from "@/lib/exportMasterExcel";

export default function AdminTeams() {
  const { data: teams, isLoading } = useAdminTeams();
  const { data: hackathons } = useHackathons();
  const deleteTeam = useAdminDeleteTeam();
  const removeMember = useRemoveTeamMember();
  const createTeam = useCreateTeam();

  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [hackathonId, setHackathonId] = useState("");
  const [domainId, setDomainId] = useState("");
  const [leaderName, setLeaderName] = useState("");
  const [leaderEmail, setLeaderEmail] = useState("");
  const [leaderPhone, setLeaderPhone] = useState("");
  const [collegeName, setCollegeName] = useState("");

  const { data: domains } = useDomains(hackathonId || undefined);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamName.trim() || !hackathonId) {
      toast.error("Team name and hackathon are required.");
      return;
    }
    try {
      await createTeam.mutateAsync({
        name: teamName.trim(),
        hackathon_id: hackathonId,
        domain_id: domainId || undefined,
        leader_name: leaderName.trim() || undefined,
        leader_email: leaderEmail.trim() || undefined,
        leader_phone: leaderPhone.trim() || undefined,
        college_name: collegeName.trim() || undefined,
      });
      toast.success(`Team "${teamName.trim()}" added!`);
      setAddOpen(false);
      setTeamName("");
      setDomainId("");
      setLeaderName("");
      setLeaderEmail("");
      setLeaderPhone("");
      setCollegeName("");
    } catch (err: any) {
      toast.error(err.message || "Failed to add team");
    }
  };

  const handleExportCSV = () => {
    if (!teams || teams.length === 0) {
      toast.error("No data to export");
      return;
    }

    const flatData = teams.flatMap((team: any) =>
      team.members.map((member: any) => ({
        "Hackathon Name": team.hackathons?.name || "Unknown",
        "Domain Name": team.domains?.name || "None",
        "Team Name": team.name,
        "Team ID": team.id,
        "Check-In Status": team.checkin_status === "checked_in" ? "Check-In Completed" : "Pending",
        "Participant Name": member.profiles?.full_name || "Unknown",
        "Role": member.is_leader ? "Leader" : "Member",
        "Email": member.email || "N/A",
        "Phone": member.country_code && member.phone ? `${member.country_code} ${member.phone}` : member.phone || "N/A",
        "College Name": member.college_name || "N/A",
        "Department": member.department || "N/A"
      }))
    );

    const worksheet = XLSX.utils.json_to_sheet(flatData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Teams & Participants");
    XLSX.writeFile(workbook, "hackathon_teams_export.xlsx");
    toast.success("Teams exported successfully!");
  };

  const handleDeleteTeam = async (id: string) => {
    if (confirm("Are you sure you want to delete this entire team and all its members?")) {
      try {
        await deleteTeam.mutateAsync(id);
        toast.success("Team deleted successfully.");
      } catch (err: any) {
        toast.error(err.message);
      }
    }
  };

  const handleRemoveMember = async (id: string) => {
    if (confirm("Remove this member from the team?")) {
      try {
        await removeMember.mutateAsync(id);
        toast.success("Member removed.");
      } catch (err: any) {
        toast.error(err.message);
      }
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h1 className="text-2xl font-bold">Teams & Participants</h1>
            <p className="text-muted-foreground text-sm">Add teams, manage rosters, and monitor check-in status across hackathons.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Dialog open={addOpen} onOpenChange={setAddOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2 rounded-xl bg-gradient-to-r from-primary to-neon-blue text-primary-foreground">
                  <Plus className="h-4 w-4" /> Add Team
                </Button>
              </DialogTrigger>
              <DialogContent className="glass-card sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle>Add New Team</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleCreateTeam} className="space-y-4 pt-2">
                  <div className="space-y-1.5">
                    <Label>Hackathon *</Label>
                    <Select value={hackathonId} onValueChange={(v) => { setHackathonId(v); setDomainId(""); }}>
                      <SelectTrigger className="bg-background/50 rounded-xl">
                        <SelectValue placeholder="Select hackathon" />
                      </SelectTrigger>
                      <SelectContent className="glass-card">
                        {(hackathons || []).map((h: any) => (
                          <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Team Name *</Label>
                      <Input placeholder="e.g. Cyber Phoenix" value={teamName} onChange={(e) => setTeamName(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Domain</Label>
                      <Select value={domainId} onValueChange={setDomainId} disabled={!hackathonId}>
                        <SelectTrigger className="bg-background/50 rounded-xl">
                          <SelectValue placeholder="Optional domain" />
                        </SelectTrigger>
                        <SelectContent className="glass-card">
                          {(domains || []).map((d: any) => (
                            <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Leader Name</Label>
                      <Input placeholder="Optional leader name" value={leaderName} onChange={(e) => setLeaderName(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Leader Email</Label>
                      <Input type="email" placeholder="leader@example.com" value={leaderEmail} onChange={(e) => setLeaderEmail(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Leader Phone</Label>
                      <Input placeholder="Phone number" value={leaderPhone} onChange={(e) => setLeaderPhone(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>College Name</Label>
                      <Input placeholder="College / University" value={collegeName} onChange={(e) => setCollegeName(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
                    <Button type="submit" disabled={createTeam.isPending} className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl">
                      {createTeam.isPending ? "Adding..." : "Create Team"}
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>

            <Button
              onClick={async () => {
                try {
                  const res = await downloadMasterExcel();
                  toast.success(`Master Excel downloaded (${res.participantsCount} participants, ${res.teamsCount} teams)!`);
                } catch (err: any) {
                  toast.error(err.message || "Export failed");
                }
              }}
              className="gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white"
            >
              <FileSpreadsheet className="h-4 w-4" /> Download Master Data (.xlsx)
            </Button>
            <Button onClick={handleExportCSV} variant="outline" className="gap-2 rounded-xl">
              <Download className="h-4 w-4" /> Export Basic Teams
            </Button>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                All Teams ({teams?.length || 0})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-12">
                  <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : !teams || teams.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No teams found.</p>
              ) : (
                <>
                  <div className="md:hidden space-y-3">
                    {teams.map((team: any) => {
                      const isExpanded = expandedTeamId === team.id;
                      const isCheckedIn = team.checkin_status === "checked_in";
                      return (
                        <div key={team.id} className="rounded-xl bg-background/40 border border-border/50 overflow-hidden">
                          <div
                            className="p-3.5 space-y-2.5 cursor-pointer"
                            onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-semibold text-sm truncate">{team.name}</p>
                                <p className="text-xs text-muted-foreground truncate">{team.hackathons?.name || "Unknown"}</p>
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive hover:bg-destructive/10 shrink-0"
                                onClick={(e) => { e.stopPropagation(); handleDeleteTeam(team.id); }}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="outline" className="text-[11px]">{team.domains?.name || "Unassigned"}</Badge>
                              {isCheckedIn ? (
                                <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1 text-[11px]">
                                  <CheckCircle2 className="h-3 w-3" /> Check-In Completed
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1 text-[11px]">
                                  <Clock className="h-3 w-3" /> Pending
                                </Badge>
                              )}
                              <span className="text-xs text-muted-foreground inline-flex items-center gap-1 ml-auto">
                                {team.members?.length || 0} members
                                {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                              </span>
                            </div>
                          </div>
                          {isExpanded && (
                            <div className="p-3.5 pt-2 border-t border-border/40 bg-muted/20 space-y-2.5">
                              {isCheckedIn && (
                                <p className="text-xs text-emerald-400">
                                  Checked in {team.checked_in_at ? `on ${new Date(team.checked_in_at).toLocaleString()}` : ""}
                                  {team.checked_in_by_name ? ` by ${team.checked_in_by_name}${team.checked_in_by_code ? ` (${team.checked_in_by_code})` : ""}` : ""}
                                </p>
                              )}
                              {(team.members || []).map((member: any) => (
                                <div key={member.id} className="p-2.5 rounded-lg bg-background border border-border/50 flex justify-between items-start gap-2">
                                  <div className="min-w-0">
                                    <p className="font-medium text-xs flex items-center gap-1.5 flex-wrap">
                                      {member.profiles?.full_name}
                                      {member.is_leader && <Badge className="text-[10px] h-4 px-1">Leader</Badge>}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground mt-0.5 break-all">{member.email || "N/A"}</p>
                                    <p className="text-[11px] text-muted-foreground">{member.country_code} {member.phone || "N/A"} • {member.college_name || "N/A"}</p>
                                  </div>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 px-2 text-xs text-destructive hover:bg-destructive/10 shrink-0"
                                    onClick={() => handleRemoveMember(member.id)}
                                  >
                                    Remove
                                  </Button>
                                </div>
                              ))}
                              {(!team.members || team.members.length === 0) && (
                                <p className="text-xs text-muted-foreground italic">No members found.</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden md:block rounded-xl overflow-x-auto border border-border/50">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead>Hackathon</TableHead>
                          <TableHead>Team Name</TableHead>
                          <TableHead>Domain</TableHead>
                          <TableHead>Check-In Status</TableHead>
                          <TableHead>Members</TableHead>
                          <TableHead className="w-[100px]">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {teams.map((team: any) => {
                          const isExpanded = expandedTeamId === team.id;
                          const isCheckedIn = team.checkin_status === "checked_in";
                          return (
                            <React.Fragment key={team.id}>
                              <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}>
                                <TableCell className="font-medium">{team.hackathons?.name || "Unknown"}</TableCell>
                                <TableCell>{team.name}</TableCell>
                                <TableCell>
                                  <Badge variant="outline">{team.domains?.name || "Unassigned"}</Badge>
                                </TableCell>
                                <TableCell>
                                  {isCheckedIn ? (
                                    <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1">
                                      <CheckCircle2 className="h-3 w-3" /> Check-In Completed
                                    </Badge>
                                  ) : (
                                    <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1">
                                      <Clock className="h-3 w-3" /> Pending
                                    </Badge>
                                  )}
                                </TableCell>
                                <TableCell>
                                  <div className="flex items-center gap-2">
                                    {team.members?.length || 0}
                                    {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                    onClick={(e) => { e.stopPropagation(); handleDeleteTeam(team.id); }}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                              <AnimatePresence>
                                {isExpanded && (
                                  <TableRow>
                                    <TableCell colSpan={6} className="p-0 border-b-0">
                                      <motion.div
                                        initial={{ height: 0, opacity: 0 }}
                                        animate={{ height: "auto", opacity: 1 }}
                                        exit={{ height: 0, opacity: 0 }}
                                        className="overflow-hidden bg-muted/20"
                                      >
                                        <div className="p-4 space-y-3">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <h4 className="text-sm font-semibold text-primary">Team Members ({team.members?.length})</h4>
                                            {isCheckedIn && (
                                              <p className="text-xs text-emerald-400">
                                                Checked in {team.checked_in_at ? `on ${new Date(team.checked_in_at).toLocaleString()}` : ""}
                                                {team.checked_in_by_name ? ` by ${team.checked_in_by_name}${team.checked_in_by_code ? ` (${team.checked_in_by_code})` : ""}` : ""}
                                              </p>
                                            )}
                                          </div>
                                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                            {team.members?.map((member: any) => (
                                              <div key={member.id} className="p-3 rounded-lg bg-background border border-border/50 flex justify-between items-start">
                                                <div>
                                                  <p className="font-medium text-sm flex items-center gap-2">
                                                    {member.profiles?.full_name}
                                                    {member.is_leader && <Badge className="text-[10px] h-4 px-1">Leader</Badge>}
                                                  </p>
                                                  <p className="text-xs text-muted-foreground mt-1">Email: {member.email || "N/A"}</p>
                                                  <p className="text-xs text-muted-foreground">Phone: {member.country_code} {member.phone || "N/A"}</p>
                                                  <p className="text-xs text-muted-foreground">College: {member.college_name || "N/A"}</p>
                                                  <p className="text-xs text-muted-foreground">Dept: {member.department || "N/A"}</p>
                                                </div>
                                                <Button
                                                  variant="ghost"
                                                  size="sm"
                                                  className="h-6 px-2 text-xs text-destructive hover:bg-destructive/10"
                                                  onClick={() => handleRemoveMember(member.id)}
                                                >
                                                  Remove
                                                </Button>
                                              </div>
                                            ))}
                                            {(!team.members || team.members.length === 0) && (
                                              <p className="text-xs text-muted-foreground italic">No members found.</p>
                                            )}
                                          </div>
                                        </div>
                                      </motion.div>
                                    </TableCell>
                                  </TableRow>
                                )}
                              </AnimatePresence>
                            </React.Fragment>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </DashboardLayout>
  );
}
