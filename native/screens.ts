import { bindings } from "starhermit:input";
import { localizedStyle as __l10nStyle } from "./l10n/font.ts";
// localization-runtime:attached
import { openLocalizedOptions as __l10nOptions } from "./l10n/menu.ts";
// The browser build's DOM shell (index.html + style.css + the overlays game.js
// wrote) as starhermit:ui, built every frame around the room: the top bar
// (title, status line, cloud-save line, the round timer, Pause / Help /
// Settings), the left rail (the request strip's chips with their colour
// swatch and shape tag, the wave line, the found count and progress bar),
// the right rail (score, Hint / Undo / Reset view, the scene-object list
// that is the complete non-visual board), the phone tray, the dialogs
// (title, modes, journey stages, practice, challenge, the rules card, the
// content error, the countdown, pause, settings, help, results, progress,
// score chase) and the toast. The browser's media queries are layouts picked
// by the window's logical size: desktop (three columns), compact (< 1024 px:
// the room above the two rails), phone portrait (≤ 700 px wide: the room,
// the requests, a score row with the collapsible object list, the tray) and
// short landscape (≤ 500 px tall: requests, score and tray in a left column
// beside the room).
// The browser build's DOM shell (index.html + style.css + the overlays game.js
// wrote) as starhermit:ui, built every frame around the room: the top bar
// (title, status line, cloud-save line, the round timer, Pause / Help /
// Settings), the left rail (the request strip's chips with their colour
// swatch and shape tag, the wave line, the found count and progress bar),
// the right rail (score, Hint / Undo / Reset view, the scene-object list
// that is the complete non-visual board), the phone tray, the dialogs
// (title, modes, journey stages, practice, challenge, the rules card, the
// content error, the countdown, pause, settings, help, results, progress,
// score chase) and the toast. The browser's media queries are layouts picked
// by the window's logical size: desktop (three columns), compact (< 1024 px:
// the room above the two rails), phone portrait (≤ 700 px wide: the room,
// the requests, a score row with the collapsible object list, the tray) and
// short landscape (≤ 500 px tall: requests, score and tray in a left column
// beside the room).
import { frame } from "starhermit:engine";
import { bindingLabel, requestRebind } from "starhermit:input";
import * as draw from "starhermit:draw";
import * as ui from "starhermit:ui";
import { Content as C, Rules as R } from "./classic.ts";
import { kindName, objName, pt, tr } from "./i18n.ts";
import * as platform from "./platform.ts";
import * as render from "./render.ts";
import {
  ACHIEVEMENTS, app, begin, canUndo, closeSub, copyInvite, currentMode, finishPicture, fmtTime, hint, isCaseClosed, radar, toggleNightMode, toggleView, leaveRound, level, modeName,
  nextStage, openSub, pause, play, progress, resetView, resume, retry, rulesLines, setNightPref, show, showAlbum, showScores, signIn, startBonus, startChallenge,
  startDaily, startJourney, startLearn, startPractice, state, statusText, tap, themeName, toProgression, toTitle, today, undo, waveText,
} from "./main.ts";
import * as audio from "./audio.ts";
import { COLORS } from "./style.ts";

// ------------------------------------------------------------------ layout
interface Layout { lw: number; lh: number; sc: number; ox: number; oy: number; portrait: boolean; shortLand: boolean; compact: boolean }
function layoutNow(): Layout {
  const v = ui.viewport!();
  const sc = v.scale;
  const lw = Math.max(1, v.width), lh = Math.max(1, v.height);
  const shortLand = lw > lh && lh <= 500;
  const portrait = !shortLand && lw <= 700 && lh >= lw;
  return { lw, lh, sc, ox: v.x, oy: v.y, portrait, shortLand, compact: !shortLand && !portrait && lw < 1024 && lh > lw * 0.75 };
}
const lastHeight = new Map<string, number>();
type Cls = string | ui.Style;
const textWidth = (text: string, style: Cls | readonly Cls[], kind?: "button" | "heading"): number =>
  ui.measureText(text, { ...(kind ? { kind } : {}), style }).width / ui.preferences().scale;

interface Btn { id: string; text: string; style?: Cls[]; disabled?: boolean; act: () => void; width?: number; badge?: string }
const PLAIN: Cls[] = ["btn"];
/** A button `width` wide (null: its text's); a label too long for it wraps inside. */
function button(b: Btn, width: number | null = null): void {
  const style = b.style ?? PLAIN;
  const opts: ui.ButtonOptions = {};
  if (b.disabled) opts.disabled = true;
  const s: ui.Style = width != null ? { width } : {};
  const full = b.badge ? b.text + "  " + b.badge : b.text;
  if (b.badge) {
    opts.content = () => ui.row(`${b.id}-face`, () => {
      ui.label(b.text);
      ui.column(`${b.id}-badge`, () => ui.style(__l10nStyle("badge-text")).label(b.badge!), { style: "badge" });
    }, { spacing: 8, align: "center" });
  } else if (width != null && textWidth(full, style, "button") + 2 > width) {
    const inner = Math.max(20, width - 20);
    opts.content = () => { ui.style(__l10nStyle({ text: { align: "center" } })).paragraph(b.text, inner); };
    s.padding = { start: 8, end: 8, top: 8, bottom: 8 };
  }
  if (ui.style(...__l10nStyle(style), __l10nStyle(s)).id(b.id).button(full, opts)) { audio.play("click"); b.act(); }
}
/** Buttons at their own widths in rows that wrap at `width` (CSS flex-wrap). */
function flow(label: string, list: Btn[], width: number, gap = 9): void {
  ui.row(label, () => {
    for (const b of list) button(b, b.width ?? (textWidth(b.text, b.style ?? PLAIN, "button") + 2 > width ? width : null));
  }, { wrap: true, width, gap, align: "center" });
}
/** Text up to `width` wide: one label when it fits, else a paragraph. */
function para(text: string, width: number, cls = "body", id?: string): void {
  if (!text) return;
  let u = ui.style(__l10nStyle(cls));
  if (id) u = u.id(id);
  if (ui.measureText(text, { style: cls }).width / ui.preferences().scale <= width) u.label(text);
  else u.paragraph(text, width);
}
function heading(cls: string, text: string, width: number, id?: string): void {
  if (ui.measureText(text, { kind: "heading", style: cls }).width / ui.preferences().scale <= width) (id ? ui.id(id) : ui).style(cls).heading(text);
  else (id ? ui.id(id) : ui).style(cls).paragraph(text, width);
}
/** Small labelled pills (badges) wrapping at `width`. */
function badges(id: string, list: { text: string; on: boolean; tip?: string }[], width: number): void {
  ui.row(id, () => {
    list.forEach((it, i) => ui.column(`${id}-${i}`, () => ui.style(__l10nStyle("badge-text"), __l10nStyle(it.on && { text: { color: COLORS.accent } })).label(it.text),
      { style: it.on ? "badge-unlocked" : "badge", ...(it.tip ? { tooltip: it.tip } : {}) }));
  }, { wrap: true, width, gap: 6 });
}

