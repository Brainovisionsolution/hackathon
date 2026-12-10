import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { ArrowLeft } from "lucide-react";
import logo from "@/assets/logo.png";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchApi } from "@/integrations/api";
import { toast } from "sonner";
import { PublicHeader, PUBLIC_BRAND_NAME } from "@/components/layout/PublicHeader";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return toast.error("Please fill in all fields");
    setLoading(true);
    const { error } = await signIn(email, password);
    if (error) {
      setLoading(false);
      toast.error(error.message);
    } else {
      const hackathonIdParam = searchParams.get("hackathonId");
      if (hackathonIdParam) {
        try {
          await fetchApi("/join-requests", {
            method: "POST",
            body: JSON.stringify({ hackathon_id: hackathonIdParam }),
          });
        } catch { /* ignore if already requested or non-student */ }
      }
      setLoading(false);
      toast.success("Signed in successfully!");
      const redirect = searchParams.get("redirect");
      navigate(redirect || "/");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <PublicHeader variant="auth" activeAuthPage="login" />
      <div className="flex-1 flex items-center justify-center p-4 py-10">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <div className="text-center mb-6">
            <img src={logo} alt={PUBLIC_BRAND_NAME} className="h-14 w-14 rounded-2xl object-contain mx-auto mb-4" />
            <h1 className="text-2xl font-bold gradient-text">{PUBLIC_BRAND_NAME}</h1>
            <p className="text-muted-foreground text-sm mt-1">Sign in with your Email, Team ID, or Jury ID</p>
          </div>

          <Card className="glass-card">
            <CardContent className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>Email, Team ID, or Jury ID</Label>
                  <Input type="text" placeholder="you@example.com, MS26-001, or JURY001" value={email} onChange={(e) => setEmail(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Password</Label>
                    <Link to="/forgot-password" className="text-xs text-primary hover:underline">Forgot password?</Link>
                  </div>
                  <PasswordInput placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="bg-background/50 border-border/50 rounded-xl" />
                </div>
                <Button type="submit" disabled={loading} className="w-full bg-gradient-to-r from-primary to-neon-blue hover:opacity-90 text-primary-foreground rounded-xl">
                  {loading ? "Signing in..." : "Sign In"}
                </Button>
                <div className="flex items-center justify-between text-sm text-muted-foreground pt-1">
                  <Link to="/" className="inline-flex items-center gap-1 hover:text-foreground transition-colors">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
                  </Link>
                  <span>
                    New here?{" "}
                    <Link to="/signup" className="text-primary hover:underline">Sign up</Link>
                  </span>
                </div>
                <div className="pt-2 border-t border-border/40 text-center text-xs text-muted-foreground space-y-1">
                  <div>
                    Event Organizer?{" "}
                    <Link to="/organizer-login" className="text-primary hover:underline font-medium">
                      Sign in with Organizer Code
                    </Link>
                  </div>
                  <div>
                    Food Counter Staff?{" "}
                    <Link to="/food-distributor-login" className="text-emerald-400 hover:underline font-medium">
                      Food Distributor Login
                    </Link>
                  </div>
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );

}