import { CalendarDays, Footprints, HeartPulse, House, Moon, Settings, Stethoscope, Zap } from "@lucide/svelte";

export const NAV = [
  { href: "/", label: "Home", icon: House },
  { href: "/health", label: "Health", icon: Stethoscope },
  { href: "/sleep", label: "Sleep", icon: Moon },
  { href: "/recovery", label: "Recovery", icon: HeartPulse },
  { href: "/strain", label: "Strain", icon: Zap },
  { href: "/activities", label: "Activities", icon: Footprints },
  { href: "/plan", label: "Plan", icon: CalendarDays },
];

export const SETTINGS_NAV = { href: "/settings", label: "Settings", icon: Settings };
