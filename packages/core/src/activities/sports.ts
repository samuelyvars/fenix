// What to show for each activity type: runs are read in pace, team sports and skiing in speed.

/** "field": team sports on a pitch. "downhill": skiing and snowboarding with lifts or skins. */
export type SportKind = "run" | "field" | "downhill" | "other";

const FIELD = /soccer|football|rugby|hockey|lacrosse|handball|ultimate_disc/;
const SNOW = /(^|_)(skiing|snowboarding)(_|$)/;
const NOT_DOWNHILL = /cross_country|skate|water|jet/;
const ON_FOOT = /walking|hiking|mountaineering/;

export function sportKind(typeKey: string): SportKind {
  if (/running|ultra_run|virtual_run/.test(typeKey)) return "run";
  if (FIELD.test(typeKey)) return "field";
  return SNOW.test(typeKey) && !NOT_DOWNHILL.test(typeKey) ? "downhill" : "other";
}

/** Whether speed reads better as a pace (min/km) than in km/h. */
export const usesPace = (typeKey: string) => sportKind(typeKey) === "run" || ON_FOOT.test(typeKey);