// ------------------------------------------------------------------ the frame
function drawScreensImmediate(): void {
  const L = layoutNow();
  const f = frame();
  shell(L);
  dialogs(L);
  if (app.focusNext) {
    const age = f.frame - app.openedFrame;
    if (age >= 1) ui.setFocus(app.focusNext);
    if (age >= 3) app.focusNext = null;
  }
}

// ------------------------------------------------------------------ the shell: top bar, rails, playfield, tray
const inRound = (): boolean => !!state && (app.phase === "active" || app.phase === "paused" || app.phase === "countdown" || app.phase === "resolving");
function topBar(L: Layout): number {
  const pad = L.portrait ? 10 : 14;
  const w = L.lw;
  const showPause = app.phase === "active" || app.phase === "paused";
  const timed = inRound() && state!.timeLimitMs != null;
  const btns: Btn[] = [];
  if (showPause) btns.push({ id: "btn-pause", text: tr("Pause"), style: ["btn", "btn-ghost"], act: () => pause() });
  btns.push({ id: "btn-help", text: tr("Help"), style: ["btn", "btn-ghost"], act: () => openSub("help") });
  btns.push({ id: "btn-settings", text: tr("Settings"), style: ["btn", "btn-ghost"], act: () => openSub("settings") });
  const btnW = btns.reduce((s, b) => s + textWidth(b.text, b.style!, "button") + 2, 0) + (btns.length - 1) * (L.portrait ? 5 : 8);
  const timerW = timed ? textWidth("00:00", "timer") + (L.portrait ? 10 : 30) : 0;
  // Long translated controls move below the title rather than leaving the viewport.
  const stackActions = btnW + timerW + 90 + 12 > w - 2 * pad;
  const titleW = Math.max(90, w - 2 * pad - (stackActions ? 0 : btnW) - timerW - 12);
  const sync = platform.syncState();
  const r = ui.place("topbar", { anchor: "top-start", x: L.ox, y: L.oy }, () => {
    ui.column("topbar-content", () => {
      ui.row("topbar-row", () => {
        ui.column("title-block", () => {
          heading("game-title", "Hidden Nook", titleW, "game-title");
          const st = statusText();
          if (st) {
            // clamped to two lines on phones
            if (L.portrait && textWidth(st, "status-line") > titleW) ui.style(__l10nStyle("status-line"), __l10nStyle({ text: { overflow: "ellipsis", maxLines: 2 } })).id("status-line").paragraph(st, titleW);
            else para(st, titleW, "status-line", "status-line");
          }
          if (platform.signedIn()) {
            const text = sync === "saving" ? tr("Saving…") : sync === "synced" ? tr("Cloud synced") : tr("Offline — local only");
            ui.style(__l10nStyle(sync === "synced" ? "sync-synced" : sync === "offline" ? "sync-offline" : "sync")).id("sync-status").label(text);
          }
        }, { width: titleW, spacing: 2 });
        ui.spacer();
        if (timed) {
          const left = state!.timeLimitMs! - state!.elapsedMs;
          ui.style(__l10nStyle(left < 30000 ? "timer-low" : "timer")).id("hud-timer").label(fmtTime(left), { tooltip: tr("Time remaining") });
          ui.spacer();
        }
        if (!stackActions) ui.row("top-actions", () => { for (const b of btns) button(b); }, { spacing: L.portrait ? 5 : 8 });
      }, { width: w - 2 * pad, align: "center", spacing: 6 });
      if (stackActions) flow("top-actions", btns, w - 2 * pad, L.portrait ? 5 : 8);
    }, { spacing: stackActions ? 6 : 0 });
  }, { style: "topbar", width: w, padding: { top: L.portrait ? 6 : 10, bottom: L.portrait ? 6 : 10, start: pad, end: pad } });
  return r.height / L.sc;
}

