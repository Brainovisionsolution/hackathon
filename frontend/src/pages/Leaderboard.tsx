import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EyeOff, ChevronDown, ChevronUp, Search, Building2, Layers, X } from "lucide-react";
import { motion } from "framer-motion";
import { useLeaderboard, useHackathons } from "@/hooks/useData";
import { useAuth } from "@/contexts/AuthContext";
import { useState, useMemo } from "react";

export default function Leaderboard() {
  const { data: hackathons } = useHackathons();
  const { role } = useAuth();
  const [selectedHackathon, setSelectedHackathon] = useState<string>("");
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [domainFilter, setDomainFilter] = useState("all");
  const [collegeFilter, setCollegeFilter] = useState("all");

  const hackathonId = selectedHackathon || hackathons?.[0]?.id;
  const { data: leaderboard, isLoading } = useLeaderboard(hackathonId);
  const currentHackathon = hackathons?.find((h) => h.id === hackathonId);

  const isStudent = role === "student";
  const marksVisible = (currentHackathon as any)?.marks_visible ?? false;
  const phaseScoresVisible = (currentHackathon as any)?.phase_scores_visible ?? false;
  const hideScores = isStudent && !marksVisible;

  const medals = ["🥇", "🥈", "🥉"];
  const winnerCount = currentHackathon?.winner_count || 3;

  const domainOptions = useMemo(() => {
    const set = new Set<string>();
    for (const t of leaderboard || []) {
      set.add(t.domains?.name || t.domain_name || "Unassigned");
    }
    return Array.from(set).sort();
  }, [leaderboard]);

  const collegeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const t of leaderboard || []) {
      if (t.college_name) set.add(t.college_name);
    }
    return Array.from(set).sort();
  }, [leaderboard]);

  const filteredLeaderboard = useMemo(() => {
    return (leaderboard || []).filter((team: any) => {
      const teamDomain = team.domains?.name || team.domain_name || "Unassigned";
      if (domainFilter !== "all" && teamDomain !== domainFilter) return false;
      if (collegeFilter !== "all" && (team.college_name || "") !== collegeFilter) return false;
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        (team.team_code || "").toLowerCase().includes(q) ||
        (team.id || "").toLowerCase().includes(q) ||
        (team.name || "").toLowerCase().includes(q) ||
        (team.college_name || "").toLowerCase().includes(q) ||
        teamDomain.toLowerCase().includes(q)
      );
    });
  }, [leaderboard, domainFilter, collegeFilter, searchQuery]);

  const hasFilters = searchQuery.trim() !== "" || domainFilter !== "all" || collegeFilter !== "all";

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold">Leaderboard</h1>
            <p className="text-muted-foreground text-sm">Live rankings across rounds, filtered by domain, college, or Team ID.</p>
          </div>
          {hackathons && hackathons.length > 1 && (
            <Select value={hackathonId} onValueChange={(v) => { setSelectedHackathon(v); setDomainFilter("all"); setCollegeFilter("all"); }}>
              <SelectTrigger className="w-48 bg-background/50 border-border/50 rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="glass-card">
                {hackathons.map((h) => (
                  <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </motion.div>

        {leaderboard && leaderboard.length > 0 && (
          <Card className="glass-card">
            <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Team ID, Team Name, College..."
                  className="pl-9 bg-background/50 border-border/50 rounded-xl text-xs"
                />
              </div>

              <Select value={domainFilter} onValueChange={setDomainFilter}>
                <SelectTrigger className="bg-background/50 border-border/50 rounded-xl text-xs">
                  <div className="flex items-center gap-1.5 truncate">
                    <Layers className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <SelectValue placeholder="All Domains" />
                  </div>
                </SelectTrigger>
                <SelectContent className="glass-card">
                  <SelectItem value="all">All Domains</SelectItem>
                  {domainOptions.map((d) => (
                    <SelectItem key={d} value={d}>{d}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="flex gap-2">
                <Select value={collegeFilter} onValueChange={setCollegeFilter}>
                  <SelectTrigger className="bg-background/50 border-border/50 rounded-xl text-xs flex-1">
                    <div className="flex items-center gap-1.5 truncate">
                      <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <SelectValue placeholder="All Colleges" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="glass-card max-h-64">
                    <SelectItem value="all">All Colleges</SelectItem>
                    {collegeOptions.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {hasFilters && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => { setSearchQuery(""); setDomainFilter("all"); setCollegeFilter("all"); }}
                    className="rounded-xl shrink-0"
                    title="Clear filters"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-lg">
                Rankings{currentHackathon ? ` — ${currentHackathon.name}` : ""}
                {leaderboard && leaderboard.length > 0 ? ` (${filteredLeaderboard.length})` : ""}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              ) : !leaderboard || leaderboard.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-sm text-muted-foreground">
                    {isStudent && currentHackathon && !currentHackathon.leaderboard_published
                      ? "The leaderboard has not been published yet. Check back later!"
                      : "No rankings available yet."}
                  </p>
                </div>
              ) : filteredLeaderboard.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <p className="text-sm text-muted-foreground">No teams match your selected filters.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredLeaderboard.map((team: any) => {
                    const overallRank = team.rank ?? 0;
                    const isWinner = overallRank >= 1 && overallRank <= winnerCount;
                    const isExpanded = expandedTeam === team.id;
                    const showPhaseBreakdown = phaseScoresVisible && !hideScores && team.phase_scores?.length > 0;
                    return (
                      <div key={team.id}>
                        <div
                          className={`p-4 rounded-xl border ${
                            isWinner ? "bg-primary/5 border-primary/20 neon-glow" : "bg-background/30 border-border/30"
                          } ${showPhaseBreakdown ? "cursor-pointer" : ""}`}
                          onClick={() => showPhaseBreakdown && setExpandedTeam(isExpanded ? null : team.id)}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-4 min-w-0">
                              <span className="text-2xl w-10 text-center shrink-0">
                                {overallRank >= 1 && overallRank <= 3 ? medals[overallRank - 1] : `#${overallRank}`}
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="font-semibold truncate">{team.name}</p>
                                  {team.team_code && (
                                    <Badge variant="outline" className="font-mono text-[10px] border-primary/40 text-primary">
                                      {team.team_code}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground truncate">
                                  {team.domains?.name || "No domain"}
                                  {team.college_name ? ` • ${team.college_name}` : ""}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="text-right">
                                {hideScores ? (
                                  <div className="flex items-center gap-1 text-muted-foreground">
                                    <EyeOff className="h-4 w-4" />
                                    <span className="text-xs">Hidden</span>
                                  </div>
                                ) : (
                                  <>
                                    <p className="text-lg font-bold gradient-text">{team.avg_score ?? 0}</p>
                                    <p className="text-xs text-muted-foreground">total score</p>
                                  </>
                                )}
                              </div>
                              {showPhaseBreakdown && (
                                isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />
                              )}
                            </div>
                          </div>
                          {isExpanded && showPhaseBreakdown && (
                            <div className="mt-3 pt-3 border-t border-border/30 grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {team.phase_scores.map((ps: any) => (
                                <div key={ps.phase_name} className="text-center p-2 rounded-lg bg-background/30">
                                  <p className="text-xs text-muted-foreground">{ps.phase_name}</p>
                                  <p className="text-sm font-semibold">{ps.score}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </DashboardLayout>
  );
}
