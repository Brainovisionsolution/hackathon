import React, { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  CheckCircle2,
  Clock,
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useHackathons, useOrganizerTeams, useUpdateTeamCheckin } from "@/hooks/useData";
import { toast } from "sonner";

export default function OrganizerDashboard() {
  const { user } = useAuth();
  const { data: hackathons } = useHackathons();
  const [selectedHackathon, setSelectedHackathon] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "partial" | "checked_in">("all");
  const [search, setSearch] = useState("");
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);

  // Check-In Modal State
  const [checkinTeam, setCheckinTeam] = useState<any | null>(null);
  const [regCountInput, setRegCountInput] = useState<number>(0);
  const [cameCountInput, setCameCountInput] = useState<number>(0);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [checkinNotes, setCheckinNotes] = useState("");

  const { data: teams, isLoading } = useOrganizerTeams(
    selectedHackathon === "all" ? undefined : selectedHackathon
  );
  const updateCheckin = useUpdateTeamCheckin();

  const allTeams = teams || [];
  const checkedInTeamsCount = allTeams.filter((t: any) => t.checkin_status === "checked_in").length;
  const partialTeamsCount = allTeams.filter((t: any) => t.checkin_status === "partial").length;
  const pendingTeamsCount = allTeams.filter((t: any) => t.checkin_status !== "checked_in" && t.checkin_status !== "partial").length;

  const totalRegisteredParticipants = allTeams.reduce(
    (sum: number, t: any) => sum + Number(t.registered_count ?? t.members?.length ?? 0),
    0
  );
  const totalCameParticipants = allTeams.reduce(
    (sum: number, t: any) => sum + Number(t.checked_in_count || 0),
    0
  );
  const totalPendingParticipants = Math.max(0, totalRegisteredParticipants - totalCameParticipants);

  const filteredTeams = allTeams.filter((team: any) => {
    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "checked_in"
        ? team.checkin_status === "checked_in"
        : statusFilter === "partial"
        ? team.checkin_status === "partial"
        : team.checkin_status === "pending" || team.checkin_status === "absent";

    const q = search.trim().toLowerCase();
    if (!q) return matchesStatus;

    const memberMatch = (team.members || []).some(
      (m: any) =>
        (m.profiles?.full_name || "").toLowerCase().includes(q) ||
        (m.email || "").toLowerCase().includes(q) ||
        (m.college_name || "").toLowerCase().includes(q)
    );
    const teamMatch =
      (team.name || "").toLowerCase().includes(q) ||
      (team.team_code || "").toLowerCase().includes(q) ||
      (team.domains?.name || "").toLowerCase().includes(q) ||
      (team.hackathons?.name || "").toLowerCase().includes(q);

    return matchesStatus && (teamMatch || memberMatch);
  });

  const openCheckinDialog = (team: any) => {
    const members = team.members || [];
    const regCount = Math.max(Number(team.registered_count || 0), members.length);
    const alreadyCheckedMembers = members
      .filter((m: any) => m.checkin_status === "checked_in")
      .map((m: any) => m.id);

    const initialCame =
      Number(team.checked_in_count || 0) > 0
        ? Number(team.checked_in_count)
        : regCount;

    let initialSelected = alreadyCheckedMembers;
    if (initialSelected.length === 0 && initialCame > 0 && members.length > 0) {
      initialSelected = members.slice(0, initialCame).map((m: any) => m.id);
    }

    setCheckinTeam(team);
    setRegCountInput(regCount);
    setCameCountInput(initialCame);
    setSelectedMemberIds(initialSelected);
    setCheckinNotes(team.checkin_notes || "");
  };

  const handleCameCountChange = (val: number) => {
    const members = checkinTeam?.members || [];
    const maxReg = Math.max(regCountInput, members.length);
    const clamped = maxReg > 0 ? Math.max(0, Math.min(maxReg, val)) : Math.max(0, val);
    setCameCountInput(clamped);

    if (members.length > 0) {
      if (clamped <= members.length) {
        setSelectedMemberIds(members.slice(0, clamped).map((m: any) => m.id));
      } else {
        setSelectedMemberIds(members.map((m: any) => m.id));
      }
    }
  };

  const toggleMemberCheckin = (memberId: string) => {
    setSelectedMemberIds((prev) => {
      const next = prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId];
      setCameCountInput(next.length);
      return next;
    });
  };

  const handleSaveCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkinTeam) return;
    const effectiveReg = Math.max(regCountInput, checkinTeam.members?.length || 0);
    if (effectiveReg > 0 && cameCountInput > effectiveReg) {
      toast.error(`Checked-in count cannot exceed registered participants (${effectiveReg}).`);
      return;
    }

    try {
      const res = await updateCheckin.mutateAsync({
        id: checkinTeam.id,
        registered_count: effectiveReg,
        checked_in_count: cameCountInput,
        checked_in_member_ids: selectedMemberIds,
        checkin_notes: checkinNotes.trim() || undefined,
      });
      toast.success(
        `${checkinTeam.name}: ${res.checked_in_count} came, ${res.pending_count} pending!`
      );
      setCheckinTeam(null);
    } catch (err: any) {
      toast.error(err.message || "Failed to update check-in");
    }
  };

  const handleResetPending = async (team: any) => {
    try {
      await updateCheckin.mutateAsync({
        id: team.id,
        checkin_status: "pending",
        checked_in_count: 0,
        checked_in_member_ids: [],
      });
      toast.success(`${team.name}: Reset to pending (0 came).`);
    } catch (err: any) {
      toast.error(err.message || "Failed to reset check-in");
    }
  };

  const modalEffectiveReg = Math.max(regCountInput, checkinTeam?.members?.length || 0);
  const modalPendingPreview = Math.max(0, modalEffectiveReg - cameCountInput);

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-wrap items-center justify-between gap-3"
        >
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-primary mb-1">
              <UserCheck className="h-3.5 w-3.5" />
              Organizer Desk
              {user?.organizer_code && (
                <Badge className="font-mono tracking-wider bg-primary/15 text-primary border border-primary/30">
                  {user.organizer_code}
                </Badge>
              )}
            </div>
            <h1 className="text-2xl font-bold">Team & Participant Check-In Dashboard</h1>
            <p className="text-muted-foreground text-sm">
              Welcome, {user?.full_name || user?.email}. Enter how many participants arrived for each team to automatically track pending & came counts (and sync Food Token QRs).
            </p>
          </div>
        </motion.div>

        {/* Participant & Team KPI Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="glass-card-hover">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Registered Participants</CardTitle>
              <Users className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalRegisteredParticipants}</div>
              <p className="text-xs text-muted-foreground mt-1">Across {allTeams.length} teams</p>
            </CardContent>
          </Card>

          <Card className="glass-card-hover border-emerald-500/20">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Came / Checked In</CardTitle>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-400">{totalCameParticipants}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {checkedInTeamsCount} full team(s), {partialTeamsCount} partial
              </p>
            </CardContent>
          </Card>

          <Card className="glass-card-hover border-amber-500/20">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pending Arrival</CardTitle>
              <Clock className="h-4 w-4 text-amber-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-400">{totalPendingParticipants}</div>
              <p className="text-xs text-muted-foreground mt-1">Participants yet to arrive</p>
            </CardContent>
          </Card>

          <Card className="glass-card-hover border-cyan-500/20">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Teams Checked In</CardTitle>
              <UserPlus className="h-4 w-4 text-cyan-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-cyan-400">
                {checkedInTeamsCount + partialTeamsCount} / {allTeams.length}
              </div>
              <p className="text-xs text-muted-foreground mt-1">{pendingTeamsCount} teams unstarted</p>
            </CardContent>
          </Card>
        </div>

        <Card className="glass-card">
          <CardHeader className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Hackathon Teams ({filteredTeams.length})
              </CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={statusFilter === "all" ? "default" : "outline"}
                  onClick={() => setStatusFilter("all")}
                  className="h-8 text-xs rounded-lg"
                >
                  All ({allTeams.length})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === "pending" ? "default" : "outline"}
                  onClick={() => setStatusFilter("pending")}
                  className="h-8 text-xs rounded-lg"
                >
                  Pending ({pendingTeamsCount})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === "partial" ? "default" : "outline"}
                  onClick={() => setStatusFilter("partial")}
                  className="h-8 text-xs rounded-lg"
                >
                  Partial ({partialTeamsCount})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === "checked_in" ? "default" : "outline"}
                  onClick={() => setStatusFilter("checked_in")}
                  className="h-8 text-xs rounded-lg"
                >
                  Full Check-In ({checkedInTeamsCount})
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search by team name, member, email, college, or domain..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9 bg-background/50 rounded-xl"
                />
              </div>
              <Select value={selectedHackathon} onValueChange={setSelectedHackathon}>
                <SelectTrigger className="bg-background/50 rounded-xl">
                  <SelectValue placeholder="Filter by Hackathon" />
                </SelectTrigger>
                <SelectContent className="glass-card">
                  <SelectItem value="all">All Hackathons</SelectItem>
                  {(hackathons || []).map((h: any) => (
                    <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>

          <CardContent>
            {isLoading ? (
              <div className="flex justify-center py-12">
                <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filteredTeams.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No teams found matching your filter.
              </p>
            ) : (
              <>
                {/* Mobile App Card List */}
                <div className="md:hidden space-y-3">
                  {filteredTeams.map((team: any) => {
                    const isExpanded = expandedTeamId === team.id;
                    const regCount = Number(team.registered_count ?? team.members?.length ?? 0);
                    const cameCount = Number(team.checked_in_count || 0);
                    const pendingCount = Number(team.pending_checkin_count ?? Math.max(0, regCount - cameCount));
                    const isFull = team.checkin_status === "checked_in";
                    const isPartial = team.checkin_status === "partial";
                    return (
                      <div key={team.id} className="p-4 rounded-2xl bg-background/50 border border-border/50 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-base truncate flex items-center gap-1.5">
                              <span className="truncate">{team.name}</span>
                              {team.team_code && (
                                <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary shrink-0">
                                  {team.team_code}
                                </Badge>
                              )}
                            </p>
                            <p className="text-xs text-muted-foreground truncate">
                              {team.hackathons?.name || "Unknown"} • {team.domains?.name || "Unassigned"}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2 text-xs shrink-0"
                            onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                          >
                            {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="text-[11px]">{regCount} Registered</Badge>
                          <Badge variant="outline" className="text-[11px] bg-emerald-500/10 text-emerald-400 border-emerald-500/30">
                            {cameCount} Came
                          </Badge>
                          <Badge variant="outline" className="text-[11px] bg-amber-500/10 text-amber-400 border-amber-500/30">
                            {pendingCount} Pending
                          </Badge>
                          {isFull ? (
                            <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px]">
                              Completed
                            </Badge>
                          ) : isPartial ? (
                            <Badge className="bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 text-[11px]">
                              Partial
                            </Badge>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <Button
                            size="sm"
                            disabled={updateCheckin.isPending}
                            onClick={() => openCheckinDialog(team)}
                            className={`flex-1 h-10 text-xs rounded-xl gap-1.5 ${
                              isFull || isPartial
                                ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                                : "bg-emerald-600 hover:bg-emerald-500 text-white"
                            }`}
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {isFull || isPartial ? "Update Check-In" : "Check In Team"}
                          </Button>
                          {(isFull || isPartial) && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={updateCheckin.isPending}
                              onClick={() => handleResetPending(team)}
                              className="h-10 px-3 rounded-xl"
                            >
                              <RotateCcw className="h-4 w-4" />
                            </Button>
                          )}
                        </div>

                        {isExpanded && (
                          <div className="pt-2 border-t border-border/30 space-y-2">
                            {(team.members || []).map((member: any) => {
                              const memberChecked = member.checkin_status === "checked_in";
                              return (
                                <div key={member.id} className="p-2.5 rounded-xl bg-muted/30 flex items-center justify-between gap-2 text-xs">
                                  <div className="min-w-0">
                                    <p className="font-medium truncate">
                                      {member.profiles?.full_name || "Unknown"} {member.is_leader ? "👑" : ""}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground truncate">{member.email || "N/A"}</p>
                                  </div>
                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] shrink-0 ${
                                      memberChecked ? "text-emerald-400 border-emerald-500/30" : "text-amber-400 border-amber-500/30"
                                    }`}
                                  >
                                    {memberChecked ? "Came" : "Pending"}
                                  </Badge>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block rounded-xl overflow-hidden border border-border/50">
                  <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Team Name</TableHead>
                      <TableHead>Hackathon</TableHead>
                      <TableHead>Domain</TableHead>
                      <TableHead>Attendance (Came / Pending)</TableHead>
                      <TableHead>Check-In Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredTeams.map((team: any) => {
                      const isExpanded = expandedTeamId === team.id;
                      const regCount = Number(team.registered_count ?? team.members?.length ?? 0);
                      const cameCount = Number(team.checked_in_count || 0);
                      const pendingCount = Number(team.pending_checkin_count ?? Math.max(0, regCount - cameCount));
                      const isFull = team.checkin_status === "checked_in";
                      const isPartial = team.checkin_status === "partial";
                      return (
                        <React.Fragment key={team.id}>
                          <TableRow
                            className="hover:bg-muted/30 cursor-pointer"
                            onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                          >
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span>{team.name}</span>
                                {team.team_code && (
                                  <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary">
                                    {team.team_code}
                                  </Badge>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">{team.hackathons?.name || "Unknown"}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{team.domains?.name || "Unassigned"}</Badge>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-medium">
                                  {regCount} reg
                                </span>
                                <Badge variant="outline" className="text-[11px] bg-emerald-500/10 text-emerald-400 border-emerald-500/30">
                                  {cameCount} Came
                                </Badge>
                                <Badge variant="outline" className="text-[11px] bg-amber-500/10 text-amber-400 border-amber-500/30">
                                  {pendingCount} Pending
                                </Badge>
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                                ) : (
                                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              {isFull ? (
                                <div className="space-y-0.5">
                                  <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1">
                                    <CheckCircle2 className="h-3 w-3" /> Check-In Completed ({cameCount}/{regCount})
                                  </Badge>
                                  {team.checked_in_at && (
                                    <p className="text-[11px] text-muted-foreground">
                                      {new Date(team.checked_in_at).toLocaleString()}
                                    </p>
                                  )}
                                </div>
                              ) : isPartial ? (
                                <div className="space-y-0.5">
                                  <Badge className="bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 gap-1">
                                    <UserCheck className="h-3 w-3" /> Partial ({cameCount} Came • {pendingCount} Pending)
                                  </Badge>
                                  {team.checked_in_at && (
                                    <p className="text-[11px] text-muted-foreground">
                                      {new Date(team.checked_in_at).toLocaleString()}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1">
                                  <Clock className="h-3 w-3" /> Pending ({pendingCount} awaiting)
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  disabled={updateCheckin.isPending}
                                  onClick={() => openCheckinDialog(team)}
                                  className={`h-8 px-3 text-xs rounded-lg gap-1 ${
                                    isFull || isPartial
                                      ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                                      : "bg-emerald-600 hover:bg-emerald-500 text-white"
                                  }`}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {isFull || isPartial ? "Update Check-In" : "Check In"}
                                </Button>
                                {(isFull || isPartial) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={updateCheckin.isPending}
                                    onClick={() => handleResetPending(team)}
                                    className="h-8 px-2.5 text-xs rounded-lg gap-1"
                                    title="Reset to 0 came / pending"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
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
                                          Team Members ({team.members?.length || 0} registered • {cameCount} came • {pendingCount} pending)
                                        </h4>
                                        {team.checkin_notes && (
                                          <p className="text-xs text-muted-foreground">Note: {team.checkin_notes}</p>
                                        )}
                                      </div>
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                        {(team.members || []).map((member: any) => {
                                          const memberChecked = member.checkin_status === "checked_in";
                                          return (
                                            <div
                                              key={member.id}
                                              className="p-3 rounded-lg bg-background border border-border/50 flex items-start justify-between gap-2"
                                            >
                                              <div>
                                                <p className="font-medium text-sm flex items-center gap-2">
                                                  {member.profiles?.full_name || "Unknown"}
                                                  {member.is_leader && <Badge className="text-[10px] h-4 px-1">Leader</Badge>}
                                                </p>
                                                <p className="text-xs text-muted-foreground mt-1">Email: {member.email || "N/A"}</p>
                                                <p className="text-xs text-muted-foreground">
                                                  Phone: {member.country_code ? `${member.country_code} ` : ""}{member.phone || "N/A"}
                                                </p>
                                                <p className="text-xs text-muted-foreground">College: {member.college_name || "N/A"}</p>
                                                <p className="text-xs text-muted-foreground">Department: {member.department || "N/A"}</p>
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
                                              </div>
                                              <Badge
                                                variant="outline"
                                                className={
                                                  memberChecked
                                                    ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30 text-[10px]"
                                                    : "bg-amber-500/10 text-amber-400 border-amber-500/30 text-[10px]"
                                                }
                                              >
                                                {memberChecked ? "Came / Checked In" : "Pending"}
                                              </Badge>
                                            </div>
                                          );
                                        })}
                                        {(!team.members || team.members.length === 0) && (
                                          <p className="text-xs text-muted-foreground italic">
                                            No individual member profiles listed (count-based check-in supported: {cameCount} came / {pendingCount} pending).
                                          </p>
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
      </div>

      {/* Team Check-In Count & Member Selection Modal */}
      <Dialog open={!!checkinTeam} onOpenChange={(open) => !open && setCheckinTeam(null)}>
        <DialogContent className="glass-card sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-primary" />
              Check In: {checkinTeam?.name}
            </DialogTitle>
          </DialogHeader>
          {checkinTeam && (
            <form onSubmit={handleSaveCheckin} className="space-y-4 pt-1">
              <div className="grid grid-cols-3 gap-3 p-3 rounded-xl bg-background/50 border border-border/40 text-center">
                <div>
                  <p className="text-[11px] text-muted-foreground">Registered</p>
                  <p className="text-lg font-bold">{modalEffectiveReg}</p>
                </div>
                <div>
                  <p className="text-[11px] text-emerald-400">Checking In (Came)</p>
                  <p className="text-lg font-bold text-emerald-400">{cameCountInput}</p>
                </div>
                <div>
                  <p className="text-[11px] text-amber-400">Pending</p>
                  <p className="text-lg font-bold text-amber-400">{modalPendingPreview}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(checkinTeam.members?.length || 0) === 0 && (
                  <div className="space-y-1.5">
                    <Label htmlFor="checkin-reg-count">Registered Team Size</Label>
                    <Input
                      id="checkin-reg-count"
                      type="number"
                      min={0}
                      max={20}
                      value={regCountInput}
                      onChange={(e) => setRegCountInput(Math.max(0, Number(e.target.value)))}
                      className="bg-background/60 rounded-xl"
                    />
                  </div>
                )}
                <div className={`space-y-1.5 ${(checkinTeam.members?.length || 0) > 0 ? "sm:col-span-2" : ""}`}>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="checkin-came-count">How many participants came? *</Label>
                    {modalEffectiveReg > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs text-primary"
                        onClick={() => handleCameCountChange(modalEffectiveReg)}
                      >
                        All Came ({modalEffectiveReg})
                      </Button>
                    )}
                  </div>
                  <Input
                    id="checkin-came-count"
                    type="number"
                    min={0}
                    max={modalEffectiveReg > 0 ? modalEffectiveReg : 20}
                    value={cameCountInput}
                    onChange={(e) => handleCameCountChange(Number(e.target.value))}
                    className="bg-background/60 rounded-xl font-semibold"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Example: {modalEffectiveReg || 3} registered, enter {Math.max(1, (modalEffectiveReg || 3) - 1)} if 1 is pending — automatically tracks {Math.max(1, (modalEffectiveReg || 3) - 1)} came & 1 pending.
                  </p>
                </div>
              </div>

              {(checkinTeam.members || []).length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    Select Arrived Participants (syncs Food Token QRs automatically)
                  </Label>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {(checkinTeam.members || []).map((m: any) => {
                      const checked = selectedMemberIds.includes(m.id);
                      return (
                        <label
                          key={m.id}
                          className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${
                            checked
                              ? "bg-emerald-500/10 border-emerald-500/40"
                              : "bg-background/40 border-border/40"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleMemberCheckin(m.id)}
                            />
                            <div>
                              <p className="text-sm font-medium flex items-center gap-1.5">
                                {m.profiles?.full_name || m.email || "Participant"}
                                {m.is_leader && <Badge className="text-[10px] h-4 px-1">Leader</Badge>}
                              </p>
                              <p className="text-[11px] text-muted-foreground">{m.email || "No email"}</p>
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              checked
                                ? "text-emerald-400 border-emerald-500/30"
                                : "text-amber-400 border-amber-500/30"
                            }`}
                          >
                            {checked ? "Came" : "Pending"}
                          </Badge>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="checkin-notes">Notes (optional)</Label>
                <Input
                  id="checkin-notes"
                  placeholder="e.g. 1 member arriving late at 11 AM"
                  value={checkinNotes}
                  onChange={(e) => setCheckinNotes(e.target.value)}
                  className="bg-background/60 rounded-xl"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setCheckinTeam(null)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={updateCheckin.isPending}
                  className="bg-gradient-to-r from-emerald-600 to-primary text-white rounded-xl gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {updateCheckin.isPending ? "Saving..." : "Confirm Check-In"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
