/* ============================================================================
   场景内交互子系统 (Diegetic Interaction System · 微光墨韵绘本风)
   ----------------------------------------------------------------------------
   1. 8 座标志性建筑：靠近长按 E 0.8s 蓄力共鸣（Zoom 1.0 -> 1.18 + 螺旋汇聚粒子 + 环形进度弧）
      共鸣后触发平滑建筑蜕变动画（transformProgress: 0 -> 1）与持续微光粒子
   2. 极简「单句场景诗意字幕」（无方框、无发言者标签，同屏严格最多 1 句，平滑替换淡出）
   3. 底部聚焦柔光对话框（保留打字机逐字流淌 + 严格防连跳 + 回响停顿）
   4. 0.20x 子弹时间「破茧式」能力觉醒（身旁呼吸按键图标，当场按出新技能破茧）
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const RESONANCE_DURATION = 0.55;
  const RESONANCE_RADIUS = 104;

  class DiegeticSystem {
    constructor(game) {
      this.game = game;
      this.storyNodes = [];
      this.cocoonTriggers = [];
      this.activeCocoon = null;
      this.chargingNode = null;
      this.activeChoiceNode = null;
      this.pendingChoiceNode = null;
      this.pendingChoiceTimer = 0;
      this.activeOptions = [];
      this.choiceStage = "idle"; // idle | picking | echo
      this._pendingPostAction = null;
      this._moteTick = 0;
      this._transformParticleClock = 0;
      this.activeCaption = null;
      this.fadingCaption = null;
      this._twFullText = "";
      this._twShownLen = 0;
      this._twCharCount = 0;
      this._twTimer = 0;
      this._twCps = 40;
      this._twTargetEl = null;
      this._twOnDone = null;
    }

    startTypewriter(el, text, cps = 40, onDone = null) {
      if (!el) {
        if (typeof onDone === "function") onDone();
        return;
      }
      this._twFullText = String(text || "");
      this._twShownLen = 0;
      this._twCharCount = 0;
      this._twTimer = 0;
      this._twCps = cps;
      this._twTargetEl = el;
      this._twOnDone = onDone;
      el.textContent = "";
      if (this._twFullText.length === 0) this.finishTypewriter();
    }

    isTyping() {
      return Boolean(this._twTargetEl && this._twShownLen < this._twFullText.length);
    }

    finishTypewriter() {
      const el = this._twTargetEl;
      const onDone = this._twOnDone;
      const full = this._twFullText;
      this._twTargetEl = null;
      this._twOnDone = null;
      this._twShownLen = full.length;
      if (el) el.textContent = full;
      if (typeof onDone === "function") onDone();
    }

    handleChoiceAdvance() {
      if (this.isTyping()) {
        this.finishTypewriter();
        return;
      }
      if (this.choiceStage === "echo") {
        this.confirmChoiceContinue();
      }
    }

    isWatchingLandmark() {
      return Boolean(this.pendingChoiceNode && this.pendingChoiceTimer > 0);
    }

    skipLandmarkWatch() {
      if (!this.pendingChoiceNode || this.pendingChoiceTimer <= 0) return false;
      const pn = this.pendingChoiceNode;
      this.clearPendingChoice();
      this.openChoiceOverlay(pn);
      return true;
    }

    clearPendingChoice() {
      this.pendingChoiceNode = null;
      this.pendingChoiceTimer = 0;
    }

    reset(level) {
      this.activeCocoon = null;
      this.chargingNode = null;
      this.activeChoiceNode = null;
      this.clearPendingChoice();
      this.activeOptions = [];
      this._moteTick = 0;
      this._transformParticleClock = 0;
      this.clearCaption();
      this.closeChoiceOverlay(true);

      // 选幕重玩时完整重置本幕标志性建筑与蜕变进度（永久收藏品保留不丢）
      this.storyNodes = (level.storyNodes || []).map((n) => ({
        ...n,
        charge: 0,
        activated: false,
        completedOnce: false,
        transformProgress: 0
      }));

      this.cocoonTriggers = (level.cocoonTriggers || []).map((c) => ({ ...c }));
    }

    // 供 core-engine 判断 E 键是“长按 0.8s 共鸣”还是“非建筑区短按指令（二章派发光灵 / 三章里世界击碎影怪）”
    getNearestResonanceNode(player) {
      let best = null;
      let bestDist = RESONANCE_RADIUS;
      for (let i = 0; i < this.storyNodes.length; i++) {
        const n = this.storyNodes[i];
        if (n.activated && !n.repeatable) continue;
        const d = Math.hypot(player.x - n.x, player.y - n.y);
        if (d <= bestDist) {
          bestDist = d;
          best = n;
        }
      }
      return best;
    }

    /* ================= 单句场景诗意字幕（同屏最多 1 句 · 无底盒） ================= */
    clearCaption() {
      this.activeCaption = null;
      this.fadingCaption = null;
    }

    _computeCaptionAlpha(cap) {
      if (!cap) return 0;
      const fadeIn = 0.55;
      const fadeOut = 0.65;
      if (cap.age < fadeIn) return clamp(cap.age / fadeIn, 0, 1);
      if (cap.age > cap.duration - fadeOut) {
        return clamp((cap.duration - cap.age) / fadeOut, 0, 1);
      }
      return 1;
    }

    spawnSkyCaption(text, duration = 6.2, color = "#f4f7ff") {
      const safeText = text == null ? "" : String(text).trim();
      if (!safeText) return;

      if (this.activeCaption) {
        const curAlpha = this._computeCaptionAlpha(this.activeCaption);
        if (curAlpha > 0.03) {
          this.fadingCaption = {
            text: this.activeCaption.text,
            color: this.activeCaption.color,
            startAlpha: curAlpha,
            elapsed: 0,
            dur: 0.28
          };
        }
      }

      const dur = Number.isFinite(duration) ? clamp(duration, 3.8, 8.0) : 6.2;
      this.activeCaption = {
        text: safeText,
        color: color || "#f4f7ff",
        age: 0,
        duration: dur
      };
    }

    _wrapCaptionLines(ctx, text, maxWidth) {
      if (ctx.measureText(text).width <= maxWidth) return [text];
      const puncts = ["，", "。", "——", "·", "；", "、", " "];
      const mid = Math.floor(text.length * 0.5);
      let splitIdx = -1;
      for (let offset = 0; offset < Math.floor(text.length * 0.35); offset++) {
        for (const cand of [mid + offset, mid - offset]) {
          if (cand <= 2 || cand >= text.length - 2) continue;
          const ch = text.charAt(cand - 1);
          if (puncts.includes(ch)) {
            splitIdx = cand;
            break;
          }
        }
        if (splitIdx > 0) break;
      }
      if (splitIdx < 0) splitIdx = mid;
      return [text.slice(0, splitIdx).trim(), text.slice(splitIdx).trim()].filter(Boolean);
    }

    _drawPoeticCaption(ctx, text, color, alpha, risePx, w, h) {
      if (!text || alpha <= 0.01) return;
      const isCompact = w <= 900 || h <= 540;
      const fontSize = isCompact ? 13.5 : 15.5;
      const lineHeight = Math.round(fontSize * 1.55);
      const maxWidth = Math.min(w - 48, 600);
      const baseY = Math.round(h - (isCompact ? 128 : 92) + risePx);

      ctx.save();
      ctx.font = `400 ${fontSize}px 'Noto Serif SC', 'Songti SC', 'PingFang SC', serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = this._wrapCaptionLines(ctx, text, maxWidth);
      const startY = baseY - ((lines.length - 1) * lineHeight) / 2;

      for (let i = 0; i < lines.length; i++) {
        const ly = startY + i * lineHeight;
        // 极轻双层偏移投影（无方框、无底盒、零 shadowBlur）
        ctx.fillStyle = `rgba(6, 10, 22, ${(0.36 * alpha).toFixed(3)})`;
        ctx.fillText(lines[i], w / 2, ly + 2.6);
        ctx.fillStyle = `rgba(6, 10, 22, ${(0.72 * alpha).toFixed(3)})`;
        ctx.fillText(lines[i], w / 2, ly + 1.4);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color || "#f4f7ff";
        ctx.fillText(lines[i], w / 2, ly);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }

    /* ================= 微光墨韵二选一对话框 + 角色实时反馈 ================= */
    openChoiceOverlay(node) {
      const cfg = NS.STORY_CONFIG.choices[node.choiceId];
      if (!cfg) return;

      const g = this.game;
      const overlay = document.getElementById("choiceOverlay");
      const badgeEl = document.getElementById("choiceLandmarkBadge");
      const kickerEl = document.getElementById("choiceKicker");
      const sceneEl = document.getElementById("choiceScene");
      const questionEl = document.getElementById("choiceQuestion");
      const rowEl = document.getElementById("choiceRow");
      const echoBox = document.getElementById("choiceEchoBox");
      if (!overlay || !rowEl) return;

      this.activeChoiceNode = node;
      this.activeOptions = [cfg.optionA, cfg.optionB];
      this.choiceStage = "picking";
      this._pendingPostAction = null;
      g.state = "choice";
      Object.keys(g.keys).forEach((k) => (g.keys[k] = false));
      const touchEl = document.getElementById("touchControls");
      if (touchEl) touchEl.classList.remove("active");
      g.camera.targetZoom = 1.15;
      g.camera.focusBiasX = 0;
      g.camera.focusBiasY = -12;

      if (echoBox) echoBox.style.display = "none";
      if (badgeEl) badgeEl.textContent = node.badgeLabel || "✦ 建筑共鸣";
      if (kickerEl) kickerEl.textContent = cfg.kicker || "✦ 记忆回响";
      if (sceneEl) {
        sceneEl.style.display = "block";
        sceneEl.textContent = "";
      }
      if (questionEl) {
        questionEl.textContent = cfg.question ? `“ ${cfg.question} ”` : "";
        questionEl.style.display = "none";
      }
      rowEl.style.display = "none";
      rowEl.innerHTML = "";

      this.activeOptions.forEach((opt, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "choice-btn";
        const col = opt.traitColor || (idx === 0 ? "#7be0e8" : "#f5d28c");
        btn.style.setProperty("--choice-color", col);
        btn.innerHTML = `
          <div class="choice-btn-head"><kbd>${idx + 1}</kbd><span class="choice-btn-label">${opt.label}</span></div>
          ${opt.sub ? `<div class="choice-btn-sub">${opt.sub}</div>` : ""}
        `;

        const onPreview = () => this.previewChoiceIndex(idx);
        const onLeave = () => {
          if (g.previewTraitColor === col) g.previewTraitColor = null;
        };

        btn.addEventListener("mouseenter", onPreview);
        btn.addEventListener("focus", onPreview);
        btn.addEventListener("mouseleave", onLeave);
        btn.addEventListener("blur", onLeave);
        btn.addEventListener("click", () => this.selectChoiceIndex(idx));
        rowEl.appendChild(btn);
      });

      overlay.classList.add("visible");

      const sceneText = cfg.scene || node.caption || "";
      this.startTypewriter(sceneEl, sceneText, 56, () => {
        if (questionEl && cfg.question) questionEl.style.display = "block";
        rowEl.style.display = "flex";
      });
    }

    closeChoiceOverlay(silent = false) {
      const overlay = document.getElementById("choiceOverlay");
      const sceneEl = document.getElementById("choiceScene");
      const questionEl = document.getElementById("choiceQuestion");
      const rowEl = document.getElementById("choiceRow");
      const echoBox = document.getElementById("choiceEchoBox");
      if (overlay) overlay.classList.remove("visible");
      if (echoBox) echoBox.style.display = "none";
      if (sceneEl) sceneEl.style.display = "block";
      if (questionEl) questionEl.style.display = "block";
      if (rowEl) rowEl.style.display = "flex";
      this.game.previewTraitColor = null;
      this.activeChoiceNode = null;
      this.activeOptions = [];
      this.choiceStage = "idle";
      this._pendingPostAction = null;
      this._twTargetEl = null;
      this._twOnDone = null;
      if (!silent && this.game.state === "choice") {
        this.game.state = "playing";
      }
    }

    previewChoiceIndex(index) {
      const opt = this.activeOptions[index];
      if (!opt) return;
      const g = this.game;
      g.previewTraitColor = opt.traitColor || (index === 0 ? "#7be0e8" : "#f5d28c");
      if (typeof g.sound.playChoiceHover === "function") {
        g.sound.playChoiceHover(index);
      }
    }

    selectChoiceIndex(index) {
      if (this.isTyping()) {
        this.finishTypewriter();
        return;
      }
      if (this.choiceStage !== "picking" || !this.activeChoiceNode || !this.activeOptions[index]) return;
      const node = this.activeChoiceNode;
      const opt = this.activeOptions[index];
      const g = this.game;
      const p = g.player;
      const traitColor = opt.traitColor || (index === 0 ? "#7be0e8" : "#f5d28c");

      this.choiceStage = "echo";
      this._pendingPostAction = opt.postAction || null;
      g.previewTraitColor = traitColor;

      g.triggerShake(4.0, 0.24);
      g.sound.playChoiceShatter();
      g.ripples.push({
        x: p.x,
        y: p.y - 20,
        r: 14,
        alpha: 1,
        color: traitColor,
        lineWidth: 3.5
      });
      g.spawnParticles(p.x, p.y - 20, 48, traitColor, 6.0, 0.95);
      g.spawnParticles(p.x, p.y - 20, 18, "#f5efe2", 4.2, 0.65);

      p.traitFlash = 1.0;
      g.saveData.playerTrait = {
        color: traitColor,
        name: opt.traitName || opt.label
      };

      const ins = opt.insight;
      if (ins) {
        const prefix = ins.id.slice(0, 9);
        const existing = g.saveData.insights.findIndex((it) => it.id.startsWith(prefix));
        if (existing >= 0) g.saveData.insights[existing] = ins;
        else g.saveData.insights.push(ins);
      }
      if (!g.saveData.resolvedChoices.includes(node.choiceId)) {
        g.saveData.resolvedChoices.push(node.choiceId);
      }

      NS.SaveManager.save(g.saveData);
      g.wakeHUD();
      g.updateHUD();

      const sceneEl = document.getElementById("choiceScene");
      const questionEl = document.getElementById("choiceQuestion");
      const rowEl = document.getElementById("choiceRow");
      const echoBox = document.getElementById("choiceEchoBox");
      const echoTag = document.getElementById("choiceEchoTag");
      const echoText = document.getElementById("choiceEchoText");
      const contBtn = document.getElementById("choiceContinueBtn");
      if (rowEl && echoBox && echoTag && echoText) {
        if (sceneEl) sceneEl.style.display = "none";
        if (questionEl) questionEl.style.display = "none";
        rowEl.style.display = "none";
        echoBox.style.setProperty("--choice-color", traitColor);
        echoTag.textContent = `✦ ${opt.traitName || opt.label}`;
        echoText.textContent = "";
        if (contBtn) contBtn.style.visibility = "hidden";
        echoBox.style.display = "flex";
        this.startTypewriter(echoText, opt.echo || "", 48, () => {
          if (contBtn) contBtn.style.visibility = "visible";
        });
      } else {
        this.spawnSkyCaption(opt.echo, 9.0, traitColor);
        this.confirmChoiceContinue();
      }
    }

    confirmChoiceContinue() {
      if (this.choiceStage !== "echo") return;
      const g = this.game;
      const postAction = this._pendingPostAction;
      g.keys.jump = false;
      g.jumpJustPressed = false;
      this.closeChoiceOverlay(true);
      g.camera.targetZoom = 1.0;
      g.camera.focusBiasX = 0;
      g.camera.focusBiasY = 0;
      g.state = "playing";
      g.resize();

      if (postAction === "sculpt") {
        g.openSculptModal();
      }
    }

    /* ================= 0.20x 破茧觉醒 ================= */
    tryBreakCocoon(skillSlot) {
      const c = this.activeCocoon;
      if (!c) return false;
      const matches = c.slots ? c.slots.includes(skillSlot) : c.slot === skillSlot;
      if (!matches) return false;

      const g = this.game;
      g.saveData.unlockedSkills[c.skill] = true;
      g.cocoonTimeScale = 1.0;
      g.camera.targetZoom = 1.0;
      this.activeCocoon = null;

      g.sound.playCocoonBreak();
      g.triggerShake(4.8, 0.28);
      g.ripples.push({
        x: g.player.x,
        y: g.player.y - 20,
        r: 16,
        alpha: 1.0,
        color: c.color || "#f5d28c",
        lineWidth: 3.5
      });
      g.spawnParticles(g.player.x, g.player.y - 20, 46, c.color || "#f5d28c", 6.2, 0.9);
      g.wakeHUD();
      NS.SaveManager.save(g.saveData);
      return true;
    }

    update(rawDt) {
      const g = this.game;
      const p = g.player;

      // 单句诗意字幕计时推进（非游玩/演出态自动清空）
      if (["menu", "prologue", "article"].includes(g.state)) {
        this.clearCaption();
      } else {
        if (this.activeCaption) {
          this.activeCaption.age += rawDt;
          if (this.activeCaption.age >= this.activeCaption.duration) {
            this.activeCaption = null;
          }
        }
        if (this.fadingCaption) {
          this.fadingCaption.elapsed += rawDt;
          if (this.fadingCaption.elapsed >= this.fadingCaption.dur) {
            this.fadingCaption = null;
          }
        }
      }

      // 推进已激活标志性建筑的蜕变进度与氛围粒子
      this._transformParticleClock += rawDt;
      const emitAmbient = this._transformParticleClock >= 0.28;
      if (emitAmbient) this._transformParticleClock = 0;

      this.storyNodes.forEach((n) => {
        if (n.activated && (n.transformProgress || 0) < 1) {
          n.transformProgress = Math.min(1, (n.transformProgress || 0) + rawDt / 1.6);
        }
        if (emitAmbient && n.activated && (n.transformProgress || 0) > 0.2) {
          const d = Math.hypot(p.x - n.x, p.y - n.y);
          if (d < 560) {
            if (n.landmarkType === "ch2_postbox") {
              // 飞出橘金光蝶
              g.particles.push({
                x: n.x + (Math.random() - 0.5) * 18,
                y: n.y - 38 - Math.random() * 14,
                vx: (Math.random() - 0.3) * 32,
                vy: -26 - Math.random() * 22,
                size: 2.2 + Math.random() * 1.4,
                color: Math.random() > 0.3 ? "#ffcb7d" : "#ffe8b8",
                life: 1.5,
                maxLife: 1.5,
                noGravity: true
              });
            } else if (n.landmarkType === "ch1_clock") {
              g.particles.push({
                x: n.x + (Math.random() - 0.5) * 26,
                y: n.y - 44 + (Math.random() - 0.5) * 18,
                vx: 14 + Math.random() * 20,
                vy: -12 - Math.random() * 18,
                size: 1.6 + Math.random() * 1.2,
                color: "#ffbe7a",
                life: 1.1,
                maxLife: 1.1,
                noGravity: true
              });
            } else {
              g.particles.push({
                x: n.x + (Math.random() - 0.5) * 38,
                y: n.y - 26 - Math.random() * 44,
                vx: (Math.random() - 0.5) * 18,
                vy: -18 - Math.random() * 20,
                size: 1.7 + Math.random() * 1.3,
                color: n.color || "#ffe29e",
                life: 1.2,
                maxLife: 1.2,
                noGravity: true
              });
            }
          }
        }
      });

      // 打字机逐字推进（在 choice 状态下同样运行）
      if (this._twTargetEl) {
        this._twTimer += rawDt * this._twCps;
        const step = Math.floor(this._twTimer);
        if (step > 0) {
          this._twTimer -= step;
          const prevLen = this._twShownLen;
          this._twShownLen = Math.min(this._twFullText.length, this._twShownLen + step);
          let ticked = false;
          for (let ci = prevLen; ci < this._twShownLen; ci++) {
            if (!/\s/.test(this._twFullText.charAt(ci))) {
              this._twCharCount++;
              if (!ticked && this._twCharCount % 3 === 0) {
                if (g.sound && typeof g.sound.playTypewriterTick === "function") {
                  g.sound.playTypewriterTick();
                }
                ticked = true;
              }
            }
          }
          this._twTargetEl.textContent = this._twFullText.slice(0, this._twShownLen);
          if (this._twShownLen >= this._twFullText.length) {
            this.finishTypewriter();
          }
        }
      }

      if (g.state !== "playing") {
        this.chargingNode = null;
        return 0;
      }

      // 帧驱动 0.9s 地标蜕变观赏停顿（先看蜕变，再自动浮现二选一对话框）
      if (this.pendingChoiceNode) {
        const pn = this.pendingChoiceNode;
        g.camera.targetZoom = 1.12;
        g.camera.focusBiasX = lerp(pn.x, p.x, 0.35) - p.x;
        g.camera.focusBiasY = lerp(pn.y - 46, p.y - 20, 0.35) - (p.y - 20);
        this.pendingChoiceTimer -= rawDt;
        if (this.pendingChoiceTimer <= 0) {
          this.clearPendingChoice();
          this.openChoiceOverlay(pn);
        }
        return 0;
      }

      // 检测破茧觉醒触发区
      if (!this.activeCocoon) {
        for (let i = 0; i < this.cocoonTriggers.length; i++) {
          const trig = this.cocoonTriggers[i];
          if (g.saveData.unlockedSkills[trig.skill]) continue;
          if (p.x >= trig.x1 && p.x <= trig.x2 && p.y >= trig.y1 && p.y <= trig.y2) {
            this.activeCocoon = trig;
            g.cocoonTimeScale = 0.2;
            g.camera.targetZoom = 1.15;
            g.sound.playCocoonFreeze();
            g.ripples.push({
              x: p.x,
              y: p.y - 20,
              r: 90,
              alpha: 0.75,
              color: trig.color || "#7be0e8",
              lineWidth: 2.5,
              shrink: true
            });
            g.wakeHUD();
            break;
          }
        }
      }

      // 恢复长按 E 0.8s 蓄力共鸣 + 动态拉近镜头 + 螺旋汇聚粒子
      let chargeBoost = 0;
      const near = this.getNearestResonanceNode(p);
      if (near && g.keys.interact) {
        this.chargingNode = near;
        near.charge = clamp(near.charge + rawDt / RESONANCE_DURATION, 0, 1);
        chargeBoost = near.charge;

        if (!this.activeCocoon) {
          g.camera.targetZoom = 1.0 + near.charge * 0.18;
          g.camera.focusBiasX = lerp(near.x, p.x, 0.5) - p.x;
          g.camera.focusBiasY = lerp(near.y - 46, p.y - 20, 0.5) - (p.y - 20);
        }

        // 粒子螺旋向建筑与主角汇聚
        this._moteTick++;
        if (this._moteTick % 2 === 0) {
          const angle = this._moteTick * 0.65 + Math.random() * 0.8;
          const dist = 56 + Math.random() * 52;
          const tx = lerp(near.x, p.x, 0.5);
          const ty = lerp(near.y - 44, p.y - 20, 0.5);
          const sx = tx + Math.cos(angle) * dist;
          const sy = ty + Math.sin(angle) * dist;
          g.particles.push({
            x: sx,
            y: sy,
            vx: (tx - sx) * 2.6 - Math.sin(angle) * 32,
            vy: (ty - sy) * 2.6 + Math.cos(angle) * 32,
            size: 1.9 + Math.random() * 2,
            color: near.color || "#f5d28c",
            life: 0.4,
            maxLife: 0.4,
            noGravity: true
          });
        }

        g.sound.playResonanceCharge(near.charge);

        if (near.charge >= 1) {
          this._completeNode(near);
        }
      } else {
        this.chargingNode = null;
        this.storyNodes.forEach((n) => {
          if (n.charge > 0 && !n.activated) {
            n.charge = Math.max(0, n.charge - rawDt * 2.4);
          }
        });
        if (!this.activeCocoon && !this.pendingChoiceNode && !g._chapterTargetZoom && g.state === "playing") {
          g.camera.targetZoom = 1.0;
          g.camera.focusBiasX = 0;
          g.camera.focusBiasY = 0;
        }
      }

      return chargeBoost;
    }

    _completeNode(node) {
      const g = this.game;
      node.charge = 0;
      node.activated = true;
      node.completedOnce = true;
      this.chargingNode = null;
      g.keys.interact = false;

      g.sound.playResonanceComplete();
      g.ripples.push({
        x: node.x,
        y: node.y - 36,
        r: 14,
        alpha: 0.95,
        color: node.color || "#f5d28c",
        lineWidth: 3.2
      });
      g.spawnParticles(node.x, node.y - 36, 38, node.color || "#f5d28c", 5.0, 0.92);

      if (node.choiceId) {
        this.pendingChoiceNode = node;
        this.pendingChoiceTimer = 0.65;
        g.camera.targetZoom = 1.12;
        g.camera.focusBiasX = lerp(node.x, g.player.x, 0.35) - g.player.x;
        g.camera.focusBiasY = lerp(node.y - 46, g.player.y - 20, 0.35) - (g.player.y - 20);
      } else {
        this.spawnSkyCaption(node.caption, 9.0, node.color || "#f5d28c");
        if (!this.activeCocoon) {
          g.camera.targetZoom = 1.0;
          g.camera.focusBiasX = 0;
          g.camera.focusBiasY = 0;
        }
      }

      if (typeof node.onComplete === "function") {
        node.onComplete(g);
      } else if (node.event && g.currentChapter && typeof g.currentChapter.onNodeEvent === "function") {
        g.currentChapter.onNodeEvent(g, node.event, node);
      }

      g.wakeHUD();
    }

    /* ================= 8 座标志性建筑程序化柔光墨韵绘制 ================= */
    _drawLandmark(ctx, n, time, near, g, isReflection = false) {
      const t = n.transformProgress || 0;
      const color = n.color || "#f5d28c";
      const x = n.x;
      const y = n.y;
      const pulse = 0.5 + 0.5 * Math.sin(time * 0.0026 + x * 0.02);
      const ink = "rgba(18, 22, 38, 0.52)";

      ctx.save();

      // 底层柔和氛围光晕
      const auraR = lerp(42, 72, t) + (near ? 14 : 0) + pulse * 6;
      const aura = ctx.createRadialGradient(x, y - 40, 4, x, y - 40, auraR);
      aura.addColorStop(0, n.activated ? color + "52" : color + (near ? "38" : "20"));
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(x, y - 40, auraR, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = 1.3;
      ctx.strokeStyle = ink;

      // 地标双态贴图热替换（按各建筑真实比例设定高度，平滑叠化 dim -> lit；不提前 return 以保留引导星点、胶囊与蓄力环）
      const LANDMARK_HEIGHTS = {
        ch1_clock: 148,
        ch1_lamp: 132,
        ch2_postbox: 116,
        ch2_pavilion: 144,
        ch2_cliff_arch: 142,
        ch3_mirror_arch: 148,
        ch3_sundial: 118,
        epilogue_mirror: 155
      };
      const targetH = LANDMARK_HEIGHTS[n.landmarkType] || 136;
      const drewSprite = Boolean(
        NS.AssetLoader && typeof NS.AssetLoader.drawLandmarkSprite === "function" &&
        NS.AssetLoader.drawLandmarkSprite(ctx, n.landmarkType, t, x, y, targetH)
      );
      if (!drewSprite) {
      switch (n.landmarkType) {
        case "ch1_clock": {
          // 停摆的旧规则钟塔碑 -> 指针碎散成金沙，裂纹流淌暖橙微光
          ctx.fillStyle = "#363c4f";
          ctx.beginPath();
          ctx.moveTo(x - 20, y);
          ctx.lineTo(x - 16, y - 66);
          ctx.lineTo(x, y - 82);
          ctx.lineTo(x + 16, y - 66);
          ctx.lineTo(x + 20, y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // 裂纹暖橙微光
          ctx.strokeStyle = t > 0 ? `rgba(255, 168, 92, ${0.35 + t * 0.6})` : "rgba(255, 155, 94, 0.18)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(x - 6, y - 10);
          ctx.lineTo(x + 2, y - 28);
          ctx.lineTo(x - 5, y - 44);
          ctx.stroke();

          // 钟面
          ctx.fillStyle = t > 0 ? "#4a3e38" : "#222736";
          ctx.strokeStyle = t > 0 ? "#ffcb8e" : "rgba(220, 210, 195, 0.5)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x, y - 50, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // 指针在共鸣后散作飘动金沙
          if (t < 0.92) {
            ctx.save();
            ctx.globalAlpha = 1 - t;
            ctx.strokeStyle = "#f2dec0";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x, y - 50);
            ctx.lineTo(x - t * 8, y - 60 - t * 6);
            ctx.moveTo(x, y - 50);
            ctx.lineTo(x + 8 + t * 10, y - 46 - t * 4);
            ctx.stroke();
            ctx.restore();
          }
          if (t > 0.05) {
            for (let i = 0; i < 6; i++) {
              const px = x + Math.sin(time * 0.002 + i * 1.4) * 14 + t * 18;
              const py = y - 50 - ((time * 0.025 + i * 9) % 34);
              ctx.fillStyle = `rgba(255, 206, 132, ${0.75 * t})`;
              ctx.beginPath();
              ctx.arc(px, py, 1.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          break;
        }

        case "ch1_lamp": {
          // 熄灭的雨夜工业路灯亭 -> 暖黄灯光穿透雨幕
          if (t > 0.05) {
            const cone = ctx.createLinearGradient(x, y - 76, x, y);
            cone.addColorStop(0, `rgba(255, 224, 150, ${0.38 * t})`);
            cone.addColorStop(1, "rgba(255, 192, 110, 0.02)");
            ctx.fillStyle = cone;
            ctx.beginPath();
            ctx.moveTo(x - 10, y - 72);
            ctx.lineTo(x + 10, y - 72);
            ctx.lineTo(x + 48, y);
            ctx.lineTo(x - 48, y);
            ctx.closePath();
            ctx.fill();
          }
          // 铁柱与底座
          ctx.fillStyle = "#2b3344";
          ctx.fillRect(x - 14, y - 6, 28, 6);
          ctx.fillRect(x - 3, y - 76, 6, 70);
          ctx.strokeRect(x - 3, y - 76, 6, 70);
          // 拱顶灯罩
          ctx.fillStyle = "#3a4052";
          ctx.beginPath();
          ctx.moveTo(x - 18, y - 72);
          ctx.quadraticCurveTo(x, y - 92, x + 18, y - 72);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // 暖黄灯芯
          ctx.fillStyle = t > 0 ? `rgba(255, 238, 178, ${0.45 + 0.55 * t})` : "rgba(180, 190, 210, 0.25)";
          ctx.beginPath();
          ctx.arc(x, y - 68, 7.5, 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case "ch2_postbox": {
          // 暮海边的旧海岸邮筒 -> 暖金光晕与飞舞光蝶
          ctx.fillStyle = "#36465f";
          ctx.fillRect(x - 11, y - 56, 22, 56);
          ctx.strokeRect(x - 11, y - 56, 22, 56);
          ctx.fillStyle = t > 0 ? "#8e5f4d" : "#4b5064";
          ctx.beginPath();
          ctx.arc(x, y - 56, 12, Math.PI, 0);
          ctx.fill();
          ctx.stroke();
          // 投信口
          ctx.fillStyle = t > 0 ? "#ffe29e" : "#1e2438";
          ctx.fillRect(x - 7, y - 46, 14, 4);
          // 暖金蜕变光环
          if (t > 0.05) {
            for (let i = 0; i < 3; i++) {
              const bx = x + Math.sin(time * 0.0022 + i * 2.1) * (16 + i * 8);
              const by = y - 66 - ((time * 0.02 + i * 16) % 44);
              const flap = 2 + Math.abs(Math.sin(time * 0.012 + i)) * 3;
              ctx.fillStyle = `rgba(255, 212, 134, ${0.8 * t})`;
              ctx.beginPath();
              ctx.ellipse(bx - flap * 0.6, by, flap, 1.8, -0.35, 0, Math.PI * 2);
              ctx.ellipse(bx + flap * 0.6, by, flap, 1.8, 0.35, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          break;
        }

        case "ch2_pavilion": {
          // 礁石上的潮汐风灯亭 -> 檐下三盏风灯依次点亮摇曳
          ctx.fillStyle = "#2d3b54";
          ctx.fillRect(x - 24, y - 6, 48, 6);
          ctx.fillRect(x - 19, y - 68, 4, 62);
          ctx.fillRect(x + 15, y - 68, 4, 62);
          // 亭檐
          ctx.fillStyle = "#48526c";
          ctx.beginPath();
          ctx.moveTo(x - 32, y - 64);
          ctx.quadraticCurveTo(x, y - 88, x + 32, y - 64);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // 三盏风灯依次点亮
          [-14, 0, 14].forEach((ox, idx) => {
            const lit = clamp((t - idx * 0.24) / 0.32, 0, 1);
            const sway = Math.sin(time * 0.003 + idx * 1.4) * (2.2 + lit * 1.5);
            const lx = x + ox + sway;
            const ly = y - 50 + (idx === 1 ? 4 : 0);
            ctx.strokeStyle = "rgba(255, 224, 175, 0.5)";
            ctx.beginPath();
            ctx.moveTo(x + ox, y - 64);
            ctx.lineTo(lx, ly - 5);
            ctx.stroke();
            ctx.fillStyle = lit > 0 ? `rgba(255, 222, 142, ${0.35 + lit * 0.65})` : "rgba(180, 195, 220, 0.26)";
            ctx.beginPath();
            ctx.ellipse(lx, ly, 4.2, 5.5, 0, 0, Math.PI * 2);
            ctx.fill();
          });
          break;
        }

        case "ch2_cliff_arch": {
          // 断崖边的听潮石亭 -> 柱身符文全亮
          ctx.fillStyle = "#33425c";
          ctx.fillRect(x - 24, y - 8, 48, 8);
          ctx.fillRect(x - 20, y - 74, 8, 66);
          ctx.fillRect(x + 12, y - 74, 8, 66);
          ctx.beginPath();
          ctx.moveTo(x - 28, y - 72);
          ctx.lineTo(x, y - 92);
          ctx.lineTo(x + 28, y - 72);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // 柱身符文
          ctx.strokeStyle = t > 0 ? `rgba(255, 226, 158, ${0.4 + 0.6 * t})` : "rgba(245, 210, 140, 0.32)";
          ctx.lineWidth = 1.6;
          [-16, 16].forEach((ox) => {
            for (let k = 0; k < 3; k++) {
              ctx.beginPath();
              ctx.moveTo(x + ox - 2, y - 22 - k * 16);
              ctx.lineTo(x + ox + 2, y - 28 - k * 16);
              ctx.stroke();
            }
          });
          break;
        }

        case "ch3_mirror_arch": {
          // 裂纹的湖畔星镜石拱 -> 裂纹被银金光丝修补完整
          ctx.fillStyle = "#2b2548";
          ctx.beginPath();
          ctx.arc(x, y - 34, 28, Math.PI, 0);
          ctx.lineTo(x + 28, y);
          ctx.lineTo(x - 28, y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // 镜面
          const baseLmAlpha1 = ctx.globalAlpha;
          const mg = ctx.createLinearGradient(x - 20, y - 62, x + 20, y);
          mg.addColorStop(0, t > 0 ? "#8de8ff" : "rgba(182, 168, 226, 0.32)");
          mg.addColorStop(1, t > 0 ? "#ffe3a8" : "rgba(92, 82, 134, 0.25)");
          ctx.fillStyle = mg;
          ctx.globalAlpha = baseLmAlpha1 * lerp(0.55, 0.9, t);
          ctx.beginPath();
          ctx.arc(x, y - 34, 20, Math.PI, 0);
          ctx.lineTo(x + 20, y - 2);
          ctx.lineTo(x - 20, y - 2);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = baseLmAlpha1;
          // 修补裂纹 -> 银金光丝
          ctx.strokeStyle = t > 0 ? `rgba(255, 240, 198, ${0.4 + t * 0.6})` : "rgba(210, 185, 255, 0.48)";
          ctx.lineWidth = t > 0 ? 1.8 : 1.1;
          ctx.beginPath();
          ctx.moveTo(x - 10, y - 46);
          ctx.lineTo(x + 2, y - 32);
          ctx.lineTo(x - 6, y - 16);
          ctx.lineTo(x + 8, y - 8);
          ctx.stroke();
          break;
        }

        case "ch3_sundial": {
          // 静止的水面星晷台 -> 晷针旋转亮起，升起缓慢转动的星轨光环
          ctx.fillStyle = "#2b3252";
          ctx.fillRect(x - 22, y - 12, 44, 12);
          ctx.fillRect(x - 9, y - 40, 18, 28);
          ctx.strokeRect(x - 9, y - 40, 18, 28);
          // 星盘
          ctx.fillStyle = "#3a3860";
          ctx.beginPath();
          ctx.ellipse(x, y - 42, 24, 8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // 旋转星轨光环
          if (t > 0.05) {
            ctx.save();
            ctx.translate(x, y - 58);
            ctx.globalAlpha *= t * 0.85;
            ctx.strokeStyle = "#b8ecff";
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(0, 0, 30, 10, Math.sin(time * 0.001) * 0.25, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = "#ffe29e";
            ctx.beginPath();
            ctx.ellipse(0, 0, 22, 7, -time * 0.0008, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          // 晷针
          const needleAng = t > 0 ? time * 0.0012 * t : -0.3;
          ctx.strokeStyle = t > 0 ? "#ffe29e" : "#cfd6f2";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y - 42);
          ctx.lineTo(x + Math.sin(needleAng) * 14, y - 70);
          ctx.stroke();
          break;
        }

        case "epilogue_mirror":
        default: {
          // 独立终章：星湖中心的完整星镜圣拱 -> 绽放璀璨星环
          const baseLmAlpha2 = ctx.globalAlpha;
          const grad = ctx.createLinearGradient(x - 30, y - 92, x + 30, y);
          grad.addColorStop(0, "rgba(255, 232, 168, 0.85)");
          grad.addColorStop(0.5, "rgba(210, 190, 255, 0.65)");
          grad.addColorStop(1, "rgba(138, 228, 255, 0.72)");
          ctx.fillStyle = grad;
          ctx.globalAlpha = baseLmAlpha2 * lerp(0.52, 0.92, t);
          ctx.beginPath();
          ctx.arc(x, y - 46, 26, Math.PI, 0);
          ctx.lineTo(x + 26, y);
          ctx.lineTo(x - 26, y);
          ctx.closePath();
          ctx.fill();
          ctx.globalAlpha = baseLmAlpha2;

          ctx.strokeStyle = "#ffe6b0";
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(x, y - 46, 32, Math.PI, 0);
          ctx.lineTo(x + 32, y);
          ctx.moveTo(x - 32, y);
          ctx.lineTo(x - 32, y - 46);
          ctx.stroke();

          // 圣拱星环
          ctx.save();
          ctx.translate(x, y - 56);
          ctx.globalAlpha *= lerp(0.28, 0.9, t);
          ctx.strokeStyle = "#ffe29e";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(0, 0, 44 + t * 10, 13 + t * 3, Math.sin(time * 0.0009) * 0.16, 0, Math.PI * 2);
          ctx.stroke();
          if (t > 0.1) {
            ctx.strokeStyle = "#9cecff";
            ctx.beginPath();
            ctx.ellipse(0, 0, 34, 42 * t, 0.3 + time * 0.0004, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
          break;
        }
      }
      } // end procedural landmark fallback

      // 根据贴图真实高度自适应引导星点、提示胶囊与蓄力环位置（避免压屋顶）
      const visualH = drewSprite ? targetH : 96;

      // 8 座水彩地标专属动态灵魂光效（严格按 targetH 比例锚定，零 shadowBlur）
      if (drewSprite && t > 0.05) {
        this._drawLandmarkLivingFx(ctx, n.landmarkType, x, y, targetH, t, time);
      }

      // 未共鸣时的柔和呼吸星点提示（倒影通道跳过 UI 指示）
      if (!isReflection && (!n.activated || n.repeatable)) {
        const dotY = y - (visualH + 14) + Math.sin(time * 0.0032 + x) * 4;
        ctx.save();
        ctx.fillStyle = color;
        ctx.globalAlpha *= 0.68 + pulse * 0.32;
        ctx.beginPath();
        ctx.arc(x, dotY, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 靠近时绘制「长按 E 共鸣」提示胶囊 + 蓄力环形进度弧（倒影通道跳过）
      if (!isReflection && near && g.state === "playing") {
        const charge = n.charge || 0;
        if (charge > 0.01) {
          const ringCy = y - Math.round(visualH * 0.48);
          const ringR = clamp(Math.round(visualH * 0.36), 46, 58);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(x, ringCy, ringR, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = color;
          ctx.lineWidth = 3.4;
          ctx.beginPath();
          ctx.arc(x, ringCy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * charge);
          ctx.stroke();
        }

        const isTouch = g.inputMode === "touch";
        const rawTip = n.promptLabel || "长按 E 共鸣";
        const tip = charge > 0.02
          ? "正在共鸣…"
          : isTouch
            ? rawTip.replace(/长按\s*E\s*共鸣/g, "按住「共鸣」").replace(/长按\s*E/g, "按住「共鸣」")
            : rawTip;
        ctx.font = "400 12px 'Noto Serif SC', 'Songti SC', serif";
        const tw = ctx.measureText(tip).width + 22;
        const ty = y - (visualH + 34);
        ctx.fillStyle = "rgba(13, 17, 31, 0.80)";
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        this._roundRect(ctx, x - tw / 2, ty - 12, tw, 24, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f3ece0";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(tip, x, ty);
      }

      ctx.restore();
    }

    _drawLandmarkLivingFx(ctx, type, x, y, targetH, t, time) {
      const safeR = (r) => Math.max(0.5, Number.isFinite(r) ? r : 0.5);
      ctx.save();
      const baseAlpha = ctx.globalAlpha;
      switch (type) {
        case "ch1_clock": {
          // 钟面缓缓飘散的暖金细沙（锚定于 targetH * 0.64）
          const cy = y - targetH * 0.64;
          for (let i = 0; i < 8; i++) {
            const cyc = (time * 0.00045 + i * 0.125) % 1;
            const px = x + Math.sin(time * 0.002 + i * 1.6) * (targetH * 0.08) + cyc * targetH * 0.14;
            const py = cy - cyc * targetH * 0.24;
            ctx.globalAlpha = baseAlpha * t * Math.sin(cyc * Math.PI) * 0.82;
            ctx.fillStyle = i % 2 === 0 ? "#ffe29e" : "#ffae6b";
            ctx.beginPath();
            ctx.arc(px, py, safeR(1.6 + (i % 2) * 0.5), 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case "ch1_lamp": {
          // 穿透雨幕垂落的柔和暖黄光锥（锚定于灯罩 targetH * 0.72 -> 地面 y）
          const ly = y - targetH * 0.72;
          const cone = ctx.createLinearGradient(x, ly, x, y);
          cone.addColorStop(0, `rgba(255, 228, 158, ${(0.28 * t).toFixed(3)})`);
          cone.addColorStop(0.55, `rgba(245, 198, 118, ${(0.12 * t).toFixed(3)})`);
          cone.addColorStop(1, "rgba(245, 198, 118, 0)");
          ctx.fillStyle = cone;
          ctx.beginPath();
          ctx.moveTo(x - targetH * 0.08, ly);
          ctx.lineTo(x + targetH * 0.08, ly);
          ctx.lineTo(x + targetH * 0.42, y + 2);
          ctx.lineTo(x - targetH * 0.42, y + 2);
          ctx.closePath();
          ctx.fill();
          break;
        }
        case "ch2_postbox": {
          // 3 只振翅上浮的橘金微光蝶（锚定于信口 targetH * 0.62）
          const baseY = y - targetH * 0.62;
          for (let i = 0; i < 3; i++) {
            const cyc = (time * 0.00038 + i * 0.33) % 1;
            const bx = x + Math.sin(time * 0.0024 + i * 2.1) * (targetH * 0.22) + (i - 1) * 10;
            const by = baseY - cyc * targetH * 0.36;
            const wing = 2.6 + Math.abs(Math.sin(time * 0.018 + i * 1.9)) * 4.4;
            ctx.globalAlpha = baseAlpha * t * Math.sin(cyc * Math.PI) * 0.90;
            ctx.fillStyle = i % 2 === 0 ? "#ffd98c" : "#ffae6b";
            ctx.beginPath();
            ctx.ellipse(bx - wing * 0.45, by, safeR(wing * 0.55), safeR(2.2), -0.45, 0, Math.PI * 2);
            ctx.ellipse(bx + wing * 0.45, by, safeR(wing * 0.55), safeR(2.2), 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }
        case "ch2_pavilion": {
          // 檐下 3 盏依次亮起、随风微摆的暖金风灯柔晕（锚定于亭檐 targetH * 0.60）
          const eaveY = y - targetH * 0.60;
          [-0.24, 0, 0.24].forEach((oxFrac, li) => {
            const lt = clamp((t - li * 0.16) / 0.55, 0, 1);
            if (lt <= 0.02) return;
            const sway = Math.sin(time * 0.0026 + li * 1.5) * 3.0;
            const lx = x + oxFrac * targetH + sway;
            const ly = eaveY + (li === 1 ? -targetH * 0.03 : 0);
            const lr = safeR(targetH * (0.14 + Math.sin(time * 0.005 + li) * 0.015));
            const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, lr);
            lg.addColorStop(0, `rgba(255, 240, 190, ${(0.56 * lt).toFixed(3)})`);
            lg.addColorStop(0.5, `rgba(245, 190, 108, ${(0.20 * lt).toFixed(3)})`);
            lg.addColorStop(1, "rgba(245, 190, 108, 0)");
            ctx.fillStyle = lg;
            ctx.beginPath();
            ctx.arc(lx, ly, lr, 0, Math.PI * 2);
            ctx.fill();
          });
          break;
        }
        case "ch2_cliff_arch": {
          // 石柱两侧微微明灭的古金符文微芒
          [-0.20, 0.20].forEach((oxFrac, pi) => {
            [0.26, 0.45, 0.64].forEach((oyFrac, ri) => {
              const pulse = 0.45 + 0.55 * Math.sin(time * 0.0042 + pi * 1.7 + ri * 1.3);
              const rx = x + oxFrac * targetH;
              const ry = y - oyFrac * targetH;
              ctx.globalAlpha = baseAlpha * t * pulse * 0.85;
              ctx.strokeStyle = "#ffe29e";
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.moveTo(rx, ry - 4);
              ctx.lineTo(rx + 2.6, ry);
              ctx.lineTo(rx, ry + 4);
              ctx.lineTo(rx - 2.6, ry);
              ctx.closePath();
              ctx.stroke();
            });
          });
          break;
        }
        case "ch3_mirror_arch": {
          // 沿镜拱流淌修补的银金细光丝（y - targetH * 0.25..0.72）
          const archR = targetH * 0.26;
          ctx.globalAlpha = baseAlpha * t * (0.58 + 0.28 * Math.sin(time * 0.004));
          ctx.strokeStyle = "#fff0c8";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x - archR * 0.42, y - targetH * 0.68);
          ctx.lineTo(x + archR * 0.08, y - targetH * 0.50);
          ctx.lineTo(x - archR * 0.22, y - targetH * 0.34);
          ctx.lineTo(x + archR * 0.28, y - targetH * 0.24);
          ctx.stroke();
          ctx.strokeStyle = "#a8eaff";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(x, y - targetH * 0.48, archR, Math.PI, 0);
          ctx.stroke();
          break;
        }
        case "ch3_sundial":
        case "epilogue_mirror": {
          // 圣台上方缓慢公转的双层星轨光环（锚定于 targetH * 0.78）
          const cy = y - targetH * 0.78;
          ctx.translate(x, cy);
          ctx.globalAlpha = baseAlpha * t * 0.78;
          ctx.strokeStyle = "#ffe29e";
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.ellipse(0, 0, safeR(targetH * 0.30), safeR(targetH * 0.09), Math.sin(time * 0.0009) * 0.16, 0, Math.PI * 2);
          ctx.stroke();
          ctx.strokeStyle = "#b8ecff";
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(0, 0, safeR(targetH * 0.22), safeR(targetH * 0.065), -time * 0.0007, 0, Math.PI * 2);
          ctx.stroke();
          // 绕轨运行的一枚微光星点
          const ang = time * 0.0014;
          ctx.fillStyle = "#fff4d2";
          ctx.beginPath();
          ctx.arc(Math.cos(ang) * targetH * 0.30, Math.sin(ang) * targetH * 0.09, 2.3, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        default:
          break;
      }
      ctx.restore();
    }

    drawLandmarksReflection(ctx, time) {
      const g = this.game;
      this.storyNodes.forEach((n) => {
        this._drawLandmark(ctx, n, time, false, g, true);
      });
    }

    drawWorld(ctx, time) {
      const g = this.game;
      const p = g.player;

      // 1. 绘制 8 座标志性建筑与蜕变态
      this.storyNodes.forEach((n) => {
        const dist = Math.hypot(p.x - n.x, p.y - n.y);
        const near = dist <= RESONANCE_RADIUS && (!n.activated || n.repeatable) && g.state === "playing";
        this._drawLandmark(ctx, n, time, near, g);
      });

      // 2. 绘制 0.20x「破茧式」能力觉醒光壳与呼吸按键图标
      if (this.activeCocoon) {
        const c = this.activeCocoon;
        const pulse = 0.88 + Math.sin(time * 0.008) * 0.14;
        const color = c.color || "#f5d28c";

        ctx.save();
        ctx.translate(p.x, p.y - 20);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 38 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 48 * pulse, time * 0.002, time * 0.002 + Math.PI * 1.8);
        ctx.stroke();
        ctx.setLineDash([]);

        const bx = 0;
        const by = -78 - Math.sin(time * 0.006) * 4;
        ctx.font = "600 14px 'Noto Serif SC', 'Songti SC', serif";
        const isTouch = g.inputMode === "touch";
        let keyText = c.keyLabel;
        if (isTouch) {
          const tc = (g.currentChapter && g.currentChapter.touchConfig) || {};
          const slot0 = Array.isArray(c.slots) ? c.slots[0] : null;
          if (c.skill === "dash") keyText = `点按「${tc.skill1 || "冲刺"}」`;
          else if (c.skill === "tether") keyText = `按住「${tc.skill1 || "摆荡"}」`;
          else if (c.skill === "refract") keyText = `点按「${tc.skill2 || "折射"}」`;
          else if (c.skill === "flip") keyText = `点按「${tc.skill1 || "翻转"}」`;
          else if (slot0 === "skill2") keyText = `点按「${tc.skill2 || "副技能"}」`;
          else keyText = `点按「${tc.skill1 || "主技能"}」`;
        }
        const kw = Math.max(88, ctx.measureText(keyText).width + 28);

        ctx.fillStyle = "rgba(13, 17, 31, 0.86)";
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        this._roundRect(ctx, bx - kw / 2, by - 19, kw, 34, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.textAlign = "center";
        ctx.fillText(keyText, bx, by + 3);

        ctx.fillStyle = "#f3ece0";
        ctx.font = "400 12.5px 'Noto Serif SC', 'Songti SC', serif";
        const promptText = isTouch
          ? (c.prompt ? c.prompt.replace(/按下破茧/g, "轻触破茧") : `轻触破茧 · ${c.skillName}`)
          : (c.prompt || `按下破茧 · ${c.skillName}`);
        ctx.fillText(promptText, bx, by - 28);
        ctx.restore();
      }
    }

    drawScreenOverlay(ctx, w, h) {
      const g = this.game;
      if (this.activeCocoon) {
        const sx = (g.player.x - g.camera.x - w / 2) * g.camera.zoom + w / 2;
        const sy = (g.player.y - 20 - g.camera.y - h / 2) * g.camera.zoom + h / 2;
        const grad = ctx.createRadialGradient(sx, sy, 68, sx, sy, Math.max(w, h) * 0.65);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(1, "rgba(4, 7, 18, 0.62)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      if (["playing", "embrace", "merging", "finale"].includes(g.state)) {
        if (this.fadingCaption) {
          const fc = this.fadingCaption;
          const fadeAlpha = fc.startAlpha * (1 - clamp(fc.elapsed / fc.dur, 0, 1));
          this._drawPoeticCaption(ctx, fc.text, fc.color, fadeAlpha, -4 * (fc.elapsed / fc.dur), w, h);
        }
        if (this.activeCaption) {
          const ac = this.activeCaption;
          const alpha = this._computeCaptionAlpha(ac);
          const risePx = (1 - clamp(ac.age / 0.55, 0, 1)) * 5;
          this._drawPoeticCaption(ctx, ac.text, ac.color, alpha, risePx, w, h);
        }
      }
    }

    _roundRect(ctx, x, y, w, h, r) {
      if (typeof ctx.roundRect === "function") {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
      } else {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.lineTo(x + r, y + h);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
      }
    }
  }

  NS.DiegeticSystem = DiegeticSystem;
})(window.MirrorStarlake);
