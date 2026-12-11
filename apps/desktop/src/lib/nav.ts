import {
  CalendarDays,
  Footprints,
  HeartPulse,
  Moon,
  NotebookPen,
  Settings,
  Sun,
  TrendingUp,
} from "@lucide/svelte";

export type NavItem = {
  href: string;
  label: string;
  icon: typeof Sun;
  /** Phase 1 step in which the screen becomes functional (or became: built screens ignore it). */
  step: number;
  /** What the screen will contain (shown until it is built). */
  upcoming: string[];
};

export const NAV: NavItem[] = [
  {
    href: "/",
    label: "Today",
    icon: Sun,
    step: 3,
    upcoming: [
      "Daily readiness score, with its reasons in plain words",
      "Last night's summary, HRV within its normal range, Body Battery",
      "Planned session and suggested adjustment",
      "Countdown to the goal race",
    ],
  },
  {
    href: "/week",
    label: "Week",
    icon: CalendarDays,
    step: 5,
    upcoming: ["Planned vs done over 7 days", "Distance, elevation gain, time, load", "Zone distribution, completion rate"],
  },
  {
    href: "/sleep",
    label: "Sleep",
    icon: Moon,
    step: 3,
    upcoming: ["Last night's sleep stages", "30- and 90-day trends", "Bedtime and wake-time regularity, sleep debt"],
  },
  {
    href: "/recovery",
    label: "Recovery",
    icon: HeartPulse,
    step: 3,
    upcoming: ["HRV with its normal range", "Resting HR, Body Battery, stress, SpO2"],
  },
  {
    href: "/activities",
    label: "Activities",
    icon: Footprints,
    step: 4,
    upcoming: ["Filterable list: road / trail", "Map, elevation profile, HR and pace", "Laps, heart rate zones, perceived effort"],
  },
  {
    href: "/fitness",
    label: "Fitness",
    icon: TrendingUp,
    step: 5,
    upcoming: ["Fitness, fatigue, form", "VO2 max", "Weekly volume: distance, elevation gain, effort-km", "Acute / chronic load ratio"],
  },
  {
    href: "/journal",
    label: "Journal",
    icon: NotebookPen,
    step: 6,
    upcoming: ["10-second daily check-in", "Perceived effort, fatigue, soreness, pain", "History and links with HRV"],
  },
];

export const SETTINGS_NAV = { href: "/settings", label: "Settings", icon: Settings };
