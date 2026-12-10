import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Zap, Calendar, Users, Trophy, Sparkles, ArrowRight, CheckCircle2,
  Building2, Clock, Award, FileSpreadsheet, ClipboardCheck, MessageSquare,
  ShieldCheck, Send, Layers, Star, Globe, GraduationCap, Rocket, Radio
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import logo from "@/assets/logo.png";
import { PublicHeader, PUBLIC_BRAND_NAME } from "@/components/layout/PublicHeader";

interface PublicHackathon {
  id: string;
  name: string;
  description?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  registration_deadline?: string | null;
  is_active: number;
  max_team_size: number;
  winner_count: number;
  team_count: number;
  phase_count: number;
  domains: string[];
}

const SPECIALTIES = [
  {
    icon: Sparkles,
    title: "All-in-One Student Journey Cockpit",
    desc: "Before, during, and after hackathon command center featuring Vanishing Schedule Mode, live countdowns, inline project submissions, and Discord hub.",
  },
  {
    icon: FileSpreadsheet,
    title: "Excel Schedule Sync & Master Export",
    desc: "Download a structured schedule sheet, edit timings in Excel, and re-upload to sync timelines everywhere—plus 1-click Master Participant Excel exports.",
  },
  {
    icon: ClipboardCheck,
    title: "Direct Booth Visit & Online Jury Scoring",
    desc: "Jury panels can evaluate GitHub/PPT submissions online OR score live during physical table walkthroughs even before any upload exists.",
  },
  {
    icon: Trophy,
    title: "Multi-Round Integrated Leaderboard",
    desc: "Automatically averages multiple jury marks per slot, sums across phases, and supports admin score/rank moderation before publishing.",
  },
  {
    icon: Radio,
    title: "Live Auditorium & Campus Displays",
    desc: "Sync big-screen countdown clocks, active round indicators, and instant campus notifications across auditoriums and team desks.",
  },
  {
    icon: ShieldCheck,
    title: "Single-Flow 6-Step Launch Wizard",
    desc: "Configure an entire campus or national edition in minutes: domains, capacity, Excel slots, rubrics, jury mapping, and public registration links.",
  },
];

const CONDUCT_STAGES = [
  {
    step: "01",
    icon: Rocket,
    title: "Blueprint & Single-Flow Launch",
    desc: "Institutions choose campus, inter-college, or national scale. Admins configure tracks, Excel slot schedules, rubrics, and capacity in one guided 6-step wizard.",
  },
  {
    step: "02",
    icon: Globe,
    title: "Nationwide Discovery & Registration",
    desc: "Public event showcase lets students discover tracks, sign up in seconds, form domain-matched teams, and receive instant join approvals and onboarding packets.",
  },
  {
    step: "03",
    icon: Clock,
    title: "Live 24h–48h Command Center",
    desc: "During the sprint, students follow Vanishing Schedule Mode, sync with auditorium countdown screens, access rulebooks/templates, and collaborate in Discord.",
  },
  {
    step: "04",
    icon: Award,
    title: "Multi-Jury Walkthroughs & Podium",
    desc: "Evaluators score live table demos or online deliverables per phase. Multi-jury averages feed a moderated leaderboard and instant PDF/Excel certificates & reports.",
  },
];

const COLLEGE_BENEFITS = [
  "Conduct seamless Campus, Inter-College, or National-Level Hackathons for 50 to 5,000+ participants",
  "Zero spreadsheet chaos with automated team allocation, bulk Excel participant onboarding, and schedule sync",
  "Full Master Data Excel downloads (domains, colleges, team rosters, round marks, and submission links) for accreditation",
  "Elevate NAAC / NIRF innovation footprints, sponsor visibility, and industry-academia jury collaboration",
  "Complete admin control over phase timers, leaderboard visibility, and manual score/ranking moderation",
];

const STUDENT_BENEFITS = [
  "One unified student dashboard covering pre-event onboarding, live hacking sprints, and post-event results",
  "Vanishing Schedule Mode automatically clears finished rounds so your focus stays on the next deadline",
  "Access official rulebooks, PPT templates, live announcements, and team Discord channels without leaving the app",
  "Transparent multi-round evaluation where jury can assess live booth prototypes or online submissions",
  "Compete at national scale, build real-world AI/Web3/IoT prototypes, and earn verified leaderboard recognition",
];

