import { DialogButton, Focusable, GamepadButton, quickAccessControlsClasses, Router, staticClasses } from "@decky/ui";
import { definePlugin } from "@decky/api";
import { FC, useEffect, useRef, useState } from "react";
import { GiToolbox } from "react-icons/gi";

import { menuState, onResume, onSuspend, setRunningApp } from "./backend";
import { DOT, dotCss, css } from "./dot";
import { panel, usePanelVisible } from "./panel";
import { flushWrites, load, refreshStatus, useStore } from "./store";
import { watchCloudSaves } from "./tabs/CloudSaves";
import { DeviceTab } from "./tabs/Device";
import { GameTab } from "./tabs/Game";
import { MoreTab } from "./tabs/More";
import { watchControllerBattery } from "./padWatch";
import { watchSteamMods } from "./tabs/System";
import { useUpdates } from "./tabs/Updates";
import { TABS, type Go, type Page, type Tab } from "./route";
import { PLUGIN_NAME } from "./ui";

// Dot theme (see dot.ts): black, white and grey, one red accent. The three tabs are one switch
// (a rounded track, the current one filled white) in the menu's own scrolling page.
const ROOT = ".lgo-toolbox-tabs";
const TAB_STYLES = `
  ${dotCss(ROOT)}
  /* Black down to the end of the menu, also under a short page (drawn only, no extra scrolling). */
  .lgo-toolbox-tabs {
    padding-bottom: 24px;
    box-shadow: 0 0 0 100vmax ${DOT.bg};
    clip-path: inset(0 0 -100vmax 0);
  }
  .lgo-toolbox-tabs .lgo-tabbar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px 12px;
  }
  .lgo-toolbox-tabs .lgo-bumper {
    flex: none;
    font-size: 10px;
    font-weight: 700;
    line-height: 16px;
    padding: 0 4px;
    border-radius: 5px;
    border: 1px solid ${DOT.line2};
    color: ${DOT.mute};
  }
  .lgo-toolbox-tabs .lgo-track {
    flex: 1;
    min-width: 0;
    display: flex;
    box-sizing: border-box;
    height: 40px;
    padding: 3px;
    border-radius: 20px;
    border: 1px solid ${DOT.line2};
    background: ${DOT.card};
  }
  .lgo-toolbox-tabs .DialogButton.lgo-seg {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
    height: 100%;
    min-height: 0;
    margin: 0;
    padding: 0 !important;
    display: flex !important;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: 600;
    line-height: 1;
    border: 2px solid transparent !important;
    border-radius: 17px !important;
    color: ${DOT.mute} !important;
  }
  /* The current tab is white; focus is a red ring, so the two cannot be mistaken for each other. */
  .lgo-toolbox-tabs .DialogButton.lgo-seg.on { background: ${DOT.text} !important; color: #000 !important; }
  .lgo-toolbox-tabs .DialogButton.lgo-seg:not(.on).gpfocus,
  .lgo-toolbox-tabs .DialogButton.lgo-seg:not(.on):hover { background: transparent !important; color: ${DOT.text} !important; }
  .lgo-toolbox-tabs .DialogButton.lgo-seg.gpfocus { border-color: ${DOT.red} !important; }
  /* The row at the top of a page: a round back arrow and the page's name. */
  .lgo-toolbox-tabs .lgo-back .DialogButton {
    display: flex !important;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 4px 10px 4px 4px !important;
    border-color: transparent !important;
    border-radius: 20px !important;
    text-align: left;
  }
  .lgo-toolbox-tabs .lgo-back .lgo-back-arrow {
    flex: none;
    width: 30px;
    height: 30px;
    box-sizing: border-box;
    border-radius: 50%;
    border: 1px solid ${DOT.line2};
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .lgo-toolbox-tabs .lgo-back .DialogButton.gpfocus,
  .lgo-toolbox-tabs .lgo-back .DialogButton:hover { background: transparent !important; color: ${DOT.text} !important; border-color: transparent !important; }
  .lgo-toolbox-tabs .lgo-back .DialogButton.gpfocus .lgo-back-arrow { background: ${DOT.text}; color: #000; border: 2px solid ${DOT.red}; }
  .lgo-toolbox-tabs .lgo-back .dot-title { font-size: 16px; line-height: 1.1; text-transform: uppercase; }
  /* Steam's section titles and the theme's group labels look the same and start where the rows do. */
  ${[quickAccessControlsClasses?.PanelSectionTitle && `.lgo-toolbox-tabs ${css(quickAccessControlsClasses.PanelSectionTitle)}`,
    '.lgo-toolbox-tabs [class*="_PanelSectionTitle_"]', ".lgo-toolbox-tabs .lgo-group"].filter(Boolean).join(", ")} {
    font-size: 11px !important;
    font-weight: 600 !important;
    letter-spacing: 1.5px !important;
    line-height: 1.3 !important;
    text-transform: uppercase !important;
    color: ${DOT.mute} !important;
    margin: 4px 0 !important;
    padding: 0 !important;
  }
  .lgo-toolbox-tabs .lgo-info {
    box-sizing: border-box;
    width: 100%;
    padding: 9px 14px;
    border-radius: 18px;
    border: 1px solid ${DOT.line};
    background: ${DOT.card};
    margin: 5px 0;
  }
  .lgo-toolbox-tabs .lgo-info.warn {
    border-color: rgba(215, 25, 33, 0.55);
  }
  .lgo-toolbox-tabs .lgo-info-label {
    font-size: 14px;
    font-weight: 600;
    color: ${DOT.text};
  }
  .lgo-toolbox-tabs .lgo-info.warn .lgo-info-label::before {
    content: "";
    display: inline-block;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: ${DOT.red};
    margin-right: 7px;
    vertical-align: middle;
  }
  .lgo-toolbox-tabs .lgo-info-text {
    font-size: 12px;
    line-height: 1.35;
    color: ${DOT.mute};
    margin-top: 2px;
    overflow-wrap: anywhere;
  }
  .lgo-toolbox-tabs .DialogButton.lgo-mode {
    display: flex !important;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-width: 0;
    padding: 10px 14px !important;
    border-radius: 20px !important;
    text-align: left;
  }
  .lgo-toolbox-tabs .lgo-mode .lgo-mode-line {
    display: block;
    font-size: 11.5px;
    color: ${DOT.mute};
    margin-top: 1px;
  }
  .lgo-toolbox-tabs .lgo-mode-icon { display: flex; flex: none; }
  /* Chosen: filled white. Focused: a red ring (white fill alone would look chosen). */
  .lgo-toolbox-tabs .DialogButton.lgo-mode.gpfocus,
  .lgo-toolbox-tabs .DialogButton.lgo-mode:hover {
    background: transparent !important;
    color: ${DOT.text} !important;
    border: 2px solid ${DOT.red} !important;
  }
  .lgo-toolbox-tabs .DialogButton.lgo-mode.on {
    background: ${DOT.text} !important;
    color: #000 !important;
    border-color: ${DOT.text} !important;
  }
  .lgo-toolbox-tabs .DialogButton.lgo-mode.on.gpfocus { border: 2px solid ${DOT.red} !important; }
  .lgo-toolbox-tabs .lgo-mode.on .lgo-mode-line { color: #444; }
  .lgo-toolbox-tabs .lgo-fold .DialogButton {
    border-style: dashed !important;
    border-radius: 20px !important;
    text-align: left;
  }
`;

