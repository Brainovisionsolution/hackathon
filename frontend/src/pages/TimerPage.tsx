import { useState, useEffect } from "react";
import { fetchApi } from "@/integrations/api";
import { motion } from "framer-motion";
import { HackathonScheduleTimeline } from "@/components/HackathonScheduleTimeline";

function parseTimeLeft(targetDate: string) {
  const diff = new Date(targetDate).getTime() - new Date().getTime();
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / 1000 / 60) % 60),
    seconds: Math.floor((diff / 1000) % 60),
  };
}

export default function TimerPage() {
  const [activeHackathon, setActiveHackathon] = useState<any>(null);
  const [activePhase, setActivePhase] = useState<any>(null);
  const [phases, setPhases] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [hackathonTime, setHackathonTime] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const [phaseTime, setPhaseTime] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    let mounted = true;
    const loadTimer = async () => {
      try {
        const data = await fetchApi("/public/timer");
        if (mounted) {
          setActiveHackathon(data.hackathon || null);
          setActivePhase(data.phase || null);
          setPhases(data.phases || []);
        }
      } catch (_) {
        // Ignore transient network errors
      } finally {
        if (mounted) setLoading(false);
      }
    };
    loadTimer();
    const poll = setInterval(loadTimer, 30000);
    return () => {
      mounted = false;
      clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    const updateCountdowns = () => {
      if (activeHackathon?.end_date) setHackathonTime(parseTimeLeft(activeHackathon.end_date));
      if (activePhase?.end_date) setPhaseTime(parseTimeLeft(activePhase.end_date));
    };
    updateCountdowns();
    const timer = setInterval(updateCountdowns, 1000);
    return () => clearInterval(timer);
  }, [activeHackathon, activePhase]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!activeHackathon) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <h1 className="text-2xl text-muted-foreground">No active hackathon at the moment.</h1>
      </div>
    );
  }

  const renderTimerBlock = (label: string, value: number) => (
    <div className="flex flex-col items-center bg-background/50 border border-border/50 p-2.5 sm:p-4 rounded-2xl w-16 sm:w-24 md:w-32">
      <span className="text-2xl sm:text-4xl md:text-6xl font-bold font-mono text-primary">{value.toString().padStart(2, "0")}</span>
      <span className="text-[10px] sm:text-xs md:text-sm text-muted-foreground uppercase tracking-wider mt-1 sm:mt-2">{label}</span>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-primary/10 rounded-full blur-[100px] -z-10" />
      <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-neon-blue/10 rounded-full blur-[100px] -z-10" />

      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.5 }} className="w-full max-w-4xl space-y-8 sm:space-y-12">
        <div className="text-center space-y-3 sm:space-y-4">
          <h1 className="text-3xl sm:text-5xl md:text-7xl font-black bg-gradient-to-r from-primary to-neon-blue bg-clip-text text-transparent break-words">
            {activeHackathon.name}
          </h1>
          <p className="text-base sm:text-xl text-muted-foreground tracking-wide">Global Countdown</p>
        </div>

        {!!activeHackathon.timer_enabled && activeHackathon.end_date && (
          <div className="space-y-4 sm:space-y-6">
            <h2 className="text-center text-base sm:text-xl font-medium text-foreground/80">Hackathon Ends In</h2>
            <div className="flex justify-center gap-2 sm:gap-4 flex-wrap">
              {renderTimerBlock("Days", hackathonTime.days)}
              {renderTimerBlock("Hours", hackathonTime.hours)}
              {renderTimerBlock("Minutes", hackathonTime.minutes)}
              {renderTimerBlock("Seconds", hackathonTime.seconds)}
            </div>
          </div>
        )}

        {activePhase && !!activePhase.timer_enabled && activePhase.end_date && (
          <div className="space-y-6 mt-16 pt-16 border-t border-border/30">
            <h2 className="text-center text-xl font-medium text-foreground/80">
              Phase: <span className="text-primary font-bold">{activePhase.name}</span> Ends In
            </h2>
            <div className="flex justify-center gap-2 sm:gap-4 flex-wrap">
              {renderTimerBlock("Days", phaseTime.days)}
              {renderTimerBlock("Hours", phaseTime.hours)}
              {renderTimerBlock("Minutes", phaseTime.minutes)}
              {renderTimerBlock("Seconds", phaseTime.seconds)}
            </div>
          </div>
        )}

        {phases.length > 0 && (
          <div className="pt-8">
            <HackathonScheduleTimeline phases={phases} title={`${activeHackathon.name} Schedule`} compact />
          </div>
        )}
      </motion.div>
    </div>
  );
}
