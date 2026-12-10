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
  const [teamCode, setTeamCode] = useState("");
  const [hackathonId, setHackathonId] = useState("");
  const [domainId, setDomainId] = useState("");
  const [leaderName, setLeaderName] = useState("");
  const [leaderEmail, setLeaderEmail] = useState("");
  const [leaderPassword, setLeaderPassword] = useState("");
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
        team_code: teamCode.trim() || undefined,
        hackathon_id: hackathonId,
        domain_id: domainId || undefined,
        leader_name: leaderName.trim() || undefined,
        leader_email: leaderEmail.trim() || undefined,
        leader_password: leaderPassword || undefined,
        leader_phone: leaderPhone.trim() || undefined,
        college_name: collegeName.trim() || undefined,
      });
      toast.success(`Team "${teamName.trim()}" added!`);
      setAddOpen(false);
      setTeamName("");
      setTeamCode("");
      setDomainId("");
      setLeaderName("");
      setLeaderEmail("");
      setLeaderPassword("");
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
        "Team Login ID": team.team_code || "",
        "Team Name": team.name,
        "Team UUID": team.id,
        "Check-In Status":
          team.checkin_status === "checked_in"
            ? "Check-In Completed"
            : team.checkin_status === "partial"
            ? `Partial (${team.checked_in_count || 0}/${team.registered_count || team.members.length})`
            : "Pending",
        "Registered Count": team.registered_count ?? team.members.length,
        "Came Count": team.checked_in_count ?? 0,
        "Pending Count": team.pending_checkin_count ?? Math.max(0, (team.registered_count ?? team.members.length) - (team.checked_in_count ?? 0)),
        "Participant Name": member.profiles?.full_name || "Unknown",
        "Participant Check-In": member.checkin_status === "checked_in" ? "Came" : "Pending",
        "Role": member.is_leader ? "Leader" : "Member",
        "Email": member.email || "N/A",
        "Phone": member.country_code && member.phone ? `${member.country_code} ${member.phone}` : member.phone || "N/A",
        "College Name": member.college_name || "N/A",
        "Department": member.department || "N/A",
        "City": member.city || "",
        "Address": member.address || "",
        "State": member.state_name || "",
        "Gender": member.gender || "",
        "Attendance Mode": member.attendance_mode || "",
        "Referred By": member.referred_by || "",
        "Payment Date": member.payment_date || ""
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label>Team Name *</Label>
                      <Input placeholder="e.g. Cyber Phoenix" value={teamName} onChange={(e) => setTeamName(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Team ID (Login)</Label>
                      <Input placeholder="e.g. MS26-001" value={teamCode} onChange={(e) => setTeamCode(e.target.value)} className="bg-background/50 rounded-xl font-mono uppercase" />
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1.5">
                      <Label>Leader Name</Label>
                      <Input placeholder="Optional leader name" value={leaderName} onChange={(e) => setLeaderName(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Leader Email</Label>
                      <Input type="email" placeholder="leader@example.com" value={leaderEmail} onChange={(e) => setLeaderEmail(e.target.value)} className="bg-background/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Login Password</Label>
                      <Input type="text" placeholder="Optional custom pass" value={leaderPassword} onChange={(e) => setLeaderPassword(e.target.value)} className="bg-background/50 rounded-xl font-mono" />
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
                <div className="rounded-xl overflow-hidden border border-border/50">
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
                        const isPartial = team.checkin_status === "partial";
                        const regCount = Number(team.registered_count ?? team.members?.length ?? 0);
                        const cameCount = Number(team.checked_in_count || 0);
                        const pendingCount = Number(team.pending_checkin_count ?? Math.max(0, regCount - cameCount));
                        return (
                          <React.Fragment key={team.id}>
                            <TableRow className="hover:bg-muted/30 cursor-pointer" onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}>
                              <TableCell className="font-medium">{team.hackathons?.name || "Unknown"}</TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span>{team.name}</span>
                                  {team.team_code && (
                                    <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary bg-primary/5">
                                      {team.team_code}
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                <Badge variant="outline">{team.domains?.name || "Unassigned"}</Badge>
                              </TableCell>
                              <TableCell>
                                {isCheckedIn ? (
                                  <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1">
                                    <CheckCircle2 className="h-3 w-3" /> {cameCount}/{regCount} Came
                                  </Badge>
                                ) : isPartial ? (
                                  <Badge className="bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 gap-1">
                                    <Clock className="h-3 w-3" /> {cameCount} Came • {pendingCount} Pending
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1">
                                    <Clock className="h-3 w-3" /> Pending (0/{regCount})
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
                                          <h4 className="text-sm font-semibold text-primary">
                                            Team Members ({regCount} registered • {cameCount} came • {pendingCount} pending)
                                          </h4>
                                          {(isCheckedIn || isPartial) && (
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
                                                  <Badge
                                                    variant="outline"
                                                    className={`text-[10px] h-4 px-1.5 ${
                                                      member.checkin_status === "checked_in"
                                                        ? "text-emerald-400 border-emerald-500/30"
                                                        : "text-amber-400 border-amber-500/30"
                                                    }`}
                                                  >
                                                    {member.checkin_status === "checked_in" ? "Came" : "Pending"}
                                                  </Badge>
                                                </p>
                                                <p className="text-xs text-muted-foreground mt-1">Email: {member.email || "N/A"}</p>
                                                <p className="text-xs text-muted-foreground">Phone: {member.country_code} {member.phone || "N/A"}</p>
                                                <p className="text-xs text-muted-foreground">College: {member.college_name || "N/A"}</p>
                                                <p className="text-xs text-muted-foreground">Dept: {member.department || "N/A"}</p>
                                                {(member.city || member.address || member.state_name) && (
                                                  <p className="text-xs text-muted-foreground">
                                                    Location: {[member.city, member.address, member.state_name].filter(Boolean).join(", ")}
                                                  </p>
                                                )}
                                                {(member.gender || member.attendance_mode) && (
                                                  <p className="text-xs text-muted-foreground">
                                                    {[member.gender, member.attendance_mode].filter(Boolean).join(" • ")}
                                                  </p>
                                                )}
                                                {member.referred_by && (
                                                  <p className="text-xs text-muted-foreground">Referred by: {member.referred_by}</p>
                                                )}
                                                {member.payment_date && (
                                                  <p className="text-xs text-muted-foreground">Payment: {member.payment_date}</p>
                                                )}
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
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </DashboardLayout>
  );
}
