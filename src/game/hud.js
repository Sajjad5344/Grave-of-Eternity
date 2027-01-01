// Canvas HUD: vitality/stamina bars, prompts, toasts, title / pause / death
// overlays and the controls hint.

import { VIEW_W, VIEW_H } from '../core/constants.js';
import { clamp, rr, withAlpha } from '../core/gfx.js';
import { C } from '../core/theme.js';

export class HUD {
  constructor(game) {
    this.g = game;
    this.showHelp = true;
    this.toast_ = null;
  }

  toast(text, dur = 3) {
    this.toast_ = { text, t: dur, dur };
  }

  draw(x, time) {
    const g = this.g;

    if (g.state === 'title') { this.drawTitle(x, time); return; }

    this.drawBars(x);

    if (this.showHelp && g.state === 'play') this.drawHelp(x);

    if (g.prompt && g.state === 'play') this.drawPrompt(x, g.prompt);

    if (this.toast_) {
      const a = clamp(this.toast_.t / 0.4, 0, 1) * clamp((this.toast_.dur - this.toast_.t) / 0.3, 0, 1);
      x.globalAlpha = clamp(a, 0, 1);
      this.text(x, this.toast_.text, VIEW_W / 2, 44, '11px Georgia, serif', C.uiInk, 'center');
      x.globalAlpha = 1;
      this.toast_.t -= 1 / 60;
      if (this.toast_.t <= 0) this.toast_ = null;
    }

    // low HP pulse
    if (g.player.hp > 0 && g.player.hp < 30) {
      const a = 0.10 + Math.sin(time * 4) * 0.05;
      const grad = x.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 60, VIEW_W / 2, VIEW_H / 2, 220);
      grad.addColorStop(0, 'rgba(126,31,34,0)');
      grad.addColorStop(1, `rgba(126,31,34,${a})`);
      x.fillStyle = grad;
      x.fillRect(0, 0, VIEW_W, VIEW_H);
    }

