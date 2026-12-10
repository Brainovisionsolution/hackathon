import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Users, Crown, UserPlus, Trash2, Copy, Check, Link2, XCircle } from "lucide-react";
import { motion } from "framer-motion";
import { useState, useEffect } from "react";
import { useMyTeam, useHackathons, useAddTeamMember, useRemoveTeamMember, useCreateInviteLink, useHackathon } from "@/hooks/useData";
import { fetchApi } from "@/integrations/api";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function StudentTeam() {
  const [selectedHackathonId, setSelectedHackathonId] = useState<string | undefined>();
  const { data: myTeam, isLoading } = useMyTeam(selectedHackathonId);
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: hackathons } = useHackathons();
  
  const addMember = useAddTeamMember();
  const removeMember = useRemoveTeamMember();
  const createInvite = useCreateInviteLink();

  const allTeams = myTeam?.allTeams || [];
  const teamData = myTeam?.teams;
  const members = myTeam?.members || [];
  const isLeader = myTeam?.is_leader ?? false;

  const { data: hackathonDetail } = useHackathon(teamData?.hackathon_id);

  const studentHackathonIds: string[] = Array.from(
    new Set<string>(allTeams.map((m: any) => m.teams?.hackathon_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))
  );
  const hasMultipleHackathons = studentHackathonIds.length > 1;

  useEffect(() => {
    if (!selectedHackathonId && studentHackathonIds.length > 0) {
      setSelectedHackathonId(studentHackathonIds[0]);
    }
  }, [allTeams, selectedHackathonId, studentHackathonIds]);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviting, setInviting] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false);
  const [generatingLink, setGeneratingLink] = useState(false);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [maxTeamSize, setMaxTeamSize] = useState(4);

  // Fetch max_team_size from hackathonDetail
  useEffect(() => {
    if (hackathonDetail) {
      setMaxTeamSize(hackathonDetail.max_team_size ?? 4);
    }
  }, [hackathonDetail]);

  const handleGenerateInviteLink = async () => {
    if (!teamData || !user) return;
    setGeneratingLink(true);
    try {
      const { token } = await createInvite.mutateAsync(teamData.id);
      const link = `${window.location.origin}/join/${token}`;
      setInviteLink(link);
      navigator.clipboard.writeText(link);
      setInviteLinkCopied(true);
      setTimeout(() => setInviteLinkCopied(false), 2000);
      toast.success("Invite link generated and copied!");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setGeneratingLink(false);
    }
  };

  const handleDeactivateLink = async () => {
    if (!teamData) return;
    try {
      await fetchApi(`/team-invites/team/${teamData.id}`, { method: "DELETE" });
      setInviteLink(null);
      toast.success("Invite links deactivated.");
    } catch (err: any) {
      toast.error(err.message || "Failed to deactivate invite link");
    }
  };

  const copyInviteLink = () => {
    if (!inviteLink) return;
    navigator.clipboard.writeText(inviteLink);
    setInviteLinkCopied(true);
    toast.success("Invite link copied!");
    setTimeout(() => setInviteLinkCopied(false), 2000);
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim() || !teamData) return;

    if (members.length >= maxTeamSize) {
      toast.error(`Team is full (${maxTeamSize} max members).`);
      return;
    }

    setInviting(true);
    try {
      const query = inviteEmail.trim();
      if (!query) {
        toast.error("Please enter a name to search.");
        setInviting(false);
        return;
      }
      
      // Use local API search
      const results = await fetchApi(`/profiles/search?query=${encodeURIComponent(query)}`);
      
      if (!results || results.length === 0) {
        toast.error("No user found with that name. Ask them to sign up first.");
        return;
      }

      const targetUserId = results[0].user_id;
      const existing = members.find((m: any) => m.user_id === targetUserId);
      if (existing) {
        toast.error("This user is already in your team.");
        return;
      }

      await addMember.mutateAsync({ 
        team_id: teamData.id, 
        user_id: targetUserId, 
        is_leader: false 
      });

      toast.success(`Added ${results[0].full_name} to the team!`);
      setInviteOpen(false);
      setInviteEmail("");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!removeId || !teamData) return;
    try {
      await removeMember.mutateAsync(removeId);
      toast.success("Member removed from team.");
      setRemoveId(null);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const copyTeamId = () => {
    if (!teamData) return;
    navigator.clipboard.writeText((teamData as any).team_code || teamData.id);
    setCopied(true);
    toast.success("Team ID copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLeaveTeam = async () => {
    if (!user || !myTeam) return;
    setLeaving(true);
    try {
      const myMembership = members.find((m: any) => m.user_id === user.id);
      if (!myMembership) throw new Error("Membership not found");
      await removeMember.mutateAsync(myMembership.id);
      toast.success("You have left the team.");
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLeaving(false);
      setLeaveConfirm(false);
    }
  };

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </DashboardLayout>
    );
  }

  if (!teamData) {
    return (
      <DashboardLayout>
        <div className="space-y-6">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <h1 className="text-2xl font-bold">My Team</h1>
            <p className="text-muted-foreground text-sm">Manage your team members.</p>
          </motion.div>
          <Card className="glass-card p-8 text-center">
            <Users className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">You're not part of a team yet.</p>
            <p className="text-sm text-muted-foreground mt-1">Go to Hackathons to create or join a team.</p>
          </Card>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-3xl">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">My Team</h1>
            <p className="text-muted-foreground text-sm">Manage your team members.</p>
            {hasMultipleHackathons && (
              <div className="mt-2 w-full sm:w-64">
                <Select value={selectedHackathonId || ""} onValueChange={setSelectedHackathonId}>
                  <SelectTrigger className="bg-background/50 border-border/50 rounded-xl">
                    <SelectValue placeholder="Select hackathon" />
                  </SelectTrigger>
                  <SelectContent className="glass-card">
                    {studentHackathonIds.map((hId) => {
                      const h = hackathons?.find((hack) => hack.id === hId);
                      return <SelectItem key={hId} value={hId}>{h?.name || hId}</SelectItem>;
                    })}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          {isLeader && (
            <Button
              onClick={() => setInviteOpen(true)}
              disabled={members.length >= maxTeamSize}
              className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
            >
              <UserPlus className="h-4 w-4" /> Add Member
            </Button>
          )}
          {!isLeader && myTeam && (
            <Button
              variant="outline"
              onClick={() => setLeaveConfirm(true)}
              className="text-destructive border-destructive/30 hover:bg-destructive/10 rounded-xl gap-2"
            >
              Leave Team
            </Button>
          )}
        </motion.div>

        {/* Team Info Card */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
          <Card className="glass-card">
            <CardHeader className="flex flex-row items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary to-neon-blue flex items-center justify-center">
                  <Users className="h-5 w-5 text-primary-foreground" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-lg">{teamData.name}</CardTitle>
                    {(teamData as any)?.team_code && (
                      <Badge variant="outline" className="font-mono text-xs border-primary/40 text-primary bg-primary/10">
                        {(teamData as any).team_code}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {(teamData as any)?.domain_name || (teamData as any)?.domains?.name || "No domain"} • {members.length}/{maxTeamSize} members
                  </p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={copyTeamId} className="gap-2 text-xs text-muted-foreground">
                {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copied ? "Copied" : "Copy ID"}
              </Button>
            </CardHeader>
          </Card>
        </motion.div>

        {/* Invite Link Card (leader only) */}
        {isLeader && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.075 }}>
            <Card className="glass-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-primary" />
                  Invite Link
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {inviteLink ? (
                  <div className="flex items-center gap-2">
                    <Input value={inviteLink} readOnly className="bg-background/50 border-border/50 text-xs font-mono" />
                    <Button variant="outline" size="icon" onClick={copyInviteLink} className="shrink-0">
                      {inviteLinkCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </Button>
                    <Button variant="ghost" size="icon" onClick={handleDeactivateLink} className="shrink-0 text-destructive hover:bg-destructive/10">
                      <XCircle className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    onClick={handleGenerateInviteLink}
                    disabled={generatingLink}
                    variant="outline"
                    className="gap-2 rounded-xl"
                  >
                    <Link2 className="h-4 w-4" />
                    {generatingLink ? "Generating..." : "Generate Invite Link"}
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">Share this link with students to let them join your team directly. Expires in 7 days.</p>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Members List */}
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
          <Card className="glass-card">
            <CardHeader>
              <CardTitle className="text-lg">Members ({members.length}/{maxTeamSize})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {members.map((member: any, i: number) => {
                const name = member.profiles?.full_name || "Unknown";
                const initials = name.split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase();
                const isSelf = member.user_id === user?.id;
                return (
                  <motion.div
                    key={member.id}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="flex items-center justify-between p-3 rounded-xl bg-background/30 border border-border/30"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar className="h-9 w-9">
                        <AvatarFallback className="bg-primary/10 text-primary text-xs font-medium">
                          {initials}
                        </AvatarFallback>
                      </Avatar>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{name}</span>
                          {isSelf && <Badge variant="outline" className="text-[10px] px-1.5">You</Badge>}
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {member.is_leader && (
                            <Badge className="text-[10px] px-1.5 bg-primary/20 text-primary border-primary/30 gap-1">
                              <Crown className="h-2.5 w-2.5" /> Leader
                            </Badge>
                          )}
                          <span className="text-[10px] text-muted-foreground">
                            Joined {new Date(member.joined_at).toLocaleDateString()}
                          </span>
                          {member.college_name && (
                            <span className="text-[10px] text-muted-foreground">• {member.college_name}</span>
                          )}
                          {member.department && (
                            <span className="text-[10px] text-muted-foreground">• {member.department}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {isLeader && !isSelf && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:bg-destructive/10 h-8 w-8"
                        onClick={() => setRemoveId(member.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </motion.div>
                );
              })}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Add Member Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="glass-card">
          <DialogHeader>
            <DialogTitle>Add Team Member</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Team capacity: {members.length}/{maxTeamSize} members
            </p>
            <div className="space-y-2">
              <Label>Search by Name</Label>
              <Input
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Enter member's full name"
                className="bg-background/50 border-border/50"
              />
              <p className="text-xs text-muted-foreground">
                The user must have signed up first. Search by their registered name.
              </p>
            </div>
            <Button
              onClick={handleInvite}
              disabled={inviting || !inviteEmail.trim() || members.length >= maxTeamSize}
              className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl"
            >
              {inviting ? "Adding..." : members.length >= maxTeamSize ? "Team Full" : "Add to Team"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Remove Member Confirmation */}
      <AlertDialog open={!!removeId} onOpenChange={(open) => !open && setRemoveId(null)}>
        <AlertDialogContent className="glass-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Team Member</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove this member from your team? They will lose access to all team submissions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleRemoveMember} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Leave Team Confirmation */}
      <AlertDialog open={leaveConfirm} onOpenChange={setLeaveConfirm}>
        <AlertDialogContent className="glass-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave Team</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to leave this team? You will lose access to all team submissions and will need to be re-invited.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleLeaveTeam} disabled={leaving} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {leaving ? "Leaving..." : "Leave Team"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}