/** The request strip: chips with a swatch, the name and the shape tag (✓ when found). */
function requestChips(w: number): void {
  if (!state || !level) return;
  const wave = (state.waves[state.wave] ?? []).filter((idx) => !level!.spot || state!.items[idx]!.found);
  const items = wave.map((idx) => {
    const it = state!.items[idx]!;
    const name = objName(it.name);
    const canHint = !it.found && !it.hinted && state!.allowHints && app.phase === "active";
    const change = level!.spot ? level!.items[idx]!.change : undefined;
    const tag = (change ? (change === "moved" ? tr("moved") : change === "appeared" ? tr("appeared") : tr("vanished")).toUpperCase() : kindName(level!.items[idx]!.kind).toUpperCase()) + (it.radar && !it.found ? " · " + tr("radar") : "") + (canHint ? " · ?" : "");
    const width = 14 + 8 + textWidth(name, "chip-name") + 8 + textWidth(tag, "chip-tag") + (it.found ? 8 + textWidth("✓", "chip-check") : 0) + 22;
    return { idx, it, name, tag, canHint, width: Math.min(w, width) };
  });
  const rows: (typeof items)[] = [[]];
  let used = 0;
  for (const c of items) {
    if (rows[rows.length - 1]!.length && used + 7 + c.width > w) { rows.push([]); used = 0; }
    used += (rows[rows.length - 1]!.length ? 7 : 0) + c.width;
    rows[rows.length - 1]!.push(c);
  }
  ui.column("request-strip", () => rows.forEach((row, ri) => ui.row(`req-r${ri}`, () => {
    for (const c of row) {
      const color = "#" + level!.items[c.idx]!.color.toString(16).padStart(6, "0");
      // A chip too wide for the rail stacks its shape tag under the name (which wraps at words).
      const tight = c.width >= w - 0.5;
      const tagW = textWidth(c.tag, "chip-tag");
      const nameW = tight ? Math.max(30, w - 14 - 7 - 22 - (c.it.found ? 20 : 0)) : Math.max(30, c.width - 52 - tagW - (c.it.found ? 16 : 0));
      const cls = c.it.found ? "chip-found" : c.it.hinted ? "chip-hinted" : "chip";
      const face = () => ui.row(`chip-${c.idx}-face`, () => {
        ui.style(__l10nStyle({ text: { color, size: 14 } })).label("●");
        if (tight) {
          ui.column(`chip-${c.idx}-text`, () => { para(c.name, nameW, "chip-name", `chip-name-${c.idx}`); ui.style(__l10nStyle("chip-tag")).label(c.tag); }, { spacing: 1 });
        } else {
          para(c.name, nameW, "chip-name", `chip-name-${c.idx}`);
          ui.style(__l10nStyle("chip-tag")).label(c.tag);
        }
        if (c.it.found) ui.style(__l10nStyle("chip-check")).label("✓");
      }, { spacing: 7, align: "center" });
      if (!c.canHint) {
        ui.column(`chip-${c.idx}`, face, { style: cls, width: c.width,
          tooltip: tr(c.it.found ? "{name}, found" : "{name}, not found", { name: c.name }) });
      } else if (ui.style(...__l10nStyle([cls]), __l10nStyle({ width: c.width })).id(`chip-hint-${c.idx}`).button(
        tr("Hint") + " · " + c.name,
        { content: face, tooltip: tr("Hint") },
      )) hint(c.idx);
    }
  }, { spacing: 7 })), { spacing: 7 });
}
function leftRail(L: Layout, w: number): void {
  const inner = w;
  heading("rail-heading", level?.spot ? tr("Changes") : tr("Requests"), inner, "rail-requests");
  if (state && level) {
    requestChips(inner);
    para(tr("Wave {n} of {total} — {wave}", { n: state.wave + 1, total: state.waves.length, wave: waveText() }), inner, "rail-hint", "objective-text");
  } else para(tr("Pick a mode to begin."), inner, "rail-hint", "objective-text");
  const found = state ? state.items.filter((i) => i.found).length : 0;
  const total = level && state ? level.items.filter((it) => it.requested).length : 0;
  para(state ? tr("{found} / {total} found", { found, total }) : tr("0 found"), inner, "rail-sub", "hud-progress");
  if (level?.colorIn && state) para(tr("Room painted: {pct}%", { pct: Math.round(render.colorInRatio() * 100) }), inner, "rail-sub", "hud-painted");
  ui.progress(total ? found / total : 0, inner);
  void L;
}
function actionButtons(includeNight = true): Btn[] {
  const list: Btn[] = [{ id: "btn-hint", text: tr("Hint"), act: hint }];
  if (state && level && state.mode !== "learn" && state.allowHints && R.radarTarget(state) != null) list.push({ id: "btn-radar", text: tr("Radar"), act: () => radar() });
  if (level?.spot) list.push({ id: "btn-view", text: render.showBefore ? tr("Show after") : tr("Show before"), act: toggleView });
  if (includeNight && state && level && state.mode !== "learn") list.push({ id: "btn-night", text: render.isNightMode() ? tr("Daylight") : tr("Night"), act: toggleNightMode });
  if (canUndo()) list.push({ id: "btn-undo", text: tr("Undo"), act: undo });
  list.push({ id: "btn-cam", text: tr("Reset view"), act: resetView });
  return list;
}
function scoreBlock(): void {
  ui.row("score-block", () => {
    ui.style(__l10nStyle("score-value")).id("hud-score").label(String(state ? state.score : 0));
    ui.style(__l10nStyle("rail-sub")).label(tr("points"));
  }, { spacing: 10, align: "end" });
}
function targetList(w: number): void {
  if (!state) return;
  state.items.forEach((it, i) => {
    if (!render.visibleInView(i)) return;
    const name = objName(it.name);
    const cls = it.found ? "target-found" : i === render.focusIndex ? "target-focus" : "target";
    if (ui.style(__l10nStyle(cls), __l10nStyle({ width: w })).id(`target-${i}`).button(it.found ? tr("{name}, found", { name }) : name, {
      content: () => {
        const inner = w - 22;
        const tagWidth = it.found ? textWidth(tr("found"), "state-tag") + 8 : 0;
        if (textWidth(name, "chip-name") + tagWidth > inner) {
          ui.column(`target-${i}-face`, () => {
            ui.style(__l10nStyle({ text: { size: 14.4 } })).paragraph(name, inner);
            if (it.found) ui.style(__l10nStyle("state-tag")).label(tr("found"));
          }, { width: inner, spacing: 3 });
        } else ui.row(`target-${i}-face`, () => {
          ui.label(name);
          ui.spacer();
          if (it.found) ui.style(__l10nStyle("state-tag")).label(tr("found"));
        }, { width: inner, align: "center" });
      },
    })) tap(i);
  });
}
function rightRail(L: Layout, w: number, compactRow: boolean): void {
  const inner = w;
  const playing = app.phase === "active" || app.phase === "paused";
  if (compactRow) {
    // phones: score and the collapsible object list share one row (stacked in a narrow column)
    const showNight = playing && L.portrait && !!state && !!level && state.mode !== "learn";
    const nightLabel = render.isNightMode() ? tr("Daylight") : tr("Night");
    const nightBtn = (): void => button({ id: "btn-night", text: nightLabel, style: ["btn", "btn-ghost"], act: toggleNightMode });
    const toggle = (): void => {
      if (state) button({ id: "btn-objects", text: (app.objectsOpen ? "▾ " : "▸ ") + tr("Scene objects"), style: ["btn", "btn-ghost"], act: () => { app.objectsOpen = !app.objectsOpen; } });
      else ui.style(__l10nStyle("rail-heading2")).label(tr("Scene objects"));
    };
    const toggleW = textWidth("▾ " + tr("Scene objects"), ["btn", "btn-ghost"], "button") + (showNight ? textWidth(nightLabel, ["btn", "btn-ghost"], "button") + 8 : 0);
    if (inner < toggleW + 110) ui.column("score-col", () => { scoreBlock(); ui.row("score-btns", () => { if (showNight) nightBtn(); toggle(); }, { spacing: 6 }); }, { width: inner, spacing: 6 });
    else ui.row("score-row", () => { scoreBlock(); ui.spacer(); if (showNight) nightBtn(); toggle(); }, { width: inner, align: "center", spacing: 6 });
    if (app.objectsOpen && state) targetList(inner);
    return;
  }
  scoreBlock();
  if (playing && !L.shortLand && !L.portrait) flow("action-row", actionButtons(), inner, 8);
  heading("rail-heading2", tr("Scene objects"), inner, "rail-objects");
  targetList(inner);
}
/** A rail panel at a fixed window position, its content scrolling when taller than `h`. */
function railPanel(id: string, x: number, y: number, w: number, h: number, build: (inner: number) => void, style = "rail"): void {
  const padY = style === "rail" ? 13 : 8, padX = style === "rail" ? 13 : 11;
  const contentH = lastHeight.get(id) ?? 0;
  ui.place(id, { anchor: "top-start", x, y }, () => {
    const body = (): void => {
      const inner = w - 2 * padX - 2 - (contentH > h - 2 * padY + 1 ? 14 : 0);
      const r = ui.column(`${id}-body`, () => build(inner), { spacing: 8, width: inner });
      lastHeight.set(id, r.height / ui.preferences().scale);
    };
    if (contentH > h - 2 * padY + 1) ui.scrollArea(`${id}-scroll`, { width: w - 2 * padX, height: h - 2 * padY }, body);
    else body();
  }, { style, width: w, height: h });
}
function tray(id: string, x: number, y: number, w: number, list: Btn[]): number {
  const gap = 8;
  const bw = (w - gap * (list.length - 1)) / list.length;
  const r = ui.place(id, { anchor: "top-start", x, y }, () => {
    ui.row(`${id}-row`, () => { for (const b of list) button({ ...b, style: ["btn", "btn-tray"] }, bw); }, { spacing: gap });
  }, { width: w });
  return r.height / ui.preferences().scale;
}
function shell(L: Layout): void {
  const f = frame();
  const sc = L.sc;
  const topH = lastHeight.get("topbar") ?? 64;
  const pad = L.portrait ? 9 : L.shortLand ? 8 : 14;
  const gap = L.portrait ? 8 : L.shortLand ? 8 : 14;
  const x0 = L.ox + pad, y0 = L.oy + topH + pad;
  const W = L.lw - 2 * pad, H = L.lh - topH - 2 * pad;
  const playing = app.phase === "active" || app.phase === "paused";
  let pf = { x: x0, y: y0, w: W, h: H };
  // the backdrop around the playfield (the scene shows inside it)
  const paint = (): void => {
    const px = pf.x * sc + (f.safeArea.left ? 0 : 0), py = pf.y * sc, pw = pf.w * sc, ph = pf.h * sc;
    draw.rect(0, 0, f.width, py, COLORS.main);
    draw.rect(0, py + ph, f.width, f.height - py - ph, COLORS.main);
    draw.rect(0, py, px, ph, COLORS.main);
    draw.rect(px + pw, py, f.width - px - pw, ph, COLORS.main);
    draw.strokeRoundRect(px, py, pw, ph, 10, COLORS.line, 1);
  };
  if (app.phase === "picture") {
    pf = { x: x0, y: y0, w: W, h: H };
    paint();
    const barW = Math.min(460, W - 16);
    const title = level?.caseIndex != null
      ? tr("Picture finished — {title}", { title: tr(C.CASE_TITLES[level.caseIndex]!) })
      : tr("Picture finished!");
    ui.place("picture-bar", { anchor: "bottom", x: 0, y: 16 }, () => {
      ui.column("picture-col", () => {
        heading("h2", title, barW - 28, "picture-title");
        para(tr("Drag to admire the finished room, or continue to your score."), barW - 28, "note", "picture-note");
        button({ id: "btn-picture-continue", text: tr("Continue"), style: ["btn", "btn-primary"], act: finishPicture }, barW - 28);
      }, { spacing: 8, width: barW - 28, align: "center" });
    }, { style: "rail", width: barW });
  } else if (L.portrait) {
    const trayH = playing ? (lastHeight.get("tray") ?? 52) : 0;
    const rightH = Math.min(L.lh * (app.objectsOpen ? 0.4 : 0.2), (lastHeight.get("rail-right") ?? 50) + 18);
    const leftH = Math.min(L.lh * 0.3, (lastHeight.get("rail-left") ?? 120) + 20);
    const ph = Math.max(200, H - leftH - rightH - (trayH ? trayH + gap : 0) - 2 * gap);
    pf = { x: x0, y: y0, w: W, h: ph };
    paint();
    railPanel("rail-left", x0, y0 + ph + gap, W, leftH, (iw) => leftRail(L, iw), "rail-compact");
    railPanel("rail-right", x0, y0 + ph + gap + leftH + gap, W, rightH, (iw) => rightRail(L, iw, true), "rail-compact");
    if (playing) {
      const list = actionButtons(false);
      list.push({ id: "tray-pause", text: tr("Pause"), act: () => pause() });
      lastHeight.set("tray", tray("tray", x0, y0 + ph + gap + leftH + gap + rightH + gap, W, list.map((b) => ({ ...b, id: b.id.replace("btn-", "tray-") }))));
    }
  } else if (L.shortLand) {
    const cw = Math.min(300, Math.max(190, (W - gap) * 0.24));
    pf = { x: x0 + cw + gap, y: y0, w: W - cw - gap, h: H };
    paint();
    const trayH = playing ? (lastHeight.get("tray") ?? 52) : 0;
    const scoreH = Math.min(L.lh * 0.32, (lastHeight.get("rail-right") ?? 50) + 18);
    const leftH = Math.max(60, H - scoreH - (trayH ? trayH + gap : 0) - gap);
    railPanel("rail-left", x0, y0, cw, leftH, (iw) => leftRail(L, iw), "rail-compact");
    railPanel("rail-right", x0, y0 + leftH + gap, cw, scoreH, (iw) => rightRail(L, iw, true), "rail-compact");
    if (playing) {
      // the tray wraps in the narrow column (Pause stays in the top bar)
      const r = ui.place("tray", { anchor: "top-start", x: x0, y: y0 + leftH + gap + scoreH + gap }, () => {
        flow("tray-flow", actionButtons().map((b) => ({ ...b, id: b.id.replace("btn-", "tray-"), style: ["btn", "btn-tray"] })), cw, 8);
      }, { width: cw });
      lastHeight.set("tray", r.height / sc);
    }
  } else if (L.compact) {
    const leftH = Math.min(L.lh * 0.3, (lastHeight.get("rail-left") ?? 120) + 28);
    const rightH = Math.min(L.lh * 0.3, (lastHeight.get("rail-right") ?? 120) + 28);
    const ph = Math.max(L.lh * 0.46, H - leftH - rightH - 2 * gap);
    pf = { x: x0, y: y0, w: W, h: ph };
    paint();
    railPanel("rail-left", x0, y0 + ph + gap, W, leftH, (iw) => leftRail(L, iw));
    railPanel("rail-right", x0, y0 + ph + gap + leftH + gap, W, rightH, (iw) => rightRail(L, iw, false));
  } else {
    const side = Math.max(180, (W - 2 * gap) * 0.2);
    pf = { x: x0 + side + gap, y: y0, w: W - 2 * side - 2 * gap, h: H };
    paint();
    railPanel("rail-left", x0, y0, side, H, (iw) => leftRail(L, iw));
    railPanel("rail-right", x0 + W - side, y0, side, H, (iw) => rightRail(L, iw, false));
  }
  render.setRect(pf.x * sc, pf.y * sc, pf.w * sc, pf.h * sc, f.width, f.height);
  // the top bar last among the shell (over the backdrop)
  lastHeight.set("topbar", topBar(L));
}

