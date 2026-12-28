/* ============================================================================
   纯电影感序章短片 · 《白银纪元的黄昏》(js/prologue.js)
   ----------------------------------------------------------------------------
   - 西方神话史诗五镜头 · 微光墨韵绘本风 · 严格接地（零浮空 / 零穿模）
   - 主角「玲」严格复用 CoreRenderer.drawTraveler 比例，叠加可平滑卸除的银白胸甲与肩甲
   - 台词驱动画面演进 / 2.35:1 宽银幕 / 打字机防连跳 / 一镜到底无缝进入第一章
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const safeR = (r) => Math.max(0.5, Number.isFinite(r) ? r : 0.5);
  const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));

  // 方案 A：5 幕全幅水彩 Ken Burns 运镜配置（easeInOutSine 缓动）
  const SCENE_KEN_BURNS = [
    { s0: 1.00, s1: 1.07, fx0: 0.50, fy0: 0.54, fx1: 0.58, fy1: 0.42, dur: 18 },
    { s0: 1.02, s1: 1.09, fx0: 0.54, fy0: 0.54, fx1: 0.68, fy1: 0.58, dur: 18 },
    { s0: 1.00, s1: 1.08, fx0: 0.44, fy0: 0.60, fx1: 0.58, fy1: 0.44, dur: 15 },
    { s0: 1.12, s1: 1.03, fx0: 0.58, fy0: 0.42, fx1: 0.50, fy1: 0.48, dur: 20 },
    { s0: 1.07, s1: 1.00, fx0: 0.50, fy0: 0.52, fx1: 0.50, fy1: 0.50, dur: 18 }
  ];

  const SCENE_TITLES = [
    "I · 黄金纪元 · 白银圣城与太阳金轮",
    "II · 孤灯铸剑 · 骑士的十年",
    "III · 黄金长阶 · 太阳圣门",
    "IV · 苍穹巨像 · 诸神的黄昏",
    "V · 卸甲入雨 · 重建此刻"
  ];

  const SCRIPT = [
    { scene: 0, text: "在传说中的白银纪元里，群山之巅矗立着一座永不落雨的白银圣城。" },
    { scene: 0, text: "城顶高悬着一尊巨大的太阳金轮——只要金轮仍在转动，白昼与晴空便会如约而至，人们深信所有约定都来日方长。" },
    { scene: 0, text: "那时的人们相信，人生如同刻在大理石上的星图：只要算准每一步、等够一个彻底放晴的日子，终点就会老老实实停在原地。" },
    { scene: 1, text: "年轻的见习骑士「玲」，曾在石室的油灯与锻炉旁度过了漫长的岁月。" },
    { scene: 1, text: "窗外春雨落尽、冬雪又来，TA把心弦绷得很紧，一锤一锤将岁月锻进寒铁，只想铸出一柄足够体面、不留破绽的誓约之剑。" },
    { scene: 1, text: "TA习惯躲在厚重的银甲与长远的推演后面——总以为只要准备得足够妥当，就能接住世间所有的阴晴与风浪。" },
    { scene: 2, text: "终于，玲踏着九重石阶登上云端广场，站在了那座雕刻着金穗桂冠的青铜圣门前。" },
    { scene: 2, text: "门后是TA推演过无数次的安稳与晴空——TA郑重举剑行礼，等待着那个被反复许诺过的“合适时刻”。" },
    { scene: 3, text: "可晴空没有如约降临。就在举剑的那一夜，冷雷毫无征兆地撕开了圣城的金幕。" },
    { scene: 3, text: "云海深处，一尊由白银与寒火铸成的苍穹泰坦缓缓苏醒——它是无常与时间本身，没有心跳，也不曾对谁大发慈悲。" },
    { scene: 3, text: "凡人挑灯十年才算清的星图与誓约，在巨像倾泻而下的冰冷星火里，瞬息间便碎得不成形状。" },
    { scene: 3, text: "太阳金轮轰然停摆，青铜圣门在玲眼前缓缓合拢、彻底锁死；掌中紧握的誓约之剑，也无声地裂开了一道透底的痕。" },
    { scene: 4, text: "冷雨浇透了迅速生锈的圣城。玲松开布满裂纹的断剑，卸下紧绷的银甲，只留下一身轻便的深蓝斗篷与长围巾。" },
    { scene: 4, text: "既然“来日方长”的旧阶梯已经崩塌，那就以凡人之身坠入雨夜，去重新学会——如何平静、自然地接住此刻。" }
  ];

  class ProloguePlayer {
    constructor(game) {
      this.game = game;
      this.phase = "idle"; // idle | playing | title | outro
      this.mode = "new";   // new | rewatch
      this.lineIndex = 0;
      this.scene = 0;
      this.sceneClock = 0;
      this.globalClock = 0;
      this.dissolveAlpha = 0;
      this.prevScene = null;
      this.prevSceneClock = 0;
      this.crossfadeTimer = 0;
      this.crossfadeDuration = 0.85;
      this.kbProgress = 0.15;
      this.prevKbProgress = 0.15;
      this.lightningFlash = 0;
      this.shakeTimer = 0;
      this.tickTimer = 0;
      this.advanceCooldown = 0;
      this.titleElapsed = 0;
      this.outroElapsed = 0;
      this.outroDuration = 0.65;

      // 台词驱动动画状态
      this.wheelGlow = 0.25;
      this.starRoadAlpha = 0;
      this.studyZoom = 1;
      this.swordSheen = 0;
      this.stairClimb = 0;
      this.saluteProg = 0;
      this.titanRise = 0;
      this.titanCast = 0;
      this.gateClose = 0;
      this.swordCrack = 0;
      this.armorAlpha = 1;
      this.swordRelease = 0;
      this.fallProgress = 0;
      this.forgeSparks = [];
      this.ashMotes = [];
      this._sparkTick = 0;
      this._ashTick = 0;

      // 字幕打字机
      this.shownLen = 0;
      this.twAccum = 0;
      this._twCharCount = 0;
      this.cps = 34;

      // 轻粒子池（零 shadowBlur）
      this.dust = Array.from({ length: 42 }, (_, i) => ({
        x: Math.random(),
        y: Math.random(),
        s: 1.0 + (i % 4) * 0.55,
        sp: 0.015 + Math.random() * 0.028,
        ph: i * 1.13
      }));
      this.rain = Array.from({ length: 92 }, (_, i) => ({
        x: Math.random(),
        y: Math.random(),
        len: 14 + (i % 5) * 4,
        sp: 0.72 + Math.random() * 0.42
      }));
      this.skyBlades = Array.from({ length: 28 }, (_, i) => ({
        x: 0.08 + ((i * 0.032 + (i % 3) * 0.014) % 0.84),
        y: 0.06 + ((i * 0.083) % 0.38),
        ang: 0.42 + ((i % 5) - 2) * 0.09,
        len: 44 + (i % 4) * 16,
        delay: (i % 10) * 0.06
      }));
    }

    _els() {
      return {
        overlay: document.getElementById("prologueOverlay"),
        tag: document.getElementById("prologueSceneTag"),
        sub: document.getElementById("prologueSubtitle"),
        hint: document.getElementById("prologueHint"),
        titleCard: document.getElementById("prologueTitleCard")
      };
    }

    _resetAnimStates() {
      this.wheelGlow = 0.25;
      this.starRoadAlpha = 0;
      this.studyZoom = 1;
      this.swordSheen = 0;
      this.stairClimb = 0;
      this.saluteProg = 0;
      this.titanRise = 0;
      this.titanCast = 0;
      this.gateClose = 0;
      this.swordCrack = 0;
      this.armorAlpha = 1;
      this.swordRelease = 0;
      this.fallProgress = 0;
      this.forgeSparks = [];
      this.ashMotes = [];
      this.prevScene = null;
      this.prevSceneClock = 0;
      this.crossfadeTimer = 0;
      this.kbProgress = 0.15;
      this.prevKbProgress = 0.15;
      this.lightningFlash = 0;
    }

    start(mode = "new") {
      this.mode = mode;
      this.phase = "playing";
      this.lineIndex = 0;
      this.scene = SCRIPT[0].scene;
      this.sceneClock = 0;
      this.globalClock = 0;
      this.dissolveAlpha = 0.88;
      this.shakeTimer = 0;
      this.tickTimer = 0.55;
      this.advanceCooldown = 0.25;
      this.titleElapsed = 0;
      this.outroElapsed = 0;
      this._resetAnimStates();

      this._startLine(0);

      const { overlay, titleCard } = this._els();
      if (titleCard) titleCard.classList.remove("show");
      if (overlay) {
        overlay.classList.remove("retracting");
        overlay.classList.add("active");
      }

      this.game.sound.updateAmbient({
        prologueScene: 0,
        playing: true,
        inMenu: false,
        chargeBoost: 0,
        readerDim: false
      });
    }

    _getTargetKbProgress(sceneIdx, lineIdx, phase) {
      if (phase === "title") return 1.0;
      let count = 0;
      let localIdx = 0;
      for (let i = 0; i < SCRIPT.length; i++) {
        if (SCRIPT[i].scene === sceneIdx) {
          if (i === lineIdx) localIdx = count;
          count++;
        }
      }
      if (count <= 1) return 0.55;
      return lerp(0.15, 0.90, localIdx / (count - 1));
    }

    _startLine(idx) {
      this.lineIndex = idx;
      const entry = SCRIPT[idx];
      if (entry.scene !== this.scene) {
        this.prevScene = this.scene;
        this.prevSceneClock = this.sceneClock;
        this.prevKbProgress = this.kbProgress;
        this.kbProgress = 0.06;
        this.crossfadeTimer = this.crossfadeDuration;
        this.forgeSparks = [];
        this.ashMotes = [];
        this.scene = entry.scene;
        this.sceneClock = 0;
        // 镜头 2 -> 镜头 3 为同场地连续仰拍，仅轻柔微闪；其余切镜柔和叠化
        this.dissolveAlpha = this.scene === 3 ? 0.55 : 0.86;

        if (this.scene === 3) {
          this.shakeTimer = 0.55;
          this.lightningFlash = 0.92;
          this.game.sound.playPrologueShatter();
        }
        this.game.sound.updateAmbient({
          prologueScene: this.scene,
          playing: true,
          inMenu: false,
          chargeBoost: 0
        });
      }

      if (idx === 10) {
        this.lightningFlash = 0.62;
      }

      // 第 11 句：青铜圣门合拢落闩 + 誓约之剑龟裂 + 轻微震屏与沉重闭门音效
      if (idx === 11) {
        this.shakeTimer = 0.36;
        if (typeof this.game.sound.playPrologueGateClose === "function") {
          this.game.sound.playPrologueGateClose();
        }
      }

      this.shownLen = 0;
      this.twAccum = 0;
      this._twCharCount = 0;

      const { tag, sub, hint } = this._els();
      if (tag) tag.textContent = SCENE_TITLES[this.scene] || "";
      if (sub) sub.textContent = "";
      if (hint) hint.classList.remove("show");
    }

    isTyping() {
      if (this.phase !== "playing") return false;
      const entry = SCRIPT[this.lineIndex];
      return Boolean(entry && this.shownLen < entry.text.length);
    }

    handleAdvance() {
      if (this.phase === "idle" || this.phase === "outro") return;

      if (this.phase === "title") {
        if (this.titleElapsed >= 0.45) this._beginOutro();
        return;
      }

      // 打字机防连跳
      if (this.isTyping()) {
        const entry = SCRIPT[this.lineIndex];
        this.shownLen = entry.text.length;
        const { sub, hint } = this._els();
        if (sub) sub.textContent = entry.text;
        if (hint) hint.classList.add("show");
        return;
      }

      if (this.advanceCooldown > 0) return;
      this.advanceCooldown = 0.18;

      if (this.lineIndex + 1 < SCRIPT.length) {
        if (this.lineIndex + 1 !== 11) this.game.sound.playPrologueAdvance();
        this._startLine(this.lineIndex + 1);
      } else {
        this._enterTitlePhase();
      }
    }

    _enterTitlePhase() {
      this.phase = "title";
      this.titleElapsed = 0;
      const { tag, sub, hint, titleCard } = this._els();
      if (tag) tag.textContent = "";
      if (sub) sub.textContent = "";
      if (hint) hint.classList.remove("show");
      if (titleCard) titleCard.classList.add("show");
      this.game.sound.playPrologueAdvance();
    }

    skip() {
      if (this.phase === "idle" || this.phase === "outro") return;
      this._beginOutro();
    }

    _beginOutro() {
      this.phase = "outro";
      this.outroElapsed = 0;
      this.prevScene = null;
      this.crossfadeTimer = 0;
      this.lightningFlash = 0;
      const { overlay, tag, sub, hint, titleCard } = this._els();
      if (tag) tag.textContent = "";
      if (sub) sub.textContent = "";
      if (hint) hint.classList.remove("show");
      if (titleCard) titleCard.classList.remove("show");
      if (overlay) overlay.classList.add("retracting");

      if (this.mode === "new" && typeof this.game.preparePrologueOutroStage === "function") {
        this.game.preparePrologueOutroStage();
      }
    }

    _finish() {
      const mode = this.mode;
      this.phase = "idle";
      const { overlay, titleCard } = this._els();
      if (titleCard) titleCard.classList.remove("show");
      if (overlay) overlay.classList.remove("active", "retracting");
      this.game.sound.updateAmbient({ prologueScene: null });
      if (typeof this.game.finishPrologue === "function") {
        this.game.finishPrologue(mode);
      }
    }

    update(rawDt) {
      if (this.phase === "idle") return;
      this.globalClock += rawDt;
      this.sceneClock += rawDt;
      if (this.crossfadeTimer > 0) {
        this.crossfadeTimer = Math.max(0, this.crossfadeTimer - rawDt);
        this.prevSceneClock += rawDt;
      }
      const targetKb = this._getTargetKbProgress(this.scene, this.lineIndex, this.phase);
      this.kbProgress = lerp(this.kbProgress, targetKb, Math.min(1, rawDt * 1.45));
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - rawDt * 2.1);
      }
      if (this.scene === 3 && this.lineIndex === 10 && this.lightningFlash <= 0.02 && Math.random() < rawDt * 0.55) {
        this.lightningFlash = 0.42 + Math.random() * 0.25;
      }
      if (this.advanceCooldown > 0) this.advanceCooldown = Math.max(0, this.advanceCooldown - rawDt);
      if (this.dissolveAlpha > 0) this.dissolveAlpha = Math.max(0, this.dissolveAlpha - rawDt * 1.4);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - rawDt);

      // 镜头 0–2 精密秩序钟摆轻音
      if (this.phase === "playing" && this.scene <= 2) {
        this.tickTimer -= rawDt;
        if (this.tickTimer <= 0) {
          this.tickTimer = 0.95;
          this.game.sound.playPrologueTick();
        }
      }

      // 台词驱动连续动画参数
      const li = this.lineIndex;
      this.wheelGlow = lerp(this.wheelGlow, li >= 1 ? 1.0 : 0.28, Math.min(1, rawDt * 2.1));
      this.starRoadAlpha = lerp(this.starRoadAlpha, li >= 2 ? 1.0 : 0, Math.min(1, rawDt * 1.8));
      this.swordSheen = lerp(this.swordSheen, li >= 4 ? 1.0 : 0.22, Math.min(1, rawDt * 2.0));
      this.studyZoom = lerp(this.studyZoom, li === 5 ? 1.065 : 1.0, Math.min(1, rawDt * 1.2));

      if (li === 6) this.stairClimb = Math.min(1, this.stairClimb + rawDt * 0.34);
      else if (li >= 7) this.stairClimb = 1;
      this.saluteProg = lerp(this.saluteProg, li >= 7 && li < 12 ? 1.0 : 0, Math.min(1, rawDt * 2.4));

      this.titanRise = lerp(this.titanRise, li >= 9 ? 1.0 : 0, Math.min(1, rawDt * 1.4));
      this.titanCast = lerp(this.titanCast, li >= 10 ? 1.0 : 0, Math.min(1, rawDt * 1.5));
      this.gateClose = lerp(this.gateClose, li >= 11 ? 1.0 : 0, Math.min(1, rawDt * 1.25));
      this.swordCrack = lerp(this.swordCrack, li >= 11 ? 1.0 : 0, Math.min(1, rawDt * 1.8));

      if (li >= 12) {
        this.armorAlpha = Math.max(0, this.armorAlpha - rawDt * 0.58);
        this.swordRelease = Math.min(1, this.swordRelease + rawDt * 0.72);
      }
      if (li >= 13 || this.phase === "title") {
        this.fallProgress = Math.min(1, this.fallProgress + rawDt * 0.42);
      }

      // 镜头 1 锻炉暖火星（第 4 句期间剧烈迸溅）
      if (this.scene === 1) {
        this._sparkTick += rawDt;
        const rate = li === 4 ? 0.08 : 0.26;
        if (this._sparkTick >= rate) {
          this._sparkTick = 0;
          const cnt = li === 4 ? 3 : 1;
          for (let i = 0; i < cnt; i++) {
            this.forgeSparks.push({
              ox: (Math.random() - 0.5) * 24,
              oy: -28 - Math.random() * 14,
              vx: (Math.random() - 0.5) * 44,
              vy: -36 - Math.random() * (li === 4 ? 64 : 28),
              life: 0.6 + Math.random() * 0.5,
              maxLife: 1.1,
              size: 1.6 + Math.random() * 1.5
            });
          }
        }
        for (let i = this.forgeSparks.length - 1; i >= 0; i--) {
          const sp = this.forgeSparks[i];
          sp.ox += sp.vx * rawDt;
          sp.oy += sp.vy * rawDt;
          sp.vy += 42 * rawDt;
          sp.life -= rawDt;
          if (sp.life <= 0) this.forgeSparks.splice(i, 1);
        }
      }

      // 镜头 3/4 飘散灰烬与玲围巾尾端暗红余烬（水彩微电影亦复用）
      if (this.scene === 3 && this.lineIndex >= 10 && this.ashMotes.length < 48) {
        this._ashTick += rawDt;
        if (this._ashTick >= 0.065) {
          this._ashTick = 0;
          this.ashMotes.push({
            ox: (Math.random() - 0.5) * 320,
            oy: (Math.random() - 0.5) * 180,
            vx: -12 - Math.random() * 24,
            vy: -10 - Math.random() * 22,
            life: 1.4 + Math.random() * 0.8,
            maxLife: 2.2,
            size: 1.3 + Math.random() * 1.5
          });
        }
      } else if (this.scene === 4 && (this.armorAlpha > 0.02 || this.ashMotes.length < 28)) {
        this._ashTick += rawDt;
        const hasArt4 = Boolean(NS.AssetLoader && NS.AssetLoader.getImage && NS.AssetLoader.getImage("prologue_4"));
        if (this._ashTick >= (hasArt4 ? 0.14 : 0.05)) {
          this._ashTick = 0;
          this.ashMotes.push({
            ox: (Math.random() - 0.5) * (hasArt4 ? 16 : 26),
            oy: (hasArt4 ? (Math.random() - 0.5) * 10 : -10 - Math.random() * 24),
            vx: -18 - Math.random() * 34,
            vy: (hasArt4 ? -8 - Math.random() * 18 : -16 - Math.random() * 28),
            life: 1.0 + Math.random() * 0.7,
            maxLife: 1.7,
            size: 1.4 + Math.random() * 1.4,
            ember: hasArt4
          });
        }
      }
      for (let i = this.ashMotes.length - 1; i >= 0; i--) {
        const m = this.ashMotes[i];
        m.ox += m.vx * rawDt;
        m.oy += m.vy * rawDt;
        m.life -= rawDt;
        if (m.life <= 0) this.ashMotes.splice(i, 1);
      }

      if (this.phase === "playing") {
        const entry = SCRIPT[this.lineIndex];
        if (entry && this.shownLen < entry.text.length) {
          this.twAccum += rawDt * this.cps;
          const step = Math.floor(this.twAccum);
          if (step > 0) {
            this.twAccum -= step;
            const prevLen = this.shownLen;
            this.shownLen = Math.min(entry.text.length, this.shownLen + step);
            let ticked = false;
            for (let ci = prevLen; ci < this.shownLen; ci++) {
              if (!/\s/.test(entry.text.charAt(ci))) {
                this._twCharCount++;
                if (!ticked && this._twCharCount % 3 === 0) {
                  if (this.game.sound && typeof this.game.sound.playTypewriterTick === "function") {
                    this.game.sound.playTypewriterTick();
                  }
                  ticked = true;
                }
              }
            }
            const { sub, hint } = this._els();
            if (sub) sub.textContent = entry.text.slice(0, this.shownLen);
            if (this.shownLen >= entry.text.length && hint) hint.classList.add("show");
          }
        }
        this.game.sound.updateAmbient({
          prologueScene: this.scene,
          playing: true,
          inMenu: false,
          chargeBoost: 0
        });
      } else if (this.phase === "title") {
        this.titleElapsed += rawDt;
        this.game.sound.updateAmbient({
          prologueScene: 4,
          playing: true,
          inMenu: false,
          chargeBoost: 0
        });
        if (this.titleElapsed >= 2.8) this._beginOutro();
      } else if (this.phase === "outro") {
        this.outroElapsed += rawDt;
        if (this.outroElapsed >= this.outroDuration) this._finish();
      }
    }

    _computeSceneTransform(sceneIdx, sceneClock, w, h, imgW, imgH, kbProg = 0.5) {
      const cfg = SCENE_KEN_BURNS[clamp(sceneIdx, 0, SCENE_KEN_BURNS.length - 1)];
      const u = easeInOutSine(clamp(kbProg, 0, 1));
      const breathS = Math.sin(sceneClock * 0.34) * 0.008;
      const breathFx = Math.sin(sceneClock * 0.24) * 0.004;
      const breathFy = Math.cos(sceneClock * 0.21) * 0.003;
      const kbScale = Math.max(1.0, lerp(cfg.s0, cfg.s1, u) + breathS);
      const fx = clamp(lerp(cfg.fx0, cfg.fx1, u) + breathFx, 0.02, 0.98);
      const fy = clamp(lerp(cfg.fy0, cfg.fy1, u) + breathFy, 0.02, 0.98);
      const baseScale = Math.max(w / imgW, h / imgH);
      const scale = baseScale * kbScale;
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const drawX = clamp(w * 0.5 - fx * drawW, w - drawW, 0);
      const drawY = clamp(h * 0.5 - fy * drawH, h - drawH, 0);
      return { drawX, drawY, drawW, drawH, scale };
    }

    _mapSceneArt(rx, ry, tf) {
      return { x: tf.drawX + rx * tf.drawW, y: tf.drawY + ry * tf.drawH };
    }

    _drawArtScene(ctx, sceneIdx, sceneClock, w, h, time, alpha, kbProg = 0.5) {
      if (alpha <= 0.005) return false;
      const img = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage(`prologue_${sceneIdx}`)
        : null;
      if (!img) return false;

      const t = time * 0.001;
      const tf = this._computeSceneTransform(sceneIdx, sceneClock, w, h, img.naturalWidth || 1920, img.naturalHeight || 1080, kbProg);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, tf.drawX, tf.drawY, tf.drawW, tf.drawH);

      if (sceneIdx === 0) {
        // 镜头 0：太阳金轮暖金呼吸 + 柔和浮尘（锚定于金轮 (0.595, 0.38)）
        const wp = this._mapSceneArt(0.595, 0.38, tf);
        const wr = safeR(155 * tf.scale * (0.94 + Math.sin(t * 1.4) * 0.06));
        const wg = ctx.createRadialGradient(wp.x, wp.y, 4, wp.x, wp.y, wr);
        wg.addColorStop(0, `rgba(255, 240, 186, ${(0.28 * this.wheelGlow).toFixed(3)})`);
        wg.addColorStop(0.5, `rgba(245, 198, 118, ${(0.12 * this.wheelGlow).toFixed(3)})`);
        wg.addColorStop(1, "rgba(245, 198, 118, 0)");
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(wp.x, wp.y, wr, 0, Math.PI * 2);
        ctx.fill();

        for (let i = 0; i < 28; i++) {
          const d = this.dust[i];
          const px = ((d.x * w + Math.sin(t * 0.38 + d.ph) * 20) % w + w) % w;
          const py = ((d.y * h - t * d.sp * 160) % h + h) % h;
          ctx.globalAlpha = alpha * (0.24 + 0.34 * Math.abs(Math.sin(t * 0.9 + d.ph)));
          ctx.fillStyle = "#ffe8b4";
          ctx.beginPath();
          ctx.arc(px, py, safeR(d.s), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (sceneIdx === 1) {
        // 镜头 1：炉火暖光与上升火星 (0.595, 0.54) + 桌灯微颤 (0.892, 0.495) + 拱窗细雨
        const fp = this._mapSceneArt(0.595, 0.54, tf);
        const flicker = 0.86 + Math.sin(t * 9.5) * 0.08 + Math.sin(t * 17.2) * 0.05;
        const fr = safeR(150 * tf.scale * flicker);
        const fg = ctx.createRadialGradient(fp.x, fp.y, 4, fp.x, fp.y, fr);
        fg.addColorStop(0, "rgba(255, 206, 128, 0.30)");
        fg.addColorStop(0.5, "rgba(255, 146, 72, 0.12)");
        fg.addColorStop(1, "rgba(255, 146, 72, 0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fp.x, fp.y, fr, 0, Math.PI * 2);
        ctx.fill();

        const lp = this._mapSceneArt(0.892, 0.495, tf);
        const lr = safeR(115 * tf.scale * (0.9 + Math.sin(t * 7.4) * 0.09));
        const lg = ctx.createRadialGradient(lp.x, lp.y, 3, lp.x, lp.y, lr);
        lg.addColorStop(0, "rgba(255, 232, 168, 0.32)");
        lg.addColorStop(0.55, "rgba(245, 186, 98, 0.11)");
        lg.addColorStop(1, "rgba(245, 186, 98, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lp.x, lp.y, lr, 0, Math.PI * 2);
        ctx.fill();

        // 拱窗内冷雨细丝（锚定于窗框）
        const w0 = this._mapSceneArt(0.255, 0.21, tf);
        const w1 = this._mapSceneArt(0.382, 0.56, tf);
        ctx.save();
        ctx.beginPath();
        ctx.rect(w0.x, w0.y, Math.max(2, w1.x - w0.x), Math.max(2, w1.y - w0.y));
        ctx.clip();
        ctx.strokeStyle = "rgba(196, 222, 248, 0.30)";
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        for (let i = 0; i < 18; i++) {
          const rx = w0.x + ((i * 29.3 - t * 38) % Math.max(20, w1.x - w0.x) + Math.max(20, w1.x - w0.x)) % Math.max(20, w1.x - w0.x);
          const ry = w0.y + ((i * 37.7 + t * 220) % Math.max(20, w1.y - w0.y));
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - 4, ry + 14);
        }
        ctx.stroke();
        ctx.restore();

        // 炉火上升火星（与当前 Ken Burns 坐标锁死）
        this.forgeSparks.forEach((sp) => {
          const la = clamp(sp.life / sp.maxLife, 0, 1);
          ctx.globalAlpha = alpha * la * 0.92;
          ctx.fillStyle = la > 0.5 ? "#ffe29e" : "#ff9b5e";
          ctx.beginPath();
          ctx.arc(fp.x + sp.ox * tf.scale, fp.y + sp.oy * tf.scale, safeR(sp.size * tf.scale), 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (sceneIdx === 2) {
        // 镜头 2：圣门门缝柔和金光柱 (0.682, 0.365) + 火盆飘尘
        const gp = this._mapSceneArt(0.682, 0.365, tf);
        ctx.save();
        ctx.translate(gp.x, gp.y);
        const rayLen = safeR(380 * tf.scale);
        const rg = ctx.createLinearGradient(0, 0, -rayLen * 0.72, rayLen * 0.65);
        rg.addColorStop(0, "rgba(255, 240, 186, 0.24)");
        rg.addColorStop(0.55, "rgba(245, 206, 128, 0.08)");
        rg.addColorStop(1, "rgba(245, 206, 128, 0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.moveTo(-14 * tf.scale, -36 * tf.scale);
        ctx.lineTo(-rayLen * 0.85, rayLen * 0.52);
        ctx.lineTo(-rayLen * 0.38, rayLen * 0.72);
        ctx.lineTo(14 * tf.scale, 36 * tf.scale);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        [
          [0.546, 0.498],
          [0.782, 0.505]
        ].forEach(([bx, by], bi) => {
          const bp = this._mapSceneArt(bx, by, tf);
          const br = safeR(78 * tf.scale * (0.9 + Math.sin(t * 7.2 + bi * 2.1) * 0.09));
          const bg = ctx.createRadialGradient(bp.x, bp.y, 2, bp.x, bp.y, br);
          bg.addColorStop(0, "rgba(255, 224, 148, 0.28)");
          bg.addColorStop(1, "rgba(255, 168, 88, 0)");
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, br, 0, Math.PI * 2);
          ctx.fill();
        });

        for (let i = 0; i < 24; i++) {
          const d = this.dust[i];
          const px = ((d.x * w + Math.sin(t * 0.34 + d.ph) * 18) % w + w) % w;
          const py = ((d.y * h - t * d.sp * 135) % h + h) % h;
          ctx.globalAlpha = alpha * (0.20 + 0.32 * Math.abs(Math.sin(t * 0.8 + d.ph)));
          ctx.fillStyle = "#ffe6b0";
          ctx.beginPath();
          ctx.arc(px, py, safeR(d.s), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (sceneIdx === 3) {
        // 镜头 3：巨像光环脉冲 + 第 8~11 句闪电裂隙 / 灰烬 / 闭门压暗
        const tp = this._mapSceneArt(0.625, 0.165, tf);
        const tr = safeR(210 * tf.scale * (0.94 + Math.sin(t * 2.2) * 0.06));
        const tg = ctx.createRadialGradient(tp.x, tp.y, 6, tp.x, tp.y, tr);
        tg.addColorStop(0, `rgba(214, 232, 255, ${(0.28 * this.titanRise).toFixed(3)})`);
        tg.addColorStop(0.55, `rgba(148, 184, 235, ${(0.12 * this.titanRise).toFixed(3)})`);
        tg.addColorStop(1, "rgba(120, 150, 210, 0)");
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, tr, 0, Math.PI * 2);
        ctx.fill();

        const sp = this._mapSceneArt(0.62, 0.435, tf);
        this.ashMotes.forEach((m) => {
          const la = clamp(m.life / m.maxLife, 0, 1);
          ctx.globalAlpha = alpha * la * 0.78;
          ctx.fillStyle = "#d9e6fa";
          ctx.beginPath();
          ctx.arc(sp.x + m.ox * tf.scale, sp.y + m.oy * tf.scale, safeR(m.size * tf.scale), 0, Math.PI * 2);
          ctx.fill();
        });

        if (this.gateClose > 0.02) {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = `rgba(9, 13, 26, ${(this.gateClose * 0.44).toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }
        if (this.lightningFlash > 0.02) {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = `rgba(222, 238, 255, ${(this.lightningFlash * 0.34).toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }
      } else if (sceneIdx === 4) {
        // 镜头 4：实时斜织冷雨丝 + 山谷水雾微粒 + 玲围巾尾端暗红余烬 (0.422, 0.515)
        ctx.strokeStyle = "rgba(196, 216, 238, 0.24)";
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        for (let i = 0; i < this.rain.length; i++) {
          const rn = this.rain[i];
          const rx = ((rn.x * w - t * rn.sp * 165) % w + w) % w;
          const ry = ((rn.y * h + t * rn.sp * 560) % h + h) % h;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - rn.len * 0.28, ry + rn.len);
        }
        ctx.stroke();

        // 山谷水雾微粒
        for (let i = 0; i < 18; i++) {
          const d = this.dust[i];
          const px = ((d.x * w - t * 14 * (0.6 + d.sp * 10)) % w + w) % w;
          const py = h * (0.58 + (d.y % 0.34)) + Math.sin(t * 0.6 + d.ph) * 8;
          ctx.globalAlpha = alpha * 0.22;
          ctx.fillStyle = "#c8dceb";
          ctx.beginPath();
          ctx.arc(px, py, safeR(2.0 + (i % 3) * 0.9), 0, Math.PI * 2);
          ctx.fill();
        }

        // 围巾尾端随风飘散的暗红余烬
        const ep = this._mapSceneArt(0.422, 0.515, tf);
        this.ashMotes.forEach((m) => {
          const la = clamp(m.life / m.maxLife, 0, 1);
          ctx.globalAlpha = alpha * la * 0.88;
          ctx.fillStyle = m.ember ? (la > 0.5 ? "#ff9b5e" : "#c8523e") : "#d9cbb8";
          ctx.beginPath();
          ctx.arc(ep.x + m.ox * tf.scale, ep.y + m.oy * tf.scale, safeR(m.size * tf.scale), 0, Math.PI * 2);
          ctx.fill();
        });
      }

      ctx.restore();
      return true;
    }

    draw(ctx, time) {
      if (this.phase === "idle") return;
      const w = this.game.width;
      const h = this.game.height;

      // 一镜到底收幕：黑边拉开在第一章实机雨夜废墟之上
      if (this.phase === "outro" && this.mode === "new") {
        const u = clamp(this.outroElapsed / Math.max(0.01, this.outroDuration), 0, 1);
        ctx.save();
        ctx.fillStyle = `rgba(9, 13, 28, ${(1 - u) * 0.78})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        return;
      }

      ctx.save();
      if (this.shakeTimer > 0) {
        const mag = 6.5 * (this.shakeTimer / 0.55);
        ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 1.4);
      }

      const activeScene = this.phase === "title" ? 4 : this.scene;
      const curArt = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage(`prologue_${activeScene}`)
        : null;

      if (curArt) {
        if (this.crossfadeTimer > 0 && this.prevScene !== null) {
          const prevOk = this._drawArtScene(ctx, this.prevScene, this.prevSceneClock, w, h, time, 1, this.prevKbProgress);
          const fadeIn = prevOk ? easeInOutSine(1 - this.crossfadeTimer / this.crossfadeDuration) : 1;
          this._drawArtScene(ctx, activeScene, this.sceneClock, w, h, time, fadeIn, this.kbProgress);
        } else {
          this._drawArtScene(ctx, activeScene, this.sceneClock, w, h, time, 1, this.kbProgress);
        }

        // 首次进场从深墨渐显
        if (activeScene === 0 && this.prevScene === null && this.dissolveAlpha > 0.01) {
          ctx.fillStyle = `rgba(6, 9, 20, ${(this.dissolveAlpha * 0.72).toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }
        if (this.phase === "outro") {
          const u = clamp(this.outroElapsed / Math.max(0.01, this.outroDuration), 0, 1);
          ctx.fillStyle = `rgba(7, 11, 24, ${u.toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
        return;
      }

      switch (activeScene) {
        case 0: this._drawScene0Citadel(ctx, w, h, time); break;
        case 1: this._drawScene1Study(ctx, w, h, time); break;
        case 2: this._drawScene2Stairs(ctx, w, h, time); break;
        case 3: this._drawScene3Titan(ctx, w, h, time); break;
        case 4:
        default: this._drawScene4Fall(ctx, w, h, time); break;
      }

      if (this.dissolveAlpha > 0.01) {
        ctx.fillStyle = this.scene === 3
          ? `rgba(220, 236, 255, ${(this.dissolveAlpha * 0.42).toFixed(3)})`
          : `rgba(8, 12, 26, ${(this.dissolveAlpha * 0.62).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (this.phase === "outro") {
        const u = clamp(this.outroElapsed / Math.max(0.01, this.outroDuration), 0, 1);
        ctx.fillStyle = `rgba(7, 11, 24, ${u.toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
    }

    /* ---------------- 镜头 0：黄金纪元 · 白银圣城与太阳金轮 ---------------- */
    _drawScene0Citadel(ctx, w, h, time) {
      const t = this.globalClock;
      const compact = w < h * 0.95;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#192442");
      bg.addColorStop(0.38, "#56435e");
      bg.addColorStop(0.72, "#c8865c");
      bg.addColorStop(1, "#f2cf94");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cliffBaseY = h * 0.62;
      const towerTopY = h * 0.34;
      const wheelR = safeR(Math.min(w, h) * (compact ? 0.14 : 0.13));

      // 暖金天穹辉光
      const skyGlow = ctx.createRadialGradient(cx, towerTopY, 10, cx, towerTopY, safeR(wheelR * 3.1));
      skyGlow.addColorStop(0, `rgba(255, 242, 194, ${(0.28 + this.wheelGlow * 0.36).toFixed(3)})`);
      skyGlow.addColorStop(0.5, `rgba(245, 188, 118, ${(0.12 + this.wheelGlow * 0.16).toFixed(3)})`);
      skyGlow.addColorStop(1, "rgba(245, 188, 118, 0)");
      ctx.fillStyle = skyGlow;
      ctx.beginPath();
      ctx.arc(cx, towerTopY, safeR(wheelR * 3.1), 0, Math.PI * 2);
      ctx.fill();

      // 三层水彩远山
      const ranges = [
        { y: h * 0.58, amp: 52, col: "rgba(52, 42, 68, 0.52)", freq: 0.0055, ph: 0.4 },
        { y: h * 0.63, amp: 44, col: "rgba(42, 34, 56, 0.72)", freq: 0.007, ph: 1.9 },
        { y: h * 0.69, amp: 32, col: "rgba(28, 24, 42, 0.88)", freq: 0.009, ph: 3.1 }
      ];
      ranges.forEach((rg) => {
        ctx.fillStyle = rg.col;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 40; x += 40) {
          ctx.lineTo(x, rg.y - Math.abs(Math.sin(x * rg.freq + rg.ph)) * rg.amp);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      });

      // 中央主塔顶端的黄铜太阳金轮（经石座颈环稳固镶嵌，绝不浮空）
      ctx.save();
      ctx.translate(cx, towerTopY);
      ctx.strokeStyle = `rgba(255, 224, 148, ${(0.35 + this.wheelGlow * 0.55).toFixed(3)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 236, 178, ${(0.22 + this.wheelGlow * 0.36).toFixed(3)})`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, safeR(wheelR * 1.24), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // 旋转辐条与外圈月相环
      ctx.save();
      ctx.rotate(t * 0.14);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.strokeStyle = `rgba(255, 222, 144, ${(0.35 + this.wheelGlow * 0.55).toFixed(3)})`;
        ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * wheelR * 0.28, Math.sin(a) * wheelR * 0.28);
        ctx.lineTo(Math.cos(a) * wheelR, Math.sin(a) * wheelR);
        ctx.stroke();
        if (i % 2 === 0) {
          ctx.fillStyle = `rgba(255, 240, 188, ${(0.45 + this.wheelGlow * 0.5).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * wheelR * 1.12, Math.sin(a) * wheelR * 1.12, safeR(4.2), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      ctx.fillStyle = `rgba(255, 244, 204, ${(0.55 + this.wheelGlow * 0.45).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, safeR(wheelR * 0.24), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 陡峭岩崖底座（向下实心连至屏幕底缘 h，稳稳托起白银圣城）
      const span = compact ? w * 0.46 : Math.min(w * 0.36, 360);
      ctx.fillStyle = "#222036";
      ctx.beginPath();
      ctx.moveTo(cx - span * 1.25, h);
      ctx.lineTo(cx - span * 0.96, cliffBaseY + 26);
      ctx.lineTo(cx - span * 0.72, cliffBaseY);
      ctx.lineTo(cx + span * 0.72, cliffBaseY);
      ctx.lineTo(cx + span * 0.98, cliffBaseY + 28);
      ctx.lineTo(cx + span * 1.28, h);
      ctx.closePath();
      ctx.fill();

      // 白银圣城尖塔与连拱桥（全部立于 cliffBaseY 上）
      ctx.save();
      const towers = [
        { ox: -0.62, bw: 26, th: h * 0.14 },
        { ox: -0.36, bw: 32, th: h * 0.20 },
        { ox: 0, bw: 44, th: cliffBaseY - towerTopY - wheelR * 0.65 },
        { ox: 0.36, bw: 32, th: h * 0.20 },
        { ox: 0.62, bw: 26, th: h * 0.14 }
      ];
      // 连拱桥
      ctx.fillStyle = "#3c3b54";
      ctx.fillRect(cx - span * 0.62, cliffBaseY - 26, span * 1.24, 28);
      ctx.fillStyle = "#1c1a2e";
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(cx + i * span * 0.24, cliffBaseY - 2, safeR(span * 0.065), Math.PI, 0);
        ctx.fill();
      }
      // 尖塔群
      towers.forEach((tw, idx) => {
        const tx = cx + tw.ox * span;
        const bw = tw.bw * (compact ? 0.72 : 1);
        const topY = cliffBaseY - tw.th;
        ctx.fillStyle = idx === 2 ? "#464966" : "#3a3d58";
        ctx.strokeStyle = "rgba(255, 228, 168, 0.42)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(tx - bw, cliffBaseY + 2);
        ctx.lineTo(tx - bw * 0.65, topY + 28);
        ctx.lineTo(tx, topY);
        ctx.lineTo(tx + bw * 0.65, topY + 28);
        ctx.lineTo(tx + bw, cliffBaseY + 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 中央主塔石座颈环稳稳承托太阳金轮
        if (idx === 2) {
          ctx.fillStyle = "#5a566e";
          ctx.fillRect(tx - 16, towerTopY + wheelR * 0.68, 32, Math.max(20, topY - (towerTopY + wheelR * 0.68) + 32));
        }
      });
      ctx.restore();

      // 山腰柔光云海（绕行 0.64h..0.74h，不遮断圣城地基）
      for (let li = 0; li < 2; li++) {
        const cy2 = h * (0.68 + li * 0.06);
        ctx.fillStyle = li === 0 ? "rgba(242, 198, 146, 0.24)" : "rgba(255, 226, 178, 0.30)";
        ctx.beginPath();
        ctx.moveTo(-40, h);
        for (let x = -40; x <= w + 100; x += 92) {
          ctx.arc(x, cy2 + Math.sin(x * 0.01 + t * 0.4 + li * 1.7) * 10, safeR(54 + li * 10), Math.PI, 0);
        }
        ctx.lineTo(w + 100, h);
        ctx.closePath();
        ctx.fill();
      }

      // 第 2 句：山谷石道金色星轨刻线
      if (this.starRoadAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = this.starRoadAlpha * 0.85;
        ctx.strokeStyle = "#ffe29e";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - span * 0.45, h * 0.92);
        ctx.quadraticCurveTo(cx - span * 0.14, h * 0.72, cx, cliffBaseY + 2);
        ctx.moveTo(cx + span * 0.45, h * 0.92);
        ctx.quadraticCurveTo(cx + span * 0.14, h * 0.72, cx, cliffBaseY + 2);
        ctx.stroke();
        ctx.restore();
      }

      this._drawDust(ctx, w, h, time, "rgba(255, 236, 188, 0.5)");
    }

    /* ---------------- 镜头 1：孤灯铸剑 · 骑士的十年 ---------------- */
    _drawScene1Study(ctx, w, h, time) {
      const t = this.sceneClock;
      const compact = w < h * 0.95;
      const floorY = h * 0.78;

      ctx.save();
      if (this.studyZoom > 1.002) {
        ctx.translate(w * 0.58, floorY * 0.78);
        ctx.scale(this.studyZoom, this.studyZoom);
        ctx.translate(-w * 0.58, -floorY * 0.78);
      }

      // 石室墙面
      const wallGrad = ctx.createLinearGradient(0, 0, 0, floorY);
      wallGrad.addColorStop(0, "#141a2c");
      wallGrad.addColorStop(1, "#262030");
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, w, floorY);

      // 柔和石墙横缝
      ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
      ctx.lineWidth = 1;
      for (let sy = 40; sy < floorY; sy += 34) {
        ctx.beginPath();
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
        ctx.stroke();
      }

      // 落地石砖地板（严格从 floorY 实心铺至 h）
      ctx.fillStyle = "#191c2b";
      ctx.fillRect(0, floorY, w, h - floorY);
      ctx.fillStyle = "rgba(255, 218, 152, 0.16)";
      ctx.fillRect(0, floorY, w, 2);

      // 1. 左侧靠墙落地书架（严格接地至 floorY）
      const shelfX = compact ? w * 0.02 : w * 0.06;
      const shelfW = compact ? w * 0.14 : Math.min(110, w * 0.12);
      const shelfTop = h * 0.24;
      ctx.fillStyle = "#2b2024";
      ctx.strokeStyle = "rgba(18, 14, 24, 0.7)";
      ctx.lineWidth = 1.6;
      ctx.fillRect(shelfX, shelfTop, shelfW, floorY - shelfTop);
      ctx.strokeRect(shelfX, shelfTop, shelfW, floorY - shelfTop);
      for (let sy = shelfTop + 42; sy < floorY - 18; sy += 42) {
        ctx.fillStyle = "#1d1519";
        ctx.fillRect(shelfX + 6, sy, shelfW - 12, 5);
        for (let b = 0; b < 5; b++) {
          ctx.fillStyle = b % 2 === 0 ? "#4a3c4e" : "#6c4e46";
          ctx.fillRect(shelfX + 10 + b * (shelfW - 22) / 5, sy - 22 - (b % 3) * 4, (shelfW - 28) / 5, 22 + (b % 3) * 4);
        }
      }

      // 2. 中央偏左高挑哥特落地拱窗（带实体石窗台接地至 floorY + 四季水彩剪影）
      const winX = compact ? w * 0.20 : w * 0.22;
      const winW = compact ? w * 0.20 : Math.min(176, w * 0.18);
      const winTop = h * 0.14;
      const winSillY = floorY - 26;
      const season = Math.floor((t * 0.36) % 4);
      const seasonCols = ["#243d58", "#1f344d", "#4f3038", "#2a3852"];

      ctx.fillStyle = "#2e2e40";
      ctx.fillRect(winX - 8, winSillY, winW + 16, floorY - winSillY);

      ctx.save();
      ctx.fillStyle = seasonCols[season];
      ctx.beginPath();
      ctx.moveTo(winX, winSillY);
      ctx.lineTo(winX, winTop + winW * 0.45);
      ctx.quadraticCurveTo(winX, winTop, winX + winW * 0.5, winTop);
      ctx.quadraticCurveTo(winX + winW, winTop, winX + winW, winTop + winW * 0.45);
      ctx.lineTo(winX + winW, winSillY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 224, 168, 0.28)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.clip();

      const sCols = ["rgba(170,214,255,0.58)", "rgba(255,232,140,0.82)", "rgba(240,148,96,0.72)", "rgba(245,248,255,0.78)"];
      for (let i = 0; i < 16; i++) {
        const px = winX + ((i * 33 + t * (season === 2 ? 22 : 8)) % winW);
        const py = winTop + (((i * 47 + t * (season === 0 ? 110 : season === 1 ? -14 : 34)) % (winSillY - winTop)) + (winSillY - winTop)) % (winSillY - winTop);
        ctx.fillStyle = sCols[season];
        if (season === 0) ctx.fillRect(px, py, 1.3, 10);
        else {
          ctx.beginPath();
          ctx.arc(px, py, safeR(season === 1 ? 2.4 : 2.6), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 窗棂
      ctx.strokeStyle = "rgba(18, 22, 34, 0.85)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(winX + winW * 0.5, winTop);
      ctx.lineTo(winX + winW * 0.5, winSillY);
      ctx.moveTo(winX, winTop + (winSillY - winTop) * 0.5);
      ctx.lineTo(winX + winW, winTop + (winSillY - winTop) * 0.5);
      ctx.stroke();

      // 3. 落地石砌锻炉与黑铁砧（严格接地至 floorY）
      const forgeX = compact ? w * 0.45 : w * 0.47;
      const forgeW = compact ? w * 0.14 : 88;
      const forgeH = 74;
      const fg = ctx.createRadialGradient(forgeX + forgeW * 0.5, floorY - 34, 6, forgeX + forgeW * 0.5, floorY - 34, safeR(96));
      fg.addColorStop(0, this.lineIndex === 4 ? "rgba(255, 138, 72, 0.48)" : "rgba(255, 118, 62, 0.28)");
      fg.addColorStop(1, "rgba(255, 118, 62, 0)");
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(forgeX + forgeW * 0.5, floorY - 34, safeR(96), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#313244";
      ctx.strokeStyle = "#12131e";
      ctx.lineWidth = 1.6;
      ctx.fillRect(forgeX, floorY - forgeH, forgeW, forgeH);
      ctx.strokeRect(forgeX, floorY - forgeH, forgeW, forgeH);
      // 炭火口
      ctx.fillStyle = this.lineIndex === 4 ? "#ff8248" : "#d25034";
      ctx.beginPath();
      ctx.arc(forgeX + forgeW * 0.5, floorY - 26, safeR(forgeW * 0.28), Math.PI, 0);
      ctx.fill();

      // 锻炉旁黑铁砧与横放的誓约铁剑（均贴地至 floorY）
      const anvilX = forgeX + forgeW + (compact ? 6 : 16);
      const anvilTopY = floorY - 32;
      ctx.fillStyle = "#242838";
      ctx.fillRect(anvilX, floorY - 12, 34, 12);
      ctx.fillRect(anvilX + 8, anvilTopY + 8, 18, 12);
      ctx.fillRect(anvilX - 4, anvilTopY, 42, 9);
      // 横放誓约铁剑
      ctx.strokeStyle = this.swordSheen > 0.5 ? "#eef7ff" : "#b8c8e2";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(anvilX - 10, anvilTopY - 2);
      ctx.lineTo(anvilX + 44, anvilTopY - 2);
      ctx.stroke();

      // 锻炉暖火星
      this.forgeSparks.forEach((sp) => {
        ctx.save();
        ctx.globalAlpha = clamp(sp.life / sp.maxLife, 0, 1);
        ctx.fillStyle = sp.life > 0.5 ? "#ffe6a6" : "#ff9b5e";
        ctx.beginPath();
        ctx.arc(forgeX + forgeW * 0.5 + sp.ox, floorY + sp.oy, safeR(sp.size), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 4. 右侧厚重书案（双木桌腿直抵 floorY，桌面放置金色星图卷轴与实体黄铜油灯）
      const deskX = compact ? w * 0.72 : w * 0.71;
      const deskW = compact ? w * 0.24 : Math.min(184, w * 0.21);
      const deskTopY = floorY - 56;
      ctx.fillStyle = "#3a2a24";
      ctx.strokeStyle = "#16100e";
      ctx.lineWidth = 1.6;
      ctx.fillRect(deskX, deskTopY, deskW, 10);
      ctx.strokeRect(deskX, deskTopY, deskW, 10);
      // 双桌腿严格落地至 floorY
      ctx.fillRect(deskX + 10, deskTopY + 10, 10, floorY - deskTopY - 10);
      ctx.fillRect(deskX + deskW - 20, deskTopY + 10, 10, floorY - deskTopY - 10);

      // 桌面摊开的金色星图卷轴
      const scX = deskX + deskW * 0.16;
      const scW = deskW * 0.52;
      ctx.fillStyle = "#efe0be";
      ctx.fillRect(scX, deskTopY - 4, scW, 5);
      if (this.lineIndex >= 5) {
        const sg = ctx.createRadialGradient(scX + scW * 0.5, deskTopY - 8, 2, scX + scW * 0.5, deskTopY - 8, safeR(38));
        sg.addColorStop(0, "rgba(255, 226, 152, 0.45)");
        sg.addColorStop(1, "rgba(255, 226, 152, 0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(scX + scW * 0.5, deskTopY - 8, safeR(38), 0, Math.PI * 2);
        ctx.fill();
      }

      // 实体黄铜油灯（底座严贴 deskTopY）
      const lampX = deskX + deskW * 0.78;
      const lGlow = ctx.createRadialGradient(lampX, deskTopY - 22, 4, lampX, deskTopY - 22, safeR(118));
      lGlow.addColorStop(0, "rgba(255, 224, 146, 0.46)");
      lGlow.addColorStop(0.5, "rgba(255, 168, 92, 0.14)");
      lGlow.addColorStop(1, "rgba(255, 168, 92, 0)");
      ctx.fillStyle = lGlow;
      ctx.beginPath();
      ctx.arc(lampX, deskTopY - 22, safeR(118), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#c89a4c";
      ctx.fillRect(lampX - 8, deskTopY - 6, 16, 6);
      ctx.fillStyle = "rgba(255, 236, 178, 0.35)";
      ctx.strokeStyle = "#d8b468";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") ctx.roundRect(lampX - 6, deskTopY - 26, 12, 20, 4);
      else ctx.rect(lampX - 6, deskTopY - 26, 12, 20);
      ctx.fill();
      ctx.stroke();
      const sway = Math.sin(time * 0.008) * 1.4;
      ctx.fillStyle = "#ffe6a6";
      ctx.beginPath();
      ctx.ellipse(lampX + sway, deskTopY - 17, 2.8, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 主角「玲」双脚稳稳站在石地板 floorY 上（位于铁砧与书案之间）
      const lingX = compact ? w * 0.66 : (anvilX + 42 + deskX) * 0.52;
      this._drawTravelerLing(ctx, lingX, floorY, {
        scale: compact ? 1.15 : 1.32,
        facing: -1,
        armorAlpha: 1,
        time
      });

      this._drawDust(ctx, w, h, time, "rgba(255, 228, 168, 0.35)");
      ctx.restore();
    }

    /* ---------------- 镜头 2：黄金长阶 · 太阳圣门 ---------------- */
    _drawScene2Stairs(ctx, w, h, time) {
      const compact = w < h * 0.95;
      const stairStartX = w * (compact ? 0.06 : 0.12);
      const stairEndX = w * (compact ? 0.50 : 0.52);
      const stairStartY = h * 0.75; // 抬高起点，确保玲全程位于字幕区上方
      const plazaY = h * 0.63;
      const gateX = w * (compact ? 0.78 : 0.74);
      const gateW = Math.min(compact ? w * 0.30 : 176, w * 0.24);

      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#1c2648");
      bg.addColorStop(0.55, "#6f5364");
      bg.addColorStop(1, "#e2ad74");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 远处云海微光
      ctx.fillStyle = "rgba(255, 226, 178, 0.22)";
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 80; x += 80) {
        ctx.arc(x, h * 0.66 + Math.sin(x * 0.01 + time * 0.0005) * 10, safeR(54), Math.PI, 0);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // 连续实体阶梯 + 大理石圣殿广场 + 拱形石墩
      this._drawPlazaAndGate(ctx, w, h, plazaY, gateX, gateW, 0, true, time);
      this._drawGoldenStairs(ctx, h, stairStartX, stairEndX, stairStartY, plazaY, this.stairClimb);

      const getStairY = (x) => {
        if (x >= stairEndX) return plazaY;
        if (x <= stairStartX) return stairStartY;
        const stepW = (stairEndX - stairStartX) / 9;
        const stepIdx = clamp(Math.floor((x - stairStartX) / stepW), 0, 8);
        return stairStartY - (stepIdx + 1) * ((stairStartY - plazaY) / 9);
      };

      const lingX = lerp(stairStartX + 18, gateX - gateW * 0.68, this.stairClimb);
      const lingY = getStairY(lingX);
      this._drawTravelerLing(ctx, lingX, lingY, {
        scale: compact ? 1.15 : 1.32,
        facing: 1,
        armorAlpha: 1,
        salute: this.saluteProg,
        time
      });

      this._drawDust(ctx, w, h, time, "rgba(255, 236, 178, 0.56)");
    }

    /* ---------------- 镜头 3：苍穹巨像 · 诸神的黄昏（同场地连贯仰拍！） ---------------- */
    _drawScene3Titan(ctx, w, h, time) {
      const t = this.sceneClock;
      const compact = w < h * 0.95;
      const plazaY = h * 0.70; // 同广场略下移，留出上方 2/3 苍穹
      const gateX = w * (compact ? 0.78 : 0.74);
      const gateW = Math.min(compact ? w * 0.30 : 176, w * 0.24);

      // 风暴靛蓝天幕
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#050918");
      bg.addColorStop(0.55, "#111b3b");
      bg.addColorStop(1, "#25213c");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 第 8 句：雷霆裂隙
      if (this.lineIndex >= 8) {
        const flash = this.lineIndex === 8 ? Math.max(0.18, 0.55 * Math.abs(Math.sin(t * 2.2))) : 0.14;
        ctx.strokeStyle = `rgba(220, 238, 255, ${flash.toFixed(3)})`;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(w * 0.42, 0);
        ctx.lineTo(w * 0.46, h * 0.18);
        ctx.lineTo(w * 0.41, h * 0.34);
        ctx.lineTo(w * 0.47, h * 0.52);
        ctx.stroke();
      }

      // 第 9 句起：西方神话「苍穹泰坦巨像」自云海后缓缓升起
      if (this.titanRise > 0.01) {
        const tx = w * 0.42;
        const baseY = lerp(h * 0.92, plazaY + 12, this.titanRise);
        const titanScale = compact ? 0.72 : 1.0;

        ctx.save();
        ctx.translate(tx, baseY);
        ctx.scale(titanScale, titanScale);

        // 背后三层逆旋苍白星环
        const ringY = -h * 0.38;
        [108, 148, 188].forEach((r, idx) => {
          ctx.save();
          ctx.translate(0, ringY);
          ctx.rotate(t * (idx % 2 === 0 ? 0.25 : -0.2));
          ctx.strokeStyle = idx === 0 ? "rgba(224, 240, 255, 0.52)" : "rgba(156, 206, 255, 0.3)";
          ctx.lineWidth = idx === 0 ? 2.2 : 1.3;
          ctx.setLineDash(idx === 1 ? [14, 10] : []);
          ctx.beginPath();
          ctx.ellipse(0, 0, safeR(r), safeR(r * 0.36), 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        });

        // 山峦般宽阔的泰坦剪影
        ctx.fillStyle = "rgba(16, 22, 42, 0.94)";
        ctx.strokeStyle = "rgba(182, 224, 255, 0.42)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-220, 40);
        ctx.lineTo(-175, -h * 0.28);
        ctx.lineTo(-76, -h * 0.34);
        ctx.lineTo(-42, -h * 0.46);
        ctx.lineTo(0, -h * 0.50);
        ctx.lineTo(42, -h * 0.46);
        ctx.lineTo(76, -h * 0.34);
        ctx.lineTo(175, -h * 0.28);
        ctx.lineTo(220, 40);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 冰冷几何星冠
        ctx.strokeStyle = "rgba(220, 242, 255, 0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-48, -h * 0.46);
        ctx.lineTo(-28, -h * 0.54);
        ctx.lineTo(0, -h * 0.59);
        ctx.lineTo(28, -h * 0.54);
        ctx.lineTo(48, -h * 0.46);
        ctx.stroke();

        // 胸口脉动的青白星辰之心
        const heartY = -h * 0.28;
        const pulse = 0.85 + 0.15 * Math.sin(time * 0.006);
        const hg = ctx.createRadialGradient(0, heartY, 4, 0, heartY, safeR(92 * pulse));
        hg.addColorStop(0, "rgba(235, 250, 255, 0.95)");
        hg.addColorStop(0.35, "rgba(128, 214, 255, 0.42)");
        hg.addColorStop(1, "rgba(128, 214, 255, 0)");
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, heartY, safeR(92 * pulse), 0, Math.PI * 2);
        ctx.fill();

        // 第 10 句：星辰之心倾泻银白星火洪流
        if (this.titanCast > 0.04) {
          ctx.save();
          ctx.globalAlpha = this.titanCast * 0.55;
          const beam = ctx.createLinearGradient(0, heartY, 0, 20);
          beam.addColorStop(0, "rgba(235, 250, 255, 0.82)");
          beam.addColorStop(1, "rgba(148, 224, 255, 0)");
          ctx.fillStyle = beam;
          ctx.beginPath();
          ctx.moveTo(-24, heartY);
          ctx.lineTo(24, heartY);
          ctx.lineTo(210, 20);
          ctx.lineTo(-210, 20);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      // 第 10 句：成片斜指大地的璀璨光刃阵列
      if (this.titanCast > 0.02) {
        ctx.save();
        this.skyBlades.forEach((bl) => {
          const a = clamp((this.titanCast - bl.delay * 0.45) * 1.4, 0, 1) * 0.72;
          if (a <= 0.02) return;
          ctx.save();
          ctx.translate(bl.x * w, bl.y * h);
          ctx.rotate(bl.ang);
          ctx.globalAlpha = a;
          ctx.strokeStyle = "#e6f4ff";
          ctx.lineWidth = 2.1;
          ctx.beginPath();
          ctx.moveTo(0, -bl.len * 0.5);
          ctx.lineTo(0, bl.len * 0.5);
          ctx.moveTo(-6, bl.len * 0.25);
          ctx.lineTo(6, bl.len * 0.25);
          ctx.stroke();
          ctx.restore();
        });
        ctx.restore();
      }

      // 同场地前景：大理石广场 + 熄灭冒烟的圣火盆 + 真实向内合拢锁死的青铜太阳圣门
      this._drawPlazaAndGate(ctx, w, h, plazaY, gateX, gateW, this.gateClose, false, time);

      // 玲站在广场圣门前，誓约之剑在第 11 句震颤龟裂
      const lingX = gateX - gateW * 0.68;
      this._drawTravelerLing(ctx, lingX, plazaY, {
        scale: compact ? 1.15 : 1.32,
        facing: 1,
        armorAlpha: 1,
        salute: this.saluteProg,
        swordCrack: this.swordCrack,
        time
      });
    }

    /* ---------------- 镜头 4：卸甲入雨 · 重建此刻 ---------------- */
    _drawScene4Fall(ctx, w, h, time) {
      const t = this.sceneClock;
      const compact = w < h * 0.95;
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#0b1124");
      bg.addColorStop(0.58, "#182238");
      bg.addColorStop(1, "#0d1324");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // 背景：褪去暖金、生锈剥落的圣城尖塔，露出与第一章同款的暗铜空转巨齿轮
      ctx.save();
      ctx.translate(w * 0.5, h * 0.36);
      ctx.rotate(t * 0.14);
      const gearR = safeR(Math.min(w, h) * 0.26);
      ctx.strokeStyle = "rgba(154, 102, 68, 0.26)";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, gearR, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = "rgba(154, 102, 68, 0.24)";
        ctx.fillRect(gearR - 4, -5, 14, 10);
        ctx.restore();
      }
      ctx.restore();

      // 褪色圣塔剪影
      ctx.fillStyle = "rgba(22, 26, 40, 0.8)";
      ctx.fillRect(w * 0.44, h * 0.12, w * 0.12, h * 0.88);
      ctx.beginPath();
      ctx.moveTo(w * 0.42, h * 0.16);
      ctx.lineTo(w * 0.5, h * 0.04);
      ctx.lineTo(w * 0.58, h * 0.16);
      ctx.closePath();
      ctx.fill();

      // 前景龟裂广场石沿（第 13 句开始崩落深渊）
      const plazaY = h * 0.66;
      const drop = this.fallProgress * 120;
      ctx.fillStyle = "#26283a";
      ctx.fillRect(0, plazaY + drop * 0.35, w * 0.36, h);
      ctx.fillRect(w * 0.64, plazaY + drop * 0.65, w * 0.36, h);
      ctx.fillStyle = "rgba(218, 178, 118, 0.35)";
      ctx.fillRect(0, plazaY + drop * 0.35, w * 0.36, 3);
      ctx.fillRect(w * 0.64, plazaY + drop * 0.65, w * 0.36, 3);

      // 玲：平滑卸甲（armorAlpha: 1 -> 0），第 13 句失重坠入暴雨夜空
      const lingY = this.lineIndex >= 13
        ? lerp(plazaY, h * 0.52, this.fallProgress) + Math.sin(t * 1.4) * 8
        : plazaY;
      this._drawTravelerLing(ctx, w * 0.5, lingY, {
        scale: compact ? 1.2 : 1.38,
        facing: 1,
        armorAlpha: this.armorAlpha,
        swordCrack: 1,
        swordRelease: this.swordRelease,
        falling: this.lineIndex >= 13 || this.phase === "title",
        time
      });

      // 银甲化作飘散暖金灰烬
      this.ashMotes.forEach((m) => {
        ctx.save();
        ctx.globalAlpha = clamp(m.life / m.maxLife, 0, 1);
        ctx.fillStyle = "#ffe2a2";
        ctx.beginPath();
        ctx.arc(w * 0.5 + m.ox, lingY + m.oy, safeR(m.size), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // 倾盆冷雨（与第一章同调）
      ctx.save();
      ctx.strokeStyle = "rgba(182, 212, 245, 0.34)";
      ctx.lineWidth = 1.15;
      this.rain.forEach((r) => {
        const rx = ((r.x * (w + 120) - time * 0.18) % (w + 120) + (w + 120)) % (w + 120) - 60;
        const ry = ((r.y * (h + 60) + time * r.sp * 0.65) % (h + 60)) - 30;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - r.len * 0.32, ry + r.len);
        ctx.stroke();
      });
      ctx.restore();
    }

    /* ---------------- 共享建筑组件：长阶、广场、青铜圣门与圣火盆 ---------------- */
    _drawGoldenStairs(ctx, h, startX, endX, startY, plazaY, climbProg) {
      const steps = 9;
      const stepW = (endX - startX) / steps;
      const stepH = (startY - plazaY) / steps;

      for (let i = 0; i < steps; i++) {
        const sx = startX + i * stepW;
        const sy = startY - (i + 1) * stepH;
        const lit = i / steps <= climbProg + 0.04;
        ctx.fillStyle = "#24263a";
        ctx.fillRect(sx, sy, stepW + 1, h - sy);
        ctx.fillStyle = lit ? "rgba(255, 224, 148, 0.92)" : "rgba(188, 162, 118, 0.42)";
        ctx.fillRect(sx, sy, stepW + 1, 5);
      }
    }

    _drawPlazaAndGate(ctx, w, h, plazaY, gateX, gateW, closePct, fireLit, time) {
      const gateH = Math.min(h * 0.36, 230);

      // 广场地面与下方实心拱形石墩
      ctx.fillStyle = "#282a3e";
      ctx.fillRect(0, plazaY, w, h - plazaY);
      ctx.fillStyle = fireLit ? "#f0cb82" : "#7884a4";
      ctx.fillRect(0, plazaY, w, 4);

      // 双开青铜太阳圣门（基座严丝合缝贴合 plazaY）
      ctx.save();
      ctx.fillStyle = "#1c1f32";
      ctx.strokeStyle = fireLit ? "#e6c072" : "#8090b2";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(gateX, plazaY - gateH * 0.56, safeR(gateW * 0.5), Math.PI, 0);
      ctx.lineTo(gateX + gateW * 0.5, plazaY);
      ctx.lineTo(gateX - gateW * 0.5, plazaY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 门内缝隙光（合拢前可见暖金门缝）
      const openFrac = clamp(1 - closePct, 0, 1);
      if (openFrac > 0.04 && fireLit) {
        ctx.fillStyle = `rgba(255, 236, 178, ${(0.42 * openFrac).toFixed(3)})`;
        ctx.fillRect(gateX - 10 * openFrac, plazaY - gateH * 0.72, 20 * openFrac, gateH * 0.72);
      }

      // 两扇青铜门扉真实向内合拢
      const leafW = gateW * 0.48;
      const gap = openFrac * 10;
      ctx.fillStyle = "#3a3338";
      ctx.strokeStyle = fireLit ? "rgba(245, 210, 140, 0.7)" : "rgba(130, 148, 184, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.fillRect(gateX - leafW - gap, plazaY - gateH * 0.56, leafW, gateH * 0.56);
      ctx.strokeRect(gateX - leafW - gap, plazaY - gateH * 0.56, leafW, gateH * 0.56);
      ctx.fillRect(gateX + gap, plazaY - gateH * 0.56, leafW, gateH * 0.56);
      ctx.strokeRect(gateX + gap, plazaY - gateH * 0.56, leafW, gateH * 0.56);

      // 合拢锁死后降下暗铜门闩
      if (closePct > 0.35) {
        const boltDrop = clamp((closePct - 0.35) / 0.65, 0, 1);
        ctx.fillStyle = "#1c181a";
        ctx.strokeStyle = "#8a7a68";
        ctx.lineWidth = 1.2;
        const bx = gateX - gateW * 0.42;
        const by = plazaY - gateH * 0.32 - (1 - boltDrop) * 28;
        ctx.fillRect(bx, by, gateW * 0.84, 9);
        ctx.strokeRect(bx, by, gateW * 0.84, 9);
      }

      // 两侧青铜圣火盆（严格立于 plazaY）
      [-gateW * 0.64, gateW * 0.64].forEach((ox) => {
        const bx = gateX + ox;
        ctx.fillStyle = "#483a32";
        ctx.fillRect(bx - 10, plazaY - 22, 20, 22);
        ctx.fillRect(bx - 14, plazaY - 28, 28, 6);
        if (fireLit) {
          const fl = Math.sin(time * 0.01 + bx) * 2.5;
          ctx.fillStyle = "rgba(255, 198, 102, 0.9)";
          ctx.beginPath();
          ctx.ellipse(bx, plazaY - 36, 7, safeR(11 + fl * 0.5), 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // 熄灭青烟
          ctx.strokeStyle = "rgba(182, 198, 224, 0.35)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(bx, plazaY - 30);
          ctx.quadraticCurveTo(bx - 10, plazaY - 48, bx + 6, plazaY - 68);
          ctx.stroke();
        }
      });
      ctx.restore();
    }

    /* ---------------- 统一主角「玲」（与 CoreRenderer.drawTraveler 比例一致） ---------------- */
    _drawTravelerLing(ctx, x, y, opts = {}) {
      const scale = opts.scale || 1.25;
      const facing = opts.facing || 1;
      const armorAlpha = opts.armorAlpha !== undefined ? opts.armorAlpha : 1;
      const salute = opts.salute || 0;
      const swordCrack = opts.swordCrack || 0;
      const swordRelease = opts.swordRelease || 0;
      const time = opts.time || 0;

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      if (opts.falling) ctx.rotate(-0.16 + Math.sin(time * 0.002) * 0.05);

      // 物理飘动长围巾（与主游戏一致）
      ctx.strokeStyle = armorAlpha > 0.35 ? "#f5d28c" : "#ff9b5e";
      ctx.lineWidth = 3.8;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-facing * 4, -24);
      ctx.quadraticCurveTo(-facing * 16, -21 + Math.sin(time * 0.004) * 3, -facing * 26, -15 + Math.cos(time * 0.0035) * 3.5);
      ctx.stroke();

      // 双腿严格落至 y = 0（零浮空）
      ctx.strokeStyle = "#dce6fa";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-3, -8);
      ctx.lineTo(-3, 0);
      ctx.moveTo(3, -8);
      ctx.lineTo(3, 0);
      ctx.stroke();

      // 深蓝旅人斗篷（完全复用 drawTraveler 梯形轮廓）
      const cloakGrad = ctx.createLinearGradient(0, -25, 0, -4);
      cloakGrad.addColorStop(0, "#1e2a4a");
      cloakGrad.addColorStop(1, "#131b33");
      ctx.fillStyle = cloakGrad;
      ctx.beginPath();
      ctx.moveTo(-9.5, -4);
      ctx.lineTo(-6, -25);
      ctx.lineTo(6, -25);
      ctx.lineTo(9.5, -4);
      ctx.closePath();
      ctx.fill();

      // 可平滑卸除的银白胸甲与肩甲（armorAlpha: 1 -> 0）
      if (armorAlpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = armorAlpha;
        ctx.fillStyle = "#dce8fa";
        ctx.strokeStyle = "rgba(255, 240, 198, 0.72)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(-7, -8);
        ctx.lineTo(-5.5, -24);
        ctx.lineTo(5.5, -24);
        ctx.lineTo(7, -8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // 弧形肩甲
        ctx.beginPath();
        ctx.arc(-6.5, -22, 3.6, Math.PI * 0.8, Math.PI * 2.1);
        ctx.arc(6.5, -22, 3.6, Math.PI * 0.9, Math.PI * 2.2);
        ctx.fill();
        ctx.restore();
      }

      // 头部与微光眼眸
      ctx.fillStyle = "#f5f8ff";
      ctx.beginPath();
      ctx.arc(0, -30, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f5d28c";
      ctx.beginPath();
      ctx.arc(facing * 2.8, -30.5, 1.9, 0, Math.PI * 2);
      ctx.fill();

      // 誓约之剑（举剑行礼 / 龟裂震颤 / 卸甲松开）
      if (salute > 0.05 || swordRelease > 0) {
        const sAlpha = clamp(1 - swordRelease, 0, 1);
        if (sAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = sAlpha;
          ctx.translate(facing * (8 + swordRelease * 12), -18 + swordRelease * 16);
          ctx.rotate(facing * (-0.52 * salute + (swordCrack > 0.2 ? Math.sin(time * 0.05) * 0.06 : 0)));
          ctx.strokeStyle = swordCrack > 0.35 ? "#ffd4c2" : "#eef6ff";
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(0, 4);
          ctx.lineTo(0, -30);
          ctx.stroke();
          ctx.strokeStyle = "#f5d28c";
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(-5, -2);
          ctx.lineTo(5, -2);
          ctx.stroke();
          if (swordCrack > 0.25) {
            ctx.strokeStyle = "#9cd8ff";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(-3, -18);
            ctx.lineTo(3, -12);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }

    _drawDust(ctx, w, h, time, color) {
      ctx.save();
      ctx.fillStyle = color;
      this.dust.forEach((d) => {
        const dx = ((d.x * w + Math.sin(time * 0.0008 + d.ph) * 22) % w + w) % w;
        const dy = ((d.y * h - time * d.sp) % h + h) % h;
        ctx.beginPath();
        ctx.arc(dx, dy, safeR(d.s), 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
  }

  NS.ProloguePlayer = ProloguePlayer;
})(window.MirrorStarlake);
