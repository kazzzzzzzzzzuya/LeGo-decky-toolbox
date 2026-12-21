import { ButtonItem, ConfirmModal, DialogButton, Field, Focusable, PanelSection, PanelSectionRow, showModal } from "@decky/ui";
import { FC, ReactNode, useRef, useState } from "react";
import { FaChevronLeft } from "react-icons/fa";
import { useQuickAccessVisible } from "@decky/api";

import { panel } from "./panel";

import type { Capability } from "./backend";

export const PLUGIN_NAME = "Legion Go Toolbox";
export const ACCENT = "#f2f2f2";   // Dot theme: white marks, red only for what needs a look
export const WARN = "#ff5a5f";

/** An information row, in an outlined card (red outline when it warns). The box sits inside the
 *  Field: Steam gives a Field negative side margins, so a box around one is overrun.
 *  focusable lets the controller stop on it, for longer text the panel should scroll to. */
export const Info: FC<{ label: ReactNode; children?: ReactNode; warn?: boolean; focusable?: boolean }> = ({
  label,
  children,
  warn,
  focusable,
}) => (
  <PanelSectionRow>
    <Field
      focusable={focusable}
      bottomSeparator="none"
      padding="none"
      childrenLayout="below"
      childrenContainerWidth="max"
    >
      <div className={warn ? "lgo-info warn" : "lgo-info"}>
        <div className="lgo-info-label">{label}</div>
        {children ? (
          <div className="lgo-info-text" style={warn ? { color: WARN } : undefined}>
            {children}
          </div>
        ) : null}
      </div>
    </Field>
  </PanelSectionRow>
);

/** Shown instead of a module's controls when the device cannot do it. */
export const Unavailable: FC<{ cap: Capability; what: string; children?: ReactNode }> = ({
  cap,
  what,
  children,
}) => (
  <PanelSectionRow>
    <Field
      label={`${what} is not available`}
      childrenLayout="below"
      description={
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <div>{cap.reason ?? "Not supported on this device."}</div>
          {children}
        </div>
      }
    />
  </PanelSectionRow>
);

export const ErrorRow: FC<{ message?: string }> = ({ message }) =>
  message ? (
    <Info label="Problem" warn>
      {message}
    </Info>
  ) : null;

/** r, g, b (0-255) <-> hue (0-360) and saturation (0-1) at full value. */
export function rgbToHueSat(rgb: [number, number, number]): { hue: number; sat: number } {
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return { hue: Math.round(hue), sat: max === 0 ? 0 : d / max };
}

export function hueSatToRgb(hue: number, sat: number): [number, number, number] {
  const h = (((hue % 360) + 360) % 360) / 60;
  const c = sat;
  const x = c * (1 - Math.abs((h % 2) - 1));
  let rgb: [number, number, number];
  if (h < 1) rgb = [c, x, 0];
  else if (h < 2) rgb = [x, c, 0];
  else if (h < 3) rgb = [0, c, x];
  else if (h < 4) rgb = [0, x, c];
  else if (h < 5) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  const m = 1 - c;
  return [
    Math.round((rgb[0] + m) * 255),
    Math.round((rgb[1] + m) * 255),
    Math.round((rgb[2] + m) * 255),
  ];
}

export function modeLabel(mode: string): string {
  switch (mode) {
    case "custom":
      return "Custom (set the watts)";
    case "low-power":
    case "quiet":
      return "Quiet";
    case "balanced":
      return "Balanced";
    case "balanced-performance":
      return "Balanced performance";
    case "performance":
      return "Performance";
    default:
      return mode.charAt(0).toUpperCase() + mode.slice(1).replace(/[-_]/g, " ");
  }
}

function rememberedOpen(id: string): boolean {
  try {
    return window.localStorage.getItem(`lgo-fold-${id}`) === "1";
  } catch {
    return false;
  }
}

/** A closed section: one row with its name and a one-line summary; selecting it shows the
 *  settings inside. Open or closed is remembered per section. */
export const Fold: FC<{ id: string; title: string; summary?: ReactNode; inline?: boolean; children: ReactNode }> = ({
  id,
  title,
  summary,
  inline,
  children,
}) => {
  const [open, setOpen] = useState(() => rememberedOpen(id));
  const toggle = () => {
    setOpen(!open);
    try {
      window.localStorage.setItem(`lgo-fold-${id}`, open ? "0" : "1");
    } catch {
      /* private storage is optional */
    }
  };
  const row = (
    <PanelSectionRow>
      <ButtonItem layout="below" description={open ? undefined : summary} onClick={toggle}>
        {title + (open ? "  ▴" : "  ▾")}
      </ButtonItem>
    </PanelSectionRow>
  );
  return (
    <>
      <div className="lgo-fold">{inline ? row : <PanelSection>{row}</PanelSection>}</div>
      {open && children}
    </>
  );
};

