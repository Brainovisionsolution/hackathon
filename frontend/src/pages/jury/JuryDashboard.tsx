import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ClipboardCheck, Clock, Users, ChevronRight, CheckCircle, AlertCircle, MessageSquare, ExternalLink, FileDown, Search, EyeOff } from "lucide-react";
import { motion } from "framer-motion";
import { useState, useMemo } from "react";
import { useMyAssignedTeams } from "@/hooks/useData";
import { HackathonScheduleTimeline } from "@/components/HackathonScheduleTimeline";
import { isEvaluableSlot } from "@/lib/scheduleUtils";
import { Link } from "react-router-dom";

const fadeIn = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 } };

export default function JuryDashboard() {
  const { data: teams, isLoading } = useMyAssignedTeams();
  const [search, setSearch] = useState("");
  const [teamIdOnly, setTeamIdOnly] = useState<boolean>(() => {
    try {
      return localStorage.getItem("jury_team_id_only_mode") === "1";
    } catch {
      return false;
    }
  });

  const handleToggleTeamIdOnly = (checked: boolean) => {
    setTeamIdOnly(checked);
    try {
      localStorage.setItem("jury_team_id_only_mode", checked ? "1" : "0");
    } catch { /* ignore */ }
  };

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (teams || []).filter((t: any) => {
      if (!q) return true;
      const idMatch =
        (t.team_code || "").toLowerCase().includes(q) ||
        (t.team_id || "").toLowerCase().includes(q);
      const domainMatch = (t.domain_name || "").toLowerCase().includes(q);
      if (teamIdOnly) return idMatch || domainMatch;
      return idMatch || domainMatch || (t.team_name || "").toLowerCase().includes(q);
    });
  }, [teams, search, teamIdOnly]);

  const totalTeams = (teams || []).length;
  const totalPending = (teams || []).reduce(
    (sum: number, t: any) => sum + (t.phases || []).filter((p: any) => isEvaluableSlot(p) && !p.evaluation).length, 0
  );
  const totalDone = (teams || []).reduce(
    (sum: number, t: any) => sum + (t.phases || []).filter((p: any) => p.evaluation).length, 0
  );

  const primaryTeam = teams?.[0];
  let resources: { title: string; url: string; description?: string }[] = [];
  if (primaryTeam?.resources_json) {
    try {
      const parsed = JSON.parse(primaryTeam.resources_json);
      if (Array.isArray(parsed)) resources = parsed;
    } catch { /* ignore */ }
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div {...fadeIn}>
          <h1 className="text-2xl font-bold">Jury Dashboard</h1>
          <p className="text-muted-foreground text-sm">
            Manage evaluations for your assigned teams — evaluate online submissions or score directly via team visits.
          </p>
        </motion.div>

        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { title: "Assigned Teams", value: String(totalTeams), icon: Users, subtitle: "Teams to evaluate", color: "text-primary" },
            { title: "Pending Slot Reviews", value: String(totalPending), icon: ClipboardCheck, subtitle: "Slots awaiting your marks", color: "text-warning" },
            { title: "Completed", value: String(totalDone), icon: Clock, subtitle: "Evaluations submitted", color: "text-green-400" },
          ].map((item, i) => (
            <motion.div key={item.title} {...fadeIn} transition={{ delay: i * 0.1 }}>
              <Card className="glass-card-hover">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">{item.title}</CardTitle>
                  <item.icon className={`h-4 w-4 ${item.color}`} />
                </CardHeader>
                <CardContent>
                  <div className={`text-2xl font-bold ${item.color}`}>{item.value}</div>
                  <p className="text-xs text-muted-foreground mt-1">{item.subtitle}</p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Communication Channel & Important Resources */}
        {(primaryTeam?.communication_url || resources.length > 0) && (
          <motion.div {...fadeIn} transition={{ delay: 0.2 }}>
            <Card className="glass-card border-primary/20">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-primary" /> Communication Channel & Important Resources
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3 items-center">
                {primaryTeam?.communication_url && (
                  <a href={primaryTeam.communication_url} target="_blank" rel="noopener noreferrer">
                    <Button className="rounded-xl gap-2 bg-indigo-600 hover:bg-indigo-500 text-white">
                      <MessageSquare className="h-4 w-4" />
                      {primaryTeam.communication_label || "Join Hackathon Discord"}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Button>
                  </a>
                )}
                {resources.map((res, idx) => (
                  <a key={idx} href={res.url} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" className="rounded-xl gap-2">
                      <FileDown className="h-4 w-4 text-primary" />
                      {res.title}
                      <ExternalLink className="h-3 w-3" />
                    </Button>
                  </a>
                ))}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Assigned teams overview */}
        <motion.div {...fadeIn} transition={{ delay: 0.3 }}>
          <Card className="glass-card">
            <CardHeader className="flex flex-row items-center justify-between flex-wrap gap-2">
              <CardTitle className="text-lg">My Assigned Teams</CardTitle>
              <div className="flex items-center gap-3 flex-wrap">
                <label className="flex items-center gap-2 text-xs cursor-pointer bg-background/40 border border-border/40 px-2.5 py-1.5 rounded-xl">
                  <EyeOff className="h-3.5 w-3.5 text-primary" />
                  <span>Team ID Only</span>
                  <Switch checked={teamIdOnly} onCheckedChange={handleToggleTeamIdOnly} />
                </label>
                <Link to="/jury/evaluations">
                  <Button variant="outline" size="sm" className="rounded-xl gap-1.5 border-border/50">
                    Open Evaluation Panel <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {teams && teams.length > 0 && (
                <div className="relative max-w-sm">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={teamIdOnly ? "Search by Team ID (e.g. MS26-101) or domain..." : "Search by Team ID, team name, or domain..."}
                    className="pl-9 bg-background/50 border-border/50 rounded-xl text-xs"
                  />
                </div>
              )}
              {isLoading ? (
                <p className="text-sm text-muted-foreground">Loading...</p>
              ) : !teams || teams.length === 0 ? (
                <p className="text-sm text-muted-foreground">No teams assigned yet. Contact your admin.</p>
              ) : filteredTeams.length === 0 ? (
                <p className="text-sm text-muted-foreground">No teams match your search.</p>
              ) : (
                <div className="space-y-3">
                  {filteredTeams.map((team: any) => {
                    const evaluables = (team.phases || []).filter((p: any) => isEvaluableSlot(p) || p.submission || p.evaluation);
                    const phasesDone = evaluables.filter((p: any) => p.evaluation).length;
                    const phasesPending = evaluables.filter((p: any) => !p.evaluation).length;
                    const phasesTotal = evaluables.length;
                    const displayTeamCode = team.team_code || String(team.team_id || "").slice(0, 8).toUpperCase();
                    return (
                      <Link to={`/jury/evaluations`} key={team.team_id}>
                        <div className="flex items-center justify-between p-3 rounded-xl bg-background/30 border border-border/30 hover:border-primary/30 transition-colors cursor-pointer">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-8 w-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
                              <span className="text-xs font-bold font-mono text-primary">
                                {teamIdOnly ? "#" : team.team_name.charAt(0)}
                              </span>
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                {teamIdOnly ? (
                                  <p className="font-semibold font-mono text-sm text-primary">{displayTeamCode}</p>
                                ) : (
                                  <>
                                    <p className="font-medium text-sm">{team.team_name}</p>
                                    <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary">
                                      {displayTeamCode}
                                    </Badge>
                                  </>
                                )}
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {team.domain_name || "No domain"} · {phasesTotal} evaluable slot(s)
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {phasesPending > 0 ? (
                              <Badge variant="outline" className="status-pending text-xs gap-1">
                                <AlertCircle className="h-2.5 w-2.5" /> {phasesPending} to score
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="status-completed text-xs gap-1">
                                <CheckCircle className="h-2.5 w-2.5" /> {phasesDone}/{phasesTotal} done
                              </Badge>
                            )}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {teams && teams.length > 0 && teams[0]?.phases?.length > 0 && (
          <motion.div {...fadeIn} transition={{ delay: 0.4 }}>
            <HackathonScheduleTimeline
              phases={teams[0].phases}
              title={`${teams[0].hackathon_name || "Hackathon"} Schedule & Slots`}
            />
          </motion.div>
        )}
      </div>
    </DashboardLayout>
  );
}
