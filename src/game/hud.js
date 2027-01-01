// Canvas HUD: vitality/stamina/arrow counters, prompts, toasts, title /
// pause / settings / death overlays and the controls hint.
// All text is drawn large with a dark outline so it stays readable when the
// 480×270 buffer is scaled up.

import { ARROW_MAX } from '../core/constants.js';
// HUD is authored in a fixed 480x270 logical space (the Game scales it to
// the render resolution), independent of the internal pixel count.
const VIEW_W = 480;
const VIEW_H = 270;
import { clamp, rr, withAlpha } from '../core/gfx.js';
import { C } from '../core/theme.js';
import { BINDABLE_ACTIONS, ACTION_LABELS, primaryBinding, formatBinding } from '../core/input.js';

const SERIF = 'Georgia, "Times New Roman", serif';

export class HUD {
  constructor(game) {
    this.g = game;
    this.showHelp = true;
    this.toast_ = null;
  }

  toast(text, dur = 3) {
    this.toast_ = { text, t: dur, dur };
  }

  // Menu layouts (shared with the Game's input handling).
  pauseRows() {
    return [
      { id: 'resume', label: 'Resume' },
      { id: 'settings', label: 'Settings' },
      { id: 'title', label: 'Abandon to Title' },
    ];
  }

  titleRows() {
    return [
      { id: 'start', label: 'Begin the Pilgrimage' },
      { id: 'settings', label: 'Settings' },
    ];
  }

  // Start-menu item rects (480x270 logical space, like menuRects).
  titleRects() {
    const w = 210, rowH = 24, y0 = 142;
    return this.titleRows().map((r, i) => ({ ...r, x: VIEW_W / 2 - w / 2, y: y0 + i * rowH, w, h: rowH - 4 }));
  }

  settingsRows(page = 'main') {
    if (page === 'controls') {
      const rows = BINDABLE_ACTIONS.map(a => ({
        id: `bind:${a}`, label: ACTION_LABELS[a], value: primaryBinding(a), action: a,
      }));
      rows.push({ id: 'resetKeys', label: 'Reset keys', value: 'Enter' });
      rows.push({ id: 'back', label: 'Back', value: '' });
      return rows;
    }
    const s = this.g.settings;
    return [
      { id: 'sound', label: 'Sound', value: s.sound ? 'On' : 'Off' },
      { id: 'quality', label: 'Graphics', value: s.quality[0].toUpperCase() + s.quality.slice(1) },
      { id: 'grain', label: 'Film grain', value: s.grain ? 'On' : 'Off' },
      { id: 'shake', label: 'Screen shake', value: s.shake ? 'On' : 'Off' },
      { id: 'help', label: 'Control hints', value: s.help ? 'On' : 'Off' },
      { id: 'controls', label: 'Controls', value: '›' },
      { id: 'fullscreen', label: 'Fullscreen', value: 'Enter' },
      { id: 'back', label: 'Back', value: '' },
    ];
  }

  menuRects(rows, controls = false) {
    if (controls) {
      // Two columns so every binding fits the 480x270 buffer.
      const colW = 188, gap = 16, rowH = 16;
      const x0 = VIEW_W / 2 - (colW * 2 + gap) / 2;
      const rowCount = Math.ceil(rows.length / 2);
      const h = 34 + rowCount * rowH + 12;
      const y0 = VIEW_H / 2 - h / 2 + 6;
      return rows.map((r, i) => ({
        ...r,
        x: x0 + (i % 2) * (colW + gap),
        y: y0 + 30 + Math.floor(i / 2) * rowH,
        w: colW, h: rowH - 3,
      }));
    }
    const w = 210;
    const rowH = 19;
    const h = 34 + rows.length * rowH + 12;
    const x0 = VIEW_W / 2 - w / 2;
    const y0 = VIEW_H / 2 - h / 2 + 6;
    return rows.map((r, i) => ({ ...r, x: x0, y: y0 + 30 + i * rowH, w, h: rowH - 3 }));
  }

