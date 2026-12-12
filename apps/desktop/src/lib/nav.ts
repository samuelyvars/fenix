import { CalendarDays, Footprints, HeartPulse, Moon, Settings, Sun, TrendingUp } from "@lucide/svelte";

export const NAV = [
  { href: "/", label: "Today", icon: Sun },
  { href: "/week", label: "Week", icon: CalendarDays },
  { href: "/sleep", label: "Sleep", icon: Moon },
  { href: "/recovery", label: "Recovery", icon: HeartPulse },
  { href: "/activities", label: "Activities", icon: Footprints },
  { href: "/fitness", label: "Fitness", icon: TrendingUp },
];

export const SETTINGS_NAV = { href: "/settings", label: "Settings", icon: Settings };
