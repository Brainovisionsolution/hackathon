import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Zap, Calendar, Send, Plus, XCircle, Users } from "lucide-react";
import { motion } from "framer-motion";
import { useHackathons, useMyJoinRequests, useCreateJoinRequest, useCancelJoinRequest, useMyTeam, useDomains, useCreateTeam } from "@/hooks/useData";
import { toast } from "sonner";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";

export default function StudentHackathons() {
  const { data: hackathons, isLoading } = useHackathons();
  const { data: myRequests } = useMyJoinRequests();
  const { data: myTeam } = useMyTeam();
  const createRequest = useCreateJoinRequest();
  const cancelRequest = useCancelJoinRequest();
  const { user } = useAuth();
  const qc = useQueryClient();
  const createTeam = useCreateTeam();

  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [selectedHackathonId, setSelectedHackathonId] = useState("");
  const [teamName, setTeamName] = useState("");
  const [domainId, setDomainId] = useState("");
  const [creating, setCreating] = useState(false);

  const { data: domains } = useDomains(selectedHackathonId || undefined);

  const selectedHackathon = hackathons?.find((h) => h.id === selectedHackathonId);
  const maxTeamSize = selectedHackathon?.max_team_size ?? 4;

  const getRequest = (hackathonId: string) => {
    return myRequests?.find((r) => r.hackathon_id === hackathonId);
  };

  const getRequestStatus = (hackathonId: string) => {
    return getRequest(hackathonId)?.status;
  };

  const isInTeamForHackathon = (hackathonId: string) => {
    return myTeam?.allTeams?.some((m: any) => m.teams?.hackathon_id === hackathonId) ?? false;
  };

  const handleRequestJoin = async (hackathonId: string) => {
    try {
      await createRequest.mutateAsync(hackathonId);
      toast.success("Join request sent! Waiting for admin approval.");
    } catch (err: any) {
      if (err.message?.includes("duplicate")) {
        toast.error("You've already requested to join this hackathon.");
      } else {
        toast.error(err.message);
      }
    }
  };

  const handleCancelRequest = async (hackathonId: string) => {
    const req = getRequest(hackathonId);
    if (!req) return;
    try {
      await cancelRequest.mutateAsync(req.id);
      toast.success("Join request cancelled.");
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateTeam = async () => {
    if (!teamName.trim()) return toast.error("Team name is required");
    if (!selectedHackathonId) return;
    
    // Require domain if domains exist
    if (domains && domains.length > 0 && !domainId) {
      return toast.error("Please select a domain for your team");
    }

    setCreating(true);
    try {
      await createTeam.mutateAsync({
        name: teamName.trim(),
        hackathon_id: selectedHackathonId,
        domain_id: domainId || null,
      });

      toast.success("Team created! You're now the team leader.");
      setCreateTeamOpen(false);
      setTeamName("");
      setDomainId("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-2xl font-bold">Hackathons</h1>
          <p className="text-muted-foreground text-sm">Browse active hackathons and request to join.</p>
        </motion.div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !hackathons || hackathons.filter((h) => h.is_active).length === 0 ? (
          <Card className="glass-card p-8 text-center">
            <p className="text-muted-foreground">No active hackathons available right now.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {hackathons.filter((h) => h.is_active).map((h, i) => {
              const status = getRequestStatus(h.id);
              const inTeam = isInTeamForHackathon(h.id);
              return (
                <motion.div key={h.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                  <Card className="glass-card-hover">
                    <CardHeader className="flex flex-row items-start justify-between pb-2">
                      <div className="flex items-center gap-3">
                        <Zap className="h-5 w-5 text-primary" />
                        <CardTitle className="text-lg">{h.name}</CardTitle>
                      </div>
                      <Badge variant="outline" className="status-completed">Active</Badge>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {h.description && <p className="text-sm text-muted-foreground">{h.description}</p>}
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {(h.start_date || h.end_date) && (
                          <div className="flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {h.start_date && new Date(h.start_date).toLocaleDateString()}
                            {h.start_date && h.end_date && " — "}
                            {h.end_date && new Date(h.end_date).toLocaleDateString()}
                          </div>
                        )}
                        <div className="flex items-center gap-1">
                          <Users className="h-3 w-3" />
                          Max {h.max_team_size} per team
                        </div>
                      </div>
                      <div className="pt-2">
                        {inTeam ? (
                          <Badge className="status-completed">In Team</Badge>
                        ) : status === "approved" ? (
                          <div className="flex flex-col gap-2">
                            <Badge className="status-completed w-fit">Approved</Badge>
                            <Button
                              size="sm"
                              onClick={() => { setSelectedHackathonId(h.id); setCreateTeamOpen(true); }}
                              className="w-fit bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                            >
                              <Plus className="h-3 w-3" /> Create Team
                            </Button>
                          </div>
                        ) : status === "pending" ? (
                          <div className="flex flex-col gap-2">
                            <Badge className="status-pending w-fit">Request Pending Admin Approval</Badge>
                            <Button
                              size="sm"
                              variant="outline"
                              className="w-fit h-9 text-xs text-destructive border-destructive/30 hover:bg-destructive/20 gap-1"
                              onClick={() => handleCancelRequest(h.id)}
                              disabled={cancelRequest.isPending}
                            >
                              <XCircle className="h-3 w-3" /> Cancel Request
                            </Button>
                          </div>
                        ) : status === "rejected" ? (
                          <div className="flex flex-col gap-2">
                            <div>
                              <Badge variant="outline" className="bg-destructive/20 text-destructive border-destructive/30">Rejected</Badge>
                              {(() => {
                                const req = getRequest(h.id);
                                return (req as any)?.rejection_reason ? (
                                  <p className="text-xs text-destructive mt-1">{(req as any).rejection_reason}</p>
                                ) : null;
                              })()}
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                onClick={async () => {
                                  await handleCancelRequest(h.id);
                                  setTimeout(() => handleRequestJoin(h.id), 500);
                                }}
                                disabled={cancelRequest.isPending || createRequest.isPending}
                                className="h-7 text-xs bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-1"
                              >
                                <Send className="h-3 w-3" /> Re-request
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => handleRequestJoin(h.id)}
                            disabled={createRequest.isPending}
                            className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
                          >
                            <Send className="h-3 w-3" /> Request to Join
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={createTeamOpen} onOpenChange={setCreateTeamOpen}>
        <DialogContent className="glass-card">
          <DialogHeader>
            <DialogTitle>Create Your Team</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Team Name</Label>
              <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="Team Alpha" className="bg-background/50 border-border/50" />
            </div>
            <div className="space-y-2">
              <Label>Domain {domains && domains.length > 0 ? "(required)" : "(optional)"}</Label>
              <Select value={domainId} onValueChange={setDomainId}>
                <SelectTrigger className="bg-background/50 border-border/50">
                  <SelectValue placeholder="Select domain" />
                </SelectTrigger>
                <SelectContent className="glass-card">
                  {(domains || []).map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">
              Max team size: {maxTeamSize} members
            </p>
            <Button onClick={handleCreateTeam} disabled={creating} className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
              {creating ? "Creating..." : "Create Team"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