/** A big dot-matrix reading in a card: label, number, unit, an optional line under it. */
export const Stat: FC<{ label: string; value: ReactNode; unit?: string; sub?: ReactNode; size?: number }> = ({
  label,
  value,
  unit,
  sub,
  size = 52,
}) => (
  <div className="dot-card dot-grid" style={{ flex: 1, minWidth: 0 }}>
    <div className="dot-label">{label}</div>
    <div className="dot-num" style={{ fontSize: size, lineHeight: 0.95, marginTop: 4, whiteSpace: "nowrap" }}>
      {value}
      {unit && <span style={{ fontSize: Math.round(size * 0.38), color: "#8a8a8a", marginLeft: 4 }}>{unit}</span>}
    </div>
    {sub ? <div style={{ fontSize: 12, color: "#8a8a8a", marginTop: 4, lineHeight: 1.35 }}>{sub}</div> : null}
  </div>
);

/** One or two Stats side by side, as a panel row. */
export const Stats: FC<{ children: ReactNode }> = ({ children }) => (
  <PanelSectionRow>
    <Field bottomSeparator="none" padding="none" childrenLayout="below" childrenContainerWidth="max">
      <div style={{ display: "flex", gap: 8, width: "100%" }}>{children}</div>
    </Field>
  </PanelSectionRow>
);

/** Small bar chart of recent readings (oldest first); the last bar is white. */
export const Bars: FC<{ label: string; values: (number | null)[]; unit?: string }> = ({ label, values, unit }) => {
  const nums = values.filter((v): v is number => v != null);
  if (nums.length < 2) return null;
  const max = Math.max(...nums, 1);
  return (
    <PanelSectionRow>
      <Field bottomSeparator="none" padding="none" childrenLayout="below" childrenContainerWidth="max">
        <div className="dot-card" style={{ width: "100%" }}>
          <div className="dot-label" style={{ display: "flex", justifyContent: "space-between" }}>
            <span>{label}</span>
            <span>
              {Math.round(nums[nums.length - 1])}
              {unit}
            </span>
          </div>
          <div style={{ display: "flex", gap: 4, alignItems: "flex-end", height: 44, marginTop: 8 }}>
            {values.map((v, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  borderRadius: 3,
                  height: v == null ? 3 : `${Math.max(6, (v / max) * 100)}%`,
                  background: i === values.length - 1 ? "#f2f2f2" : "#2a2a2a",
                }}
              />
            ))}
          </div>
        </div>
      </Field>
    </PanelSectionRow>
  );
};

/** A row of pill buttons for a few choices; the chosen one is filled red. */
export function Pills<T extends string>({ options, value, onChange }: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <PanelSectionRow>
      <Focusable flow-children="horizontal" style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "4px 0" }}>
        {options.map((o) => (
          <DialogButton
            key={o.id}
            onClick={() => onChange(o.id)}
            className={o.id === value ? "dot-pill on" : "dot-pill"}
            style={{ width: "auto", minWidth: 0, padding: "4px 12px", fontSize: 12, lineHeight: "18px", flex: "none" }}
          >
            {o.label}
          </DialogButton>
        ))}
      </Focusable>
    </PanelSectionRow>
  );
}

/** One line of a checklist: a round mark (white tick, or red "!") and a detail on the right. */
export const Check: FC<{ ok: boolean; label: string; detail?: string }> = ({ ok, label, detail }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", fontSize: 13.5 }}>
    <span
      style={{
        width: 18, height: 18, flex: "none", borderRadius: "50%", fontSize: 11, lineHeight: "15px", textAlign: "center",
        border: `1.5px solid ${ok ? "#f2f2f2" : "#d71921"}`, color: ok ? "#f2f2f2" : "#d71921", boxSizing: "border-box",
      }}
    >
      {ok ? "✓" : "!"}
    </span>
    <span style={{ minWidth: 0 }}>
      {label}
      {detail && <div style={{ fontSize: 11.5, color: ok ? "#8a8a8a" : "#ff5a5f", overflowWrap: "anywhere" }}>{detail}</div>}
    </span>
  </div>
);

/** One action per press: a Field calls onActivate for A and also for a tap (it takes a MouseEvent),
 *  and onClick for the tap as well, so a tap would otherwise act twice. */
export function useOnce(fn: () => void): () => void {
  const last = useRef(0);
  return () => {
    const now = Date.now();
    if (now - last.current < 400) return;
    last.current = now;
    fn();
  };
}

/** Asks before something that cannot be taken back with the same button. */
export function ask(title: string, text: string, ok: string, onOK: () => void): void {
  showModal(<ConfirmModal strTitle={title} strDescription={text} strOKButtonText={ok} onOK={onOK} />);
}

/** A row that opens a page: name, a line of what is set now, and a chevron.
 *  page: the page's id, so the focus can return to this row (see index.tsx). */