/** Game / Device / More in one track. LB and RB (named at its ends) switch as well, from anywhere. */
const TabBar: FC<{ tab: Tab; go: Go }> = ({ tab, go }) => (
  <div className="lgo-tabbar">
    <span className="lgo-bumper">LB</span>
    <Focusable className="lgo-track" flow-children="horizontal">
      {TABS.map((t) => (
        <DialogButton key={t} className={t === tab ? "lgo-seg on" : "lgo-seg"} preferredFocus={t === tab} onClick={() => go(t)}>
          {t}
        </DialogButton>
      ))}
    </Focusable>
    <span className="lgo-bumper">RB</span>
  </div>
);

const Content: FC = () => {
  const { state, error } = useStore();
  const [route, setRoute] = useState<{ tab: Tab; page: Page | null }>({ tab: "Game", page: null });
  const { tab, page } = route;
  const go: Go = (nextTab, nextPage = null) => setRoute({ tab: nextTab, page: nextPage });
  const [updates, checking, check] = useUpdates();
  // The menu slows the game (MAKO pauses): the backend keeps the frame rate from just before it opened.
  const visible = usePanelVisible();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  useEffect(() => {
    void menuState(visible).catch(() => undefined);
  }, [visible]);

  useEffect(() => {
    void load();
    return () => flushWrites();
  }, []);
  // The gyro page's bars want quicker updates; everything else is fine at 1 Hz.
  const fast = page === "gyro";
  useEffect(() => {
    const id = setInterval(
      () => {
        // The panel stays mounted while the menu is closed: do not poll then.
        if (!visibleRef.current) return;
        void refreshStatus();
      },
      fast ? 500 : 1000,
    );
    return () => clearInterval(id);
  }, [fast]);

  // What had the focus goes away with its page: put the focus where one would look for it. A new tab: its
  // name in the bar; a page: its back row; back from a page: the row that opened it.
  const top = useRef<HTMLDivElement | null>(null);
  const last = useRef(route);
  useEffect(() => {
    const was = last.current;
    last.current = route;
    const root = top.current?.parentElement;
    if (!root || was === route) return;
    const spot = page
      ? ".lgo-back"
      : was.tab === tab && was.page
        ? `[data-page="${was.page}"]`
        : ".lgo-track .on";
    const el = root.querySelector<HTMLElement>(spot);
    const target = el?.matches("button, [tabindex]") ? el : el?.querySelector<HTMLElement>("button, [tabindex]");
    target?.focus();
    if (page || was.tab !== tab) root.querySelector(".lgo-tabbar")?.scrollIntoView({ block: "nearest" });
  }, [route]);

  return (
    <Focusable
      noFocusRing
      className="lgo-toolbox-tabs"
      onButtonDown={(evt: { detail?: { button?: number; is_repeat?: boolean }; stopPropagation?: () => void }) => {
        const b = evt?.detail?.button;
        if (b !== GamepadButton.BUMPER_LEFT && b !== GamepadButton.BUMPER_RIGHT) return;
        evt.stopPropagation?.();
        if (evt.detail?.is_repeat) return;
        const step = b === GamepadButton.BUMPER_RIGHT ? 1 : TABS.length - 1;
        go(TABS[(TABS.indexOf(tab) + step) % TABS.length]);
      }}
    >
      {/* 1 px high, so it has a size whenever the panel is on screen (see panel.ts) */}
      <div
        ref={(el) => {
          top.current = el;
          panel.attach(el);
        }}
        style={{ height: 1, marginBottom: -1 }}
      />
      <style>{TAB_STYLES}</style>
      {!state ? (
        <div style={{ padding: 16, overflowWrap: "anywhere" }}>
          {error ? `The plugin's backend does not answer yet, trying again… (${error})` : "Loading…"}
        </div>
      ) : (
        <>
          <TabBar tab={tab} go={go} />
          {tab === "Game" && <GameTab go={go} updates={updates} />}
          {tab === "Device" && <DeviceTab page={page} go={go} />}
          {tab === "More" && <MoreTab page={page} go={go} updates={updates} checking={checking} check={check} />}
        </>
      )}
    </Focusable>
  );
};