    if (g.state === 'pause') this.drawPause(x);
    if (g.state === 'dead') this.drawDeath(x, time);
  }

  drawBars(x) {
    const p = this.g.player;
    const px = 10, py = 10;

    x.fillStyle = C.uiBack;
    x.fillRect(px - 4, py - 4, 128, 24);
    x.strokeStyle = withAlpha(C.gold, 0.35);
    x.lineWidth = 1;
    x.strokeRect(px - 3.5, py - 3.5, 127, 23);

    // HP
    x.fillStyle = C.hpBack;
    x.fillRect(px, py, 116, 6);
    const hpw = 116 * clamp(p.hp / p.maxhp, 0, 1);
    x.fillStyle = C.hp;
    x.fillRect(px, py, hpw, 6);
    x.fillStyle = C.hpDark;
    x.fillRect(px, py + 4, hpw, 2);
    x.fillStyle = 'rgba(255,220,220,0.35)';
    x.fillRect(px, py, hpw, 1);

    // Stamina
    x.fillStyle = C.stBack;
    x.fillRect(px, py + 9, 88, 4);
    const stw = 88 * clamp(p.st / p.maxst, 0, 1);
    x.fillStyle = C.st;
    x.fillRect(px, py + 9, stw, 4);
    x.fillStyle = C.stDark;
    x.fillRect(px, py + 11, stw, 2);

    // tiny cross emblem
    x.fillStyle = withAlpha(C.gold, 0.8);
    x.fillRect(px + 118, py + 1, 1, 6);
    x.fillRect(px + 116, py + 3, 5, 1);
  }

  drawPrompt(x, text) {
    const label = text.label;
    const px = VIEW_W / 2, py = VIEW_H - 40;
    x.font = '10px Georgia, serif';
    const w = x.measureText(label).width + 26;
    x.fillStyle = C.uiBack;
    rr(x, px - w / 2, py - 11, w, 16, 3);
    x.fill();
    x.strokeStyle = withAlpha(C.gold, 0.3);
    x.stroke();
    // key box
    x.fillStyle = withAlpha(C.gold, 0.85);
    rr(x, px - w / 2 + 5, py - 8, 11, 10, 2);
    x.fill();
    x.fillStyle = '#14100a';
    x.font = 'bold 8px Georgia, serif';
    x.textAlign = 'center';
    x.fillText('E', px - w / 2 + 10.5, py - 0.5);
    this.text(x, label, px + 8, py + 0.5, '10px Georgia, serif', C.uiInk, 'center');
  }

  drawHelp(x) {
    const lines = [
      'A / D — move      Space — jump      C — roll',
      'J / LMB — sword      K / RMB — crossbow',
      'Shift — sprint      E — interact      H — hide help',
    ];
    x.globalAlpha = 0.55;
    for (let i = 0; i < lines.length; i++) {
      this.text(x, lines[i], VIEW_W - 8, VIEW_H - 34 + i * 10, '8px Georgia, serif', C.uiDim, 'right');
    }
    x.globalAlpha = 1;
  }

  drawTitle(x, time) {
    x.fillStyle = 'rgba(2,3,7,0.38)';
    x.fillRect(0, 0, VIEW_W, VIEW_H);

    const cx = VIEW_W / 2;
    x.textAlign = 'center';

    // glow behind title
    const g = x.createRadialGradient(cx, 78, 4, cx, 78, 90);
    g.addColorStop(0, 'rgba(201,162,75,0.16)');
    g.addColorStop(1, 'rgba(201,162,75,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, VIEW_W, 160);

    x.font = 'bold 25px Georgia, "Times New Roman", serif';
    x.shadowColor = 'rgba(201,162,75,0.55)';
    x.shadowBlur = 14;
    x.fillStyle = C.bone;
    x.fillText('GRAVE OF ETERNITY', cx, 76);
    x.shadowBlur = 0;

    x.fillStyle = withAlpha(C.gold, 0.9);
    x.fillRect(cx - 70, 88, 140, 1);
    x.fillRect(cx - 6, 86, 12, 3);

    x.font = 'italic 10px Georgia, serif';
    x.fillStyle = C.uiDim;
    x.fillText('a penitent’s framework', cx, 106);

    if (Math.floor(time * 1.6) % 2 === 0) {
      x.font = '11px Georgia, serif';
      x.fillStyle = C.uiInk;
      x.fillText('— press any key —', cx, 140);
    }

    x.font = '8px Georgia, serif';
    x.fillStyle = withAlpha(C.uiDim, 0.8);
    x.fillText('A/D move · Space jump · C roll · J sword · K crossbow', cx, VIEW_H - 26);
  }

  drawPause(x) {
    x.fillStyle = 'rgba(2,3,7,0.6)';
    x.fillRect(0, 0, VIEW_W, VIEW_H);
    x.textAlign = 'center';
    x.font = 'bold 18px Georgia, serif';
    x.fillStyle = C.bone;
    x.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 8);
    x.font = '9px Georgia, serif';
    x.fillStyle = C.uiDim;
    x.fillText('Esc — resume', VIEW_W / 2, VIEW_H / 2 + 12);
  }

  drawDeath(x, time) {
    const a = clamp((this.g.deathT - 0.6) / 1.2, 0, 1);
    x.fillStyle = `rgba(10,2,3,${0.55 * a})`;
    x.fillRect(0, 0, VIEW_W, VIEW_H);
    if (a <= 0) return;
    x.textAlign = 'center';
    x.globalAlpha = a;
    x.font = 'bold 22px Georgia, serif';
    x.fillStyle = C.bloodBright;
    x.shadowColor = 'rgba(126,31,34,0.8)';
    x.shadowBlur = 16;
    x.fillText('THE THREAD IS CUT', VIEW_W / 2, VIEW_H / 2 - 6);
    x.shadowBlur = 0;
    x.font = '10px Georgia, serif';
    x.fillStyle = C.uiInk;
    x.fillText('press  R  to rise again', VIEW_W / 2, VIEW_H / 2 + 18);
    x.globalAlpha = 1;
  }

  text(x, str, px, py, font, color, align) {
    x.font = font;
    x.fillStyle = color;
    x.textAlign = align || 'left';
    x.fillText(str, px, py);
  }
}
