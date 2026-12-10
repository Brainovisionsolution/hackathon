import { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { OrganizersPanel } from "@/components/admin/OrganizersPanel";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Users,
  Zap,
  FolderKanban,
  Trophy,
  CheckCircle2,
  FileSpreadsheet,
  Wand2,
  UserPlus,
  Upload,
  ClipboardCheck,
  Settings,
  Building2,
  ShieldCheck,
  ArrowRight,
  UserCheck,
  Clock,
} from "lucide-react";
import { motion } from "framer-motion";
import {
  useHackathons,
  useDomains,
  useAdminTeams,
  useAdminOrganizers,
  useAllUsersWithRoles,
  useApproveRole,
  useJoinRequests,
  useCollegeInquiries,
} from "@/hooks/useData";
import { CountdownTimer } from "@/components/CountdownTimer";
import { downloadMasterExcel } from "@/lib/exportMasterExcel";
import { toast } from "sonner";
import { Link } from "react-router-dom";

const fadeIn = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
};

const QUICK_ACTIONS = [
  { title: "Setup Wizard", desc: "Configure hackathon, domains & schedule", url: "/admin/setup-wizard", icon: Wand2 },
  { title: "Manage Hackathons", desc: "Create, edit or publish events", url: "/admin/hackathons", icon: Zap },
  { title: "Organizers", desc: "Add organizers & generate MS codes", url: "/admin/organizers", icon: UserCheck },
  { title: "Teams & Participants", desc: "Add teams & inspect check-in rosters", url: "/admin/teams", icon: FolderKanban },
  { title: "Users & Jury", desc: "Approve jury & manage accounts", url: "/admin/users", icon: Users },
  { title: "Join & College Requests", desc: "Review student & college inquiries", url: "/admin/join-requests", icon: UserPlus },
  { title: "Bulk Upload", desc: "Import participants via CSV/Excel", url: "/admin/bulk-upload", icon: Upload },
  { title: "Jury Assignments", desc: "Assign teams to jury reviewers", url: "/admin/jury-assignments", icon: ClipboardCheck },
  { title: "Leaderboard & Settings", desc: "Publish scores & control visibility", url: "/admin/leaderboard", icon: Settings },
];

