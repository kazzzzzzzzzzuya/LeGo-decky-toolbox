/** Where the panel is: one of the three tabs, or a page inside Device or More. */
export const TABS = ["Game", "Device", "More"] as const;
export type Tab = (typeof TABS)[number];
export type DevicePage = "buttons" | "lights" | "gyro" | "sound" | "sleep" | "saves";
export type MorePage = "power" | "cap" | "playtime" | "fan" | "steam" | "about";
export type Page = DevicePage | MorePage;
export type Go = (tab: Tab, page?: Page | null) => void;

/** The place that shows (and can fix) a problem the backend reports under this name. */
const PLACE: Record<string, [Tab, Page | null, string]> = {
  power: ["More", "power", "Power and TDP"],
  smooth: ["More", "cap", "Frame rate cap"],
  fan: ["More", "fan", "Fan curve"],
  charge_limit: ["Device", null, "Charge limit"],
  sticks: ["Device", "lights", "Stick lights"],
  power_led: ["Device", "lights", "Power light"],
  remap: ["Device", "buttons", "Back buttons"],
  swap_menu: ["Device", "buttons", "Menu buttons"],
  steam_gyro: ["Device", "gyro", "Gyro"],
};
export const placeOf = (key: string): [Tab, Page | null, string] => PLACE[key] ?? ["More", null, "Something"];
