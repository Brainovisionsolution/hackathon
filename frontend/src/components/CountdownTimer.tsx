import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Clock } from "lucide-react";

interface CountdownTimerProps {
  targetDate: string;
  label?: string;
  compact?: boolean;
}

function getTimeLeft(target: string) {
  const diff = new Date(target).getTime() - Date.now();
  if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true, totalMs: 0 };
  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / (1000 * 60)) % 60),
    seconds: Math.floor((diff / 1000) % 60),
    expired: false,
    totalMs: diff,
  };
}

export function CountdownTimer({ targetDate, label, compact }: CountdownTimerProps) {
  const [time, setTime] = useState(getTimeLeft(targetDate));

  useEffect(() => {
    const interval = setInterval(() => setTime(getTimeLeft(targetDate)), 1000);
    return () => clearInterval(interval);
  }, [targetDate]);

  const isUrgent = time.totalMs > 0 && time.totalMs < 10 * 60 * 1000;

  if (compact) {
    return (
      <div className={`flex items-center gap-1.5 text-xs font-mono ${isUrgent ? "text-destructive animate-pulse" : "text-muted-foreground"}`}>
        <Clock className="h-3 w-3" />
        {time.expired ? (
          <span>Expired</span>
        ) : (
          <span>
            {time.days > 0 && `${time.days}d `}
            {String(time.hours).padStart(2, "0")}:{String(time.minutes).padStart(2, "0")}:{String(time.seconds).padStart(2, "0")}
          </span>
        )}
      </div>
    );
  }

  const blocks = [
    { value: time.days, label: "Days" },
    { value: time.hours, label: "Hours" },
    { value: time.minutes, label: "Min" },
    { value: time.seconds, label: "Sec" },
  ];

  return (
    <div className="space-y-2">
      {label && <p className="text-xs text-muted-foreground font-medium">{label}</p>}
      {time.expired ? (
        <p className="text-sm font-medium text-destructive">Time's up!</p>
      ) : (
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          {blocks.map((b) => (
            <motion.div
              key={b.label}
              className={`flex flex-col items-center justify-center rounded-xl px-2 sm:px-3 py-1.5 sm:py-2 min-w-[44px] sm:min-w-[52px] ${
                isUrgent
                  ? "bg-destructive/10 border border-destructive/30"
                  : "bg-background/40 border border-border/30"
              }`}
              animate={isUrgent ? { scale: [1, 1.02, 1] } : {}}
              transition={{ repeat: Infinity, duration: 1 }}
            >
              <span className={`text-base sm:text-lg font-bold font-mono ${isUrgent ? "text-destructive" : "gradient-text"}`}>
                {String(b.value).padStart(2, "0")}
              </span>
              <span className="text-[10px] text-muted-foreground">{b.label}</span>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