const GALLERY_HIGHLIGHTS = [
  {
    title: "National AI & Deep-Tech Grand Finale",
    tag: "National Level",
    metric: "150+ Teams • Multi-Campus",
    gradient: "from-violet-600/35 via-primary/25 to-cyan-500/25",
    caption: "Multi-state student squads shipping production AI agents, cloud architectures, and live demos under 36-hour sprints.",
  },
  {
    title: "Live Jury Table & Hardware Walkthroughs",
    tag: "On-Site Evaluation",
    metric: "Zero-Delay Scoring",
    gradient: "from-cyan-500/30 via-blue-500/25 to-indigo-600/30",
    caption: "Industry mentors and jury members inspect IoT rigs, mobile prototypes, and live codebases right at team tables.",
  },
  {
    title: "Auditorium Countdowns & Podium Reveals",
    tag: "Campus Championship",
    metric: "Integrated Leaderboard",
    gradient: "from-amber-500/25 via-rose-500/20 to-purple-600/25",
    caption: "Synced auditorium timers, cross-round weighted averages, and official PDF winner certificates published in one click.",
  },
];

export default function LandingPage() {
  const { user, role, signIn, signUp } = useAuth();
  const navigate = useNavigate();

  const [hackathons, setHackathons] = useState<PublicHackathon[]>([]);
  const [stats, setStats] = useState({ total_hackathons: 0, active_hackathons: 0, total_teams: 0, total_students: 0 });
  const [loadingData, setLoadingData] = useState(true);
  const [filter, setFilter] = useState<"all" | "active">("all");

  // Join Hackathon modal state
  const [joinTarget, setJoinTarget] = useState<PublicHackathon | null>(null);
  const [authTab, setAuthTab] = useState<"signup" | "login">("signup");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // College Inquiry form state
  const [collegeName, setCollegeName] = useState("");
  const [contactName, setContactName] = useState("");
  const [collegeEmail, setCollegeEmail] = useState("");
  const [collegePhone, setCollegePhone] = useState("");
  const [proposedTitle, setProposedTitle] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [expectedParticipants, setExpectedParticipants] = useState("150");
  const [domainsInterest, setDomainsInterest] = useState("");
  const [inquiryMessage, setInquiryMessage] = useState("");
  const [submittingInquiry, setSubmittingInquiry] = useState(false);
  const [inquirySent, setInquirySent] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetchApi("/public/landing")
      .then((data) => {
        if (!mounted) return;
        setHackathons(data.hackathons || []);
        if (data.stats) setStats(data.stats);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingData(false);
      });
    return () => { mounted = false; };
  }, []);

  const dashboardPath = role === "admin" ? "/admin" : role === "jury" ? "/jury" : "/student";

  const handleJoinClick = async (hack: PublicHackathon) => {
    if (!hack.is_active) {
      toast.info("This hackathon is currently inactive/completed.");
      return;
    }
    if (user) {
      if (role === "student") {
        try {
          await fetchApi("/join-requests", {
            method: "POST",
            body: JSON.stringify({ hackathon_id: hack.id }),
          });
          toast.success(`Join request sent for "${hack.name}"!`);
        } catch (err: any) {
          if (err.message?.includes("duplicate")) {
            toast.info("You already requested to join this hackathon. Opening your dashboard...");
          } else {
            toast.error(err.message);
          }
        }
        navigate("/student");
      } else {
        navigate(dashboardPath);
      }
      return;
    }
    setJoinTarget(hack);
  };

  const handleModalAuthAndJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinTarget) return;
    if (!email.trim() || !password) return toast.error("Email and password are required");
    if (authTab === "signup" && !fullName.trim()) return toast.error("Full name is required");
    if (authTab === "signup" && password.length < 6) return toast.error("Password must be at least 6 characters");

    setAuthBusy(true);
    try {
      const result =
        authTab === "signup"
          ? await signUp(email.trim(), password, fullName.trim(), "student")
          : await signIn(email.trim(), password);

      if (result.error) {
        toast.error(result.error.message);
        return;
      }

      // Automatically send join request for the chosen hackathon (best-effort for students)
      try {
        await fetchApi("/join-requests", {
          method: "POST",
          body: JSON.stringify({ hackathon_id: joinTarget.id }),
        });
        toast.success(`Welcome! Join request sent for "${joinTarget.name}" 🎉`);
      } catch {
        toast.success(`Signed in! Redirecting to dashboard...`);
      }
      setJoinTarget(null);
      navigate("/");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCollegeInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collegeName.trim() || !contactName.trim() || !collegeEmail.trim() || !proposedTitle.trim()) {
      return toast.error("Please fill in College Name, Coordinator Name, Email, and Hackathon Title.");
    }
    setSubmittingInquiry(true);
    try {
      await fetchApi("/public/college-inquiry", {
        method: "POST",
        body: JSON.stringify({
          college_name: collegeName.trim(),
          contact_name: contactName.trim(),
          email: collegeEmail.trim(),
          phone: collegePhone.trim(),
          proposed_title: proposedTitle.trim(),
          preferred_date: preferredDate || null,
          expected_participants: Number(expectedParticipants) || 100,
          domains_interest: domainsInterest.trim(),
          message: inquiryMessage.trim(),
        }),
      });
      setInquirySent(true);
      toast.success("College hackathon request submitted! Our admin team will review it shortly. 🎉");
      setCollegeName("");
      setContactName("");
      setCollegeEmail("");
      setCollegePhone("");
      setProposedTitle("");
      setPreferredDate("");
      setDomainsInterest("");
      setInquiryMessage("");
    } catch (err: any) {
      toast.error(err.message || "Failed to submit inquiry");
    } finally {
      setSubmittingInquiry(false);
    }
  };

  const visibleHackathons = hackathons.filter((h) => (filter === "active" ? Boolean(h.is_active) : true));

  return (
    <div className="min-h-screen bg-background text-foreground relative overflow-x-hidden">
      {/* Background Glow */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-32 left-1/4 w-[520px] h-[520px] bg-primary/15 rounded-full blur-[120px]" />
        <div className="absolute top-1/2 right-1/6 w-[420px] h-[420px] bg-neon-blue/10 rounded-full blur-[120px]" />
      </div>

      {/* Sticky Public Navbar */}
      <PublicHeader variant="landing" />

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-14">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center max-w-4xl mx-auto space-y-6"
        >
          <Badge variant="outline" className="border-primary/40 text-primary bg-primary/10 px-4 py-1 rounded-full text-xs">
            National-Level & Campus Hackathon Arena • Discover • Compete • Conduct
          </Badge>
          <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-tight">
            Where Bold Builders Shape{" "}
            <span className="gradient-text">National Innovation</span>
          </h1>
          <p className="text-muted-foreground text-base sm:text-lg leading-relaxed max-w-2xl mx-auto">
            Welcome to <strong className="text-foreground">{PUBLIC_BRAND_NAME}</strong> — the next-gen platform where students compete in campus & national-level hackathons from one live cockpit, and colleges conduct large-scale innovation events effortlessly.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a href="#hackathons">
              <Button size="lg" className="bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-2">
                <Zap className="h-4 w-4" /> Explore & Join Hackathons
              </Button>
            </a>
            <a href="#host">
              <Button size="lg" variant="outline" className="rounded-xl gap-2 border-primary/40 hover:bg-primary/10">
                <Building2 className="h-4 w-4 text-primary" /> Conduct National / College Event
              </Button>
            </a>
            <Link to="/timer">
              <Button size="lg" variant="ghost" className="rounded-xl gap-2">
                <Clock className="h-4 w-4" /> Live Countdown
              </Button>
            </Link>
          </div>
        </motion.div>

        {/* Live Platform Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-12">
          {[
            { label: "Hackathons Powered", value: stats.total_hackathons, icon: Zap },
            { label: "Active Editions", value: stats.active_hackathons, icon: Sparkles },
            { label: "Competing Teams", value: stats.total_teams, icon: Users },
            { label: "Student Innovators", value: stats.total_students, icon: Trophy },
          ].map((item, i) => (
            <motion.div key={item.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.05 }}>
              <Card className="glass-card text-center">
                <CardContent className="p-5 space-y-1">
                  <item.icon className="h-5 w-5 text-primary mx-auto mb-1" />
                  <p className="text-3xl font-extrabold gradient-text">{item.value}</p>
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Live & Upcoming Hackathons Section */}
      <section id="hackathons" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold">Explore Hackathons</h2>
            <p className="text-sm text-muted-foreground">Browse active events, inspect tracks, and sign up or log in to join right away.</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant={filter === "all" ? "default" : "outline"} onClick={() => setFilter("all")} className="rounded-xl">
              All ({hackathons.length})
            </Button>
            <Button size="sm" variant={filter === "active" ? "default" : "outline"} onClick={() => setFilter("active")} className="rounded-xl">
              Active ({hackathons.filter((h) => h.is_active).length})
            </Button>
          </div>
        </div>

        {loadingData ? (
          <div className="flex justify-center py-12">
            <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : visibleHackathons.length === 0 ? (
          <Card className="glass-card p-10 text-center">
            <p className="text-muted-foreground">No hackathons listed yet. Colleges can submit a hosting request below!</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleHackathons.map((hack, idx) => (
              <motion.div key={hack.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: idx * 0.04 }}>
                <Card className="glass-card-hover h-full flex flex-col justify-between">
                  <CardHeader className="space-y-2 pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="h-9 w-9 rounded-xl bg-primary/15 flex items-center justify-center shrink-0">
                          <Zap className="h-4 w-4 text-primary" />
                        </div>
                        <CardTitle className="text-lg leading-snug">{hack.name}</CardTitle>
                      </div>
                      <Badge variant="outline" className={hack.is_active ? "status-completed shrink-0" : "status-pending shrink-0"}>
                        {hack.is_active ? "Active" : "Completed"}
                      </Badge>
                    </div>
                    {hack.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{hack.description}</p>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-1.5 text-xs text-muted-foreground">
                      {(hack.start_date || hack.end_date) && (
                        <div className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span>
                            {hack.start_date ? new Date(hack.start_date).toLocaleDateString() : "TBD"}
                            {hack.end_date ? ` – ${new Date(hack.end_date).toLocaleDateString()}` : ""}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-primary" /> {hack.team_count} teams • Max {hack.max_team_size}/team
                        </span>
                        <span className="flex items-center gap-1">
                          <Layers className="h-3.5 w-3.5 text-primary" /> {hack.phase_count} slots
                        </span>
                      </div>
                    </div>

                    {hack.domains && hack.domains.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {hack.domains.slice(0, 4).map((d) => (
                          <Badge key={d} variant="outline" className="text-[10px] bg-background/40">{d}</Badge>
                        ))}
                      </div>
                    )}

                    <Button
                      onClick={() => handleJoinClick(hack)}
                      disabled={!hack.is_active}
                      className="w-full rounded-xl gap-2 bg-gradient-to-r from-primary to-neon-blue text-primary-foreground hover:opacity-90"
                    >
                      {hack.is_active ? (
                        <>Join Hackathon <ArrowRight className="h-4 w-4" /></>
                      ) : (
                        "Event Completed"
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* How We Conduct National-Level Hackathons */}
      <section id="conduct" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="text-center max-w-3xl mx-auto space-y-2">
          <Badge variant="outline" className="border-primary/40 text-primary bg-primary/10">
            National-Scale Execution Blueprint
          </Badge>
          <h2 className="text-2xl sm:text-3xl font-bold">How We Conduct National &amp; Campus Hackathons</h2>
          <p className="text-sm text-muted-foreground">
            From a single college department sprint to a nationwide multi-campus championship — one cohesive operating system runs every minute cleanly.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {CONDUCT_STAGES.map((stage, i) => (
            <motion.div
              key={stage.step}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.06 }}
            >
              <Card className="glass-card-hover h-full relative overflow-hidden">
                <CardContent className="p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="h-10 w-10 rounded-xl bg-primary/15 flex items-center justify-center">
                      <stage.icon className="h-5 w-5 text-primary" />
                    </div>
                    <span className="text-xs font-mono font-bold text-primary/80 bg-primary/10 px-2.5 py-1 rounded-full">
                      STEP {stage.step}
                    </span>
                  </div>
                  <h3 className="font-semibold text-base">{stage.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{stage.desc}</p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Benefits for Colleges & Students */}
      <section id="benefits" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <Badge variant="outline" className="border-cyan-500/40 text-cyan-400">Dual Value Ecosystem</Badge>
          <h2 className="text-2xl sm:text-3xl font-bold">Benefits for Colleges &amp; Students</h2>
          <p className="text-sm text-muted-foreground">
            Designed so organizing institutions get effortless scale and governance while student builders enjoy a distraction-free hackathon journey.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="glass-card border-primary/25 h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-xl bg-primary/15 flex items-center justify-center">
                  <Building2 className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <Badge variant="outline" className="text-[10px] border-primary/40 text-primary mb-1">For Colleges &amp; Institutions</Badge>
                  <CardTitle className="text-xl">Host National-Grade Hackathons Effortlessly</CardTitle>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {COLLEGE_BENEFITS.map((point, idx) => (
                <div key={idx} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                  <span className="text-muted-foreground leading-relaxed">{point}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card className="glass-card border-cyan-500/25 h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-xl bg-cyan-500/15 flex items-center justify-center">
                  <GraduationCap className="h-5 w-5 text-cyan-400" />
                </div>
                <div>
                  <Badge variant="outline" className="text-[10px] border-cyan-500/40 text-cyan-400 mb-1">For Students &amp; Builders</Badge>
                  <CardTitle className="text-xl">Compete, Ship &amp; Shine from One Cockpit</CardTitle>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {STUDENT_BENEFITS.map((point, idx) => (
                <div key={idx} className="flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-cyan-400 mt-0.5 shrink-0" />
                  <span className="text-muted-foreground leading-relaxed">{point}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Specialties & Highlights */}
      <section id="specialties" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <Badge variant="outline" className="border-primary/40 text-primary">Platform Highlights</Badge>
          <h2 className="text-2xl sm:text-3xl font-bold">Why {PUBLIC_BRAND_NAME}?</h2>
          <p className="text-sm text-muted-foreground">
            Built from real campus and national hackathons to eliminate spreadsheet chaos, delayed evaluations, and fragmented communication.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {SPECIALTIES.map((sp, i) => (
            <motion.div key={sp.title} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }}>
              <Card className="glass-card-hover h-full">
                <CardContent className="p-6 space-y-3">
                  <div className="h-10 w-10 rounded-xl bg-primary/15 flex items-center justify-center">
                    <sp.icon className="h-5 w-5 text-primary" />
                  </div>
                  <h3 className="font-semibold text-base">{sp.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{sp.desc}</p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Hackathons Gallery */}
      <section id="gallery" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <Badge variant="outline" className="border-cyan-500/40 text-cyan-400 mb-2">Showcase & Gallery</Badge>
            <h2 className="text-2xl sm:text-3xl font-bold">Hackathons Gallery & Highlights</h2>
            <p className="text-sm text-muted-foreground">Moments, tracks, and flagship editions powered by our platform.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {GALLERY_HIGHLIGHTS.map((item) => (
            <Card key={item.title} className="glass-card overflow-hidden group">
              <div className={`h-40 bg-gradient-to-br ${item.gradient} p-5 flex flex-col justify-between border-b border-border/30`}>
                <div className="flex items-center justify-between">
                  <Badge className="bg-background/70 text-foreground border-border/50 text-[10px]">{item.tag}</Badge>
                  <Star className="h-4 w-4 text-amber-400" />
                </div>
                <div>
                  <p className="text-xs font-mono text-primary">{item.metric}</p>
                  <h3 className="text-lg font-bold">{item.title}</h3>
                </div>
              </div>
              <CardContent className="p-5">
                <p className="text-xs text-muted-foreground leading-relaxed">{item.caption}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {hackathons.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            {hackathons.slice(0, 4).map((h) => (
              <Card key={h.id} className="glass-card">
                <CardContent className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Award className="h-4 w-4 text-primary shrink-0" />
                    <Badge variant="outline" className="text-[10px]">{h.team_count} Teams</Badge>
                  </div>
                  <p className="font-semibold text-sm truncate">{h.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {h.winner_count} Winner Slots • {h.domains.length || "Open"} Tracks
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Conduct a Hackathon (For Colleges) */}
      <section id="host" className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <Card className="glass-card border-primary/25 overflow-hidden">
          <CardContent className="p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <Badge variant="outline" className="border-primary/40 text-primary bg-primary/10">National &amp; Campus Hosting</Badge>
              <h2 className="text-2xl sm:text-3xl font-bold">Want to Conduct a Hackathon at Your College?</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Run intra-college sprints or full national-level editions for 50 to 5,000+ participants with automated registration, Excel schedule sync, direct jury booth scoring, live auditorium screens, and Master Excel exports.
              </p>
              <div className="space-y-3 pt-2">
                {[
                  "Submit your college or national event proposal & preferred date",
                  "Operations approves & launches your edition via the 6-step Setup Wizard",
                  "Publish join links nationwide, onboard jury panels & go live!",
                ].map((text, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                    <span className="text-muted-foreground">{text}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              {inquirySent ? (
                <div className="p-8 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-3">
                  <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto" />
                  <h3 className="text-xl font-bold">Request Received!</h3>
                  <p className="text-sm text-muted-foreground">
                    Thank you! Our hackathon operations team has been notified and will review your college proposal shortly.
                  </p>
                  <Button variant="outline" onClick={() => setInquirySent(false)} className="rounded-xl">
                    Submit Another Request
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleCollegeInquirySubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs">College / Institution Name *</Label>
                      <Input value={collegeName} onChange={(e) => setCollegeName(e.target.value)} placeholder="e.g. JNTUA College of Engineering" className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Faculty / Student Coordinator *</Label>
                      <Input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Dr. / Prof. / Coordinator Name" className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Official Email *</Label>
                      <Input type="email" value={collegeEmail} onChange={(e) => setCollegeEmail(e.target.value)} placeholder="coordinator@college.edu" className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Phone / WhatsApp</Label>
                      <Input value={collegePhone} onChange={(e) => setCollegePhone(e.target.value)} placeholder="+91 9876543210" className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2 space-y-1.5">
                      <Label className="text-xs">Proposed Hackathon Title *</Label>
                      <Input value={proposedTitle} onChange={(e) => setProposedTitle(e.target.value)} placeholder="e.g. TechNova Hack 2026" className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Expected Participants</Label>
                      <Input type="number" min={10} value={expectedParticipants} onChange={(e) => setExpectedParticipants(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Preferred Date</Label>
                      <Input type="datetime-local" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Tracks / Domains of Interest</Label>
                      <Input value={domainsInterest} onChange={(e) => setDomainsInterest(e.target.value)} placeholder="AI/ML, IoT, Web3, Open Innovation" className="bg-background/50 border-border/50 rounded-xl" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Additional Notes / Requirements</Label>
                    <Textarea value={inquiryMessage} onChange={(e) => setInquiryMessage(e.target.value)} placeholder="Tell us about your event format, duration (12h/24h/36h), or special needs..." className="bg-background/50 border-border/50 rounded-xl min-h-[70px]" />
                  </div>
                  <Button type="submit" disabled={submittingInquiry} className="w-full bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl gap-2">
                    <Send className="h-4 w-4" />
                    {submittingInquiry ? "Submitting Request..." : "Request to Conduct Hackathon"}
                  </Button>
                </form>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Footer */}
      <footer className="border-t border-border/40 mt-10 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <img src={logo} alt={PUBLIC_BRAND_NAME} className="h-6 w-6 rounded-md object-contain" />
            <span>{PUBLIC_BRAND_NAME} — National Innovation &amp; Hackathon Arena</span>
          </div>
          <div className="flex items-center gap-4">
            <a href="#conduct" className="hover:text-foreground">How We Conduct</a>
            <a href="#benefits" className="hover:text-foreground">Benefits</a>
            <Link to="/login" className="hover:text-foreground">Login</Link>
            <Link to="/signup" className="hover:text-foreground">Sign Up</Link>
            <Link to="/timer" className="hover:text-foreground">Live Timer</Link>
          </div>
        </div>
      </footer>

      {/* Quick Join + Login/Signup Dialog */}
      <Dialog open={!!joinTarget} onOpenChange={(open) => !open && setJoinTarget(null)}>
        <DialogContent className="glass-card sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Join {joinTarget?.name}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Create a student account or sign in to immediately send your join request for <strong>{joinTarget?.name}</strong>.
          </p>
          <Tabs value={authTab} onValueChange={(v) => setAuthTab(v as "signup" | "login")}>
            <TabsList className="grid grid-cols-2 w-full">
              <TabsTrigger value="signup">New Student Sign Up</TabsTrigger>
              <TabsTrigger value="login">Existing Account Login</TabsTrigger>
            </TabsList>
            <form onSubmit={handleModalAuthAndJoin} className="space-y-4 pt-4">
              {authTab === "signup" && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Full Name</Label>
                  <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your Full Name" className="bg-background/50 border-border/50 rounded-xl" />
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs">Email</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.edu" className="bg-background/50 border-border/50 rounded-xl" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Password</Label>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="bg-background/50 border-border/50 rounded-xl" />
              </div>
              <Button type="submit" disabled={authBusy} className="w-full bg-gradient-to-r from-primary to-neon-blue text-primary-foreground rounded-xl">
                {authBusy ? "Please wait..." : authTab === "signup" ? "Sign Up & Request to Join" : "Login & Request to Join"}
              </Button>
            </form>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  );
}