  rowAt(rects, mx, my) {
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return i;
    }
    return -1;
  }

  draw(x, time) {
    const g = this.g;

    if (g.state === 'title') { this.drawTitle(x, time); return; }

    this.drawBars(x);

    if (g.state === 'play') {
      if (g.prompt) this.drawPrompt(x, g.prompt);
      else if (this.showHelp) this.drawHelp(x);
    }

    if (this.toast_) {
      const a = clamp(this.toast_.t / 0.4, 0, 1) * clamp((this.toast_.dur - this.toast_.t) / 0.3, 0, 1);
      x.globalAlpha = clamp(a, 0, 1);
      this.text(x, this.toast_.text, VIEW_W / 2, 48, `bold 13px ${SERIF}`, C.uiInk, 'center');
      x.globalAlpha = 1;
      this.toast_.t -= 1 / 60;
      if (this.toast_.t <= 0) this.toast_ = null;
    }

    // low HP pulse
    if (g.player.hp > 0 && g.player.hp < 30 && g.state === 'play') {
      const a = 0.10 + Math.sin(time * 4) * 0.05;
      const grad = x.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 60, VIEW_W / 2, VIEW_H / 2, 220);
      grad.addColorStop(0, 'rgba(126,31,34,0)');
      grad.addColorStop(1, `rgba(126,31,34,${a})`);
      x.fillStyle = grad;
      x.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    if (g.state === 'pause') this.drawMenu(x, 'PAUSED', this.pauseRows());
    if (g.state === 'settings') {
      const controls = g.settingsPage === 'controls';
      this.drawMenu(x, controls ? 'CONTROLS' : 'SETTINGS', this.settingsRows(g.settingsPage), controls);
    }
    if (g.state === 'dead') this.drawDeath(x);
  }

  drawBars(x) {
    const p = this.g.player;
    const px = 12, py = 12;

    x.fillStyle = 'rgba(4,6,12,0.66)';
    rr(x, px - 6, py - 6, 150, 34, 4);
    x.fill();
    x.strokeStyle = withAlpha(C.gold, 0.4);
    x.lineWidth = 1;
    x.stroke();

    // HP
    x.fillStyle = C.hpBack;
    x.fillRect(px, py, 122, 7);
    const hpw = 122 * clamp(p.hp / p.maxhp, 0, 1);
    x.fillStyle = C.hp;
    x.fillRect(px, py, hpw, 7);
    x.fillStyle = C.hpDark;
    x.fillRect(px, py + 5, hpw, 2);
    x.fillStyle = 'rgba(255,220,220,0.4)';
    x.fillRect(px, py, hpw, 1);

    // Stamina
    x.fillStyle = C.stBack;
    x.fillRect(px, py + 10, 94, 5);
    const stw = 94 * clamp(p.st / p.maxst, 0, 1);
    x.fillStyle = C.st;
    x.fillRect(px, py + 10, stw, 5);
    x.fillStyle = C.stDark;
    x.fillRect(px, py + 13, stw, 2);

    // arrows (finite ammo)
    const ax = px + 100, ay = py + 12;
    x.save();
    x.translate(ax, ay);
    x.strokeStyle = C.woodLight; x.lineWidth = 1.4;
    x.beginPath(); x.moveTo(-5, 0); x.lineTo(4, 0); x.stroke();
    x.fillStyle = C.steelEdge;
    x.beginPath(); x.moveTo(4, -2); x.lineTo(7, 0); x.lineTo(4, 2); x.closePath(); x.fill();
    x.fillStyle = '#b8a888';
    x.beginPath(); x.moveTo(-5, 0); x.lineTo(-2, -2); x.lineTo(-2, 0); x.lineTo(-2, 2); x.closePath(); x.fill();
    x.restore();
    const lowAmmo = p.arrows <= 5;
    this.text(x, `× ${p.arrows}`, ax + 10, ay + 3.5, `bold 10px ${SERIF}`, lowAmmo ? C.bloodBright : C.uiInk, 'left');
    void ARROW_MAX;
  }

  drawPrompt(x, prompt) {
    const label = prompt.label;
    const px = VIEW_W / 2, py = VIEW_H - 34;
    const keyLabel = primaryBinding('interact');
    x.font = `bold 12px ${SERIF}`;
    const labelW = x.measureText(label).width;
    x.font = `bold 10px ${SERIF}`;
    const keyW = Math.max(14, x.measureText(keyLabel).width + 8);
    const w = labelW + keyW + 26;
    x.fillStyle = 'rgba(4,6,12,0.78)';
    rr(x, px - w / 2, py - 13, w, 22, 4);
    x.fill();
    x.strokeStyle = withAlpha(C.gold, 0.55);
    x.stroke();
    x.fillStyle = withAlpha(C.gold, 0.9);
    rr(x, px - w / 2 + 6, py - 9, keyW, 14, 2);
    x.fill();
    x.fillStyle = '#14100a';
    x.font = `bold 10px ${SERIF}`;
    x.textAlign = 'center';
    x.fillText(keyLabel, px - w / 2 + 6 + keyW / 2, py + 1.5);
    this.text(x, label, px - w / 2 + 14 + keyW + labelW / 2, py + 1.5, `bold 12px ${SERIF}`, C.uiInk, 'center');
  }

  drawHelp(x) {
    const lines = [
      `${primaryBinding('left')} / ${primaryBinding('right')} move · ${primaryBinding('jump')} jump · ${primaryBinding('down')}+${primaryBinding('jump')} drop`,
      `${primaryBinding('roll')} roll · ${primaryBinding('sprint')} sprint · ${formatBinding('attack')} sword`,
      `Hold ${formatBinding('bow')} — draw bow, release to loose`,
      `Hold ${primaryBinding('attack')} — heavy · ${primaryBinding('special')} + attack — spin`,
      `Attack while rolling / sprinting — dash strike`,
      `${primaryBinding('up')} / ${primaryBinding('down')} in air + attack = high / low slash`,
      `${primaryBinding('interact')} interact · ${primaryBinding('pause')} menu · ${primaryBinding('settings')} settings · ${primaryBinding('mute')} mute`,
    ];
    x.font = `10px ${SERIF}`;
    let w = 0;
    for (const l of lines) w = Math.max(w, x.measureText(l).width);
    const px = VIEW_W - w - 20;
    const py = VIEW_H - lines.length * 14 - 16;
    x.fillStyle = 'rgba(4,6,12,0.62)';
    rr(x, px - 8, py - 6, w + 16, lines.length * 14 + 8, 4);
    x.fill();
    x.strokeStyle = withAlpha(C.gold, 0.22);
    x.stroke();
    for (let i = 0; i < lines.length; i++) {
      this.text(x, lines[i], px, py + 6 + i * 14, `10px ${SERIF}`, withAlpha(C.uiInk, 0.92), 'left');
    }
  }

  drawMenu(x, title, rows, controls = false) {
    x.fillStyle = 'rgba(2,3,7,0.62)';
    x.fillRect(0, 0, VIEW_W, VIEW_H);

    const rects = this.menuRects(rows, controls);
    const first = rects[0];
    const last = rects[rects.length - 1];
    const minX = Math.min(...rects.map(r => r.x));
    const maxX = Math.max(...rects.map(r => r.x + r.w));
    const maxY = Math.max(...rects.map(r => r.y + r.h));
    const panelH = maxY - first.y + 52;
    const panelY = first.y - 40;

    x.fillStyle = 'rgba(5,7,13,0.88)';
    rr(x, minX - 14, panelY, (maxX - minX) + 28, panelH, 6);
    x.fill();
    x.strokeStyle = withAlpha(C.gold, 0.5);
    x.lineWidth = 1;
    x.stroke();

    x.font = `bold 17px ${SERIF}`;
    x.textAlign = 'center';
    x.fillStyle = C.bone;
    x.shadowColor = 'rgba(0,0,0,0.9)'; x.shadowBlur = 4;
    x.fillText(title, VIEW_W / 2, panelY + 24);
    x.shadowBlur = 0;

    const sel = this.g.menuSel;
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      const on = i === sel;
      if (on) {
        x.fillStyle = 'rgba(201,162,75,0.16)';
        rr(x, r.x - 4, r.y - 1, r.w + 8, r.h + 2, 3);
        x.fill();
        x.fillStyle = C.gold;
        x.fillRect(r.x - 6, r.y + r.h / 2 - 1, 4, 2);
      }
      const rebindingThis = this.g.rebinding && r.id === `bind:${this.g.rebinding}`;
      const label = rebindingThis
        ? 'press a key…'
        : (r.value !== undefined && r.value !== '' ? `${r.label}  —  ${r.value}` : r.label);
      const fontPx = controls ? (on ? 11 : 10) : (on ? 12 : 11);
      this.text(x, label, r.x + r.w / 2, r.y + r.h / 2 + 4,
        `bold ${fontPx}px ${SERIF}`,
        rebindingThis ? C.gold : (on ? C.uiInk : withAlpha(C.uiInk, 0.72)), 'center');
    }

    const footY = Math.max(...rects.map(r => r.y + r.h)) + 16;
    if (this.g.rebinding) {
      const pulse = 0.65 + Math.sin(this.g.time * 6) * 0.35;
      x.globalAlpha = pulse;
      this.text(x, `press a key or mouse button for ${ACTION_LABELS[this.g.rebinding]} — Esc cancels`,
        VIEW_W / 2, footY, `bold 11px ${SERIF}`, C.gold, 'center');
      x.globalAlpha = 1;
    } else if (controls) {
      this.text(x, `${primaryBinding('up')} / ${primaryBinding('down')} + ${primaryBinding('left')} / ${primaryBinding('right')} or mouse — choose · ${primaryBinding('confirm')} — change key · ${primaryBinding('pause')} — back`,
        VIEW_W / 2, footY, `10px ${SERIF}`, C.uiDim, 'center');
    } else {
      this.text(x, `${primaryBinding('up')} / ${primaryBinding('down')} or mouse — choose · ${primaryBinding('confirm')} — confirm · ${primaryBinding('pause')} — back`,
        VIEW_W / 2, footY, `10px ${SERIF}`, C.uiDim, 'center');
    }
  }

  drawTitle(x, time) {
    x.fillStyle = 'rgba(2,3,7,0.42)';
    x.fillRect(0, 0, VIEW_W, VIEW_H);

    const cx = VIEW_W / 2;
    x.textAlign = 'center';

    const g = x.createRadialGradient(cx, 78, 4, cx, 78, 95);
    g.addColorStop(0, 'rgba(201,162,75,0.18)');
    g.addColorStop(1, 'rgba(201,162,75,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, VIEW_W, 165);

    x.font = `bold 26px ${SERIF}`;
    x.shadowColor = 'rgba(201,162,75,0.55)';
    x.shadowBlur = 14;
    x.fillStyle = C.bone;
    x.fillText('GRAVE OF ETERNITY', cx, 78);
    x.shadowBlur = 0;

    x.fillStyle = withAlpha(C.gold, 0.9);
    x.fillRect(cx - 72, 90, 144, 1);
    x.fillRect(cx - 6, 88, 12, 3);

    this.text(x, 'a penitent’s framework', cx, 109, `italic 11px ${SERIF}`, C.uiDim, 'center');

    // start menu
    const rows = this.titleRows();
    const rects = this.titleRects();
    const sel = clamp(this.g.menuSel, 0, rows.length - 1);
    for (let i = 0; i < rows.length; i++) {
      const r = rects[i];
      const on = i === sel;
      if (on) {
        x.fillStyle = 'rgba(201,162,75,0.16)';
        rr(x, r.x - 4, r.y - 1, r.w + 8, r.h + 2, 3);
        x.fill();
        x.fillStyle = C.gold;
        x.fillRect(r.x - 8, r.y + r.h / 2 - 1, 4, 2);
      }
      this.text(x, rows[i].label, r.x + r.w / 2, r.y + r.h / 2 + 4,
        `bold ${on ? 14 : 13}px ${SERIF}`, on ? C.uiInk : withAlpha(C.uiInk, 0.72), 'center');
    }

    this.text(x, `${primaryBinding('left')}/${primaryBinding('right')} move · ${primaryBinding('jump')} jump · ${primaryBinding('roll')} roll · ${primaryBinding('attack')} sword · hold ${primaryBinding('bow')} bow`, cx, VIEW_H - 30, `10px ${SERIF}`, withAlpha(C.uiInk, 0.85), 'center');
    this.text(x, `${primaryBinding('up')} / ${primaryBinding('down')} — choose · ${primaryBinding('confirm')} — confirm · ${primaryBinding('mute')} — mute`, cx, VIEW_H - 16, `10px ${SERIF}`, C.uiDim, 'center');
  }

  drawDeath(x) {
    const a = clamp((this.g.deathT - 0.6) / 1.2, 0, 1);
    x.fillStyle = `rgba(10,2,3,${0.55 * a})`;
    x.fillRect(0, 0, VIEW_W, VIEW_H);
    if (a <= 0) return;
    x.globalAlpha = a;
    x.font = `bold 24px ${SERIF}`;
    x.textAlign = 'center';
    x.fillStyle = '#3c0d10';
    x.fillText('THE THREAD IS CUT', VIEW_W / 2 + 1, VIEW_H / 2 - 5);
    x.fillStyle = C.bloodBright;
    x.shadowColor = 'rgba(126,31,34,0.8)';
    x.shadowBlur = 16;
    x.fillText('THE THREAD IS CUT', VIEW_W / 2, VIEW_H / 2 - 6);
    x.shadowBlur = 0;
    this.text(x, `press  ${primaryBinding('respawn')}  to rise again`, VIEW_W / 2, VIEW_H / 2 + 20, `bold 13px ${SERIF}`, C.uiInk, 'center');
    x.globalAlpha = 1;
  }

  // Text with a soft dark outline for readability at small sizes.
  text(x, str, px, py, font, color, align) {
    x.font = font;
    x.textAlign = align || 'left';
    x.fillStyle = 'rgba(0,0,0,0.85)';
    x.fillText(str, px + 1, py + 1);
    x.fillStyle = color;
    x.fillText(str, px, py);
  }
}
