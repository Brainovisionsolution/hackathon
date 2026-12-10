import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { fetchApi } from "@/integrations/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Users, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";

type InviteState = "loading" | "valid" | "expired" | "already_member" | "joined" | "error" | "not_found" | "not_student" | "team_full";

export default function JoinTeam() {
  const { token } = useParams<{ token: string }>();
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState<InviteState>("loading");
  const [teamName, setTeamName] = useState("");
  const [domainName, setDomainName] = useState("");
  const [joining, setJoining] = useState(false);
  const [collegeName, setCollegeName] = useState("");
  const [phone, setPhone] = useState("");
  const [department, setDepartment] = useState("");
  const [email, setEmail] = useState("");
  const [countryCode, setCountryCode] = useState("+91");
  const [teamCapacity, setTeamCapacity] = useState({ current: 0, max: 4 });
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [user?.email, email]);

  useEffect(() => {
    if (!token || !user) return;

    if (role !== "student") {
      setState("not_student");
      return;
    }

    const checkInvite = async () => {
      try {
        const invite = await fetchApi(`/team-invites/${token}`);
        
        setTeamName(invite.team_name || "Unknown Team");
        setDomainName(invite.domain_name || "");
        
        const maxSize = invite.max_team_size ?? 4;
        const currentCount = invite.member_count || 0;
        setTeamCapacity({ current: currentCount, max: maxSize });

        if (currentCount >= maxSize) {
          setState("team_full");
          return;
        }

        setState("valid");
      } catch (err: any) {
        const msg = (err.message || "").toLowerCase();
        setErrorMsg(err.message);
        if (msg.includes("expired") || msg.includes("410")) {
          setState("expired");
        } else if (msg.includes("not found") || msg.includes("404")) {
          setState("not_found");
        } else {
          setState("error");
        }
      }
    };

    checkInvite();
  }, [token, user, role]);

  const handleJoin = async () => {
    if (!token || !user) return;
    if (!collegeName.trim() || !phone.trim() || !department.trim() || !email.trim() || !countryCode.trim()) {
      toast.error("Please fill all required details.");
      return;
    }
    setJoining(true);
    try {
      const invite = await fetchApi(`/team-invites/${token}`);
      
      await fetchApi("/teams/join", {
        method: "POST",
        body: JSON.stringify({
          team_id: invite.team_id,
          invite_token: token,
          college_name: collegeName.trim(),
          phone: phone.trim(),
          department: department.trim(),
          email: email.trim(),
          country_code: countryCode.trim(),
        })
      });

      setState("joined");
      toast.success("You've joined the team! 🎉");
    } catch (err: any) {
      const msg = (err.message || "").toLowerCase();
      toast.error(err.message);
      if (msg.includes("already a member")) {
        setState("already_member");
      } else if (msg.includes("full")) {
        setState("team_full");
      } else if (msg.includes("expired")) {
        setState("expired");
      } else if (state !== "team_full") {
        setState("error");
      }
    } finally {
      setJoining(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="glass-card w-full max-w-md text-center">
          <CardContent className="p-8 space-y-4">
            <Users className="h-12 w-12 text-primary mx-auto" />
            <h2 className="text-xl font-bold">Team Invite</h2>
            <p className="text-muted-foreground text-sm">You need to sign in to accept this invitation.</p>
            <Button onClick={() => navigate(`/login?redirect=/join/${token}`)} className="bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
              Sign In
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="glass-card w-full max-w-md">
        <CardHeader className="text-center pb-2">
          <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-primary to-neon-blue flex items-center justify-center mx-auto mb-3">
            <Users className="h-7 w-7 text-primary-foreground" />
          </div>
          <CardTitle className="text-xl">Team Invite</CardTitle>
        </CardHeader>
        <CardContent className="text-center space-y-4">
          {state === "loading" && (
            <div className="py-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
              <p className="text-sm text-muted-foreground mt-2">Checking invite...</p>
            </div>
          )}

          {state === "valid" && (
            <>
              <p className="text-muted-foreground text-sm">You've been invited to join:</p>
              <div className="p-4 rounded-xl bg-background/30 border border-border/30">
                <h3 className="text-lg font-bold">{teamName}</h3>
                {domainName && <Badge variant="outline" className="mt-1">{domainName}</Badge>}
                <p className="text-xs text-muted-foreground mt-2">{teamCapacity.current}/{teamCapacity.max} members</p>
              </div>
              
              <div className="text-left space-y-3">
                <div className="space-y-1">
                  <Label>Email *</Label>
                  <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" className="bg-background/50 border-border/50" />
                </div>
                <div className="space-y-1">
                  <Label>College Name *</Label>
                  <Input value={collegeName} onChange={(e) => setCollegeName(e.target.value)} placeholder="Your college" className="bg-background/50 border-border/50" />
                </div>
                <div className="space-y-1">
                  <Label>Phone *</Label>
                  <div className="flex gap-2">
                    <Input value={countryCode} onChange={(e) => setCountryCode(e.target.value)} placeholder="+91" className="w-20 bg-background/50 border-border/50" />
                    <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone number" className="flex-1 bg-background/50 border-border/50" />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Department *</Label>
                  <Input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="e.g. Computer Science" className="bg-background/50 border-border/50" />
                </div>
              </div>

              <Button
                onClick={handleJoin}
                disabled={joining}
                className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
              >
                {joining ? <><Loader2 className="h-4 w-4 animate-spin" /> Joining...</> : "Accept & Join Team"}
              </Button>
            </>
          )}

          {state === "joined" && (
            <div className="space-y-3">
              <CheckCircle className="h-12 w-12 text-primary mx-auto" />
              <p className="font-medium">You've joined {teamName}!</p>
              <Button onClick={() => navigate("/student/team")} variant="outline" className="rounded-xl">
                Go to My Team
              </Button>
            </div>
          )}

          {state === "already_member" && (
            <div className="space-y-3">
              <CheckCircle className="h-12 w-12 text-primary mx-auto" />
              <p className="font-medium">You're already a member of {teamName}.</p>
              <Button onClick={() => navigate("/student/team")} variant="outline" className="rounded-xl">
                Go to My Team
              </Button>
            </div>
          )}

          {state === "team_full" && (
            <div className="space-y-3">
              <XCircle className="h-12 w-12 text-destructive mx-auto" />
              <p className="font-medium">This team is full ({teamCapacity.max}/{teamCapacity.max} members).</p>
              <p className="text-sm text-muted-foreground">Contact the team leader to make room.</p>
            </div>
          )}

          {state === "expired" && (
            <div className="space-y-3">
              <XCircle className="h-12 w-12 text-destructive mx-auto" />
              <p className="font-medium">This invite has expired.</p>
              <p className="text-sm text-muted-foreground">Ask your team leader to generate a new invite link.</p>
            </div>
          )}

          {state === "not_found" && (
            <div className="space-y-3">
              <XCircle className="h-12 w-12 text-destructive mx-auto" />
              <p className="font-medium">Invite not found or no longer active.</p>
              <p className="text-sm text-muted-foreground">The link may have been deactivated or doesn't exist.</p>
            </div>
          )}

          {state === "not_student" && (
            <div className="space-y-3">
              <XCircle className="h-12 w-12 text-muted-foreground mx-auto" />
              <p className="font-medium">Only students can join teams.</p>
              <p className="text-sm text-muted-foreground">You're signed in as {role}. Switch to a student account to join.</p>
            </div>
          )}

          {state === "error" && (
            <div className="space-y-3">
              <XCircle className="h-12 w-12 text-destructive mx-auto" />
              <p className="font-medium">Something went wrong.</p>
              {errorMsg && <p className="text-xs text-destructive/70 px-4">{errorMsg}</p>}
              <Button onClick={() => window.location.reload()} variant="outline" className="rounded-xl">
                Try Again
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