// ------------------------------------------------------------------ dialogs
function dialogFrame(label: string, L: Layout, maxW: number, build: (w: number) => void, onClose: (() => void) | null, footer?: (w: number) => void, style?: string): void {
  const w = Math.min(maxW, L.lw * 0.94) - 44;
  const footH = footer ? (lastHeight.get(`dlg-${label}-foot`) ?? 56) + 10 : 0;
  const avail = L.lh * 0.92 - 44 - footH;
  const h = lastHeight.get(`dlg-${label}`) ?? 0;
  const body = (): void => {
    const r = ui.column(`${label}-body`, () => build(w), { spacing: 9, width: w });
    lastHeight.set(`dlg-${label}`, r.height / L.sc);
  };
  // A dialog opens at its top (heading visible), whatever it focuses.
  const fresh = frame().frame - app.openedFrame <= 4;
  const open = (style ? ui.style(__l10nStyle(style)) : ui).dialog(label, "", true, () => {
    if (h > avail) ui.scrollArea(`${label}-scroll`, { width: w + 14, height: Math.max(80, avail) }, body, fresh ? { scrollTo: { top: 0 } } : undefined);
    else body();
    // the action buttons stay in view under a scrolling body
    if (footer) {
      const r = ui.column(`${label}-foot`, () => footer(w), { width: w, padding: { top: 10 } });
      lastHeight.set(`dlg-${label}-foot`, r.height / L.sc);
    }
  });
  // The Escape (or East) that opened it must not close it the same frame.
  if (!open && frame().frame !== app.openedFrame && onClose) { audio.play("click"); onClose(); }
}
function dialogs(L: Layout): void {
  if (app.sub === "settings") { settingsDialog(L); return; }
  if (app.sub === "help") { helpDialog(L); return; }
  switch (app.screen) {
    case "title": titleDialog(L); break;
    case "modes": modesDialog(L); break;
    case "journey": journeyDialog(L); break;
    case "practice": practiceDialog(L); break;
    case "challenge": challengeDialog(L); break;
    case "setup": setupDialog(L); break;
    case "error": errorDialog(L); break;
    case "countdown": countdownDialog(L); break;
    case "pause": pauseDialog(L); break;
    case "results": resultsDialog(L); break;
    case "progression": progressionDialog(L); break;
    case "scores": scoresDialog(L); break;
    case "album": albumDialog(L); break;
    default: break;
  }
}
function titleDialog(L: Layout): void {
  const p = progress();
  dialogFrame(tr("Title screen"), L, 560, (w) => {
    heading("h2", "Hidden Nook", w, "title-heading");
    para(tr("A miniature room full of small things. Find every object named in the request strip."), w, "body", "title-intro");
    const list: Btn[] = [
      { id: "btn-play", text: p.tutorialDone ? tr("Play") : tr("Play (starts with a quick lesson)"), style: ["btn", "btn-primary", "btn-menu"], act: play },
      { id: "btn-daily", text: tr("Daily challenge"), badge: today(), style: ["btn", "btn-menu"], act: startDaily },
      { id: "btn-journey", text: tr("Journey"), badge: tr("stage {n} / {total}", { n: Math.min(p.journeyUnlocked + 1, C.JOURNEY_COUNT), total: C.JOURNEY_COUNT }), style: ["btn", "btn-menu"], act: () => show("journey", "stage-0") },
      { id: "btn-practice", text: tr("Practice"), style: ["btn", "btn-menu"], act: () => show("practice", "btn-practice-go") },
      { id: "btn-challenge", text: tr("Challenge"), style: ["btn", "btn-menu"], act: () => show("challenge", "ch-speed") },
      { id: "btn-scores", text: tr("Score chase"), style: ["btn", "btn-menu"], act: showScores },
      { id: "btn-album", text: tr("Object album"), badge: tr("{have} / {total}", { have: Object.keys(p.cards).length, total: C.OBJECT_DEFS.length }), style: ["btn", "btn-menu"], act: () => showAlbum() },
    ];
    if (p.tutorialDone) list.push({ id: "btn-learn", text: tr("Replay lesson"), style: ["btn", "btn-menu"], act: startLearn });
    // the top bar's Help and Settings sit behind this modal menu: offered here too
    list.push({ id: "btn-title-help", text: tr("Help"), style: ["btn", "btn-menu"], act: () => openSub("help") });
    list.push({ id: "btn-title-settings", text: tr("Settings"), style: ["btn", "btn-menu"], act: () => openSub("settings") });
    if (platform.signedIn() && platform.inviteLink()) list.push({ id: "btn-invite", text: pt("invite"), style: ["btn", "btn-menu"], act: copyInvite });
    if (!platform.signedIn()) list.push({ id: "btn-signin", text: pt("signIn"), style: ["btn", "btn-menu"], act: signIn });
    ui.column("title-menu", () => { for (const b of list) button(b, w); }, { spacing: L.shortLand ? 6 : 9, padding: { top: 6 } });
    heading("h3", tr("Achievements"), w, "title-ach");
    badges("title-badges", Object.keys(ACHIEVEMENTS).map((k) => {
      const got = !!p.achievements[k];
      return { text: (got ? "✓ " : "") + tr(ACHIEVEMENTS[k]!.name), on: got, tip: tr(ACHIEVEMENTS[k]!.desc) };
    }), w);
  }, null, undefined, "overlay-keyart");
}
function modesDialog(L: Layout): void {
  dialogFrame(tr("Mode select"), L, 560, (w) => {
    heading("h2", tr("Choose a mode"), w);
    ui.column("modes-menu", () => {
      button({ id: "btn-mode-journey", text: tr("Journey — authored stages, growing difficulty"), style: ["btn", "btn-primary", "btn-menu"], act: () => show("journey", "stage-0") }, w);
      button({ id: "btn-mode-daily", text: tr("Daily — one shared seed per UTC day"), style: ["btn", "btn-menu"], act: startDaily }, w);
      button({ id: "btn-mode-practice", text: tr("Practice — unrated, undo allowed"), style: ["btn", "btn-menu"], act: () => show("practice", "btn-practice-go") }, w);
      button({ id: "btn-mode-challenge", text: tr("Challenge — move limits and speed targets"), style: ["btn", "btn-menu"], act: () => show("challenge", "ch-speed") }, w);
      button({ id: "btn-mode-back", text: tr("Back"), style: ["btn", "btn-menu"], act: toTitle }, w);
    }, { spacing: 9 });
  }, toTitle);
}
function journeyDialog(L: Layout): void {
  const p = progress();
  dialogFrame(tr("Journey stages"), L, 560, (w) => {
    heading("h2", tr("Journey"), w);
    para(tr("Ranked stages. New concepts appear one at a time, then combine. Mastery stages every fifth."), w);
    const gap = 8;
    const minW = 118;
    const cols = Math.max(2, Math.min(4, Math.floor((w + gap) / (minW + gap))));
    const cw = (w - gap * (cols - 1)) / cols;
    for (let c = 0; c * C.CASE_SIZE < C.JOURNEY_COUNT; c++) {
      const stages = C.caseStages(c);
      const done = stages.filter((j) => !!p.bestScores["journey-" + (j + 1)]).length;
      const title = tr(C.CASE_TITLES[c]!);
      heading("h3", tr("Case {n} — {title}", { n: c + 1, title }), w, `case-${c}-title`);
      para(tr("{done} of {total} cleared", { done, total: stages.length }), w, "note", `case-${c}-progress`);
      ui.grid(`case-${c}-grid`, () => {
        for (const i of stages) {
          const open = i <= p.journeyUnlocked;
          const best = p.bestScores["journey-" + (i + 1)];
          const text = tr("Stage {n}", { n: i + 1 }) + (open ? "" : " 🔒");
          button({ id: `stage-${i}`, text, badge: best ? String(best.score) : undefined, disabled: !open, act: () => startJourney(i) }, cw);
        }
      }, { columns: cols, gap });
      const closed = isCaseClosed(c);
      const bonusBest = p.bestScores["bonus-" + (c + 1)];
      if (closed) {
        button({ id: `bonus-${c}`, text: tr("Color-in bonus"), badge: bonusBest ? String(bonusBest.score) : undefined, style: ["btn", "btn-menu"], act: () => startBonus(c) }, w);
      } else {
        para(tr("Clear all 4 stages to unlock the color-in bonus room."), w, "note", `case-${c}-bonus-lock`);
      }
    }
  }, () => show("modes", "btn-mode-journey"), (w) => flow("journey-foot", [{ id: "btn-journey-back", text: tr("Back"), act: () => show("modes", "btn-mode-journey") }], w));
}
function practiceDialog(L: Layout): void {
  dialogFrame(tr("Practice setup"), L, 560, (w) => {
    heading("h2", tr("Practice"), w);
    para(tr("Unrated. Undo is allowed, timers are relaxed, and ratings are unaffected."), w);
    ui.row("pf-diff-row", () => {
      para(tr("Difficulty"), w * 0.45, "body");
      ui.spacer();
      const next = ui.id("pf-diff").select(tr("Difficulty"), app.practiceDiff, [tr("Easy"), tr("Medium"), tr("Hard")]);
      if (next !== app.practiceDiff) app.practiceDiff = next;
    }, { width: w, align: "center" });
    ui.row("pf-seed-row", () => {
      para(tr("Seed (inspectable)"), w * 0.45, "body");
      ui.spacer();
      const v = ui.textField("pf-seed", app.practiceSeed, { maxChars: 9, width: 150 });
      const digits = v.replace(/\D/g, "").slice(0, 9);
      if (digits !== app.practiceSeed) app.practiceSeed = digits;
      if (ui.submitted("pf-seed")) startPractice();
    }, { width: w, align: "center" });
  }, () => show("modes", "btn-mode-practice"), (w) => flow("pf-foot", [
    { id: "btn-practice-go", text: tr("Start practice"), style: ["btn", "btn-primary"], act: startPractice },
    { id: "btn-practice-back", text: tr("Back"), act: () => show("modes", "btn-mode-practice") },
  ], w));
}
function challengeDialog(L: Layout): void {
  dialogFrame(tr("Challenge setup"), L, 560, (w) => {
    heading("h2", tr("Challenge"), w);
    para(tr("Constrained goals. No undo."), w);
    ui.column("ch-menu", () => {
      button({ id: "ch-speed", text: tr("Speed nook — 90 seconds, 8 objects"), style: ["btn", "btn-menu"], act: () => startChallenge("speed") }, w);
      button({ id: "ch-moves", text: tr("Economy — only 14 taps for 10 objects"), style: ["btn", "btn-menu"], act: () => startChallenge("moves") }, w);
      button({ id: "ch-crowded", text: tr("Crowded shelf — 14 objects, heavy decoys"), style: ["btn", "btn-menu"], act: () => startChallenge("crowded") }, w);
      button({ id: "ch-dense", text: tr("Dense room — 30 objects on one long strip"), style: ["btn", "btn-menu"], act: () => startChallenge("dense") }, w);
      button({ id: "ch-change", text: tr("Spot the change — 6 differences between two views"), style: ["btn", "btn-menu"], act: () => startChallenge("change") }, w);
      button({ id: "ch-colorin", text: tr("Color-in nook — paint the monochrome room as you find objects"), style: ["btn", "btn-menu"], act: () => startChallenge("colorin") }, w);
      button({ id: "ch-night", text: tr("Night search — silhouette room lit only by your candle"), style: ["btn", "btn-menu"], act: () => startChallenge("night") }, w);
      button({ id: "ch-back", text: tr("Back"), style: ["btn", "btn-menu"], act: () => show("modes", "btn-mode-challenge") }, w);
    }, { spacing: 9 });
  }, () => show("modes", "btn-mode-challenge"));
}
function setupDialog(L: Layout): void {
  const lv = level;
  if (!lv) { toTitle(); return; }
  const m = currentMode();
  dialogFrame(tr("Round setup"), L, 560, (w) => {
    heading("h2", tr(modeName(m)), w, "setup-title");
    ui.column("setup-rules", () => rulesLines(lv, m).forEach((t, i) => para(t, w, "body", `setup-rule-${i}`)), { spacing: 3 });
    if (m !== "learn" && !lv.nightSearch) {
      const next = ui.id("setup-night").checkbox(tr("Night search (candlelight only)"), app.nightPref);
      if (next !== app.nightPref) setNightPref(next);
    }
    para(tr("Seed {seed} · content v{version} · theme {theme}", { seed: lv.seed.toString(36), version: lv.contentVersion, theme: "@t:" + themeName(lv.theme) }), w, "note", "setup-seed");
  }, toTitle, (w) => flow("setup-foot", [
    { id: "btn-begin", text: tr("Begin"), style: ["btn", "btn-primary"], act: begin },
    { id: "btn-setup-back", text: tr("Back"), act: toTitle },
  ], w));
}
function errorDialog(L: Layout): void {
  dialogFrame(tr("Content error"), L, 560, (w) => {
    heading("h2", tr("Content error"), w);
    para(tr("This stage failed validation: {errors}", { errors: app.setupError }), w);
  }, toTitle, (w) => flow("error-foot", [{ id: "btn-error-back", text: tr("Back"), act: toTitle }], w));
}
function countdownDialog(L: Layout): void {
  dialogFrame(tr("Countdown"), L, 240, (w) => {
    ui.column("countdown-col", () => ui.style(__l10nStyle("countdown")).id("countdown").label(app.countdownText), { width: w, align: "center" });
  }, null);
}
function pauseDialog(L: Layout): void {
  dialogFrame(tr("Paused"), L, 420, (w) => {
    heading("h2", tr("Paused"), w, "pause-title");
    para(tr("The clock is stopped."), w, "note");
    if (app.pauseNote) para(tr("Paused automatically while the tab was hidden. The clock stopped — nothing happened while you were away."), w, "note", "pause-note");
    ui.column("pause-menu", () => {
      button({ id: "btn-resume", text: tr("Resume"), style: ["btn", "btn-primary", "btn-menu"], act: resume }, w);
      button({ id: "btn-pause-settings", text: tr("Settings"), style: ["btn", "btn-menu"], act: () => openSub("settings") }, w);
      button({ id: "btn-pause-help", text: tr("Help"), style: ["btn", "btn-menu"], act: () => openSub("help") }, w);
      button({ id: "btn-leave", text: tr("Leave round"), style: ["btn", "btn-danger", "btn-menu"], act: leaveRound }, w);
    }, { spacing: 9 });
  }, resume);
}
function section(id: string, title: string, w: number, build: () => void): void {
  ui.column(id, () => { heading("h3", title, w); build(); }, { width: w, spacing: 6 });
}
function settingsDialog(L: Layout): void {
  dialogFrame(tr("Settings"), L, 560, (w) => {
    heading("h2", tr("Settings"), w);
    section("set-audio", tr("Audio"), w, () => {
      para(tr("Music, effects and interface volumes and mute are set in the StarHermit Options (F1)."), w, "note");
      button({ id: "btn-options", text: tr("Open Options"), act: () => __l10nOptions() });
    });
    section("set-graphics", tr("Graphics"), w, () => {
      para(tr("Graphics quality, render scale and the frame rate are set in the StarHermit Options (F1)."), w, "note");
    });
    section("set-a11y", tr("Accessibility"), w, () => {
      const next = ui.id("set-haptics").checkbox(tr("Haptics"), platform.settings.haptics);
      if (next !== platform.settings.haptics) platform.setHaptics(next);
      const nightNext = ui.id("set-night").checkbox(tr("Night search by default"), app.nightPref);
      if (nightNext !== app.nightPref) setNightPref(nightNext);
      para(tr("Reduced motion, high contrast, text size and the language are set in the StarHermit Options (F1)."), w, "note");
    });
    section("set-controls", tr("Controls"), w, () => {
      button({ id: "btn-rebind", text: tr("Change keys and buttons"), act: () => requestRebind() });
    });
  }, closeSub, (w) => flow("settings-foot", [{ id: "btn-settings-done", text: tr("Done"), style: ["btn", "btn-primary"], act: closeSub }], w));
}
function helpDialog(L: Layout): void {
  dialogFrame(tr("Help"), L, 600, (w) => {
    heading("h2", tr("How to play"), w);
    para(tr("Inspect the miniature room. The request strip on the left names the objects to find. Select each one in the scene to mark it found; finishing the strip reveals the next set."), w);
    heading("h3", tr("Controls"), w);
    const k = (a: string): string => bindingLabel(a, "keyboard");
    const g = (a: string): string => bindingLabel(a, "gamepad");
    const rows: [string, string][] = [
      [tr("Drag / one finger"), tr("look around")],
      [tr("Wheel / pinch"), tr("zoom")],
      [tr("Tap / click"), tr("select an object")],
      [k("prev") + " · " + k("next"), tr("move between objects")],
      [k("select"), tr("select focused object")],
      [k("hint"), tr("hint")],
      [k("radar"), tr("radar sweep")],
      [k("toggle_view"), tr("before / after view (spot the change)")],
      [k("night_mode"), tr("night search lighting")],
      [k("undo"), tr("undo (practice)")],
      [k("reset_view"), tr("reset view")],
      [k("pause"), tr("pause")],
      [tr("Gamepad") + " " + [g("next"), g("select"), g("pause"), g("hint")].filter(Boolean).join(" / "), tr("stick moves focus, A selects, B pauses, Y hints")],
    ];
    const kw = Math.min(210, w * 0.42);
    rows.forEach(([a, b], i) => ui.row(`bind-${i}`, () => {
      ui.column(`bind-${i}-k`, () => para(a, kw - 20, "badge-text"), { style: "badge", width: kw });
      para(b, w - kw - 12, "body");
    }, { spacing: 12, width: w, align: "center" }));
    heading("h3", tr("Rules"), w);
    para(tr("Only objects named in the strip count. Wrong taps cost {wrong} points; hints cost {hint}. Finishing quickly (under par {par}) adds a time bonus. Ties break on completion, then fewer wrong taps, then faster time.", {
      wrong: R.SCORE.INVALID_PENALTY, hint: R.SCORE.HINT_COST, par: level ? fmtTime(level.parSeconds * 1000) : "—",
    }), w);
  }, closeSub, (w) => flow("help-foot", [{ id: "btn-help-done", text: tr("Done"), style: ["btn", "btn-primary"], act: closeSub }], w));
}
function resultsDialog(L: Layout): void {
  const r = app.results;
  if (!r) { toTitle(); return; }
  const bd = r.bd;
  dialogFrame(tr("Results"), L, 560, (w) => {
    heading("h2", tr(r.headline), w, "results-headline");
    const rows: [string, string][] = [
      [tr("Objects found ({n})", { n: bd.found }), "+" + bd.items],
      [tr("Request strips cleared"), "+" + bd.waves],
      [tr("Time bonus"), "+" + bd.time],
      [tr("Wrong taps ({n})", { n: r.invalids }), "−" + bd.invalidPenalty],
      [tr("Hints used ({n})", { n: r.hintsUsed }), "−" + bd.hintCost],
    ];
    if (bd.radarCost) rows.push([tr("Radar sweeps ({n})", { n: bd.radarCost / R.SCORE.RADAR_COST }), "−" + bd.radarCost]);
    if (bd.undoCost) rows.push([tr("Undos"), "−" + bd.undoCost]);
    ui.column("score-table", () => {
      rows.forEach(([a, b], i) => ui.row(`score-${i}`, () => { para(a, w - 90, "score-cell"); ui.spacer(); ui.style(__l10nStyle("score-cell")).label(b); }, { style: "score-row", width: w, align: "center" }));
      ui.row("score-total", () => { ui.style(__l10nStyle("score-total")).label(tr("Total")); ui.spacer(); ui.style(__l10nStyle("score-total")).id("results-total").label(String(bd.total)); }, { style: "score-total-row", width: w, align: "center" });
    }, { width: w, spacing: 0 });
    para(tr("Time {time} · seed {seed} · {n} left unfound", { time: fmtTime(r.elapsedMs), seed: r.seed.toString(36), n: bd.remaining }), w, "note", "results-sub");
    if (r.mode === "daily") para(tr("Daily score saved to your progress."), w);
    if (app.lb) para(app.lb.state === "leaderboardRank" ? pt("leaderboardRank", { rank: app.lb.rank ?? "" }) : pt(app.lb.state), w, "body", "results-lb");
    if (r.caseNote) {
      const cn = r.caseNote;
      para(tr("Clue: the {name} was left at the scene.", { name: objName(cn.clue) }), w, "body", "results-clue");
      if (cn.closed) {
        heading("h3", tr("Case closed: {title}!", { title: tr(C.CASE_TITLES[cn.caseNo]!) }), w, "results-case-closed");
        for (const j of C.caseStages(cn.caseNo)) {
          const lv = C.journeyLevel(j);
          para("• " + tr("Clue: the {name} was left at the scene.", { name: objName(lv.items[lv.waves.flat().slice(-1)[0]!]!.name) }), w, "note");
        }
        if ((cn.caseNo + 1) * C.CASE_SIZE < C.JOURNEY_COUNT) para(tr("A new case opens: {title}.", { title: tr(C.CASE_TITLES[cn.caseNo + 1]!) }), w);
      }
    }
    if (r.newCards.length) {
      para(tr("New object cards filed:"), w);
      badges("results-cards", r.newCards.map((k) => ({ text: "★ " + kindName(k), on: true })), w);
    }
    if (r.newAch.length) {
      para(tr("Achievement unlocked:"), w);
      badges("results-ach", r.newAch.map((n) => ({ text: "✓ " + tr(n), on: true })), w);
    }
  }, null, (w) => {
    const btns: Btn[] = [{ id: "btn-retry", text: tr("Retry"), style: ["btn", "btn-primary"], act: retry }];
    if (r.canBonus != null) btns.push({ id: "btn-bonus", text: tr("Color-in bonus"), style: ["btn", "btn-primary"], act: () => startBonus(r.canBonus!) });
    if (r.canNext) btns.push({ id: "btn-next", text: tr("Next stage"), act: nextStage });
    if (r.newCards.length) btns.push({ id: "btn-results-album", text: tr("Object album"), act: () => showAlbum(r.newCards[0]) });
    if (r.mode === "daily") btns.push({ id: "btn-board", text: tr("Leaderboard"), act: showScores });
    btns.push({ id: "btn-menu", text: tr("Menu"), act: toProgression });
    flow("results-foot", btns, w);
  });
}
function progressionDialog(L: Layout): void {
  const p = progress();
  dialogFrame(tr("Progression"), L, 560, (w) => {
    heading("h2", tr("Progress"), w);
    const next = p.journeyUnlocked < C.JOURNEY_COUNT ? tr("Next journey stage: {n}.", { n: p.journeyUnlocked + 1 }) : tr("Journey complete — mastery track finished!");
    para(next + " " + tr("Objects found all-time: {n}. Daily streak: {days} day(s).", { n: p.foundTotal, days: p.dailyStreak.count }), w, "body", "progress-text");
    para(tr("Object cards collected: {have} of {total}.", { have: Object.keys(p.cards).length, total: C.OBJECT_DEFS.length }), w, "note", "progress-cards");
  }, toTitle, (w) => flow("progress-foot", [
    { id: "btn-back-title", text: tr("Back to title"), style: ["btn", "btn-primary"], act: toTitle },
    { id: "btn-prog-album", text: tr("Object album"), act: () => showAlbum() },
  ], w));
}
function albumDialog(L: Layout): void {
  const p = progress();
  const total = C.OBJECT_DEFS.length;
  const have = C.OBJECT_DEFS.filter((d) => !!p.cards[d.kind]).length;
  const back = (): void => { if (app.phase === "results") show("results", "btn-retry"); else toTitle(); };
  dialogFrame(tr("Object album"), L, 600, (w) => {
    heading("h2", tr("Object album"), w, "album-heading");
    para(tr("{have} of {total} kinds collected", { have, total }), w, "note", "album-count");
    ui.progress(total ? have / total : 0, w);
    const sel = app.albumKind && p.cards[app.albumKind] ? app.albumKind : null;
    if (sel) {
      const entry = p.cards[sel]!;
      const adj = entry.sample.split(" ")[0] ?? "";
      const hex = "#" + (C.ADJ_COLORS[adj] ?? 0xffb84d).toString(16).padStart(6, "0");
      ui.column("album-detail", () => {
        ui.row("album-detail-head", () => {
          ui.style(__l10nStyle({ text: { color: hex, size: 18 } })).label("●");
          heading("h3", kindName(sel), w - 58, "album-detail-title");
        }, { spacing: 8, align: "center" });
        if (entry.sample) para(tr("First found: {name}", { name: objName(entry.sample) }), w - 28, "body", "album-detail-sample");
        para(tr("Found {n} time(s)", { n: entry.count }), w - 28, "note", "album-detail-count");
        if (C.CARD_NOTES[sel]) para(tr(C.CARD_NOTES[sel]!), w - 28, "body", "album-detail-note");
      }, { style: "rail", width: w, spacing: 5 });
    } else if (have === 0) {
      para(tr("Find objects in any room to file their cards here."), w, "note", "album-empty");
    }
    const gap = 8;
    const cols = Math.max(2, Math.min(4, Math.floor((w + gap) / 138)));
    const cw = (w - gap * (cols - 1)) / cols;
    ui.grid("album-grid", () => {
      for (const d of C.OBJECT_DEFS) {
        const entry = p.cards[d.kind];
        if (entry) {
          const active = d.kind === sel;
          button({
            id: `card-${d.kind}`, text: kindName(d.kind), badge: String(entry.count),
            style: active ? ["btn", "btn-primary"] : ["btn"],
            act: () => { app.albumKind = d.kind; },
          }, cw);
        } else {
          button({ id: `card-${d.kind}`, text: "???", disabled: true, act: () => undefined }, cw);
        }
      }
    }, { columns: cols, gap });
  }, back, (w) => flow("album-foot", [{ id: "btn-album-back", text: tr("Back"), act: back }], w));
}
function scoresDialog(L: Layout): void {
  const b = app.board;
  dialogFrame(tr("Leaderboard"), L, 560, (w) => {
    heading("h2", tr("Score chase"), w);
    if (!b) return;
    if (b.note) para(tr(b.note), w, "note", "scores-note");
    if (b.loading) { para(tr("Loading…"), w, "note"); return; }
    const c1 = 44, c3 = 80, c2 = w - c1 - c3 - 16;
    const row = (id: string, a: string, n: string, s: string, cls: string): void => { ui.row(id, () => {
      ui.column(`${id}-a`, () => ui.style(__l10nStyle(cls)).label(a), { width: c1 });
      ui.column(`${id}-n`, () => para(n, c2, cls), { width: c2 });
      ui.column(`${id}-s`, () => ui.style(__l10nStyle(cls)).label(s), { width: c3, align: "end" });
    }, { style: "score-row", width: w, spacing: 8, align: "center" }); };
    row("board-head", "#", tr(b.who), tr("Score"), "board-head");
    if (!b.rows.length) para(platform.signedIn() ? tr("No entries yet.") : tr("No local scores yet."), w, "body", "scores-empty");
    b.rows.forEach((e, i) => row(`board-${i}`, e.rank, e.name, String(e.score), e.you ? "board-you" : "board-cell"));
  }, () => (app.phase === "results" ? show("results", "btn-retry") : toTitle()), (w) => flow("scores-foot", [
    { id: "btn-scores-back", text: tr("Back"), act: () => (app.phase === "results" ? show("results", "btn-retry") : toTitle()) },
  ], w));
}

// ------------------------------------------------------------------ the toast


export function drawScreens(): void {
  if (!(app.sub === "help")) { drawScreensImmediate(); return; }
  const actions = ["pause","prev","next","select","hint","radar","toggle_view","night_mode","undo","reset_view"];
  const version = JSON.stringify([(app as any).settings ?? (app as any).options ?? {}, (platform as any).options ?? {}, actions.map((action) => bindings(action))]);
  ui.retain!("help-screen", version, drawScreensImmediate);
}
