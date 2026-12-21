import { PanelSection } from "@decky/ui";
import { FC, useEffect, useState } from "react";

import { SystemState, systemState, type Updates } from "../backend";
import type { Go, MorePage, Page } from "../route";
import { useStore } from "../store";
import { Group, modeLabel, NavRow, SubPage } from "../ui";
import { AboutSection, AcpiSection } from "./About";
import { FanTab } from "./Fan";
import { hours, PlaytimeSection } from "./Playtime";
import { PowerTab } from "./Power";
import { SmoothSection } from "./Smooth";
import { SystemTab } from "./System";

const TITLES: Record<MorePage, string> = {
  power: "Power and TDP",
  cap: "Frame rate cap",
  playtime: "Battery goal",
  fan: "Fan curve",
  steam: "Steam mods",
  about: "Backup and updates",
};

/** Every detailed control, nothing removed. */
export const MoreTab: FC<{
  page: Page | null;
  go: Go;
  updates: Updates | null;
  checking: boolean;
  check: (force: boolean) => Promise<void>;
}> = ({
  page: at,
  go,
  updates,
  checking,
  check,
}) => {
  const { state } = useStore();
  const page = at && at in TITLES ? (at as MorePage) : null;
  const open = (p: MorePage) => ({ page: p, onClick: () => go("More", p) });
  const [sys, setSys] = useState<SystemState | null>(null);
  useEffect(() => {
    if (!page) void systemState().then(setSys).catch(() => undefined);
  }, [page]);
  if (!state) return null;

  if (page) {
    return (
      <SubPage title={TITLES[page]} back={() => go("More")}>
        {page === "power" && <PowerTab />}
        {page === "cap" && <SmoothSection />}
        {page === "playtime" && <PlaytimeSection />}
        {page === "fan" && (
          <>
            <AcpiSection />
            <FanTab />
          </>
        )}
        {page === "steam" && <SystemTab part="steam" />}
        {page === "about" && <AboutSection updates={updates} checking={checking} check={check} />}
      </SubPage>
    );
  }

  const { settings, status } = state;
  const failing = sys?.steam?.items.filter((i) => !i.ok && i.id !== "steam") ?? [];
  const pw = status.power;
  const powerLine = !settings.power.enabled
    ? "Not managed"
    : [
        pw.mode ? modeLabel(pw.mode).replace(" (set the watts)", "") : null,
        pw.tdp != null ? `${pw.tdp} W` : null,
        pw.auto.active ? `automatic, target ${pw.auto.target ?? "?"} fps` : null,
      ]
        .filter(Boolean)
        .join(" · ");
  const sm = status.smooth;
  const goal = status.playtime?.goal;
  const acpiMissing = !!status.acpi && status.model === "83E1" && !status.acpi.available;

  return (
    <>
      <PanelSection>
        <Group>{status.app.id != null ? status.app.name || "This game" : "Performance"}</Group>
        <NavRow label="Power and TDP" sub={powerLine} warn={!!status.errors.power} {...open("power")} />
        <NavRow
          label="Frame rate cap"
          sub={sm?.fps ? `${sm.fps} fps${sm.refresh ? ` · screen ${sm.refresh} Hz` : ""}` : "Off"}
          warn={!!status.errors.smooth}
          {...open("cap")}
        />
        <NavRow
          label="Battery goal"
          sub={goal ? `${goal.hours >= 24 ? "As long as possible" : hours(goal.hours)}` : "Off"}
          {...open("playtime")}
        />
        <NavRow
          label="Fan curve"
          sub={acpiMissing ? "Needs a one-time install" : settings.fan.enabled ? "Custom curve" : "Firmware curve"}
          warn={!!status.errors.fan}
          {...open("fan")}
        />
      </PanelSection>
      <PanelSection>
        <Group>Plugin and Steam</Group>
        <NavRow
          label="Steam mods"
          warn={failing.length > 0}
          sub={
            failing.length
              ? `Needs a look: ${failing.map((i) => i.label).join(", ")}`
              : sys?.steam?.overall === "ok"
                ? "All working · backups, update hold"
                : "Check, backups, update hold"
          }
          {...open("steam")}
        />
        <NavRow
          label="Backup and updates"
          sub={`Version ${state.version}${updates?.newer ? ` · ${updates.latest} available` : ""}`}
          {...open("about")}
        />
      </PanelSection>
    </>
  );
};
