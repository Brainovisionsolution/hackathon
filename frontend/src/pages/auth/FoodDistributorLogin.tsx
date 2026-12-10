import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, KeyRound, UtensilsCrossed } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { PublicHeader, PUBLIC_BRAND_NAME } from "@/components/layout/PublicHeader";
import { toast } from "sonner";
import logo from "@/assets/logo.png";

export default function FoodDistributorLogin() {
  const [email, setEmail] = useState("");
  const [distributorCode, setDistributorCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { user, role, loading, foodDistributorSignIn } = useAuth();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (user) {
    if (role === "food_distributor") return <Navigate to="/food-distributor" replace />;
    if (role === "admin") return <Navigate to="/admin" replace />;
    if (role === "organizer") return <Navigate to="/organizer" replace />;
    if (role === "jury") return <Navigate to="/jury" replace />;
    return <Navigate to="/student" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !distributorCode.trim()) {
      toast.error("Please enter both your email ID and distributor code.");
      return;
    }
    setSubmitting(true);
    const { error } = await foodDistributorSignIn(email.trim(), distributorCode.trim().toUpperCase());
    setSubmitting(false);
    if (error) {
      toast.error(error.message || "Invalid email or distributor code");
      return;
    }
    toast.success("Signed in as Food Distributor!");
    navigate("/food-distributor", { replace: true });
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <PublicHeader variant="auth" activeAuthPage="login" />
      <div className="flex-1 flex items-center justify-center p-4 py-10">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md">
          <div className="text-center mb-6">
            <img src={logo} alt={PUBLIC_BRAND_NAME} className="h-14 w-14 rounded-2xl object-contain mx-auto mb-4" />
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-medium mb-3">
              <UtensilsCrossed className="h-3.5 w-3.5" /> Food Counter & QR Portal
            </div>
            <h1 className="text-2xl font-bold gradient-text">Food Distributor Sign In</h1>
            <p className="text-muted-foreground text-sm mt-1">
              Sign in with your Email ID and Distributor Code (e.g. FD0001)
            </p>
          </div>

          <Card className="glass-card border-emerald-500/20">
            <CardContent className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="fd-login-email">Email ID</Label>
                  <Input
                    id="fd-login-email"
                    type="email"
                    placeholder="food@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-background/50 border-border/50 rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="fd-login-code">Distributor Code</Label>
                  <Input
                    id="fd-login-code"
                    placeholder="FD0001"
                    maxLength={10}
                    value={distributorCode}
                    onChange={(e) => setDistributorCode(e.target.value.toUpperCase())}
                    className="bg-background/50 border-border/50 rounded-xl font-mono uppercase tracking-widest"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-gradient-to-r from-emerald-600 to-primary hover:opacity-90 text-white rounded-xl gap-2"
                >
                  <KeyRound className="h-4 w-4" />
                  {submitting ? "Verifying Code..." : "Sign In as Food Distributor"}
                </Button>
                <div className="flex items-center justify-between text-sm text-muted-foreground pt-1">
                  <Link to="/" className="inline-flex items-center gap-1 hover:text-foreground transition-colors">
                    <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
                  </Link>
                  <Link to="/login" className="text-primary hover:underline">
                    Student / Jury Login
                  </Link>
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