export const NavRow: FC<{ label: ReactNode; sub?: ReactNode; warn?: boolean; page?: string; onClick: () => void }> = ({
  label,
  sub,
  warn,
  page,
  onClick,
}) => {
  const open = useOnce(onClick);
  return (
    <PanelSectionRow>
      <div data-page={page}>
        <Field
          label={
            <span>
              {warn && <span className="dot-reddot" />}
              {label}
            </span>
          }
          description={sub}
          onActivate={open}
          onClick={open}
          highlightOnFocus
          focusable
          bottomSeparator="none"
        >
          <span style={{ color: "#8a8a8a", fontSize: 18 }}>›</span>
        </Field>
      </div>
    </PanelSectionRow>
  );
};

/** A small grey title over a section's rows. Inside the PanelSection, so it lines up with them. */
export const Group: FC<{ children: ReactNode }> = ({ children }) => <div className="lgo-group">{children}</div>;

/** A page inside a tab: B or the back row returns to the tab's list.
 *  In Decky's own tab B never closes the menu: straight back. In a QuickTab tab B may also close the whole
 *  menu, and removing the page that holds the focus while Steam closes the menu leaves the menu stuck on
 *  screen (found in Frame Suite): go back a moment later, and only if the panel is still on screen. */
export const SubPage: FC<{ title: string; back: () => void; children: ReactNode }> = ({ title, back, children }) => {
  const decky = useQuickAccessVisible();
  const deckyRef = useRef(decky);
  deckyRef.current = decky;
  const backSoon = () => {
    if (deckyRef.current) {
      back();
      return;
    }
    window.setTimeout(() => {
      if (panel.shown()) back();
    }, 350);
  };
  return (
  <Focusable
    onCancelButton={(e: { stopPropagation?: () => void }) => {
      e?.stopPropagation?.();
      backSoon();
    }}
    onCancelActionDescription="Back"
  >
    <PanelSection>
      <div className="lgo-back">
        <DialogButton onClick={back}>
          <span className="lgo-back-arrow">
            <FaChevronLeft size={11} />
          </span>
          <span className="dot-title">{title}</span>
        </DialogButton>
      </div>
    </PanelSection>
    {children}
  </Focusable>
  );
};

/** A switch row drawn by the theme (Steam's own toggle ignores restyling on some clients and
 *  stayed blue). Same props as Decky's ToggleField: A or a tap flips it. */
export const Toggle: FC<{
  label: ReactNode;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, description, checked, disabled, onChange }) => {
  const flip = useOnce(() => {
    if (!disabled) onChange(!checked);
  });
  return (
    <Field label={label} description={description} focusable highlightOnFocus onActivate={flip} onClick={flip}>
      <span className={`dot-switch${checked ? " on" : ""}${disabled ? " disabled" : ""}`} role="switch" aria-checked={checked} />
    </Field>
  );
};

/** Each detachable controller's battery as the gyro service last read it (also with the gyro off:
 *  it reads one report a minute then). null when the device has no detachable controllers. */
export interface PadBattery { side: "left" | "right"; connected: boolean; attached: boolean; battery: number | null }
export function padBatteries(gyro: { status: { device: { found: boolean }; slots: Record<string, { controller_connected?: boolean; attached?: boolean; battery?: number | null }> } } | undefined): PadBattery[] | null {
  const slots = gyro?.status?.slots;
  if (!slots || !gyro?.status.device.found) return null;
  return (["left", "right"] as const).map((side) => ({
    side,
    connected: !!slots[side]?.controller_connected,
    attached: !!slots[side]?.attached,
    battery: slots[side]?.battery ?? null,
  }));
}

/** The Controllers card: L and R battery in big numbers, and whether each is detached. */
export const PadBatteryCard: FC<{ pads: PadBattery[] }> = ({ pads }) => (
  <PanelSectionRow>
    <Field bottomSeparator="none" padding="none" childrenLayout="below" childrenContainerWidth="max">
      <div className="dot-card dot-grid" style={{ width: "100%" }}>
        <div className="dot-label">Controllers</div>
        <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
          {pads.map((p) => {
            const low = p.connected && !p.attached && p.battery != null && p.battery <= 15;
            return (
              <div key={p.side} style={{ flex: 1, minWidth: 0 }}>
                <div className="dot-label" style={{ letterSpacing: 1.5 }}>{p.side === "left" ? "Left" : "Right"}</div>
                <div className={low ? "dot-num dot-red" : "dot-num"} style={{ fontSize: 26, lineHeight: 1, marginTop: 4, whiteSpace: "nowrap" }}>
                  {p.connected && p.battery != null ? p.battery : "–"}
                  <span style={{ fontSize: 12, color: "#8a8a8a", marginLeft: 3 }}>{p.connected && p.battery != null ? "%" : ""}</span>
                </div>
                <div style={{ fontSize: 11.5, color: "#8a8a8a", marginTop: 4 }}>
                  {!p.connected ? "off" : p.attached ? "on the tablet" : "detached"}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Field>
  </PanelSectionRow>
);
