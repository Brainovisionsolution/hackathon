import React, { useState } from "react";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CheckCircle2,
  Clock,
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  UserCheck,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "@/contexts/AuthContext";
import { useHackathons, useOrganizerTeams, useUpdateTeamCheckin } from "@/hooks/useData";
import { toast } from "sonner";

export default function OrganizerDashboard() {
  const { user } = useAuth();
  const { data: hackathons } = useHackathons();
  const [selectedHackathon, setSelectedHackathon] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "checked_in">("all");
  const [search, setSearch] = useState("");
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null);

  const { data: teams, isLoading } = useOrganizerTeams(
    selectedHackathon === "all" ? undefined : selectedHackathon
  );
  const updateCheckin = useUpdateTeamCheckin();

  const allTeams = teams || [];
  const checkedInCount = allTeams.filter((t: any) => t.checkin_status === "checked_in").length;
  const pendingCount = allTeams.length - checkedInCount;

  const filteredTeams = allTeams.filter((team: any) => {
    const matchesStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "checked_in"
        ? team.checkin_status === "checked_in"
        : team.checkin_status !== "checked_in";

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
      (team.domains?.name || "").toLowerCase().includes(q) ||
      (team.hackathons?.name || "").toLowerCase().includes(q);

    return matchesStatus && (teamMatch || memberMatch);
  });

  const handleToggleCheckin = async (team: any, nextStatus: "checked_in" | "pending") => {
    try {
      await updateCheckin.mutateAsync({
        id: team.id,
        checkin_status: nextStatus,
      });
      toast.success(
        nextStatus === "checked_in"
          ? `${team.name}: Check-in completed!`
          : `${team.name}: Reverted to pending check-in.`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to update check-in status");
    }
  };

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
            <h1 className="text-2xl font-bold">Team Check-In Dashboard</h1>
            <p className="text-muted-foreground text-sm">
              Welcome, {user?.full_name || user?.email}. Mark teams as Check-In Completed when they arrive at the hackathon.
            </p>
          </div>
        </motion.div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="glass-card-hover">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Teams</CardTitle>
              <Users className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{allTeams.length}</div>
              <p className="text-xs text-muted-foreground mt-1">Added by admin</p>
            </CardContent>
          </Card>

          <Card className="glass-card-hover border-emerald-500/20">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Check-In Completed</CardTitle>
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-400">{checkedInCount}</div>
              <p className="text-xs text-muted-foreground mt-1">Teams arrived & verified</p>
            </CardContent>
          </Card>

          <Card className="glass-card-hover border-amber-500/20">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pending Check-In</CardTitle>
              <Clock className="h-4 w-4 text-amber-400" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-400">{pendingCount}</div>
              <p className="text-xs text-muted-foreground mt-1">Awaiting arrival</p>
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
                  Pending ({pendingCount})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === "checked_in" ? "default" : "outline"}
                  onClick={() => setStatusFilter("checked_in")}
                  className="h-8 text-xs rounded-lg"
                >
                  Check-In Completed ({checkedInCount})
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
                <div className="md:hidden space-y-3">
                  {filteredTeams.map((team: any) => {
                    const isExpanded = expandedTeamId === team.id;
                    const isCheckedIn = team.checkin_status === "checked_in";
                    return (
                      <div key={team.id} className="rounded-xl bg-background/40 border border-border/50 overflow-hidden">
                        <div className="p-3.5 space-y-3">
                          <div
                            className="flex items-start justify-between gap-2 cursor-pointer"
                            onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-sm truncate">{team.name}</p>
                              <p className="text-xs text-muted-foreground truncate">{team.hackathons?.name || "Unknown"}</p>
                            </div>
                            {isCheckedIn ? (
                              <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1 shrink-0 text-[11px]">
                                <CheckCircle2 className="h-3 w-3" /> Completed
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1 shrink-0 text-[11px]">
                                <Clock className="h-3 w-3" /> Pending
                              </Badge>
                            )}
                          </div>

                          <div
                            className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground cursor-pointer"
                            onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                          >
                            <Badge variant="outline" className="text-[11px]">{team.domains?.name || "Unassigned"}</Badge>
                            <span className="inline-flex items-center gap-1">
                              {team.members?.length || 0} members
                              {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </span>
                          </div>

                          {isCheckedIn && team.checked_in_at && (
                            <p className="text-[11px] text-muted-foreground">
                              Checked in: {new Date(team.checked_in_at).toLocaleString()}
                            </p>
                          )}

                          <div>
                            {isCheckedIn ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={updateCheckin.isPending}
                                onClick={() => handleToggleCheckin(team, "pending")}
                                className="w-full h-9 text-xs rounded-lg gap-1.5"
                              >
                                <RotateCcw className="h-3.5 w-3.5" /> Undo Check-In
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                disabled={updateCheckin.isPending}
                                onClick={() => handleToggleCheckin(team, "checked_in")}
                                className="w-full h-9 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg gap-1.5"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Mark Check-In Completed
                              </Button>
                            )}
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="p-3.5 pt-2 border-t border-border/40 bg-muted/20 space-y-2">
                            <h4 className="text-xs font-semibold text-primary">
                              Team Members ({team.members?.length || 0})
                            </h4>
                            {(team.members || []).map((member: any) => (
                              <div key={member.id} className="p-2.5 rounded-lg bg-background border border-border/50">
                                <p className="font-medium text-xs flex items-center gap-1.5 flex-wrap">
                                  {member.profiles?.full_name || "Unknown"}
                                  {member.is_leader && <Badge className="text-[10px] h-4 px-1">Leader</Badge>}
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-0.5 break-all">{member.email || "N/A"}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {member.country_code ? `${member.country_code} ` : ""}{member.phone || "N/A"} • {member.college_name || "N/A"}
                                </p>
                              </div>
                            ))}
                            {(!team.members || team.members.length === 0) && (
                              <p className="text-xs text-muted-foreground italic">No member profiles listed.</p>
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
                        <TableHead>Team Name</TableHead>
                        <TableHead>Hackathon</TableHead>
                        <TableHead>Domain</TableHead>
                        <TableHead>Members</TableHead>
                        <TableHead>Check-In Status</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredTeams.map((team: any) => {
                        const isExpanded = expandedTeamId === team.id;
                        const isCheckedIn = team.checkin_status === "checked_in";
                        return (
                          <React.Fragment key={team.id}>
                            <TableRow
                              className="hover:bg-muted/30 cursor-pointer"
                              onClick={() => setExpandedTeamId(isExpanded ? null : team.id)}
                            >
                              <TableCell className="font-medium">{team.name}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{team.hackathons?.name || "Unknown"}</TableCell>
                              <TableCell>
                                <Badge variant="outline">{team.domains?.name || "Unassigned"}</Badge>
                              </TableCell>
                              <TableCell>
                                <div className="inline-flex items-center gap-1.5 text-xs">
                                  {team.members?.length || 0} members
                                  {isExpanded ? (
                                    <ChevronUp className="h-4 w-4 text-muted-foreground" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                {isCheckedIn ? (
                                  <div className="space-y-0.5">
                                    <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1">
                                      <CheckCircle2 className="h-3 w-3" /> Check-In Completed
                                    </Badge>
                                    {team.checked_in_at && (
                                      <p className="text-[11px] text-muted-foreground">
                                        {new Date(team.checked_in_at).toLocaleString()}
                                      </p>
                                    )}
                                  </div>
                                ) : (
                                  <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1">
                                    <Clock className="h-3 w-3" /> Pending Arrival
                                  </Badge>
                                )}
                              </TableCell>
                              <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                {isCheckedIn ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={updateCheckin.isPending}
                                    onClick={() => handleToggleCheckin(team, "pending")}
                                    className="h-8 px-3 text-xs rounded-lg gap-1"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" /> Undo
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    disabled={updateCheckin.isPending}
                                    onClick={() => handleToggleCheckin(team, "checked_in")}
                                    className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg gap-1"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Check-In Completed
                                  </Button>
                                )}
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
                                        <h4 className="text-sm font-semibold text-primary">
                                          Team Members ({team.members?.length || 0})
                                        </h4>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                          {(team.members || []).map((member: any) => (
                                            <div
                                              key={member.id}
                                              className="p-3 rounded-lg bg-background border border-border/50"
                                            >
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
                                            </div>
                                          ))}
                                          {(!team.members || team.members.length === 0) && (
                                            <p className="text-xs text-muted-foreground italic">No member profiles listed.</p>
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
    </DashboardLayout>
  );
}