/** Tell the backend which game runs, so per-game power profiles and the
 *  frame-rate measurement follow it even while the menu is closed. */
function watchRunningApp(): () => void {
  let last: string | null = null;
  const check = () => {
    try {
      const app = Router.MainRunningApp;
      const id = app?.appid != null ? Number(app.appid) : null;
      const key = id == null ? "none" : String(id);
      if (key === last) return;
      last = key;
      void setRunningApp(id, app?.display_name ?? "").catch(() => {
        last = null; // try again on the next tick
      });
    } catch {
      /* Steam not ready yet */
    }
  };
  check();
  const timer = setInterval(check, 2000);
  return () => clearInterval(timer);
}

interface Unregisterable {
  unregister: () => void;
}

function watchSleep(): () => void {
  const subs: Unregisterable[] = [];
  try {
    const sys = (window as unknown as { SteamClient?: { System?: Record<string, unknown> } })
      .SteamClient?.System;
    const hook = (name: string, fn: () => void) => {
      const register = sys?.[name] as ((cb: () => void) => Unregisterable) | undefined;
      if (typeof register === "function") subs.push(register.call(sys, fn));
    };
    hook("RegisterForOnSuspendRequest", () => void onSuspend().catch(() => undefined));
    hook("RegisterForOnResumeFromSuspend", () => void onResume().catch(() => undefined));
  } catch {
    /* older Steam client without these hooks */
  }
  return () => subs.forEach((s) => s?.unregister?.());
}

export default definePlugin(() => {
  const stopApp = watchRunningApp();
  const stopSleep = watchSleep();
  const stopMods = watchSteamMods();
  const stopPads = watchControllerBattery();
  const stopSaves = watchCloudSaves();
  return {
    name: PLUGIN_NAME,
    titleView: (
      <div className={staticClasses.Title} style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: DOT.red, flex: "none" }} />
        <span style={{ fontFamily: "LgoDoto, monospace", fontWeight: 900, letterSpacing: 1, textTransform: "uppercase" }}>
          {PLUGIN_NAME}
        </span>
      </div>
    ),
    alwaysRender: true,
    content: <Content />,
    icon: <GiToolbox />,
    onDismount() {
      stopApp();
      stopSleep();
      stopMods();
      stopPads();
      stopSaves();
      flushWrites();
    },
  };
});
