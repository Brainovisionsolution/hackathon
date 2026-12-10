import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EyeOff, ChevronDown, ChevronUp } from "lucide-react";
import { motion } from "framer-motion";
import { useLeaderboard, useHackathons } from "@/hooks/useData";
import { useAuth } from "@/contexts/AuthContext";
import { useState } from "react";

export default function Leaderboard() {
  const { data: hackathons } = useHackathons();
  const { role } = useAuth();
  const [selectedHackathon, setSelectedHackathon] = useState<string>("");
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null);
  const hackathonId = selectedHackathon || hackathons?.[0]?.id;
  const { data: leaderboard, isLoading } = useLeaderboard(hackathonId);
  const currentHackathon = hackathons?.find((h) => h.id === hackathonId);

  const isStudent = role === "student";
  const marksVisible = (currentHackathon as any)?.marks_visible ?? false;
  const phaseScoresVisible = (currentHackathon as any)?.phase_scores_visible ?? false;
  const hideScores = isStudent && !marksVisible;

  const medals = ["🥇", "🥈", "🥉"];
  const winnerCount = currentHackathon?.winner_count || 3;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold">Leaderboard</h1>
            <p className="text-muted-foreground text-sm">Live rankings based on average jury scores.</p>
          </div>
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
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-lg">Rankings{currentHackathon ? ` — ${currentHackathon.name}` : ""}</CardTitle>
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
              ) : (
                <div className="space-y-3">
                  {leaderboard.map((team: any, i: number) => {
                    const isExpanded = expandedTeam === team.id;
                    const showPhaseBreakdown = phaseScoresVisible && !hideScores && team.phase_scores?.length > 0;
                    return (
                      <motion.div
                        key={team.id}
                        initial={{ opacity: 0, x: -12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.15 + i * 0.05 }}
                      >
                        <div
                          className={`p-4 rounded-xl border ${
                            i < winnerCount ? "bg-primary/5 border-primary/20 neon-glow" : "bg-background/30 border-border/30"
                          } ${showPhaseBreakdown ? "cursor-pointer" : ""}`}
                          onClick={() => showPhaseBreakdown && setExpandedTeam(isExpanded ? null : team.id)}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                              <span className="text-xl sm:text-2xl w-8 sm:w-10 text-center shrink-0">{i < 3 ? medals[i] : `#${i + 1}`}</span>
                              <div className="min-w-0">
                                <p className="font-semibold truncate">{team.name}</p>
                                <p className="text-xs text-muted-foreground truncate">{team.domains?.name || "No domain"}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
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
                      </motion.div>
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