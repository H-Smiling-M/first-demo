/* ============================================================================
   第三章插件 · 自我《镜面星湖》(js/chapters/ch3-lake.js)
   ----------------------------------------------------------------------------
   五层极光星盘、实时精准湖面倒影与 2.20s 过去之影协作：
   - 场景内交互（破茧觉醒视界翻转 / 长按 E 共鸣）
   - 第一幕：4 步【空中连环翻转】节奏跳台段
   - 第二幕：失谐排斥 -> 慢动作和解 + 【移动平台 + 影子提前量】谜题
   - 第三幕：极光风柱 + 【跨世界影子协作】+ 山顶拥抱和解
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpRGB = (c1, c2, t) =>
    `rgb(${Math.round(lerp(c1[0], c2[0], t))},${Math.round(lerp(c1[1], c2[1], t))},${Math.round(lerp(c1[2], c2[2], t))})`;

  const SHADOW_DELAY_TICKS = 132; // 精确 2.20s (60Hz)
  const UPDRAFT_ACCEL = 2620;
  const UPDRAFT_MAX_VY = -480;

  const plugin = {
    id: "ch3",
    index: 2,
    themeColor: "#c69dff",
    vignetteColor: "rgba(6, 7, 22, 0.44)",
    touchConfig: { skill1: "翻转", skill2: null, interact: "共鸣" },

    shadowHistory: [],
    waterRipples: [],
    shatterDebris: [],
    tempUpdrafts: [],
    lucidShieldTimer: 0,
    repelCooldown: 0,
    starDimFactor: 1.0,
    flipFxTimer: 0,
    flipWave: null,
    flipFromMirror: false,
    embraceDone: false,
    embraceAnim: null,
    observeArcs: [],
    embraceSkyRing: null,
    noiseFadeFactor: 1,
    getHaloBrightness() {
      return this.starDimFactor;
    },
    updateAmbientVisuals(engine, rawDt) {
      const lakeY = (engine.level && engine.level.lakeY) || 470;
      for (let i = this.waterRipples.length - 1; i >= 0; i--) {
        this.waterRipples[i].rx += rawDt * 42;
        this.waterRipples[i].alpha -= rawDt * 0.55;
        if (this.waterRipples[i].alpha <= 0) this.waterRipples.splice(i, 1);
      }
      this.stardust.forEach((s) => {
        s.phase += rawDt * 1.1;
        s.y -= s.speed * 0.65 * rawDt;
        s.x += Math.sin(s.phase) * 10 * rawDt;
        if (s.y < -10) s.y = lakeY - 12;
      });
      this.starDimFactor = lerp(this.starDimFactor, 1.05, Math.min(1, rawDt * 1.5));
    },
    stardust: Array.from({ length: 54 }, () => ({
      x: Math.random() * 1900,
      y: Math.random() * 540,
      size: 1 + Math.random() * 2,
      speed: 14 + Math.random() * 26,
      phase: Math.random() * Math.PI * 2
    })),

    buildAct(actIndex) {
      /* ---------------- 第一幕：噪点与视界 + 空中连环翻转 ---------------- */
      if (actIndex === 0) {
        return {
          lakeY: 540,
          deathY: 595,
          camMaxY: 160,
          worldWidth: 3760,
          spawn: { x: 95, y: 540 },
          platforms: [
            { id: "a1_p1", x: -120, y: 540, w: 660, h: 28, world: "both", style: "water" },
            { id: "a1_p2", x: 600, y: 490, w: 460, h: 50, world: "both", style: "stone" },
            { id: "a1_p3", x: 1145, y: 445, w: 205, h: 20, world: "mirror", style: "prism" },
            { id: "a1_p4", x: 1435, y: 410, w: 300, h: 38, world: "both", style: "stone" }, // 检查点1 + 抉择1
            // 空中连环翻转 4 步节奏跳台段（表 -> 里 -> 表 -> 里！）
            { id: "a1_cf1", x: 1825, y: 375, w: 165, h: 18, world: "real", style: "prism" },
            { id: "a1_cf2", x: 2080, y: 340, w: 165, h: 18, world: "mirror", style: "prism" },
            { id: "a1_cf3", x: 2335, y: 305, w: 165, h: 18, world: "real", style: "prism" },
            { id: "a1_cf4", x: 2590, y: 340, w: 170, h: 18, world: "mirror", style: "prism" },
            // 隐藏星屑1高台
            { id: "a1_sec", x: 2295, y: 195, w: 120, h: 16, world: "mirror", style: "prism" },
            { id: "a1_end", x: 2855, y: 375, w: 720, h: 55, world: "both", style: "sanctuary" }
          ],
          barriers: [
            { id: "b1_1", x: 920, y: 330, w: 30, h: 160, label: "如果那天", world: "real", shattered: false, whisper: "如果那个阴天没有说改天，现在会不会不一样……" },
            { id: "b1_2", x: 3120, y: 215, w: 30, h: 160, label: "反复咀嚼", world: "real", shattered: false, whisper: "把凉透的旧事再翻出来拆一遍，总能找出错在哪吧……" }
          ],
          plates: [],
          gates: [],
          updrafts: [],
          checkpoints: [
            { id: "cp_ch3_1", x: 1495, y: 410, active: false, caption: "把已经凉透的过去反复嚼碎，换不回任何一场海。" }
          ],
          shards: [{ id: "ch3_s1", x: 2355, y: 152 }],
          cocoonTriggers: [
            {
              skill: "flip",
              skillName: "视界翻转",
              slots: ["skill1", "skill2"],
              keyLabel: "F / Shift / 右键",
              prompt: "破茧觉醒 · 翻转至里世界穿过标签墙",
              color: "#c69dff",
              x1: 760, x2: 915, y1: 350, y2: 500
            }
          ],
          storyNodes: [
            {
              id: "node_ch3_1",
              x: 1615,
              y: 410,
              color: "#c69dff",
              landmarkType: "ch3_mirror_arch",
              promptLabel: "长按 E 共鸣 · 星镜石拱",
              caption: "镜面留着无法抹去的旧痕，翻转视界，才听见湖底安静的声音。",
              choiceId: "ch3_c1"
            }
          ],
          hints: [
            { x: 2210, y: 245, text: "在空中交替翻转视界" }
          ],
          portal: { x: 3440, y: 375, label: "踏入深湖", color: "#c69dff" }
        };
      }

      /* ---------------- 第二幕：阴影与回声 + 移动平台影子提前量 ---------------- */
      if (actIndex === 1) {
        return {
          lakeY: 540,
          deathY: 595,
          camMaxY: 160,
          worldWidth: 4520,
          spawn: { x: 95, y: 490 },
          shadowAwakenX: 330,
          platforms: [
            { id: "a2_p1", x: -100, y: 490, w: 620, h: 50, world: "both", style: "stone" },
            { id: "a2_p2", x: 605, y: 450, w: 195, h: 20, world: "real", style: "prism" },
            { id: "a2_p3", x: 885, y: 410, w: 195, h: 20, world: "mirror", style: "prism" },
            { id: "a2_p4", x: 1145, y: 450, w: 280, h: 42, world: "both", style: "stone" },
            // 双生镜厅（顿悟时刻）
            { id: "a2_p5", x: 1470, y: 450, w: 820, h: 65, world: "both", style: "sanctuary" },
            // 移动平台 + 2.2s 影子提前量解谜
            {
              id: "a2_mp",
              x: 2380, baseX: 2380,
              y: 425, baseY: 425,
              w: 165, h: 20,
              world: "both", style: "moving",
              moveAxis: "x", moveAmp: 85, moveSpeed: 1.25, movePhase: 0
            },
            { id: "a2_p6", x: 2665, y: 425, w: 655, h: 65, world: "both", style: "stone" },
            // 隐藏星屑2（增加里世界中继晶台：425 -> 345 -> 268，两段均 <= 80px 稳定可达）
            { id: "a2_sec_mid", x: 2690, y: 345, w: 120, h: 16, world: "mirror", style: "prism" },
            { id: "a2_sec", x: 2820, y: 268, w: 130, h: 16, world: "mirror", style: "prism" },
            // 低谷风泉高光
            { id: "a2_p7", x: 3405, y: 455, w: 510, h: 65, world: "both", style: "stone" },
            { id: "a2_p8", x: 3965, y: 255, w: 460, h: 50, world: "both", style: "sanctuary" }
          ],
          barriers: [
            { id: "b2_1", x: 2950, y: 265, w: 28, h: 160, label: "紧绷局促", world: "real", shattered: false, whisper: "你当时实在做得太僵硬、太不够自然了……" }
          ],
          plates: [
            // 第二段衔接：单人观察踏板（让玩家亲眼看到离开后 2.2s 前的影子替自己点亮引路灯）
            { id: "p2_obs", x: 1185, y: 450, w: 72, active: false, holdTime: 0, role: "observe", lanternX: 1355, lanternY: 450, shadowObserved: false },
            { id: "p2_1a", x: 1610, y: 450, w: 76, active: false, holdTime: 0 },
            { id: "p2_1b", x: 1875, y: 450, w: 76, active: false, holdTime: 0 },
            { id: "p2_2a", x: 2740, y: 425, w: 76, active: false, holdTime: 0 },
            { id: "p2_2b", x: 3060, y: 425, w: 76, active: false, holdTime: 0 },
            { id: "p2_wind", x: 3530, y: 455, w: 76, active: false, holdTime: 0, role: "wind" }
          ],
          gates: [
            { id: "g2_1", x: 2070, y: 290, w: 26, h: 160, required: ["p2_1a", "p2_1b"], open: false, openProgress: 0, awakensHarmony: true },
            { id: "g2_2", x: 3230, y: 265, w: 26, h: 160, required: ["p2_2a", "p2_2b"], open: false, openProgress: 0 }
          ],
          updrafts: [
            { id: "u2_wind", x: 3775, y: 120, w: 135, h: 340, requiresPlate: "p2_wind", activeTimer: 0, grace: 0.9 }
          ],
          checkpoints: [
            { id: "cp_ch3_2a", x: 1295, y: 450, active: false, caption: "越想躲开那个笨拙的自己，影子追得越紧。" },
            { id: "cp_ch3_2b", x: 2705, y: 425, active: false, caption: "停下来回头看一眼，那个低谷里的你其实一直站得很稳。" },
            { id: "cp_ch3_2c", x: 3460, y: 455, active: false, caption: "退回那天，带着当时的局限，你大概仍会划下同一道痕。" }
          ],
          shards: [{ id: "ch3_s2", x: 2885, y: 222 }],
          cocoonTriggers: [],
          storyNodes: [
            {
              id: "node_ch3_2",
              x: 2210,
              y: 450,
              color: "#7be0e8",
              landmarkType: "ch3_sundial",
              promptLabel: "长按 E 共鸣 · 水面星晷台",
              caption: "星晷重新转动，那个慢了两秒的自己，正沉默地撑住另一端。",
              choiceId: "ch3_c2"
            }
          ],
          hints: [
            { x: 1270, y: 378, text: "走过星台，回头看看身后的灯" },
            { x: 1765, y: 375, text: "在左侧星台停留片刻，再走向右侧" },
            { x: 2945, y: 228, text: "左台留影，翻转视界步向右台" },
            { x: 3685, y: 375, text: "在风台稍作停留，再步入极光风泉" }
          ],
          portal: { x: 4325, y: 255, label: "乘风登高", color: "#c69dff" }
        };
      }

      /* ---------------- 第三幕：镜界攀登 + 跨世界影子协作 ---------------- */
      if (actIndex === 2) {
        return {
          lakeY: 560,
          deathY: 620,
          camMaxY: 160,
          worldWidth: 4280,
          spawn: { x: 95, y: 490 },
          platforms: [
            { id: "a3_p1", x: -100, y: 490, w: 560, h: 50, world: "both", style: "stone" },
            { id: "a3_p2", x: 675, y: 315, w: 220, h: 22, world: "real", style: "prism" },
            { id: "a3_p3", x: 985, y: 265, w: 210, h: 22, world: "mirror", style: "prism" },
            {
              id: "a3_mp1",
              x: 1295, baseX: 1295,
              y: 260, baseY: 260,
              w: 160, h: 20,
              world: "both", style: "moving",
              moveAxis: "y", moveAmp: 46, moveSpeed: 1.35, movePhase: 0
            },
            { id: "a3_p4", x: 1545, y: 235, w: 360, h: 38, world: "both", style: "stone" },
            // 跨世界影子协作大台：表世界左开关 + 切里世界跨障踩右开关！
            { id: "a3_p5", x: 2010, y: 245, w: 940, h: 42, world: "both", style: "sanctuary" },
            { id: "a3_sec", x: 2560, y: 115, w: 130, h: 16, world: "mirror", style: "prism" },
            { id: "a3_p6", x: 3045, y: 220, w: 320, h: 32, world: "mirror", style: "prism" },
            { id: "a3_p7", x: 3560, y: 45, w: 600, h: 48, world: "both", style: "sanctuary" }
          ],
          barriers: [
            { id: "b3_1", x: 1740, y: 75, w: 28, h: 160, label: "过度推演", world: "real", shattered: false, whisper: "万一下一次又选错了，又要留下新的划痕……" },
            { id: "b3_2", x: 2440, y: 85, w: 28, h: 160, label: "无望哀鸣", world: "real", shattered: false, whisper: "画布都已经洗白了，往前走还有什么意思……" }
          ],
          plates: [
            // p3_real 仅在表世界生效（影子保留 2.2s 前的表世界状态也可踩亮！）
            { id: "p3_real", x: 2250, y: 245, w: 76, world: "real", active: false, holdTime: 0, graceTimer: 0 },
            // p3_mirror 仅在里世界生效
            { id: "p3_mirror", x: 2610, y: 245, w: 76, world: "mirror", active: false, holdTime: 0, graceTimer: 0 }
          ],
          gates: [
            { id: "g3_cross", x: 2860, y: 85, w: 26, h: 160, required: ["p3_real", "p3_mirror"], open: false, openProgress: 0 }
          ],
          updrafts: [
            { id: "u3_1", x: 485, y: 175, w: 135, h: 335 },
            { id: "u3_final", x: 3395, y: -110, w: 150, h: 480 }
          ],
          checkpoints: [
            { id: "cp_ch3_3a", x: 1605, y: 235, active: false, caption: "潮水退得足够彻底，留下的清醒才显得格外沉稳。" },
            { id: "cp_ch3_3b", x: 2080, y: 245, active: false, caption: "不用向繁星许愿，脚下的每一步都算数。" }
          ],
          shards: [{ id: "ch3_s3", x: 2625, y: 70 }],
          cocoonTriggers: [],
          storyNodes: [],
          hints: [
            { x: 552, y: 265, text: "步入极光风柱，借风势轻盈上升" },
            { x: 2455, y: 50, text: "表世界留影，里世界同行" }
          ],
          portal: { x: 4040, y: 45, label: "步入终章 · 致此刻的信", color: "#ffe29e", hiddenUntilReady: true, ready: false }
        };
      }
      return this.buildAct(0);
    },

    onActLoad(engine, level) {
      this.shadowHistory = [];
      this.waterRipples = [];
      this.shatterDebris = [];
      this.tempUpdrafts = [];
      this.lucidShieldTimer = 0;
      this.repelCooldown = 0;
      this.awakenCueShown = false;
      this.starDimFactor = 1.0;
      this.flipFxTimer = 0;
      this.flipWave = null;
      this.flipFromMirror = false;
      this.embraceDone = false;
      this.embraceAnim = null;
      this.observeArcs = [];
      this.embraceSkyRing = null;
      this.noiseFadeFactor = 1;
      if (engine && engine.player) engine.player.embraceCalm = false;
      (level.barriers || []).forEach((b) => {
        b.shattered = false;
        b._whispered = false;
      });
      (level.platforms || []).forEach((pl) => {
        pl._phaseGhostTimer = 0;
      });

      const cfg = NS.STORY_CONFIG;
      const pairs = Array.isArray(cfg.floatingPairs) ? cfg.floatingPairs : [];
      const spanStart = 320;
      const spanEnd = Math.max(spanStart + 400, (level.worldWidth || 3800) - 360);
      const skyFracs = [0.21, 0.27, 0.20, 0.28, 0.23];
      this.floatingEchoes = pairs.map((pair, i) => ({
        noise: pair.noise,
        mirror: pair.mirror,
        x: lerp(spanStart, spanEnd, (i + 0.5) / Math.max(1, pairs.length)),
        skyFrac: skyFracs[i % skyFracs.length],
        waterOffset: 42 + (i % 2) * 26,
        phase: i * 1.45,
        skyAlpha: 0,
        mirrorAlpha: 0
      }));

      // 保证幕次直跳/重玩时对应能力就绪：第二、三幕强制激活 2.20s 过去之影
      if (engine.currentAct >= 1) {
        engine.saveData.unlockedSkills.flip = true;
        engine.saveData.unlockedSkills.shadow = true;
      }
      if (engine.currentAct >= 2) {
        engine.saveData.unlockedSkills.harmony = true;
      }
    },

    onRespawn(engine) {
      this.shadowHistory = [];
      this.flipWave = null;
      this.shatterDebris = [];
      this.tempUpdrafts = [];
      this.lucidShieldTimer = 0;
      if (engine && engine.level && Array.isArray(engine.level.platforms)) {
        engine.level.platforms.forEach((pl) => (pl._phaseGhostTimer = 0));
      }
      if (engine && engine.player) engine.player.embraceCalm = false;
    },

    onSkillAction(engine, slot, isDown) {
      if (!isDown) return;

      // 里世界按 E 主动击碎脆弱的低语影怪（玩家可选择穿过或击碎）
      if (slot === "interactTap") {
        if (!engine.isMirrorWorld || !engine.player || !engine.level || !Array.isArray(engine.level.barriers)) return;
        const p = engine.player;
        let target = null;
        let bestD = 135;
        engine.level.barriers.forEach((bar) => {
          if (!bar || bar.shattered) return;
          const cx = bar.x + bar.w / 2;
          const cy = bar.y + bar.h / 2;
          const d = Math.hypot(p.x - cx, p.y - 20 - cy);
          if (d <= bestD) {
            bestD = d;
            target = bar;
          }
        });
        if (target) {
          target.shattered = true;
          const cx = target.x + target.w / 2;
          const cy = target.y + target.h / 2;
          engine.triggerShake(4.2, 0.22);
          engine.sound.playWallShatter();
          engine.ripples.push({ x: cx, y: cy, r: 14, alpha: 0.95, color: "#e5c8ff", lineWidth: 3.2 });
          for (let s = 0; s < 14; s++) {
            const life = 0.85 + Math.random() * 0.5;
            this.shatterDebris.push({
              x: cx + (Math.random() - 0.5) * target.w * 0.9,
              y: target.y + Math.random() * target.h,
              vx: (Math.random() - 0.5) * 230,
              vy: -90 - Math.random() * 170,
              size: 5 + Math.random() * 8,
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 7.5,
              life,
              maxLife: life,
              color: s % 3 === 0 ? "rgba(255, 240, 255, 0.86)" : s % 2 === 0 ? "rgba(198, 157, 255, 0.82)" : "rgba(142, 240, 255, 0.78)"
            });
          }
          engine.spawnParticles(cx, cy, 42, "#d8bcff", 5.4, 0.95, true);
          engine.spawnParticles(cx, cy, 18, "#ffe6b0", 4.0, 0.85, true);
          // 战术收益：原地绽放 1.8s 澄明星风微柱 + 赋予 4.0s 澄明护盾（免疫失谐排斥并提亮星光）
          this.tempUpdrafts.push({
            x: target.x + target.w * 0.5 - 52,
            y: target.y - 70,
            w: 104,
            h: target.h + 85,
            life: 1.8,
            maxLife: 1.8
          });
          this.lucidShieldTimer = 4.0;
          engine.ripples.push({ x: p.x, y: p.y - 20, r: 16, alpha: 0.95, color: "#ffe8b4", lineWidth: 2.8 });
        }
        return;
      }

      if (slot !== "skill1" && slot !== "skill2") return;
      if (!engine.saveData.unlockedSkills.flip) return;

      const p = engine.player;
      const prevMirror = engine.isMirrorWorld;
      const nextMirror = !prevMirror;
      let wasNearVanishing = false;
      (engine.level.platforms || []).forEach((pl) => {
        if (this.isSolidInWorld(prevMirror, pl.world) && !this.isSolidInWorld(nextMirror, pl.world)) {
          pl._phaseGhostTimer = 0.24;
          if (
            p.standingPlatform === pl ||
            (p.x >= pl.x - 16 && p.x <= pl.x + pl.w + 16 && Math.abs(p.y - pl.y) <= 28)
          ) {
            wasNearVanishing = true;
          }
        }
      });

      this.flipFromMirror = prevMirror;
      engine.isMirrorWorld = nextMirror;
      // 0.14s 相变残影宽容：清除已虚化的立足台引用并补足土狼跳跃时间
      if (p.grounded && p.standingPlatform && !this.isSolidInWorld(engine.isMirrorWorld, p.standingPlatform.world)) {
        p.grounded = false;
        p.standingPlatform = null;
      }
      if (wasNearVanishing || p.coyote > 0) {
        p.coyote = Math.max(p.coyote || 0, 0.14);
      }
      this.flipFxTimer = 0.65;
      engine.sound.playFlip(engine.isMirrorWorld);
      this.flipWave = {
        x: p.x,
        y: p.y - 20,
        age: 0,
        duration: 0.52,
        toMirror: engine.isMirrorWorld
      };
      engine.ripples.push({
        x: p.x, y: p.y - 18, r: 12, alpha: 0.9,
        color: engine.isMirrorWorld ? "#c69dff" : "#f5d28c", lineWidth: 3
      });
      engine.spawnParticles(p.x, p.y - 18, 18, engine.isMirrorWorld ? "#c69dff" : "#f5d28c", 4.2, 0.62);
      // 翻转瞬间：若由表入里，让当前可见的空中杂念轻散为数粒淡蓝微尘
      if (nextMirror && Array.isArray(this.floatingEchoes)) {
        const h = engine.height || 640;
        this.floatingEchoes.forEach((ec) => {
          if ((ec.skyAlpha || 0) <= 0.05) return;
          const baseY = engine.camera.y + h * ec.skyFrac;
          for (let i = 0; i < 6; i++) {
            engine.particles.push({
              x: ec.x + (Math.random() - 0.5) * 76,
              y: baseY + (Math.random() - 0.5) * 18,
              vx: (Math.random() - 0.5) * 26,
              vy: -16 - Math.random() * 28,
              size: 1.5 + Math.random() * 1.6,
              color: i % 2 === 0 ? "#c8d6ee" : "#a8d8f8",
              shape: "star4",
              phase: Math.random() * Math.PI * 2,
              life: 0.72 + Math.random() * 0.32,
              maxLife: 1.04,
              noGravity: true
            });
          }
        });
      }

      // 安全防卡墙推离
      (engine.level.barriers || []).forEach((bar) => {
        if (bar.shattered) return;
        if (!this.isSolidInWorld(engine.isMirrorWorld, bar.world)) return;
        if (p.x + p.w / 2 > bar.x && p.x - p.w / 2 < bar.x + bar.w && p.y > bar.y && p.y - p.h < bar.y + bar.h) {
          const center = bar.x + bar.w / 2;
          p.x = p.x < center ? bar.x - p.w / 2 - 2 : bar.x + bar.w + p.w / 2 + 2;
          p.vx = p.x < center ? -120 : 120;
        }
      });

      engine.wakeHUD();
      engine.updateHUD();
    },

    isSolidInWorld(isMirror, worldType) {
      if (!worldType || worldType === "both") return true;
      return (worldType === "mirror") === Boolean(isMirror);
    },

    getSolidPlatforms(engine) {
      return (engine.level.platforms || []).filter((pl) => this.isSolidInWorld(engine.isMirrorWorld, pl.world));
    },

    isShadowActive(engine) {
      // 第二、三幕无论全局是否通关合一过，永远强制激活 2.20s 过去之影
      return engine.currentAct === 1 || engine.currentAct === 2;
    },

    getShadowPose(engine) {
      if (!this.isShadowActive(engine)) return null;
      if (this.shadowHistory.length < SHADOW_DELAY_TICKS) return null;
      return this.shadowHistory[0];
    },

    beginEmbrace(engine) {
      if (this.embraceDone) return;
      const p = engine.player;
      this.embraceDone = true;
      engine.state = "embrace";
      p.vx = 0;
      p.vy = 0;
      p.facing = 1;
      const sp = this.getShadowPose(engine);
      const startX = sp ? sp.x : p.x - 110;
      const startY = sp ? sp.y : p.y;
      this.embraceAnim = {
        active: true,
        elapsed: 0,
        duration: 4.6,
        shadowStartX: startX,
        shadowStartY: startY,
        shadowX: startX,
        shadowY: startY,
        lineShown: false,
        burstDone: false
      };
      engine.camera.targetZoom = 1.42;
      engine.camera.focusBiasX = 12;
      engine.camera.focusBiasY = -20;
      engine.sound.playHarmonyAwaken();
    },

    updateEmbrace(engine, rawDt) {
      const em = this.embraceAnim;
      if (!em || !em.active) {
        engine.state = "playing";
        return;
      }
      const p = engine.player;
      em.elapsed += rawDt;
      const t = em.elapsed;
      this.updateAmbientVisuals(engine, rawDt);
      this.noiseFadeFactor = Math.max(0, this.noiseFadeFactor - rawDt * 0.65);
      if (this.embraceSkyRing) {
        this.embraceSkyRing.age += rawDt;
        if (this.embraceSkyRing.age >= this.embraceSkyRing.duration) this.embraceSkyRing = null;
      }

      if (t < 1.6) {
        // 0.0 ~ 1.6s：镜头拉近聚焦，过去之影主动稳步走上前停在身前面对面
        const u = clamp(t / 1.6, 0, 1);
        const ease = 1 - Math.pow(1 - u, 3);
        em.shadowX = lerp(em.shadowStartX, p.x + 28, ease);
        em.shadowY = lerp(em.shadowStartY, p.y, ease);
        p.embracing = false;
      } else if (t < 3.2) {
        // 1.6 ~ 3.2s：靠近半步紧紧相拥，星湖重明并绽放横跨夜空的极光星环
        const u = clamp((t - 1.6) / 0.6, 0, 1);
        em.shadowX = lerp(p.x + 28, p.x + 11, u);
        em.shadowY = p.y;
        p.embracing = true;
        this.starDimFactor = lerp(this.starDimFactor, 1.42, Math.min(1, rawDt * 2.2));
        if (!this.embraceSkyRing) {
          this.embraceSkyRing = { x: p.x + 6, y: p.y - 20, age: 0, duration: 2.8 };
        }
        if (!em.lineShown && t >= 1.75) {
          em.lineShown = true;
          engine.diegetic.spawnSkyCaption("那个总把弦绷得很紧的你，辛苦了。", 9.5, "#ffe29e");
        }
        if (Math.random() < 0.72) {
          engine.particles.push({
            x: p.x + 6 + (Math.random() - 0.5) * 46,
            y: p.y - 16 + (Math.random() - 0.5) * 32,
            vx: (Math.random() - 0.5) * 24,
            vy: -28 - Math.random() * 42,
            size: 1.8 + Math.random() * 2.2,
            color: Math.random() > 0.45 ? "#ffe29e" : "#8ef0ff",
            life: 1.1,
            maxLife: 1.1,
            noGravity: true
          });
        }
      } else {
        // 3.2 ~ 4.6s：过去之影化作星光温柔融入主角胸口，主角切至收手合胸释怀帧
        p.embracing = false;
        p.embraceCalm = true;
        if (!em.burstDone) {
          em.burstDone = true;
          engine.ripples.push({ x: p.x, y: p.y - 20, r: 12, alpha: 1, color: "#ffe29e", lineWidth: 3.6 });
          engine.ripples.push({ x: p.x, y: p.y - 20, r: 22, alpha: 0.85, color: "#8ef0ff", lineWidth: 2.4 });
          engine.spawnParticles(p.x, p.y - 20, 44, "#ffe29e", 4.8, 1.15, true);
          engine.spawnParticles(p.x, p.y - 20, 26, "#8ef0ff", 4.0, 1.0, true);
          engine.sound.playMerge();
        }
        engine.camera.targetZoom = 1.0;
        engine.camera.focusBiasX = 0;
        engine.camera.focusBiasY = 0;
      }

      if (t >= em.duration) {
        em.active = false;
        p.embracing = false;
        p.embraceCalm = false;
        engine.camera.targetZoom = 1.0;
        engine.camera.focusBiasX = 0;
        engine.camera.focusBiasY = 0;
        if (engine.level.portal) engine.level.portal.ready = true;
        engine.saveData.completedChapters.ch3 = true;
        NS.SaveManager.save(engine.saveData);
        engine.state = "playing";
        engine.resize();
        engine.diegetic.spawnSkyCaption("✦ 带着纸背上的所有划痕，去灯塔下拆开那封信吧。", 9.0, "#ffe29e");
        engine.wakeHUD();
      }
    },

    update(engine, dt, rawDt) {
      const p = engine.player;
      const lvl = engine.level;

      engine.worldBlend = lerp(engine.worldBlend, engine.isMirrorWorld ? 1 : 0, Math.min(1, rawDt * 7.5));
      if (this.repelCooldown > 0) this.repelCooldown = Math.max(0, this.repelCooldown - rawDt);
      if (this.lucidShieldTimer > 0) this.lucidShieldTimer = Math.max(0, this.lucidShieldTimer - rawDt);
      if (this.flipFxTimer > 0) this.flipFxTimer = Math.max(0, this.flipFxTimer - rawDt);
      (lvl.platforms || []).forEach((pl) => {
        if (pl._phaseGhostTimer > 0) pl._phaseGhostTimer = Math.max(0, pl._phaseGhostTimer - rawDt);
      });
      if (this.flipWave) {
        this.flipWave.age += rawDt;
        if (this.flipWave.age >= this.flipWave.duration) this.flipWave = null;
      }
      for (let i = this.shatterDebris.length - 1; i >= 0; i--) {
        const d = this.shatterDebris[i];
        d.x += d.vx * rawDt;
        d.y += d.vy * rawDt;
        d.vy += 210 * rawDt;
        d.rot += d.vrot * rawDt;
        d.life -= rawDt;
        if (d.life <= 0) this.shatterDebris.splice(i, 1);
      }
      for (let i = this.observeArcs.length - 1; i >= 0; i--) {
        this.observeArcs[i].age += rawDt;
        if (this.observeArcs[i].age >= this.observeArcs[i].duration) this.observeArcs.splice(i, 1);
      }
      if (this.embraceSkyRing) {
        this.embraceSkyRing.age += rawDt;
        if (this.embraceSkyRing.age >= this.embraceSkyRing.duration) this.embraceSkyRing = null;
      }

      // 星光随心境明暗：第二幕失谐期压暗，和解/拥抱/澄明护盾后重新璀璨点亮
      let starTarget = 1.0;
      if (engine.currentAct === 1 && engine.saveData.unlockedSkills.shadow && !engine.saveData.unlockedSkills.harmony) {
        starTarget = 0.52;
      } else if (engine.currentAct === 1 && engine.saveData.unlockedSkills.harmony) {
        starTarget = 1.15;
      } else if (this.embraceDone && engine.currentAct === 2) {
        starTarget = 1.28;
      }
      if (this.lucidShieldTimer > 0) starTarget = Math.max(starTarget, 1.24);
      this.starDimFactor = lerp(this.starDimFactor, starTarget, Math.min(1, rawDt * 2.4));

      // 空域呼吸显影 & 湖面倒影沉印：按主角距离平滑淡入淡出，山顶相拥后全部消散
      if (Array.isArray(this.floatingEchoes)) {
        const nFade = clamp(this.noiseFadeFactor, 0, 1);
        this.floatingEchoes.forEach((ec) => {
          const u = clamp(1 - Math.abs(p.x - ec.x) / 460, 0, 1);
          const near = u * u * (3 - 2 * u);
          const targetSky = (this.embraceDone || engine.isMirrorWorld) ? 0 : near * 0.30 * nFade;
          const targetMirror = (this.embraceDone || !engine.isMirrorWorld) ? 0 : near * 0.42;
          ec.skyAlpha = lerp(ec.skyAlpha || 0, targetSky, Math.min(1, rawDt * 3.2));
          ec.mirrorAlpha = lerp(ec.mirrorAlpha || 0, targetMirror, Math.min(1, rawDt * 3.2));
        });
      }

      for (let i = this.waterRipples.length - 1; i >= 0; i--) {
        this.waterRipples[i].rx += rawDt * 68;
        this.waterRipples[i].alpha -= rawDt * 0.9;
        if (this.waterRipples[i].alpha <= 0) this.waterRipples.splice(i, 1);
      }

      this.stardust.forEach((s) => {
        s.phase += rawDt * 1.4;
        s.y -= s.speed * rawDt;
        s.x += Math.sin(s.phase) * 14 * rawDt;
        if (s.y < -10) s.y = lvl.lakeY - 12;
      });

      // 极光上升气流与风泉
      let windIntensity = 0;
      (lvl.updrafts || []).forEach((u) => {
        if (u.requiresPlate) {
          const pl = (lvl.plates || []).find((item) => item.id === u.requiresPlate);
          const wasActive = (u.activeTimer || 0) > 0;
          if (pl && pl.active) {
            u.activeTimer = u.grace || 0.85;
            if (!wasActive) {
              engine.sound.playWindFountain();
              engine.spawnParticles(u.x + u.w / 2, u.y + u.h - 10, 22, "#7be0e8", 4.5, 0.8);
            }
          } else {
            u.activeTimer = Math.max(0, (u.activeTimer || 0) - dt);
          }
        }
        const active = !u.requiresPlate || (u.activeTimer || 0) > 0;
        if (active && p.x > u.x && p.x < u.x + u.w && p.y > u.y && p.y - p.h < u.y + u.h) {
          p.vy -= UPDRAFT_ACCEL * dt;
          const cap = engine.keys.jump ? UPDRAFT_MAX_VY - 55 : UPDRAFT_MAX_VY;
          if (p.vy < cap) p.vy = cap;
          windIntensity = 1;
        }
      });

      // 澄明星风微柱（里世界击碎低语生成的 1.8s 临时抬升风柱）
      for (let i = this.tempUpdrafts.length - 1; i >= 0; i--) {
        const tu = this.tempUpdrafts[i];
        tu.life -= rawDt;
        if (tu.life <= 0) {
          this.tempUpdrafts.splice(i, 1);
          continue;
        }
        if ((!p.grounded || engine.keys.jump) && p.x > tu.x && p.x < tu.x + tu.w && p.y > tu.y && p.y - p.h < tu.y + tu.h) {
          p.vy -= UPDRAFT_ACCEL * 0.88 * dt;
          if (p.vy < -420) p.vy = -420;
          windIntensity = Math.max(windIntensity, 0.75);
        }
      }

      return {
        deathY: lvl.deathY,
        windIntensity
      };
    },

    onFootstep(engine, p) {
      if (p.onWater) {
        this.waterRipples.push({
          x: p.x, rx: 6, alpha: 0.85,
          color: "rgba(155, 232, 245, 0.72)"
        });
      }
    },

    onLand(engine) {
      if (engine.player.onWater) {
        this.waterRipples.push({ x: engine.player.x, rx: 7, alpha: 0.88, color: "rgba(155, 232, 245, 0.78)" });
      }
    },

    onJump(engine) {
      if (engine.player.onWater) {
        this.waterRipples.push({ x: engine.player.x, rx: 7, alpha: 0.82, color: "rgba(155, 232, 245, 0.74)" });
      }
    },

    resolveCollisionsX(engine, p) {
      const lvl = engine.level;
      (lvl.barriers || []).forEach((bar) => {
        if (bar.shattered) return;
        if (!this.isSolidInWorld(engine.isMirrorWorld, bar.world)) return;
        if (p.x + p.w / 2 > bar.x && p.x - p.w / 2 < bar.x + bar.w && p.y > bar.y && p.y - p.h < bar.y + bar.h) {
          if (p.vx > 0) p.x = bar.x - p.w / 2;
          else if (p.vx < 0) p.x = bar.x + bar.w + p.w / 2;
          if (Math.abs(p.vx) > 90 && engine.bumpCooldown <= 0) {
            engine.bumpCooldown = 0.42;
            engine.sound.playBarrierBump();
            engine.triggerShake(2.6, 0.14);
          }
          p.vx = 0;
        }
      });
      (lvl.gates || []).forEach((gate) => {
        if (gate.open) return;
        if (p.x + p.w / 2 > gate.x && p.x - p.w / 2 < gate.x + gate.w && p.y > gate.y && p.y - p.h < gate.y + gate.h) {
          if (p.vx > 0) p.x = gate.x - p.w / 2;
          else if (p.vx < 0) p.x = gate.x + gate.w + p.w / 2;
          p.vx = 0;
        }
      });
    },

    postUpdate(engine, dt) {
      const p = engine.player;
      const lvl = engine.level;

      // 第二幕碎镜拱门首次通过时弹出 2.20s 延迟提示（重玩本幕也会自然呈现）
      if (lvl.shadowAwakenX && !this.awakenCueShown && p.x >= lvl.shadowAwakenX) {
        this.awakenCueShown = true;
        engine.saveData.unlockedSkills.shadow = true;
        this.shadowHistory = [];
        engine.sound.playShadowAwaken();
        engine.triggerShake(4, 0.3);
        engine.ripples.push({ x: p.x, y: p.y - 20, r: 14, alpha: 0.9, color: "#f39db8", lineWidth: 3.5 });
        engine.showToast("✦ 过去之影苏醒（2.20s 延迟）");
        engine.diegetic.spawnSkyCaption("两秒前的自己站了起来——越是慌张躲避，夜空就越暗淡。", 9.0, "#f39db8");
        NS.SaveManager.save(engine.saveData, true);
        engine.updateHUD();
      }

      // 第三幕山顶触发「拥抱过去的自己」4.6s 和解演出
      if (engine.currentAct === 2 && !this.embraceDone && p.x >= 3760 && p.y <= 90) {
        this.beginEmbrace(engine);
      }

      // 定步长记录过去之影轻量标量轨迹（含 runCycle/vy/grounded/scarf 偏移与 isMirrorWorld，零对象引用）
      if (this.isShadowActive(engine)) {
        const sEnd = p.scarf && p.scarf.length ? p.scarf[p.scarf.length - 1] : null;
        this.shadowHistory.push({
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy,
          facing: p.facing,
          grounded: p.grounded,
          runCycle: p.runCycle,
          scarfDx: sEnd ? sEnd.x - p.x : -p.facing * 20,
          scarfDy: sEnd ? sEnd.y - (p.y - 24) : 6,
          isMirrorWorld: engine.isMirrorWorld
        });
        if (this.shadowHistory.length > SHADOW_DELAY_TICKS) this.shadowHistory.shift();
      }

      const sp = this.getShadowPose(engine);

      // 失谐排斥波（澄明护盾期间免疫撞飞）
      if (sp && !engine.saveData.unlockedSkills.harmony && this.lucidShieldTimer <= 0 && this.repelCooldown <= 0) {
        if (Math.hypot(p.x - sp.x, p.y - sp.y) < 26) {
          this.repelCooldown = 1.15;
          p.vx = (p.x >= sp.x ? 1 : -1) * 245;
          p.vy = Math.min(p.vy, -170);
          engine.sound.playShadowRepel();
          engine.triggerShake(3.4, 0.2);
          engine.ripples.push({ x: sp.x, y: sp.y - 18, r: 10, alpha: 0.8, color: "#f39db8", lineWidth: 2.5 });
        }
      }

      // 双生踏板（支持跨世界校验：影子保留 2.2s 前的表/里世界属性！）
      let litCount = 0;
      (lvl.plates || []).forEach((pl) => {
        const was = pl.active;
        const cx = pl.x + pl.w / 2;
        const worldMatchPlayer = !pl.world || this.isSolidInWorld(engine.isMirrorWorld, pl.world);
        const worldMatchShadow = Boolean(sp && (!pl.world || this.isSolidInWorld(sp.isMirrorWorld, pl.world)));

        const onPlayer = worldMatchPlayer && Math.abs(p.x - cx) < pl.w * 0.58 && Math.abs(p.y - pl.y) < 14;
        const onShadow = Boolean(sp && worldMatchShadow && Math.abs(sp.x - cx) < pl.w * 0.66 && Math.abs(sp.y - pl.y) < 18);

        // 0.55s 离地余晖缓冲，大幅提升双生星门与跨世界协作容错率
        if (onPlayer || onShadow) pl.graceTimer = 0.55;
        else pl.graceTimer = Math.max(0, (pl.graceTimer || 0) - dt);

        pl.active = onPlayer || onShadow || pl.graceTimer > 0;
        if (onPlayer) pl.holdTime = Math.min(2.2, (pl.holdTime || 0) + dt);
        else pl.holdTime = Math.max(0, (pl.holdTime || 0) - dt * 2.5);
        if (pl.active) litCount++;
        if (pl.active && !was) engine.sound.playPlate(litCount - 1);

        // 单人观察踏板：首次目击“自己离开后，2.2s 前的影子替自己点亮引路灯”
        if (pl.role === "observe" && !pl.shadowObserved && onShadow && !onPlayer) {
          pl.shadowObserved = true;
          this.observeArcs.push({
            sx: sp.x,
            sy: sp.y - 22,
            tx: pl.lanternX,
            ty: pl.lanternY - 42,
            age: 0,
            duration: 1.4
          });
          engine.ripples.push({ x: pl.lanternX, y: pl.lanternY - 42, r: 8, alpha: 0.95, color: "#ffe29e", lineWidth: 2.8 });
          engine.sound.playHarmonyAwaken();
          engine.spawnParticles(pl.lanternX, pl.lanternY - 42, 26, "#f5d28c", 4.2, 0.9);
          engine.diegetic.spawnSkyCaption("你离开后，那个曾让你嫌弃的自己，默默替你点亮了身后的灯。", 7.2, "#f5d28c");
          engine.wakeHUD();
        }
      });

      // 大门解锁 + 第二幕 0.45s 慢动作顿悟和解
      (lvl.gates || []).forEach((gate) => {
        if (gate.open) {
          gate.openProgress = Math.min(1, gate.openProgress + dt * 2.2);
          return;
        }
        if (gate.requiresMerged || !gate.required || gate.required.length === 0) return;
        const allLit = gate.required.every((pid) => {
          const pl = (lvl.plates || []).find((item) => item.id === pid);
          return pl && pl.active;
        });
        if (!allLit) return;

        gate.open = true;
        engine.spawnParticles(gate.x + gate.w / 2, gate.y + gate.h / 2, 34, "#7be0e8", 5.2, 0.95);
        if (gate.awakensHarmony && !engine.saveData.unlockedSkills.harmony) {
          engine.saveData.unlockedSkills.harmony = true;
          this.starDimFactor = 1.25;
          engine.triggerSlowMo(0.45, 0.24);
          engine.triggerShake(5.5, 0.4);
          engine.sound.playHarmonyAwaken();
          engine.ripples.push({ x: p.x, y: p.y - 18, r: 16, alpha: 1, color: "#f5d28c", lineWidth: 4 });
          engine.diegetic.spawnSkyCaption("✦ 停战了。过去与此刻，终于不再彼此撕扯。", 8.5, "#f5d28c");
          NS.SaveManager.save(engine.saveData);
          engine.updateHUD();
        } else {
          engine.sound.playGateOpen();
        }
      });
    },

    getHudBadges(engine) {
      const s = engine.saveData.unlockedSkills;
      return {
        primary: s.flip
          ? { dot: engine.isMirrorWorld ? "violet" : "", text: engine.isMirrorWorld ? "里世界" : "表世界" }
          : null,
        secondary: this.isShadowActive(engine) && engine.currentAct >= 1
          ? { dot: s.harmony ? "cyan" : "rose", text: s.harmony ? "影伴共振" : "失谐之影" }
          : null
      };
    },

    /* ================= 五层极光星湖 + 实时倒影渲染 ================= */
    drawBackground(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;
      const b = g.worldBlend;

      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, lerpRGB([7, 13, 30], [21, 11, 44], b));
      skyGrad.addColorStop(0.75, lerpRGB([20, 42, 70], [50, 26, 76], b));
      skyGrad.addColorStop(1, "#090f20");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // 可选绘本视差背景贴图热替换（严格对齐缩放后的湖面屏坐标与裁切后 artWaterRatio = 0.8549）
      const zoom = g.camera.zoom || 1;
      const lakeScreenY = (g.level.lakeY - g.camera.y - h * 0.5) * zoom + h * 0.5;
      const usedFar = Boolean(
        NS.AssetLoader && typeof NS.AssetLoader.drawHorizonBackdrop === "function" &&
        NS.AssetLoader.drawHorizonBackdrop(ctx, "ch3_far", g.camera.x, w, h, 0.12, lakeScreenY, 0.8549, 0.94)
      );
      if (NS.AssetLoader && typeof NS.AssetLoader.drawParallaxLayer === "function") {
        NS.AssetLoader.drawParallaxLayer(ctx, "ch3_mid", g.camera.x, w, h, 0.32, 0.94, 0.94);
      }
      if (usedFar) {
        // 响应表/里世界翻转（worldBlend 梦境紫青滤镜）与心境明暗（starDimFactor）
        if (b > 0.01) {
          ctx.fillStyle = `rgba(128, 72, 210, ${(b * 0.22).toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }
        if (this.starDimFactor < 0.99) {
          ctx.fillStyle = `rgba(6, 10, 24, ${((1 - clamp(this.starDimFactor, 0.35, 1)) * 0.52).toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        } else if (this.starDimFactor > 1.02) {
          ctx.fillStyle = `rgba(182, 224, 255, ${(clamp(this.starDimFactor - 1, 0, 0.5) * 0.18).toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }
      }

      // 星盘月环
      const mx = w * 0.78;
      const my = h * 0.19;
      const r = 24;
      const glow = ctx.createRadialGradient(mx, my, r * 0.4, mx, my, r * 5);
      glow.addColorStop(0, b > 0.5 ? "rgba(215, 185, 255, 0.32)" : "rgba(245, 224, 175, 0.28)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, r * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = b > 0.5 ? "#f2e7ff" : "#fff7e2";
      ctx.beginPath();
      ctx.arc(mx, my, r, 0, Math.PI * 2);
      ctx.fill();

      // 三层流动极光（亮度随心境 starDimFactor 平滑明暗与拥抱重明）
      ctx.save();
      ctx.globalAlpha = clamp(this.starDimFactor, 0.45, 1.45);
      [0.2, 0.28, 0.15].forEach((yb, idx) => {
        const grad = ctx.createLinearGradient(0, h * (yb - 0.1), 0, h * (yb + 0.26));
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.48, b > 0.5 ? "rgba(198, 157, 255, 0.16)" : "rgba(123, 224, 232, 0.13)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, h * (yb + 0.28));
        for (let x = 0; x <= w + 40; x += 40) {
          ctx.lineTo(x, h * yb + Math.sin(x * 0.0045 + time * 0.00055 * (idx % 2 ? -1 : 1) + idx * 1.4) * 30);
        }
        ctx.lineTo(w, h * (yb + 0.3));
        ctx.lineTo(0, h * (yb + 0.3));
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();

      // 星星（随心境明暗）
      for (let i = 0; i < 64; i++) {
        const sx = (((i * 197.3 - g.camera.x * 0.035) % (w + 90)) + (w + 90)) % (w + 90) - 45;
        const sy = (i * 67.9) % (h * 0.6);
        ctx.fillStyle = i % 7 === 0 ? "#f5d28c" : "#fff";
        ctx.globalAlpha = clamp((0.22 + 0.62 * Math.abs(Math.sin(time * 0.0014 + i))) * this.starDimFactor, 0.08, 1);
        ctx.beginPath();
        ctx.arc(sx, sy, i % 6 === 0 ? 1.7 : 1.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 远山（手绘远景生效时隐藏粗硬程序化远山）
      if (!usedFar) {
        const horizonY = clamp(g.level.lakeY - g.camera.y, h * 0.55, h * 0.92);
        ctx.save();
        ctx.fillStyle = lerpRGB([10, 18, 36], [24, 14, 44], b);
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(0, h);
        const step = 140;
        const offset = ((g.camera.x * 0.16) % step + step) % step;
        for (let x = -step; x <= w + step * 2; x += step) {
          const idx = Math.floor((x + g.camera.x * 0.16) / step);
          ctx.lineTo(x - offset, horizonY - Math.abs(Math.sin(idx * 1.45)) * 78);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 5 组「空域呼吸显影 + 高空兜底」镜像短词（宽字距衬线、零 shadowBlur、严格缩放对齐）
      if (this.floatingEchoes && this.floatingEchoes.length > 0) {
        const zoom = g.camera.zoom || 1;
        const lakeScreenY = g.level.lakeY - g.camera.y;
        const skyVis = clamp((lakeScreenY - (h - 85)) / 35, 0, 1);

        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        this.floatingEchoes.forEach((ec, idx) => {
          const fx = (ec.x - g.camera.x - w * 0.5) * zoom + w * 0.5;
          if (fx < -160 || fx > w + 160) return;

          if ((ec.skyAlpha || 0) > 0.015 && ec.noise) {
            const fy = h * ec.skyFrac + Math.sin(time * 0.001 + ec.phase) * 2.5;
            ctx.save();
            ctx.globalAlpha = clamp(ec.skyAlpha, 0, 0.32);
            ctx.font = "300 14.5px 'Noto Serif SC', 'Songti SC', 'PingFang SC', serif";
            const tw = this._drawSpacedSerif(ctx, ec.noise, fx, fy, 3, "#c8d6ee");
            const lineY = fy;
            const gap = tw * 0.5 + 10;
            ctx.strokeStyle = "rgba(200, 214, 238, 0.55)";
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(fx - gap - 18, lineY);
            ctx.lineTo(fx - gap, lineY);
            ctx.moveTo(fx + gap, lineY);
            ctx.lineTo(fx + gap + 18, lineY);
            ctx.stroke();
            ctx.restore();
          }

          // 幕三攀高至湖面临界高度 (h - 85 ± 35px) 时，平滑过渡至极光云隙显影镜像短词
          if (skyVis > 0.01 && (ec.mirrorAlpha || 0) > 0.015 && ec.mirror) {
            const fy = h * (ec.skyFrac + 0.03) + Math.sin(time * 0.0013 + ec.phase) * 3.0;
            const col = idx % 2 === 0 ? "#f6e2b4" : "#b8eef8";
            ctx.save();
            ctx.globalAlpha = clamp(ec.mirrorAlpha * 0.92 * skyVis, 0, 0.42);
            ctx.font = "400 15px 'Noto Serif SC', 'Songti SC', 'PingFang SC', serif";
            const tw = this._drawSpacedSerif(ctx, ec.mirror, fx, fy, 3.2, col);
            const gap = tw * 0.5 + 10;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(fx - gap, fy, 1.3, 0, Math.PI * 2);
            ctx.arc(fx + gap, fy, 1.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        });
        ctx.restore();
      }
    },

    _drawSpacedSerif(ctx, text, cx, cy, tracking = 3, fillStyle = "#c8d6ee") {
      if (!text) return 0;
      const chars = Array.from(text);
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      const totalW = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1);
      let cursor = cx - totalW * 0.5;
      ctx.fillStyle = fillStyle;
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], cursor + widths[i] * 0.5, cy);
        cursor += widths[i] + tracking;
      }
      return totalW;
    },

    drawReflectionLayer(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;
      const b = g.worldBlend;
      const lakeY = g.level.lakeY;
      const lakeScreenY = lakeY - g.camera.y;
      const zoom = Math.max(0.25, g.camera.zoom || 1);
      const padX = Math.max(0, (w / zoom - w) * 0.5) + 48;
      const padBottom = Math.max(0, (h / zoom - h) * 0.5) + 48;
      const viewLeft = -padX;
      const viewW = w + padX * 2;
      const viewBottom = h + padBottom;
      if (lakeScreenY >= viewBottom) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(viewLeft, lakeScreenY, viewW, Math.max(1, viewBottom - lakeScreenY));
      ctx.clip();

      const waterGrad = ctx.createLinearGradient(0, lakeScreenY, 0, viewBottom);
      waterGrad.addColorStop(0, lerpRGB([14, 34, 60], [40, 22, 66], b));
      waterGrad.addColorStop(1, "#050914");
      ctx.fillStyle = waterGrad;
      ctx.fillRect(viewLeft, lakeScreenY, viewW, Math.max(1, viewBottom - lakeScreenY));

      ctx.save();
      ctx.translate(-g.camera.x, lakeScreenY);
      ctx.scale(1, -0.78);
      ctx.translate(0, -lakeY);
      ctx.globalAlpha = clamp(0.3 * clamp(this.starDimFactor, 0.58, 1.15), 0.16, 0.42);
      this.drawEntities(renderer, ctx, time, true);
      renderer.drawPortal(ctx, time, true);
      renderer.drawTraveler(ctx, time, true);
      ctx.restore();

      // 里世界湖面沉印镜像短词（以 h - 85 ± 35px 平滑淡出过渡，消除临界瞬移）
      const waterVis = clamp(((h - 85) - lakeScreenY) / 35, 0, 1);
      if (waterVis > 0.01 && this.floatingEchoes && this.floatingEchoes.length > 0) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "400 15px 'Noto Serif SC', 'Songti SC', 'PingFang SC', serif";
        this.floatingEchoes.forEach((ec, idx) => {
          if ((ec.mirrorAlpha || 0) <= 0.015 || !ec.mirror) return;
          const fx = ec.x - g.camera.x + Math.sin(time * 0.0018 + ec.phase) * 3.5;
          if (fx < viewLeft - 140 || fx > viewLeft + viewW + 140) return;
          const fy = lakeScreenY + ec.waterOffset + Math.cos(time * 0.0015 + ec.phase) * 1.8;
          if (fy > viewBottom - 10) return;
          const col = idx % 2 === 0 ? "#f6e2b4" : "#b8eef8";
          ctx.save();
          ctx.globalAlpha = clamp(ec.mirrorAlpha * waterVis, 0, 0.44);
          const tw = this._drawSpacedSerif(ctx, ec.mirror, fx, fy, 3.2, col);
          ctx.strokeStyle = idx % 2 === 0 ? "rgba(246, 226, 180, 0.34)" : "rgba(184, 238, 248, 0.34)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(fx - tw * 0.45, fy + 11);
          ctx.lineTo(fx + tw * 0.45, fy + 11);
          ctx.stroke();
          ctx.restore();
        });
        ctx.restore();
      }

      // 浅水涟漪
      this.waterRipples.forEach((wr) => {
        ctx.save();
        ctx.strokeStyle = wr.color;
        ctx.globalAlpha = clamp(wr.alpha, 0, 1);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(wr.x - g.camera.x, lakeScreenY + 4, wr.rx, wr.rx * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });
      ctx.restore();

      ctx.strokeStyle = b > 0.5 ? "rgba(198, 157, 255, 0.6)" : "rgba(123, 224, 232, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(viewLeft, lakeScreenY);
      ctx.lineTo(viewLeft + viewW, lakeScreenY);
      ctx.stroke();
    },

    drawEntities(renderer, ctx, time, isReflection = false) {
      const g = renderer.game;
      const p = g.player;
      const lvl = g.level;

      // 极光上升气流（流动极光丝带与上升光絮，零 shadowBlur）
      (lvl.updrafts || []).forEach((u) => {
        const active = !u.requiresPlate || (u.activeTimer || 0) > 0;
        if (!active) {
          // 未激活风泉：柔雾椭圆底晕 + 3 枚轻颤浮起微星（去水平虚线杠）
          const mx = u.x + u.w * 0.5;
          const my = u.y + u.h - 6;
          ctx.save();
          const mg = ctx.createRadialGradient(mx, my, 4, mx, my, Math.max(12, u.w * 0.44));
          mg.addColorStop(0, "rgba(182, 224, 240, 0.24)");
          mg.addColorStop(1, "rgba(182, 224, 240, 0)");
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.ellipse(mx, my, Math.max(12, u.w * 0.44), 11, 0, 0, Math.PI * 2);
          ctx.fill();
          for (let di = -1; di <= 1; di++) {
            const floatY = my - 8 - Math.sin(time * 0.0028 + di * 1.9) * 5;
            const dx = mx + di * (u.w * 0.2);
            ctx.fillStyle = di === 0 ? "rgba(220, 242, 255, 0.62)" : "rgba(198, 226, 245, 0.42)";
            ctx.beginPath();
            ctx.moveTo(dx, floatY - 3.6);
            ctx.lineTo(dx + 2.6, floatY);
            ctx.lineTo(dx, floatY + 3.6);
            ctx.lineTo(dx - 2.6, floatY);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          return;
        }
        ctx.save();
        const grad = ctx.createLinearGradient(0, u.y + u.h, 0, u.y);
        grad.addColorStop(0, "rgba(123, 224, 232, 0.08)");
        grad.addColorStop(0.5, "rgba(198, 157, 255, 0.11)");
        grad.addColorStop(1, "rgba(123, 224, 232, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(u.x + 6, u.y, Math.max(4, u.w - 12), u.h);

        for (let ri = 0; ri < 3; ri++) {
          const baseX = u.x + u.w * (0.24 + ri * 0.26);
          ctx.strokeStyle = ri === 1 ? "rgba(218, 192, 255, 0.42)" : "rgba(148, 232, 245, 0.36)";
          ctx.lineWidth = ri === 1 ? 2.2 : 1.5;
          ctx.lineCap = "round";
          ctx.beginPath();
          const steps = 12;
          for (let si = 0; si <= steps; si++) {
            const frac = si / steps;
            const py = u.y + u.h * (1 - frac);
            const px = baseX + Math.sin(frac * 5.2 - time * 0.0042 + ri * 2.1) * (u.w * 0.14);
            if (si === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        const baseMoteAlpha = ctx.globalAlpha;
        for (let mi = 0; mi < 8; mi++) {
          const cyc = (time * 0.0012 + mi * 0.125 + u.x * 0.001) % 1;
          const mx = u.x + 12 + ((mi * 23) % Math.max(12, u.w - 24)) + Math.sin(time * 0.004 + mi * 1.7) * 5;
          const my = u.y + u.h * (1 - cyc);
          ctx.globalAlpha = baseMoteAlpha * Math.sin(cyc * Math.PI) * 0.72;
          ctx.fillStyle = mi % 2 === 0 ? "#c8f2ff" : "#f3e4c2";
          ctx.beginPath();
          ctx.arc(mx, my, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // 澄明星风微柱渲染（零 shadowBlur）
      if (!isReflection && this.tempUpdrafts.length > 0) {
        this.tempUpdrafts.forEach((tu) => {
          const a = clamp(tu.life / Math.max(0.01, tu.maxLife), 0, 1);
          ctx.save();
          const tg = ctx.createLinearGradient(0, tu.y + tu.h, 0, tu.y);
          tg.addColorStop(0, `rgba(198, 157, 255, ${(0.08 * a).toFixed(3)})`);
          tg.addColorStop(0.55, `rgba(142, 240, 255, ${(0.18 * a).toFixed(3)})`);
          tg.addColorStop(1, "rgba(255, 240, 200, 0)");
          ctx.fillStyle = tg;
          ctx.fillRect(tu.x, tu.y, tu.w, tu.h);
          for (let ri = 0; ri < 3; ri++) {
            const bx = tu.x + tu.w * (0.25 + ri * 0.25);
            ctx.strokeStyle = ri === 1 ? `rgba(255, 232, 178, ${(0.52 * a).toFixed(3)})` : `rgba(182, 238, 255, ${(0.45 * a).toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            for (let si = 0; si <= 10; si++) {
              const u = si / 10;
              const px = bx + Math.sin(u * 5.2 - time * 0.007 + ri * 2.0) * 10;
              const py = tu.y + tu.h * (1 - u);
              if (si === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
          ctx.restore();
        });
      }

      // 平台（表/里世界虚实 · 切面石纹/星光脉络/折光晶台）
      (lvl.platforms || []).forEach((plat) => {
        if (plat.style === "water") {
          return;
        }
        const solid = this.isSolidInWorld(g.isMirrorWorld, plat.world);
        const accent = plat.world === "mirror" ? "#c69dff" : plat.world === "real" ? "#f5d28c" : "#7be0e8";
        if (solid) {
          ctx.save();
          if (plat.style === "prism") {
            const prefKey = plat.world === "mirror" ? "ch3_prism_mirror" : "ch3_prism_real";
            const hasPref = Boolean(
              NS.AssetLoader && typeof NS.AssetLoader.getImage === "function" && NS.AssetLoader.getImage(prefKey)
            );
            const prismKey = hasPref ? prefKey : "ch3_prism";
            const drewPrism = Boolean(
              NS.AssetLoader && typeof NS.AssetLoader.drawPlatform3Slice === "function" &&
              NS.AssetLoader.drawPlatform3Slice(ctx, prismKey, plat.x, plat.y, plat.w, plat.h, {
                leftCap: hasPref ? 0.16 : 0.18,
                rightCap: hasPref ? 0.16 : 0.18,
                topSurfaceRatio: hasPref ? (plat.world === "mirror" ? 0.06 : 0.04) : 0.18,
                visualHeight: hasPref ? Math.max(plat.h + 18, 46) : Math.max(plat.h + 16, 44)
              })
            );
            if (drewPrism) {
              const bx0 = plat.x + 10;
              const bw = Math.max(8, plat.w - 20);
              if (plat.world === "real") {
                // 表世界沉实金缮湖石：极克制古金划痕呼吸微光（去粗亮色条）
                const pulse = 0.5 + 0.5 * Math.sin(time * 0.0022 + plat.x * 0.01);
                const shimmerA = lerp(0.16, 0.28, pulse);
                const lg = ctx.createLinearGradient(bx0, 0, bx0 + bw, 0);
                lg.addColorStop(0, "rgba(245, 210, 140, 0)");
                lg.addColorStop(0.2, `rgba(245, 214, 146, ${shimmerA.toFixed(3)})`);
                lg.addColorStop(0.5, `rgba(255, 238, 188, ${(shimmerA * 1.15).toFixed(3)})`);
                lg.addColorStop(0.8, `rgba(245, 214, 146, ${shimmerA.toFixed(3)})`);
                lg.addColorStop(1, "rgba(245, 210, 140, 0)");
                ctx.fillStyle = lg;
                ctx.fillRect(bx0, plat.y - 0.5, bw, 2.0);
              } else if (plat.world === "mirror") {
                // 里世界紫青星晶棱台：极轻星晶折光微闪
                const pulse = 0.5 + 0.5 * Math.sin(time * 0.0028 + plat.x * 0.013);
                const glintA = lerp(0.20, 0.34, pulse);
                const mg = ctx.createLinearGradient(bx0, 0, bx0 + bw, 0);
                mg.addColorStop(0, "rgba(182, 238, 255, 0)");
                mg.addColorStop(0.25, `rgba(198, 168, 255, ${glintA.toFixed(3)})`);
                mg.addColorStop(0.5, `rgba(168, 242, 255, ${(glintA * 1.1).toFixed(3)})`);
                mg.addColorStop(0.75, `rgba(198, 168, 255, ${glintA.toFixed(3)})`);
                mg.addColorStop(1, "rgba(182, 238, 255, 0)");
                ctx.fillStyle = mg;
                ctx.fillRect(bx0, plat.y - 0.5, bw, 2.0);
              }
              ctx.restore();
              return;
            }
            const pGrad = ctx.createLinearGradient(plat.x, plat.y, plat.x, plat.y + plat.h);
            if (plat.world === "mirror") {
              pGrad.addColorStop(0, "rgba(76, 48, 140, 0.88)");
              pGrad.addColorStop(1, "rgba(34, 22, 72, 0.78)");
            } else {
              pGrad.addColorStop(0, "rgba(56, 62, 102, 0.90)");
              pGrad.addColorStop(1, "rgba(24, 30, 56, 0.80)");
            }
            // 晶台两侧尖棱菱形端点（纯视觉破几何直角，碰撞箱保持不变）
            const midY = plat.y + plat.h * 0.5;
            const tracePrism = () => {
              ctx.beginPath();
              ctx.moveTo(plat.x, plat.y);
              ctx.lineTo(plat.x + plat.w, plat.y);
              ctx.lineTo(plat.x + plat.w + 8, midY);
              ctx.lineTo(plat.x + plat.w, plat.y + plat.h);
              ctx.lineTo(plat.x, plat.y + plat.h);
              ctx.lineTo(plat.x - 8, midY);
              ctx.closePath();
            };
            ctx.fillStyle = pGrad;
            tracePrism();
            ctx.fill();

            // 折光切面斜线与内部星芒折光点
            ctx.save();
            tracePrism();
            ctx.clip();
            ctx.fillStyle = "rgba(255, 255, 255, 0.13)";
            for (let fx = plat.x - plat.h; fx < plat.x + plat.w + 8; fx += 34) {
              ctx.beginPath();
              ctx.moveTo(fx, plat.y + plat.h);
              ctx.lineTo(fx + plat.h * 0.7, plat.y);
              ctx.lineTo(fx + plat.h * 0.7 + 10, plat.y);
              ctx.lineTo(fx + 10, plat.y + plat.h);
              ctx.closePath();
              ctx.fill();
            }
            ctx.fillStyle = "rgba(255, 250, 232, 0.55)";
            for (let gi = 0; gi < 3; gi++) {
              const gx = plat.x + plat.w * (0.2 + gi * 0.3);
              const gy = plat.y + plat.h * (0.38 + (gi % 2) * 0.28);
              const gr = 2.6 + (gi % 2) * 0.8;
              ctx.beginPath();
              ctx.moveTo(gx, gy - gr);
              ctx.lineTo(gx + gr * 0.3, gy - gr * 0.3);
              ctx.lineTo(gx + gr, gy);
              ctx.lineTo(gx + gr * 0.3, gy + gr * 0.3);
              ctx.lineTo(gx, gy + gr);
              ctx.lineTo(gx - gr * 0.3, gy + gr * 0.3);
              ctx.lineTo(gx - gr, gy);
              ctx.lineTo(gx - gr * 0.3, gy - gr * 0.3);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();

            ctx.fillStyle = accent;
            ctx.fillRect(plat.x, plat.y, plat.w, 2.5);
            ctx.fillStyle = "rgba(255, 255, 255, 0.30)";
            ctx.fillRect(plat.x + 2, plat.y + 2.5, plat.w - 4, 1.2);
            ctx.strokeStyle = plat.world === "mirror" ? "rgba(198, 157, 255, 0.52)" : "rgba(245, 210, 140, 0.46)";
            ctx.lineWidth = 1.1;
            tracePrism();
            ctx.stroke();
          } else {
            const isMoving = plat.style === "moving";
            const drewStone = Boolean(
              NS.AssetLoader && typeof NS.AssetLoader.drawPlatform3Slice === "function" &&
              NS.AssetLoader.drawPlatform3Slice(ctx, "ch3_stone", plat.x, plat.y, plat.w, plat.h, {
                leftCap: 0.2,
                rightCap: 0.2,
                topSurfaceRatio: 0.28,
                visualHeight: isMoving ? 44 : Math.max(plat.h + 26, 66)
              })
            );
            if (drewStone) {
              if (plat.style === "sanctuary") {
                const bx0 = plat.x + 8;
                const bw = Math.max(8, plat.w - 16);
                const sg = ctx.createLinearGradient(bx0, 0, bx0 + bw, 0);
                sg.addColorStop(0, "rgba(245, 210, 140, 0)");
                sg.addColorStop(0.22, "rgba(245, 210, 140, 0.30)");
                sg.addColorStop(0.5, "rgba(255, 232, 174, 0.38)");
                sg.addColorStop(0.78, "rgba(245, 210, 140, 0.30)");
                sg.addColorStop(1, "rgba(245, 210, 140, 0)");
                ctx.fillStyle = sg;
                ctx.fillRect(bx0, plat.y - 2, bw, 5);
              }
              ctx.restore();
              return;
            }
            // 确定性不规则浮石底缘剪影（零每帧跳动，顶缘保持平齐贴合碰撞）
            const rockSegs = Math.max(4, Math.min(14, Math.round(plat.w / 62)));
            const traceRock = () => {
              ctx.beginPath();
              ctx.moveTo(plat.x, plat.y);
              ctx.lineTo(plat.x + plat.w, plat.y);
              ctx.lineTo(plat.x + plat.w - 6, plat.y + plat.h - 2);
              for (let s = rockSegs - 1; s >= 1; s--) {
                const u = s / rockSegs;
                const rx = plat.x + 6 + (plat.w - 12) * u;
                const jitter = 2 + Math.abs(Math.sin(plat.x * 0.07 + s * 1.9)) * 12;
                ctx.lineTo(rx, plat.y + plat.h + jitter);
              }
              ctx.lineTo(plat.x + 6, plat.y + plat.h - 2);
              ctx.closePath();
            };

            const sGrad = ctx.createLinearGradient(0, plat.y, 0, plat.y + plat.h + 14);
            if (plat.style === "sanctuary") {
              sGrad.addColorStop(0, "#273052");
              sGrad.addColorStop(1, "#10152a");
            } else {
              sGrad.addColorStop(0, plat.world === "mirror" ? "#261b46" : plat.world === "real" ? "#202845" : "#1d2844");
              sGrad.addColorStop(1, "#0d1324");
            }
            ctx.fillStyle = sGrad;
            traceRock();
            ctx.fill();

            ctx.save();
            traceRock();
            ctx.clip();
            // 手绘切面石纹
            ctx.strokeStyle = "rgba(6, 10, 22, 0.34)";
            ctx.lineWidth = 1;
            for (let sx = plat.x + 48; sx < plat.x + plat.w - 18; sx += 56) {
              const slant = ((Math.floor(sx) % 3) - 1) * 8;
              ctx.beginPath();
              ctx.moveTo(sx, plat.y + 4);
              ctx.lineTo(sx + slant, plat.y + plat.h + 12);
              ctx.stroke();
            }
            ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
            ctx.beginPath();
            ctx.moveTo(plat.x + 2, plat.y + Math.min(16, plat.h * 0.42));
            ctx.lineTo(plat.x + plat.w - 2, plat.y + Math.min(14, plat.h * 0.36));
            ctx.stroke();

            // 极淡星光脉络
            ctx.strokeStyle = plat.style === "sanctuary" ? "rgba(245, 210, 140, 0.22)" : "rgba(155, 226, 255, 0.16)";
            ctx.lineWidth = 1;
            for (let vx = plat.x + 30; vx < plat.x + plat.w - 40; vx += 110) {
              const vy = plat.y + Math.min(plat.h - 8, 12 + (Math.floor(vx) % 14));
              ctx.beginPath();
              ctx.moveTo(vx, vy);
              ctx.lineTo(vx + 22, vy + 5);
              ctx.lineTo(vx + 44, vy - 2);
              ctx.stroke();
            }
            ctx.restore();

            ctx.fillStyle = accent;
            ctx.fillRect(plat.x, plat.y, plat.w, 3);
            ctx.strokeStyle = "rgba(10, 14, 28, 0.72)";
            ctx.lineWidth = 1.2;
            traceRock();
            ctx.stroke();
          }
          ctx.restore();
        } else {
          // 虚态晶台：直接复用 ch3_prism 水彩贴图半透虚影 + 四角星标（彻底清除直角线框与 strokeRect）
          ctx.save();
          const basePlatAlpha = ctx.globalAlpha;
          const ghostT = plat._phaseGhostTimer > 0 ? clamp(plat._phaseGhostTimer / 0.24, 0, 1) : 0;
          const ghostAlpha = ghostT > 0 ? lerp(0.18, 0.42, ghostT) : 0.18;
          const prefKey = plat.world === "mirror" ? "ch3_prism_mirror" : "ch3_prism_real";
          const hasPref = Boolean(
            NS.AssetLoader && typeof NS.AssetLoader.getImage === "function" && NS.AssetLoader.getImage(prefKey)
          );
          const prismKey = hasPref ? prefKey : "ch3_prism";
          const drewGhostPrism = Boolean(
            NS.AssetLoader && typeof NS.AssetLoader.drawPlatform3Slice === "function" &&
            NS.AssetLoader.drawPlatform3Slice(ctx, prismKey, plat.x, plat.y, plat.w, plat.h, {
              leftCap: hasPref ? 0.16 : 0.18,
              rightCap: hasPref ? 0.16 : 0.18,
              topSurfaceRatio: hasPref ? (plat.world === "mirror" ? 0.06 : 0.04) : 0.18,
              visualHeight: hasPref ? Math.max(plat.h + 18, 46) : Math.max(plat.h + 16, 44),
              alpha: ghostAlpha
            })
          );
          if (!drewGhostPrism) {
            const mg = ctx.createRadialGradient(
              plat.x + plat.w * 0.5,
              plat.y + plat.h * 0.5,
              6,
              plat.x + plat.w * 0.5,
              plat.y + plat.h * 0.5,
              Math.max(24, plat.w * 0.55)
            );
            mg.addColorStop(0, accent);
            mg.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.globalAlpha = basePlatAlpha * (ghostT > 0 ? 0.36 : 0.16);
            ctx.fillStyle = mg;
            ctx.beginPath();
            ctx.ellipse(plat.x + plat.w * 0.5, plat.y + plat.h * 0.5, Math.max(12, plat.w * 0.5), Math.max(8, plat.h * 0.9), 0, 0, Math.PI * 2);
            ctx.fill();
          }
          if (ghostT > 0) {
            const bx0 = plat.x + 10;
            const bw = Math.max(8, plat.w - 20);
            const gg = ctx.createLinearGradient(bx0, 0, bx0 + bw, 0);
            gg.addColorStop(0, "rgba(248, 240, 255, 0)");
            gg.addColorStop(0.5, `rgba(248, 240, 255, ${(ghostT * 0.65).toFixed(3)})`);
            gg.addColorStop(1, "rgba(248, 240, 255, 0)");
            ctx.globalAlpha = basePlatAlpha;
            ctx.fillStyle = gg;
            ctx.fillRect(bx0, plat.y - 1, bw, 4);
          }
          ctx.fillStyle = accent;
          ctx.globalAlpha = basePlatAlpha * ((ghostT > 0 ? 0.85 : 0.52) + 0.2 * Math.sin(time * 0.003 + plat.x));
          [
            [plat.x + 4, plat.y + 3],
            [plat.x + plat.w - 4, plat.y + 3],
            [plat.x + 4, plat.y + Math.max(7, plat.h - 3)],
            [plat.x + plat.w - 4, plat.y + Math.max(7, plat.h - 3)]
          ].forEach(([cx0, cy0]) => {
            ctx.beginPath();
            ctx.moveTo(cx0, cy0 - 3.2);
            ctx.lineTo(cx0 + 1.0, cy0 - 1.0);
            ctx.lineTo(cx0 + 3.2, cy0);
            ctx.lineTo(cx0 + 1.0, cy0 + 1.0);
            ctx.lineTo(cx0, cy0 + 3.2);
            ctx.lineTo(cx0 - 1.0, cy0 + 1.0);
            ctx.lineTo(cx0 - 3.2, cy0);
            ctx.lineTo(cx0 - 1.0, cy0 - 1.0);
            ctx.closePath();
            ctx.fill();
          });
          ctx.restore();
        }
      });

      // 门与双生踏板的流动水彩星丝弧线（零直角折线、零 shadowBlur）
      (lvl.gates || []).forEach((gate) => {
        if (!gate.required || gate.required.length === 0) return;
        gate.required.forEach((pid, idx) => {
          const pl = (lvl.plates || []).find((item) => item.id === pid);
          if (!pl) return;
          const lit = pl.active || gate.open;
          const x0 = pl.x + pl.w * 0.5;
          const y0 = pl.y + 3;
          const x2 = gate.x + gate.w * 0.5;
          const y2 = gate.y + gate.h * 0.86;
          const cx = (x0 + x2) * 0.5;
          const cy = Math.max(pl.y, gate.y + gate.h) + 18 + idx * 10;
          ctx.save();
          ctx.lineCap = "round";
          if (lit) {
            ctx.strokeStyle = "rgba(123, 224, 232, 0.20)";
            ctx.lineWidth = 4.5;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.quadraticCurveTo(cx, cy, x2, y2);
            ctx.stroke();
            ctx.strokeStyle = "#8ef0ff";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.quadraticCurveTo(cx, cy, x2, y2);
            ctx.stroke();
            for (let bi = 0; bi < 2; bi++) {
              const u = (time * 0.00075 + bi * 0.5 + idx * 0.2) % 1;
              const inv = 1 - u;
              const bx = inv * inv * x0 + 2 * inv * u * cx + u * u * x2;
              const by = inv * inv * y0 + 2 * inv * u * cy + u * u * y2;
              ctx.fillStyle = "#fff8dc";
              ctx.beginPath();
              ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
              ctx.fill();
            }
          } else {
            ctx.strokeStyle = pl.world === "mirror" ? "rgba(198,157,255,0.34)" : "rgba(245,210,140,0.34)";
            ctx.lineWidth = 1.2;
            ctx.setLineDash([2, 8]);
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.quadraticCurveTo(cx, cy, x2, y2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.restore();
        });
      });

      // 双生踏板（柔和穹顶星石 + 渐隐星光顶晕 + 观察灯弧光星丝）
      (lvl.plates || []).forEach((pl) => {
        const cx = pl.x + pl.w / 2;
        if (pl.role === "observe" && pl.lanternX !== undefined) {
          const lit = pl.active || pl.shadowObserved;
          ctx.save();
          ctx.lineCap = "round";
          ctx.strokeStyle = lit ? "rgba(245, 210, 140, 0.72)" : "rgba(255, 255, 255, 0.22)";
          ctx.lineWidth = lit ? 1.8 : 1.2;
          if (!lit) ctx.setLineDash([2, 7]);
          ctx.beginPath();
          ctx.moveTo(cx, pl.y + 2);
          ctx.quadraticCurveTo((cx + pl.lanternX) * 0.5 + 16, pl.y + 12, pl.lanternX, pl.lanternY - 40);
          ctx.stroke();
          ctx.setLineDash([]);

          const ly = pl.lanternY - 42;
          if (lit) {
            const lg = ctx.createRadialGradient(pl.lanternX, ly, 2, pl.lanternX, ly, 36);
            lg.addColorStop(0, "rgba(255, 240, 188, 0.9)");
            lg.addColorStop(1, "rgba(245, 210, 140, 0)");
            ctx.fillStyle = lg;
            ctx.beginPath();
            ctx.arc(pl.lanternX, ly, 36, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = lit ? "#fff9e0" : "rgba(200, 210, 230, 0.45)";
          ctx.beginPath();
          ctx.arc(pl.lanternX, ly, lit ? 6.5 : 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        // 柔弧星石踏台（圆润微拱石顶 + 两端渐隐水彩光晕，零硬截断矩形）
        const baseCol = pl.active ? "#7be0e8" : pl.world === "mirror" ? "#c69dff" : "#f5d28c";
        const ph = pl.active ? 5 : 9;
        ctx.save();
        const basePlateAlpha = ctx.globalAlpha;
        ctx.fillStyle = pl.active ? "rgba(38, 66, 86, 0.88)" : "rgba(28, 30, 52, 0.86)";
        ctx.strokeStyle = baseCol;
        ctx.globalAlpha = basePlateAlpha * 0.88;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(pl.x - 4, pl.y + 1);
        ctx.quadraticCurveTo(cx, pl.y - ph - 3.2, pl.x + pl.w + 4, pl.y + 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        const pg = ctx.createLinearGradient(pl.x + 2, 0, pl.x + pl.w - 2, 0);
        pg.addColorStop(0, "rgba(255,255,255,0)");
        pg.addColorStop(0.5, baseCol);
        pg.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = pg;
        ctx.globalAlpha = basePlateAlpha * (pl.active ? 0.88 : 0.56);
        ctx.fillRect(pl.x + 2, pl.y - ph * 0.72, Math.max(4, pl.w - 4), 2.0);
        ctx.globalAlpha = basePlateAlpha;
        if (pl.active) {
          for (let si = 0; si < 5; si++) {
            const cyc = (time * 0.0018 + si * 0.2 + pl.x * 0.001) % 1;
            const sx = pl.x + 10 + (si / 4) * Math.max(8, pl.w - 20);
            const sy = pl.y - ph - cyc * 24;
            ctx.globalAlpha = basePlateAlpha * Math.sin(cyc * Math.PI) * 0.78;
            ctx.fillStyle = si % 2 === 0 ? "#c8f2ff" : "#ffe8b4";
            ctx.beginPath();
            ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // 余晖保持光环（0.55s 离地缓冲可见化）
        if (pl.graceTimer > 0) {
          ctx.save();
          ctx.globalAlpha *= clamp(pl.graceTimer / 0.55, 0, 1) * 0.72;
          ctx.strokeStyle = "#7be0e8";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(cx, pl.y - 4, pl.w * 0.58, 9, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // 跨世界踏板世界归属色标
        if (!isReflection && pl.world) {
          ctx.save();
          ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillStyle = pl.world === "mirror" ? "#d7baff" : "#f5e2b0";
          ctx.fillText(pl.world === "mirror" ? "◆ 里世界" : "◆ 表世界", cx, pl.y - 16);
          ctx.restore();
        }

        if (!isReflection && pl.holdTime > 0.05) {
          ctx.strokeStyle = "#7be0e8";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(cx, pl.y - 34, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(pl.holdTime / 1.5, 0, 1));
          ctx.stroke();
        }
      });

      // 幕二「回头见灯」1.4s 暖金弧光束（影子 -> 引路灯）
      if (!isReflection && this.observeArcs.length > 0) {
        this.observeArcs.forEach((arc) => {
          const pT = clamp(arc.age / arc.duration, 0, 1);
          const fade = pT < 0.7 ? 1 : 1 - (pT - 0.7) / 0.3;
          const drawEnd = clamp(pT / 0.42, 0.05, 1);
          const mx = (arc.sx + arc.tx) * 0.5;
          const my = Math.min(arc.sy, arc.ty) - 46;
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.lineCap = "round";
          const traceArc = () => {
            ctx.beginPath();
            const segs = 18;
            for (let i = 0; i <= segs; i++) {
              const u = (i / segs) * drawEnd;
              const inv = 1 - u;
              const ax = inv * inv * arc.sx + 2 * inv * u * mx + u * u * arc.tx;
              const ay = inv * inv * arc.sy + 2 * inv * u * my + u * u * arc.ty;
              if (i === 0) ctx.moveTo(ax, ay);
              else ctx.lineTo(ax, ay);
            }
            ctx.stroke();
          };
          ctx.strokeStyle = "rgba(255, 224, 148, 0.30)";
          ctx.lineWidth = 7.5;
          traceArc();
          ctx.strokeStyle = "#fff1c6";
          ctx.lineWidth = 2.4;
          traceArc();
          // 灯顶柔和扩散光环
          const ringR = 12 + pT * 52;
          ctx.strokeStyle = `rgba(255, 228, 158, ${(0.75 * (1 - pT)).toFixed(3)})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(arc.tx, arc.ty, ringR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        });
      }

      // 幕三山顶「星湖重明」极光星环涟漪（横跨夜空，零 shadowBlur）
      if (!isReflection && this.embraceSkyRing) {
        const er = this.embraceSkyRing;
        const t = clamp(er.age / er.duration, 0, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        const fade = 1 - t;
        ctx.save();
        ctx.strokeStyle = `rgba(255, 226, 158, ${(0.62 * fade).toFixed(3)})`;
        ctx.lineWidth = lerp(7.5, 1.8, t);
        ctx.beginPath();
        ctx.arc(er.x, er.y, 36 + ease * 780, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(198, 157, 255, ${(0.48 * fade).toFixed(3)})`;
        ctx.lineWidth = lerp(5.0, 1.4, t);
        ctx.beginPath();
        ctx.arc(er.x, er.y, 18 + ease * 620, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 星轨符文光门（贴图就绪时隐藏旧矩形石冠，保留顶部实时星徽锁孔圆点）
      (lvl.gates || []).forEach((gate) => {
        const curH = gate.h * (1 - gate.openProgress);
        const cx = gate.x + gate.w / 2;
        const reqs = Array.isArray(gate.required) ? gate.required : [];
        const runeImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch3_rune_gate")
          : null;
        ctx.save();
        if (!runeImg) {
          // 石雕顶冠横梁（仅程序化回退时绘制）
          ctx.fillStyle = "#22243e";
          ctx.strokeStyle = gate.requiresMerged ? "rgba(245, 210, 140, 0.72)" : "rgba(123, 224, 232, 0.62)";
          ctx.lineWidth = 1.2;
          ctx.fillRect(gate.x - 6, gate.y - 12, gate.w + 12, 12);
          ctx.strokeRect(gate.x - 6, gate.y - 12, gate.w + 12, 12);
        }

        // 顶部对应双生踏板的实时星徽锁孔
        if (reqs.length > 0 && !isReflection) {
          reqs.forEach((pid, idx) => {
            const pl = (lvl.plates || []).find((item) => item.id === pid);
            const lit = Boolean(pl && pl.active) || gate.open;
            const ox = cx + (idx - (reqs.length - 1) / 2) * 12;
            const oy = runeImg ? gate.y - 14 : gate.y - 6;
            ctx.fillStyle = lit ? "#ffe8a6" : "rgba(120, 136, 178, 0.45)";
            ctx.beginPath();
            ctx.arc(ox, oy, lit ? 3.5 : 2.6, 0, Math.PI * 2);
            ctx.fill();
            if (lit) {
              ctx.strokeStyle = "rgba(142, 240, 255, 0.7)";
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.arc(ox, oy, 5.4, 0, Math.PI * 2);
              ctx.stroke();
            }
          });
        }

        if (curH > 2) {
          const topY = gate.y + (gate.h - curH);
          if (runeImg) {
            ctx.save();
            const drawH = gate.h + 20;
            const drawW = drawH * (runeImg.naturalWidth / Math.max(1, runeImg.naturalHeight));
            ctx.beginPath();
            ctx.rect(cx - drawW * 0.55, gate.y - 14, drawW * 1.1, curH + 18);
            ctx.clip();
            ctx.globalAlpha *= clamp(1 - gate.openProgress * 0.85, 0.15, 1);
            ctx.drawImage(runeImg, cx - drawW * 0.5, gate.y - 12 - gate.h * gate.openProgress, drawW, drawH);
            ctx.restore();
          } else {
          const baseGateAlpha = ctx.globalAlpha;
          const colA = gate.requiresMerged ? "rgba(245, 210, 140, 0.30)" : "rgba(123, 224, 232, 0.24)";
          const colB = gate.requiresMerged ? "rgba(255, 242, 198, 0.62)" : "rgba(182, 238, 255, 0.52)";
          ctx.fillStyle = colA;
          ctx.fillRect(gate.x, topY, gate.w, curH);

          // 垂落星河光帘细条
          ctx.strokeStyle = colB;
          ctx.lineWidth = 1.2;
          [0.24, 0.5, 0.76].forEach((u, i) => {
            const sx = gate.x + gate.w * u;
            const drift = ((time * 0.03 + i * 24) % Math.max(20, curH));
            ctx.globalAlpha = baseGateAlpha * 0.55;
            ctx.beginPath();
            ctx.moveTo(sx, topY);
            ctx.lineTo(sx, topY + curH);
            ctx.stroke();
            ctx.globalAlpha = baseGateAlpha * 0.9;
            ctx.fillStyle = "#fff9e6";
            ctx.fillRect(sx - 1.2, topY + curH - drift, 2.4, Math.min(12, drift));
          });

          ctx.globalAlpha = baseGateAlpha;
          ctx.strokeStyle = gate.requiresMerged ? "#f5d28c" : "#7be0e8";
          ctx.lineWidth = 1.8;
          ctx.strokeRect(gate.x, topY, gate.w, curH);
          }
        }
        ctx.restore();
      });

      // 5 处暗紫裂纹雾「黑曜碎镜棱魔」（保持碰撞框不变；里世界化为可穿/可击碎的星纱碎片阵列）
      (lvl.barriers || []).forEach((bar) => {
        if (!bar || bar.shattered) return;
        const solid = this.isSolidInWorld(g.isMirrorWorld, bar.world);
        const cx = bar.x + bar.w / 2;
        const cy = bar.y + bar.h / 2;
        const dist = Math.hypot(p.x - cx, p.y - 20 - cy);
        const near = dist <= 230;
        if (!isReflection && near && !bar._whispered && bar.whisper) {
          bar._whispered = true;
          if (g.sound && typeof g.sound.playWhisperBreath === "function") g.sound.playWhisperBreath();
        }
        this._drawShadowMonster(ctx, bar, solid, time, near, dist, isReflection, g.isMirrorWorld, g.inputMode === "touch");
      });

      // 飘落旋转碎镜薄片（零 shadowBlur）
      if (!isReflection && this.shatterDebris.length > 0) {
        this.shatterDebris.forEach((d) => {
          const a = clamp(d.life / d.maxLife, 0, 1);
          ctx.save();
          ctx.translate(d.x, d.y);
          ctx.rotate(d.rot);
          ctx.globalAlpha = a;
          ctx.fillStyle = d.color;
          ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(0, -d.size);
          ctx.lineTo(d.size * 0.75, -d.size * 0.15);
          ctx.lineTo(d.size * 0.18, d.size);
          ctx.lineTo(-d.size * 0.65, d.size * 0.25);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });
      }

      // 过去之影与时间光丝（含第三幕山顶「拥抱过去的自己」4.6s 演出）
      if (this.embraceAnim && this.embraceAnim.active) {
        const em = this.embraceAnim;
        const t = em.elapsed;
        if (t < 3.2) {
          const shAlpha = t < 1.6 ? 0.88 : 0.94;
          if (!isReflection && t < 2.2) {
            ctx.save();
            ctx.strokeStyle = "rgba(255, 226, 158, 0.72)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(g.player.x, g.player.y - 20);
            ctx.lineTo(em.shadowX, em.shadowY - 20);
            ctx.stroke();
            ctx.restore();
          }
          if (!isReflection && t >= 1.6) {
            const haloR = Math.max(0.5, 36 + Math.sin((t - 1.6) * 4) * 6);
            const hg = ctx.createRadialGradient(g.player.x + 6, g.player.y - 22, 4, g.player.x + 6, g.player.y - 22, haloR);
            hg.addColorStop(0, "rgba(255, 232, 174, 0.42)");
            hg.addColorStop(0.55, "rgba(138, 232, 255, 0.2)");
            hg.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = hg;
            ctx.beginPath();
            ctx.arc(g.player.x + 6, g.player.y - 22, haloR, 0, Math.PI * 2);
            ctx.fill();
          }
          const emFace = em.shadowX <= g.player.x ? 1 : -1;
          const emPose = t < 1.6
            ? { vx: 140, vy: 0, facing: emFace, grounded: true, runCycle: t * 9.5, scarfDx: -emFace * 20, scarfDy: 5 }
            : { vx: 0, vy: 0, facing: emFace, grounded: true, runCycle: 0, scarfDx: -emFace * 16, scarfDy: 6 };
          this._drawShadow(ctx, em.shadowX, em.shadowY, true, shAlpha, false, emPose, time, renderer);
        } else if (t < 4.1) {
          const fade = 1 - clamp((t - 3.2) / 0.9, 0, 1);
          const mx = lerp(em.shadowX, g.player.x, 1 - fade);
          this._drawShadow(ctx, mx, g.player.y, true, fade * 0.78, false, { vx: 0, vy: 0, facing: -1, grounded: true, runCycle: 0, scarfDx: 16, scarfDy: 6 }, time, renderer);
        }
      } else {
        const sp = this.getShadowPose(g);
        // 2.20s「时间星迹」可视化（每隔 10 帧采样轨迹点绘制虚线弧光与微星节点，零 shadowBlur）
        if (!isReflection && this.isShadowActive(g) && this.shadowHistory.length >= 12) {
          const harmony = g.saveData.unlockedSkills.harmony;
          const trailCol = harmony ? "rgba(255, 226, 158, 0.42)" : "rgba(235, 168, 212, 0.36)";
          const nodeCol = harmony ? "rgba(255, 240, 194, 0.68)" : "rgba(243, 182, 224, 0.56)";
          ctx.save();
          ctx.strokeStyle = trailCol;
          ctx.lineWidth = 1.3;
          ctx.setLineDash([4, 7]);
          ctx.beginPath();
          let started = false;
          for (let i = 0; i < this.shadowHistory.length; i += 10) {
            const pt = this.shadowHistory[i];
            if (!started) {
              ctx.moveTo(pt.x, pt.y - 20);
              started = true;
            } else {
              ctx.lineTo(pt.x, pt.y - 20);
            }
          }
          ctx.lineTo(g.player.x, g.player.y - 20);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = nodeCol;
          for (let i = 0; i < this.shadowHistory.length; i += 10) {
            const pt = this.shadowHistory[i];
            ctx.beginPath();
            ctx.arc(pt.x, pt.y - 20, 1.35, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
        if (sp) {
          const harmony = g.saveData.unlockedSkills.harmony;
          this._drawShadow(ctx, sp.x, sp.y, harmony, 0.78, sp.isMirrorWorld, sp, time, renderer);
        }
      }

      // 澄明护盾环（里世界击碎低语后 4.0s，零 shadowBlur）
      if (!isReflection && this.lucidShieldTimer > 0) {
        const shAlpha = Math.min(1, this.lucidShieldTimer * 0.85) * 0.78;
        const sr = 25 + Math.sin(time * 0.008) * 2;
        ctx.save();
        ctx.globalAlpha = shAlpha;
        ctx.strokeStyle = "#e5cfff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 20, sr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(255, 228, 168, 0.65)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.x, p.y - 20, sr + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#fff4d2";
        for (let i = 0; i < 2; i++) {
          const ang = time * 0.0038 + i * Math.PI;
          ctx.beginPath();
          ctx.arc(p.x + Math.cos(ang) * sr, p.y - 20 + Math.sin(ang) * sr, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (!isReflection) {
        ctx.save();
        ctx.font = "400 12.5px 'Noto Serif SC', 'Songti SC', serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(243, 236, 224, 0.78)";
        (lvl.hints || []).forEach((h) => ctx.fillText(h.text, h.x, h.y));
        ctx.restore();
      }
    },

    _drawShadowMonster(ctx, bar, solid, time, near, dist, isReflection, isMirrorWorld, isTouch = false) {
      const { x, y, w, h } = bar;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const breathe = Math.sin(time * 0.003 + x * 0.02) * 2.8;
      const bw = Math.max(w * 0.72, 18) + (near ? 2.5 : 0);
      const mistR = Math.max(0.5, Math.max(w || 0, h || 0) * 0.70);
      const pulse = 0.72 + 0.28 * Math.sin(time * 0.0058 + x);

      ctx.save();
      // 柔和紫雾光晕（零 shadowBlur）
      const mist = ctx.createRadialGradient(cx, cy, 4, cx, cy, mistR);
      mist.addColorStop(0, solid ? "rgba(156, 102, 224, 0.26)" : "rgba(198, 168, 255, 0.30)");
      mist.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.arc(cx, cy, mistR, 0, Math.PI * 2);
      ctx.fill();

      if (solid) {
        // 表世界实阻：优先绘制自然宽高比黑曜碎镜棱魔水彩贴图，居中接地防挤扁
        const drewCh3Bar = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.drawPropBottomCenter === "function" &&
          NS.AssetLoader.drawPropBottomCenter(ctx, "ch3_barrier", cx, y + h + 4, h + 20, {
            alpha: near ? 1.0 : 0.95,
            scaleY: 1 + breathe * 0.008
          })
        );
        if (!drewCh3Bar) {
        // 表世界实阻：「黑曜碎镜棱魔」（尖锐多面体黑曜镜柱 + 4 片环绕悬浮碎镜 + 缝隙凝视眼眸）
        const monoGrad = ctx.createLinearGradient(cx - bw, y, cx + bw, y + h);
        monoGrad.addColorStop(0, "#24183c");
        monoGrad.addColorStop(0.5, "#150e24");
        monoGrad.addColorStop(1, "#321d48");
        ctx.fillStyle = monoGrad;
        ctx.strokeStyle = near ? "rgba(224, 194, 255, 0.78)" : "rgba(198, 157, 255, 0.50)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - bw + 2, y + h);
        ctx.lineTo(cx - bw - 5, y + h * 0.68);
        ctx.lineTo(cx - bw + 2, y + h * 0.32);
        ctx.lineTo(cx - bw * 0.45, y + 6 + breathe * 0.4);
        ctx.lineTo(cx + 3, y - 8 + breathe * 0.25);
        ctx.lineTo(cx + bw * 0.65, y + 14 + breathe * 0.4);
        ctx.lineTo(cx + bw + 5, y + h * 0.46);
        ctx.lineTo(cx + bw - 2, y + h * 0.76);
        ctx.lineTo(cx + bw - 3, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 镜面折光切面高光斜棱
        ctx.strokeStyle = "rgba(232, 212, 255, 0.46)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx + 3, y - 8 + breathe * 0.25);
        ctx.lineTo(cx - 2, y + h * 0.48);
        ctx.lineTo(cx + bw - 2, y + h * 0.76);
        ctx.moveTo(cx - bw + 2, y + h * 0.32);
        ctx.lineTo(cx - 2, y + h * 0.48);
        ctx.lineTo(cx - bw + 2, y + h);
        ctx.stroke();

        // 4 片环绕缓慢公转的悬浮碎镜片
        for (let i = 0; i < 4; i++) {
          const ang = time * 0.0014 + i * (Math.PI / 2) + x * 0.01;
          const ox = cx + Math.cos(ang) * (bw + 11);
          const oy = cy + Math.sin(ang) * (h * 0.28) + (i - 1.5) * 14;
          ctx.save();
          ctx.translate(ox, oy);
          ctx.rotate(ang * 1.4);
          ctx.fillStyle = "rgba(182, 138, 255, 0.52)";
          ctx.strokeStyle = "rgba(244, 228, 255, 0.72)";
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(0, -6.5);
          ctx.lineTo(4.2, 0);
          ctx.lineTo(0, 6.5);
          ctx.lineTo(-4.2, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // 纵缝凝视双眸
        const eyeY = y + h * 0.34 + breathe * 0.25;
        const eyeR = Math.max(0.5, near ? 3.2 : 2.2);
        ctx.fillStyle = near ? "#f5eaff" : "rgba(214, 182, 255, 0.72)";
        ctx.beginPath();
        ctx.ellipse(cx - 5.5, eyeY, Math.max(0.5, eyeR * 0.85), eyeR, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 5.5, eyeY, Math.max(0.5, eyeR * 0.85), eyeR, 0, 0, Math.PI * 2);
        ctx.fill();
        } // end procedural ch3_barrier fallback

        // 贴图态外围叠回 3 片缓慢公转的半透明碎镜片
        if (drewCh3Bar) {
          for (let i = 0; i < 3; i++) {
            const ang = time * 0.0014 + i * ((Math.PI * 2) / 3) + x * 0.01;
            const ox = cx + Math.cos(ang) * (bw + 14);
            const oy = cy + Math.sin(ang) * (h * 0.28) + (i - 1) * 18;
            ctx.save();
            ctx.translate(ox, oy);
            ctx.rotate(ang * 1.3);
            ctx.fillStyle = "rgba(188, 152, 255, 0.44)";
            ctx.strokeStyle = "rgba(244, 232, 255, 0.68)";
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(0, -6.5);
            ctx.lineTo(4.0, 0);
            ctx.lineTo(0, 6.5);
            ctx.lineTo(-4.0, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      } else {
        // 里世界虚化可破：「星纱碎片阵列」（一眼区分可穿过/按 E 击碎）
        ctx.strokeStyle = "rgba(224, 206, 255, 0.65)";
        ctx.lineWidth = 1.3;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(cx - bw, y + 4, bw * 2, h - 8, 8) : ctx.rect(cx - bw, y + 4, bw * 2, h - 8);
        ctx.stroke();
        ctx.setLineDash([]);

        // 6 片轻轻呼吸漂浮的星纱棱片
        for (let i = 0; i < 6; i++) {
          const fy = y + 22 + (i * (h - 44)) / 5 + Math.sin(time * 0.004 + i * 1.4) * 3.5;
          const fx = cx + ((i % 2 === 0 ? -1 : 1) * 5.5) + Math.cos(time * 0.003 + i) * 2.5;
          ctx.fillStyle = i % 2 === 0 ? "rgba(198, 157, 255, 0.44)" : "rgba(142, 240, 255, 0.38)";
          ctx.strokeStyle = "rgba(245, 238, 255, 0.75)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(fx, fy - 7);
          ctx.lineTo(fx + 5, fy);
          ctx.lineTo(fx, fy + 7);
          ctx.lineTo(fx - 5, fy);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // 中心脉动星印
        const sr = Math.max(0.5, 6.2 + pulse * 2.2);
        ctx.fillStyle = "#fff4ff";
        ctx.globalAlpha *= 0.72 + pulse * 0.25;
        ctx.beginPath();
        ctx.moveTo(cx, cy - sr);
        ctx.lineTo(cx + sr * 0.35, cy - sr * 0.35);
        ctx.lineTo(cx + sr, cy);
        ctx.lineTo(cx + sr * 0.35, cy + sr * 0.35);
        ctx.lineTo(cx, cy + sr);
        ctx.lineTo(cx - sr * 0.35, cy + sr * 0.35);
        ctx.lineTo(cx - sr, cy);
        ctx.lineTo(cx - sr * 0.35, cy - sr * 0.35);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      if (!isReflection && near) {
        if (isMirrorWorld && dist <= 135) {
          ctx.save();
          const tip = isTouch ? "点按「共鸣」击碎低语" : "按 E 击碎低语";
          ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
          const tw = ctx.measureText(tip).width + 18;
          ctx.fillStyle = "rgba(18, 14, 34, 0.84)";
          ctx.strokeStyle = "#d8bcff";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          if (typeof ctx.roundRect === "function") ctx.roundRect(cx - tw / 2, y - 34, tw, 22, 11);
          else ctx.rect(cx - tw / 2, y - 34, tw, 22);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#f3ece0";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(tip, cx, y - 23);
          ctx.restore();
        } else if (bar.whisper) {
          const jx = Math.sin(time * 0.011 + cx) * 1.4;
          const alpha = clamp(1 - (dist - 120) / 110, 0, 1) * (solid ? 0.9 : 0.65);
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = "italic 400 12.5px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillStyle = solid ? "#ecd8ff" : "#d8f4ff";
          ctx.fillText(bar.whisper, cx + jx, y - 16);
          ctx.restore();
        }
        if (bar.label) {
          ctx.save();
          ctx.globalAlpha = 0.78;
          ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#e6d8f8";
          ctx.fillText(bar.label, cx, y + h + 14);
          ctx.restore();
        }
      }
    },

    _drawShadow(ctx, x, y, harmony, alpha, isMirrorState, pose = null, time = 0, renderer = null) {
      const pr = pose || { vx: 0, vy: 0, facing: 1, grounded: true, runCycle: 0, scarfDx: -18, scarfDy: 6 };
      const face = pr.facing || 1;
      const tremor = !harmony ? Math.sin(time * 0.025 + x * 0.1) * 1.15 : 0;
      const mainCol = harmony ? (isMirrorState ? "#c69dff" : "#f5d28c") : "#6a3a76";
      const mantleCol = harmony ? (isMirrorState ? "#d8bcff" : "#ffe6a8") : "#8b4b98";
      const scarfCol = harmony ? (isMirrorState ? "#e5d2ff" : "#fff1c6") : "#c87ba8";
      const eyeCol = harmony ? "#fffdf2" : "#f39db8";
      const running = pr.grounded && Math.abs(pr.vx || 0) > 25;
      const runBob = running ? Math.abs(Math.sin(pr.runCycle || 0)) * 2.0 : 0;
      const bodyTop = -25 - runBob;

      ctx.save();
      const baseShAlpha = ctx.globalAlpha * clamp(alpha, 0, 1);
      ctx.globalAlpha = baseShAlpha;

      // 外层极淡时间光晕环（零 shadowBlur）
      const ringR = 26 + Math.sin(time * 0.004 + x * 0.05) * 2.2;
      const aura = ctx.createRadialGradient(x, y - 20, 4, x, y - 20, ringR + 14);
      aura.addColorStop(0, harmony ? (isMirrorState ? "rgba(198,157,255,0.28)" : "rgba(245,210,140,0.30)") : "rgba(160,72,138,0.22)");
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(x, y - 20, ringR + 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = harmony ? (isMirrorState ? "rgba(210,180,255,0.42)" : "rgba(245,210,140,0.45)") : "rgba(243,157,184,0.32)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x + tremor, y - 20, ringR, 0, Math.PI * 2);
      ctx.stroke();

      // 飘动时间尘粒（纯时间计算，零数组开销）
      ctx.fillStyle = scarfCol;
      for (let i = 0; i < 4; i++) {
        const ph = (time * 0.0012 + i * 0.25) % 1;
        const mx = x + Math.sin(time * 0.0024 + i * 2.1) * 14 - face * ph * 10;
        const my = y - 10 - ph * 28;
        ctx.globalAlpha = baseShAlpha * (1 - ph) * 0.65;
        ctx.beginPath();
        ctx.arc(mx, my, 1.3 + (1 - ph) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = baseShAlpha;

      // 优先使用手绘水彩精灵着色（0.80 着色透明度保留底层墨线与斗篷笔触）
      if (renderer && typeof renderer.drawTintedTravelerSprite === "function") {
        const tint = harmony ? (isMirrorState ? "#c69dff" : "#f5d28c") : "#6a3a76";
        if (renderer.drawTintedTravelerSprite(ctx, x + tremor, y, pr, tint, 1, time, 0.8)) {
          ctx.restore();
          return;
        }
      }

      // 飘动长围巾剪影
      ctx.strokeStyle = scarfCol;
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      const s0x = x + tremor - face * 4;
      const s0y = y - 24 - runBob;
      const s1x = x + tremor + (pr.scarfDx !== undefined ? pr.scarfDx : -face * 18);
      const s1y = y - 24 + (pr.scarfDy !== undefined ? pr.scarfDy : 6) - runBob * 0.5;
      ctx.beginPath();
      ctx.moveTo(s0x, s0y);
      ctx.quadraticCurveTo((s0x + s1x) * 0.5, (s0y + s1y) * 0.5 + 3, s1x, s1y);
      ctx.stroke();

      ctx.translate(x + tremor, y);
      // 二段屈膝步态 / 空中姿态
      ctx.strokeStyle = mainCol;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (!pr.grounded && (pr.vy || 0) < -60) {
        ctx.beginPath();
        ctx.moveTo(-2.5, -8); ctx.lineTo(-2 + face * 1.4, -4.5); ctx.lineTo(-2.8 - face * 1.5, -2.5);
        ctx.moveTo(2.5, -8); ctx.lineTo(3 + face * 1.4, -4.8); ctx.lineTo(2.0 - face * 1.5, -2.2);
        ctx.stroke();
      } else if (running) {
        [0, Math.PI].forEach((offset, li) => {
          const ph = (pr.runCycle || 0) + offset;
          const hx = li === 0 ? -2.2 : 2.2;
          const fx = Math.sin(ph) * 6.0;
          const lift = Math.max(0, Math.cos(ph)) * 3.0;
          ctx.beginPath();
          ctx.moveTo(hx, -8.5);
          ctx.lineTo((hx + fx) * 0.5 + face * 2.2, -4.2 - lift * 0.35);
          ctx.lineTo(fx, -lift);
          ctx.stroke();
        });
      } else {
        ctx.beginPath();
        ctx.moveTo(-2.6, -8.5); ctx.lineTo(-2.8, 0);
        ctx.moveTo(2.6, -8.5); ctx.lineTo(2.8, 0);
        ctx.stroke();
      }

      // 弧线斗篷 + 叠层披肩
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.moveTo(-9.8, -4);
      ctx.quadraticCurveTo(-8.4, (bodyTop - 4) * 0.5, -5.6, bodyTop);
      ctx.lineTo(5.6, bodyTop);
      ctx.quadraticCurveTo(8.4, (bodyTop - 4) * 0.5, 9.8, -4);
      ctx.quadraticCurveTo(0, -2.6, -9.8, -4);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = mantleCol;
      ctx.beginPath();
      ctx.moveTo(-7.0, bodyTop + 8.4);
      ctx.quadraticCurveTo(-6.2, bodyTop + 2.0, -4.4, bodyTop - 0.3);
      ctx.lineTo(4.4, bodyTop - 0.3);
      ctx.quadraticCurveTo(6.2, bodyTop + 2.0, 7.0, bodyTop + 8.4);
      ctx.quadraticCurveTo(0, bodyTop + 10.6, -7.0, bodyTop + 8.4);
      ctx.closePath();
      ctx.fill();

      // 兜帽后垂 + 头部 + 微光眼眸
      ctx.fillStyle = mainCol;
      ctx.beginPath();
      ctx.moveTo(-face * 3.0, -36.2 - runBob);
      ctx.quadraticCurveTo(-face * 10.2, -31.8 - runBob, -face * 8.6, -24.2 - runBob);
      ctx.lineTo(-face * 2.0, -24.6 - runBob);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = mantleCol;
      ctx.beginPath();
      ctx.arc(0, -30 - runBob, 6.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = eyeCol;
      ctx.beginPath();
      ctx.arc(face * 2.6, -30.5 - runBob, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },

    drawForeground(renderer, ctx, time) {
      const g = renderer.game;
      ctx.save();
      this.stardust.forEach((s) => {
        ctx.fillStyle = g.worldBlend > 0.5 ? "rgba(210, 178, 255, 0.5)" : "rgba(245, 218, 156, 0.48)";
        ctx.beginPath();
        ctx.arc((((s.x - g.camera.x * 0.55) % g.width) + g.width) % g.width, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.strokeStyle = "rgba(6, 9, 20, 0.78)";
      ctx.lineWidth = 2.6;
      const wrap = g.width + 180;
      for (let i = 0; i < 12; i++) {
        const rx = (((i * 185 - g.camera.x * 1.18) % wrap) + wrap) % wrap - 90;
        const sway = Math.sin(time * 0.0019 + i) * 8;
        ctx.beginPath();
        ctx.moveTo(rx, g.height + 4);
        ctx.quadraticCurveTo(rx + sway * 0.5, g.height - 28, rx + sway, g.height - 52);
        ctx.stroke();
      }
      // 表/里世界翻转全屏镜面折射波（零 shadowBlur）
      if (this.flipWave) {
        const fw = this.flipWave;
        const t = clamp(fw.age / fw.duration, 0, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        const fade = t < 0.2 ? lerp(0.85, 1, t / 0.2) : Math.pow(1 - (t - 0.2) / 0.8, 1.5);
        const ox = fw.x - g.camera.x;
        const oy = fw.y - g.camera.y;
        const maxR = Math.hypot(g.width, g.height) * 1.15;
        const r = Math.max(0.5, 14 + ease * maxR);
        const rEcho = Math.max(0.5, r * 0.92);

        const bandCol = fw.toMirror
          ? `rgba(198, 157, 255, ${(0.14 * fade).toFixed(3)})`
          : `rgba(255, 226, 158, ${(0.14 * fade).toFixed(3)})`;
        const crispCol = fw.toMirror
          ? `rgba(142, 240, 255, ${(0.62 * fade).toFixed(3)})`
          : `rgba(255, 244, 214, ${(0.62 * fade).toFixed(3)})`;
        const echoCol = fw.toMirror
          ? `rgba(218, 184, 255, ${(0.34 * fade).toFixed(3)})`
          : `rgba(245, 184, 123, ${(0.34 * fade).toFixed(3)})`;

        ctx.strokeStyle = bandCol;
        ctx.lineWidth = lerp(42, 12, t);
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = crispCol;
        ctx.lineWidth = lerp(3.4, 1.0, t);
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = echoCol;
        ctx.lineWidth = lerp(2.0, 0.7, t);
        ctx.beginPath();
        ctx.arc(ox, oy, rEcho, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  NS.registerChapter(plugin);
})(window.MirrorStarlake);