export default function AdminDashboard() {
  const { data: hackathons } = useHackathons();
  const { data: domains } = useDomains();
  const { data: teams } = useAdminTeams();
  const { data: organizers } = useAdminOrganizers();
  const { data: users } = useAllUsersWithRoles();
  const { data: joinRequests } = useJoinRequests();
  const { data: collegeInquiries } = useCollegeInquiries();
  const approveRole = useApproveRole();
  const [checkinFilter, setCheckinFilter] = useState<"all" | "checked_in" | "pending">("all");

  const pendingApprovals = (users || []).filter((u: any) => !u.approved && u.role === "jury");
  const pendingJoinRequests = (joinRequests || []).filter((r: any) => r.status === "pending");
  const pendingInquiries = (collegeInquiries || []).filter((c: any) => c.status === "pending");
  const activeHackathon = hackathons?.find((h: any) => h.is_active);

  const allTeams = teams || [];
  const checkedInTeams = allTeams.filter((t: any) => t.checkin_status === "checked_in");
  const pendingCheckinTeams = allTeams.filter((t: any) => t.checkin_status !== "checked_in");
  const visibleCheckinTeams =
    checkinFilter === "checked_in"
      ? checkedInTeams
      : checkinFilter === "pending"
      ? pendingCheckinTeams
      : allTeams;

  const handleApprove = async (roleId: string, name?: string) => {
    try {
      await approveRole.mutateAsync(roleId);
      toast.success(`Jury ${name ? `"${name}" ` : ""}approved successfully!`);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <motion.div {...fadeIn} className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-primary mb-1">
              <ShieldCheck className="h-3.5 w-3.5" /> Brainovision Administrator Workspace
            </div>
            <h1 className="text-2xl font-bold">Admin Dashboard</h1>
            <p className="text-muted-foreground text-sm">
              Dedicated control center for hackathons, organizers, teams, check-ins, and results.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/admin/teams">
              <Button variant="outline" className="rounded-xl gap-2">
                <Users className="h-4 w-4 text-primary" /> Manage Teams
              </Button>
            </Link>
            <Link to="/admin/setup-wizard">
              <Button className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-2">
                <Wand2 className="h-4 w-4" /> Setup Wizard
              </Button>
            </Link>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const res = await downloadMasterExcel();
                  toast.success(`Master Data exported (${res.participantsCount} participants, ${res.teamsCount} teams)!`);
                } catch (err: any) {
                  toast.error(err.message || "Export failed");
                }
              }}
              className="rounded-xl gap-2"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-400" /> Master Export (.xlsx)
            </Button>
          </div>
        </motion.div>

        {activeHackathon?.end_date && !!activeHackathon.timer_enabled && (
          <motion.div {...fadeIn} transition={{ delay: 0.05 }}>
            <Card className="glass-card border-primary/25">
              <CardContent className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <Badge variant="outline" className="mb-2 border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
                    Active Hackathon
                  </Badge>
                  <h3 className="text-lg font-semibold gradient-text">{activeHackathon.name}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Max Team Size: {activeHackathon.max_team_size} • Winners: Top {activeHackathon.winner_count}
                  </p>
                </div>
                <CountdownTimer targetDate={activeHackathon.end_date} />
              </CardContent>
            </Card>
          </motion.div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
          {[
            { title: "Hackathons", value: String(hackathons?.length || 0), icon: Zap, subtitle: `${(hackathons || []).filter((h: any) => h.is_active).length} active` },
            { title: "Total Teams", value: String(allTeams.length), icon: Users, subtitle: `${domains?.length || 0} domains` },
            { title: "Checked-In Teams", value: `${checkedInTeams.length}/${allTeams.length}`, icon: CheckCircle2, subtitle: `${pendingCheckinTeams.length} pending arrival` },
            { title: "Organizers", value: String(organizers?.length || 0), icon: UserCheck, subtitle: "With MS login codes" },
            { title: "Jury Approvals", value: String(pendingApprovals.length), icon: Trophy, subtitle: "Awaiting approval" },
            { title: "Pending Requests", value: String(pendingJoinRequests.length + pendingInquiries.length), icon: Building2, subtitle: `${pendingJoinRequests.length} join • ${pendingInquiries.length} college` },
          ].map((item, i) => (
            <motion.div key={item.title} {...fadeIn} transition={{ delay: 0.06 + i * 0.04 }}>
              <Card className="glass-card-hover h-full">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium text-muted-foreground">{item.title}</CardTitle>
                  <item.icon className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{item.value}</div>
                  <p className="text-xs text-muted-foreground mt-1">{item.subtitle}</p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Organizers Management (Admin Only) */}
        <OrganizersPanel />

        {/* Live Team Check-In Data */}
        <Card className="glass-card border-emerald-500/20">
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                Live Team Check-In Status
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Real-time check-in updates marked by organizers when teams arrive at the hackathon.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={checkinFilter === "all" ? "default" : "outline"}
                onClick={() => setCheckinFilter("all")}
                className="h-8 text-xs rounded-lg"
              >
                All ({allTeams.length})
              </Button>
              <Button
                size="sm"
                variant={checkinFilter === "checked_in" ? "default" : "outline"}
                onClick={() => setCheckinFilter("checked_in")}
                className="h-8 text-xs rounded-lg"
              >
                Checked In ({checkedInTeams.length})
              </Button>
              <Button
                size="sm"
                variant={checkinFilter === "pending" ? "default" : "outline"}
                onClick={() => setCheckinFilter("pending")}
                className="h-8 text-xs rounded-lg"
              >
                Pending ({pendingCheckinTeams.length})
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {visibleCheckinTeams.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6 border border-dashed border-border/40 rounded-xl">
                No teams match the selected check-in filter.
              </p>
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {visibleCheckinTeams.map((team: any) => {
                    const isCheckedIn = team.checkin_status === "checked_in";
                    return (
                      <div key={team.id} className="p-3.5 rounded-xl bg-background/40 border border-border/50 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-sm truncate">{team.name}</p>
                            <p className="text-xs text-muted-foreground truncate">{team.hackathons?.name || "Unknown"}</p>
                          </div>
                          {isCheckedIn ? (
                            <Badge className="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 gap-1 shrink-0 text-[11px]">
                              <CheckCircle2 className="h-3 w-3" /> Checked In
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10 gap-1 shrink-0 text-[11px]">
                              <Clock className="h-3 w-3" /> Pending
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <Badge variant="outline" className="text-[11px]">{team.domains?.name || "Unassigned"}</Badge>
                          <span>{team.members?.length || 0} members</span>
                        </div>
                        {isCheckedIn && (
                          <p className="text-[11px] text-muted-foreground">
                            {team.checked_in_by_name
                              ? `By ${team.checked_in_by_name}${team.checked_in_by_code ? ` (${team.checked_in_by_code})` : ""}`
                              : "Checked in"}
                            {team.checked_in_at ? ` • ${new Date(team.checked_in_at).toLocaleString()}` : ""}
                          </p>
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
                        <TableHead>Checked In By</TableHead>
                        <TableHead>Checked In Time</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleCheckinTeams.map((team: any) => {
                        const isCheckedIn = team.checkin_status === "checked_in";
                        return (
                          <TableRow key={team.id} className="hover:bg-muted/30">
                            <TableCell className="font-medium">{team.name}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{team.hackathons?.name || "Unknown"}</TableCell>
                            <TableCell>
                              <Badge variant="outline">{team.domains?.name || "Unassigned"}</Badge>
                            </TableCell>
                            <TableCell className="text-xs">{team.members?.length || 0}</TableCell>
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
                            <TableCell className="text-xs text-muted-foreground">
                              {team.checked_in_by_name ? (
                                <span>
                                  {team.checked_in_by_name}
                                  {team.checked_in_by_code ? ` (${team.checked_in_by_code})` : ""}
                                </span>
                              ) : (
                                "—"
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {team.checked_in_at ? new Date(team.checked_in_at).toLocaleString() : "—"}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">
            Quick Admin Controls
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {QUICK_ACTIONS.map((action) => (
              <Link key={action.url} to={action.url}>
                <Card className="glass-card-hover h-full transition-all hover:border-primary/40">
                  <CardContent className="p-4 flex items-start gap-3">
                    <div className="h-9 w-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                      <action.icon className="h-4 w-4 text-primary" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold flex items-center justify-between gap-1">
                        <span className="truncate">{action.title}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{action.desc}</p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="glass-card border-amber-500/20">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg">Pending Jury Approvals</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Approve jury accounts before they can score teams.
                </p>
              </div>
              <Link to="/admin/users" className="text-xs text-primary hover:underline">
                Manage users →
              </Link>
            </CardHeader>
            <CardContent>
              {pendingApprovals.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">No pending jury approvals.</p>
              ) : (
                <div className="space-y-3">
                  {pendingApprovals.map((u: any) => (
                    <div key={u.id} className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                      <div>
                        <p className="text-sm font-semibold">{u.full_name || u.profiles?.full_name || u.email || "Unknown"}</p>
                        <p className="text-xs text-muted-foreground">{u.email || "Jury approval requested"}</p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => handleApprove(u.id, u.full_name)}
                        className="h-8 px-3 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg gap-1 font-medium"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card border-primary/20">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-lg">Pending Join & College Requests</CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Review incoming participant applications and college inquiries.
                </p>
              </div>
              <Link to="/admin/join-requests" className="text-xs text-primary hover:underline">
                Review all →
              </Link>
            </CardHeader>
            <CardContent>
              {pendingJoinRequests.length === 0 && pendingInquiries.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">All requests are up to date.</p>
              ) : (
                <div className="space-y-2.5">
                  {pendingJoinRequests.slice(0, 3).map((r: any) => (
                    <div key={r.id} className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{r.full_name || r.email}</p>
                        <p className="text-xs text-muted-foreground truncate">Join request • {r.hackathon_name}</p>
                      </div>
                      <Badge variant="outline" className="text-amber-400 border-amber-500/30 bg-amber-500/10">Student</Badge>
                    </div>
                  ))}
                  {pendingInquiries.slice(0, 3).map((inq: any) => (
                    <div key={inq.id} className="flex items-center justify-between p-3 rounded-xl bg-background/40 border border-border/40">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{inq.college_name}</p>
                        <p className="text-xs text-muted-foreground truncate">{inq.proposed_title}</p>
                      </div>
                      <Badge variant="outline" className="text-primary border-primary/30 bg-primary/10">College</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}
