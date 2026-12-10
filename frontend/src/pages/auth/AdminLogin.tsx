import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ShieldCheck, Lock } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import logo from "@/assets/logo.png";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { user, role, loading, adminSignIn } = useAuth();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (user) {
    if (role === "admin") return <Navigate to="/admin" replace />;
    if (role === "jury") return <Navigate to="/jury" replace />;
    return <Navigate to="/student" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Please enter admin email and password");
      return;
    }
    setSubmitting(true);
    const { error } = await adminSignIn(email.trim(), password);
    setSubmitting(false);
    if (error) {
      toast.error(error.message || "Admin authentication failed");
      return;
    }
    toast.success("Welcome to the Admin Console");
    navigate("/admin", { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4 relative overflow-x-clip">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-background to-neon-blue/5 pointer-events-none" />
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md relative z-10"
      >
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-primary/10 border border-primary/30 mb-4">
            <img src={logo} alt="Brain-O-HackManager" className="h-10 w-10 rounded-xl object-contain" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-medium mb-3">
            <ShieldCheck className="h-3.5 w-3.5" /> Restricted Admin Portal
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Admin Console Sign In</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Authorized Brainovision administrators only
          </p>
        </div>

        <Card className="glass-card border-primary/20 shadow-2xl">
          <CardContent className="p-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="admin-email">Admin Email</Label>
                <Input
                  id="admin-email"
                  type="email"
                  autoComplete="username"
                  placeholder="admin@domain.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="bg-background/50 border-border/50 rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="admin-password">Password</Label>
                <PasswordInput
                  id="admin-password"
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-background/50 border-border/50 rounded-xl"
                />
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl gap-2"
              >
                <Lock className="h-4 w-4" />
                {submitting ? "Verifying..." : "Sign In to Admin Dashboard"}
              </Button>

              <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-primary">Sample Admin Credentials</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[11px] rounded-lg"
                    onClick={() => {
                      setEmail("it@brainovision.in");
                      setPassword("Admin@0987");
                    }}
                  >
                    Fill Credentials
                  </Button>
                </div>
                <p className="text-muted-foreground font-mono">Email: it@brainovision.in</p>
                <p className="text-muted-foreground font-mono">Password: Admin@0987</p>
              </div>
            </form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
