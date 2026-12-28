/* ============================================================================
   第一章插件 · 事业《逆流之塔》(js/chapters/ch1-tower.js)
   ----------------------------------------------------------------------------
   场景：暴雨工业高塔、巨型反旋铜齿轮、远景闪烁信号灯、湿滑钢桥水洼倒影
   深度机制：
   - 八方向【冲刺·破壁 (Shift/K/右键)】：50ms 顿帧 + 震屏 + 碎片爆裂；连破入心流残影态
   - 空中冲刺刷新晶核：连续 2~3 次空中变向冲刺接力
   - 0.6s 连锁塌陷铁板 + 重力泥潭（冲刺瞬间挣脱）
   - 第三幕高潮：暗潮上涨垂直竞速攀登，冲破塔顶乌云晶壁迎来晨光
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const DASH_SPEED = 760;
  const DASH_DURATION = 0.16;
  const HOMING_DASH_DURATION = 0.38;
  const DASH_BUFFER_TIME = 0.08;
  const LOCK_RANGE = 175;
  const CRYSTAL_BOUNCE_VY = -685;
  const CRUMBLE_DELAY = 0.6;
  const FLOW_CRUMBLE_DELAY = 0.95;
  const CRUMBLE_RESPAWN = 2.6;
  const CRYSTAL_RESPAWN = 2.1;

  const plugin = {
    id: "ch1",
    index: 0,
    themeColor: "#ff9b5e",
    vignetteColor: "rgba(5, 7, 16, 0.5)",
    touchConfig: { skill1: "冲刺", skill2: null, interact: "共鸣" },

    // 运行时状态
    dashTimer: 0,
    dashCooldown: 0,
    dashBuffer: 0,
    dashAvailable: true,
    dashDirX: 1,
    dashDirY: 0,
    lockedCrystal: null,
    homingTarget: null,
    flowCombo: 0,
    flowTimer: 0,
    afterimages: [],
    shatterDebris: [],
    _afterTick: 0,
    gearPhase: 0,
    dawnZoomTimer: 0,
    _mudSquishTimer: 0,
    rainDrops: Array.from({ length: 85 }, () => ({
      x: Math.random() * 1800,
      y: Math.random() * 900,
      len: 14 + Math.random() * 18,
      speed: 520 + Math.random() * 260
    })),
    gears: [
      { x: 320, y: 310, r: 155, teeth: 18, speed: 0.22 },
      { x: 640, y: 210, r: 112, teeth: 14, speed: -0.31 },
      { x: 1180, y: 330, r: 190, teeth: 22, speed: 0.16 },
      { x: 1740, y: 220, r: 130, teeth: 16, speed: -0.25 },
      { x: 2380, y: 290, r: 175, teeth: 20, speed: 0.19 }
    ],
    lightningAlpha: 0,
    _lightningTimer: 5.5,
    tideY: 740,
    tideStarted: false,
    _tideCurrentSpeed: 36,
    dawnBlend: 0,

    isFlowActive() {
      return this.flowCombo >= 2 && this.flowTimer > 0;
    },

    buildAct(actIndex) {
      /* ---------------- 第一幕：压重与破壁 ---------------- */
      if (actIndex === 0) {
        return {
          worldWidth: 3240,
          deathY: 640,
          camMaxY: 200,
          spawn: { x: 90, y: 490 },
          platforms: [
            { x: -100, y: 490, w: 690, h: 48, style: "steel" }, // 含泥潭体验区
            { x: 675, y: 455, w: 380, h: 42, style: "steel" }, // 破茧觉醒 + 第一堵晶壁
            // 0.6s 连锁塌陷铁板段
            { x: 1140, y: 420, w: 120, h: 18, style: "crumble" },
            { x: 1350, y: 390, w: 120, h: 18, style: "crumble" },
            { x: 1560, y: 365, w: 340, h: 40, style: "steel" }, // 检查点1 + 连破心流入门
            // 空中晶核首试（两段水平跃迁）
            { x: 2255, y: 345, w: 295, h: 42, style: "steel" },
            // 隐藏星屑1高台（借晶核右上冲刺）
            { x: 2090, y: 205, w: 130, h: 18, style: "steel" },
            // 终点平台 + 空间抉择 #1
            { x: 2635, y: 375, w: 540, h: 52, style: "steel" }
          ],
          mudZones: [
            { x: 240, y: 478, w: 220, h: 14 },
            { x: 1765, y: 353, w: 120, h: 14 }
          ],
          crackBarriers: [
            { id: "c1_w1", x: 940, y: 315, w: 30, h: 140, label: "改天再说", whisper: "天色还不够晴朗，等准备好了再走……" },
            { id: "c1_w2", x: 1730, y: 225, w: 28, h: 140, label: "漫长推演", whisper: "还没算清每一步，怎么敢直接迈出去……" },
            { id: "c1_w3", x: 2410, y: 205, w: 28, h: 140, label: "体面执念", whisper: "带着一身狼狈赴约，实在太难看了……" }
          ],
          dashCrystals: [
            { id: "c1_cry1", x: 2010, y: 310, active: true, respawn: 0 },
            { id: "c1_cry2", x: 2155, y: 255, active: true, respawn: 0 }
          ],
          checkpoints: [
            { id: "cp_ch1_1", x: 1620, y: 365, active: false, caption: "脱下紧绷的银甲后，靴底反而踩实了。" }
          ],
          shards: [
            { id: "ch1_s1", x: 2155, y: 162 }
          ],
          cocoonTriggers: [
            {
              skill: "dash",
              skillName: "冲刺 · 破壁",
              slots: ["skill1"],
              keyLabel: "Shift / K / 右键",
              prompt: "破茧觉醒 · 水平冲刺撞碎眼前铁壁",
              color: "#ff9b5e",
              x1: 790, x2: 938, y1: 320, y2: 470
            }
          ],
          storyNodes: [
            {
              id: "node_ch1_1",
              x: 2820,
              y: 375,
              color: "#ff9b5e",
              landmarkType: "ch1_clock",
              promptLabel: "长按 E 共鸣 · 停摆的钟塔碑",
              caption: "停摆的钟塔下，泡软的旧纸再也照不出远方的晴雨。",
              choiceId: "ch1_c1"
            }
          ],
          hints: [
            { x: 350, y: 446, text: "泥潭沉重" },
            { x: 1290, y: 355, text: "锈板摇摇欲坠" },
            { x: 1825, y: 325, text: "疾冲挣脱" },
            { x: 2085, y: 205, text: "借星核跃升" }
          ],
          portal: { x: 3090, y: 375, label: "升入中塔", color: "#ff9b5e" }
        };
      }

      /* ---------------- 第二幕：齿轮连跃 ---------------- */
      if (actIndex === 1) {
        return {
          worldWidth: 3440,
          deathY: 640,
          camMaxY: 200,
          spawn: { x: 90, y: 470 },
          platforms: [
            { x: -80, y: 470, w: 420, h: 46, style: "steel" },
            // 第一组：普通起跳即可自动锁定 2 颗晶核跨越巨轮沟壑
            { x: 820, y: 380, w: 260, h: 40, style: "steel" },
            // 泥潭 + 连锁塌陷逃逸段
            { x: 1170, y: 380, w: 260, h: 40, style: "steel" },
            { x: 1515, y: 360, w: 115, h: 18, style: "crumble" },
            { x: 1715, y: 340, w: 115, h: 18, style: "crumble" },
            { x: 1920, y: 350, w: 300, h: 42, style: "steel" }, // 检查点1
            // 第二组：3 颗晶核单键自动吸附接力走廊（高燃爽点！）
            { x: 2820, y: 255, w: 540, h: 48, style: "steel" }, // 抉择 + 出口
            // 隐藏星屑2（高空侧台，借晶核弹升轻松抵达）
            { x: 2540, y: 165, w: 135, h: 18, style: "steel" }
          ],
          mudZones: [
            { x: 1210, y: 368, w: 180, h: 14 }
          ],
          crackBarriers: [
            { id: "c2_w1", x: 960, y: 240, w: 28, h: 140, label: "押后的今天", whisper: "眼下只是过渡，等以后安稳了再好好过……" },
            { id: "c2_w2", x: 2890, y: 115, w: 28, h: 140, label: "空转的弦", whisper: "停下来就输了，把弦再绷紧一点……" }
          ],
          dashCrystals: [
            { id: "c2_cry1", x: 455, y: 410, active: true, respawn: 0 },
            { id: "c2_cry2", x: 635, y: 365, active: true, respawn: 0 },
            // 3 晶核单键自动吸附连冲
            { id: "c2_cry3", x: 2310, y: 295, active: true, respawn: 0 },
            { id: "c2_cry4", x: 2485, y: 235, active: true, respawn: 0 },
            { id: "c2_cry5", x: 2665, y: 245, active: true, respawn: 0 }
          ],
          checkpoints: [
            { id: "cp_ch1_2", x: 1980, y: 350, active: false, caption: "算不清远方的晴雨，就先走稳眼前这一步。" }
          ],
          shards: [
            { id: "ch1_s2", x: 2608, y: 122 }
          ],
          cocoonTriggers: [],
          storyNodes: [
            {
              id: "node_ch1_2",
              x: 3040,
              y: 255,
              color: "#ff9b5e",
              landmarkType: "ch1_lamp",
              promptLabel: "长按 E 共鸣 · 雨夜路灯亭",
              caption: "昏黄的路灯照着湿冷铁桥，紧绷的弦终于可以松开十秒。",
              choiceId: "ch1_c2"
            }
          ],
          hints: [
            { x: 545, y: 325, text: "借星核跃升" },
            { x: 1300, y: 332, text: "疾冲挣脱" },
            { x: 2495, y: 198, text: "顺势连跃" }
          ],
          portal: { x: 3260, y: 255, label: "奔向塔顶", color: "#ff9b5e" }
        };
      }

      /* ---------------- 第三幕：暗潮登顶（向右上方攀升的宽阔「阶梯破云长廊」） ---------------- */
      return {
        worldWidth: 3380,
        verticalCam: true,
        isTideAct: true,
        camMinX: -60,
        camMinY: -720,
        camMaxY: 220,
        spawn: { x: 110, y: 500 },
        tideStartY: 710,
        tideSpeed: 36,
        platforms: [
          // 初阶起势（y: 500 -> 220）
          { x: -80, y: 500, w: 460, h: 48, style: "steel" },
          { x: 440, y: 410, w: 155, h: 18, style: "crumble" },
          { x: 655, y: 315, w: 155, h: 18, style: "crumble" },
          { x: 870, y: 220, w: 300, h: 42, style: "steel" },
          // 中段落地平台（y: -140，泥潭 + 失控的未来 + 检查点 2）
          { x: 1710, y: -140, w: 400, h: 42, style: "steel" },
          // 隐藏星屑 3 偏高小台子（阶差 110px <= 115px，正常跳跃即可拿到）
          { x: 1995, y: -250, w: 115, h: 18, style: "steel" },
          // 终极破云冲顶（y: -140 -> -440）
          { x: 2165, y: -230, w: 135, h: 18, style: "crumble" },
          // 塔顶晨光平台
          { x: 2560, y: -440, w: 740, h: 48, style: "steel" }
        ],
        mudZones: [
          { x: 1775, y: -152, w: 115, h: 14 }
        ],
        crackBarriers: [
          { id: "c3_w1", x: 965, y: 80, w: 28, h: 140, label: "失控恐慌", whisper: "一切都偏离图纸了，退潮前根本来不及……" },
          { id: "c3_w2", x: 1935, y: -280, w: 28, h: 140, label: "未定明天", whisper: "太阳金轮已停，谁来保证下一个晴天……" },
          { id: "c3_summit", x: 2780, y: -620, w: 46, h: 180, label: "旧日阴云", isSummit: true, whisper: "既然结局注定无常，推开这片云又有什么用……" }
        ],
        dashCrystals: [
          // 中段连续 3 颗斜向上自动锁定晶核（末颗略高于 -140 平台，弹起自然落台）
          { id: "c3_cry1", x: 1270, y: 95, active: true, respawn: 0 },
          { id: "c3_cry2", x: 1440, y: -20, active: true, respawn: 0 },
          { id: "c3_cry3", x: 1615, y: -145, active: true, respawn: 0 },
          // 冲顶 2 颗斜上自动吸附晶核（末颗略高于 -440 塔顶平台，弹升即稳稳踏上）
          { id: "c3_cry4", x: 2360, y: -330, active: true, respawn: 0 },
          { id: "c3_cry5", x: 2505, y: -455, active: true, respawn: 0 }
        ],
        checkpoints: [
          { id: "cp_ch1_3a", x: 1090, y: 220, active: false, caption: "潮水在身后涨着，别回头，盯紧眼前的光。" },
          { id: "cp_ch1_3b", x: 2045, y: -140, active: false, caption: "不必等一切安顿妥当，此刻就能往前迈。" }
        ],
        shards: [
          { id: "ch1_s3", x: 2052, y: -292 }
        ],
        cocoonTriggers: [],
        storyNodes: [],
        hints: [
          { x: 290, y: 446, text: "向塔顶攀升" },
          { x: 1445, y: -55, text: "顺势连跃" },
          { x: 1832, y: -182, text: "疾冲挣脱" },
          { x: 2803, y: -655, text: "冲破乌云" }
        ],
        portal: { x: 3160, y: -440, label: "迈入同频之海", color: "#ffd88e", hiddenUntilReady: true, ready: false }
      };
    },

    onActLoad(engine, level) {
      this.dashTimer = 0;
      this.dashCooldown = 0;
      this.dashBuffer = 0;
      this.dashAvailable = true;
      this.lockedCrystal = null;
      this.homingTarget = null;
      this.shatterDebris = [];
      this.flowCombo = 0;
      this.flowTimer = 0;
      this.afterimages = [];
      this.tideY = level.tideStartY || 740;
      this.tideStarted = false;
      this._tideCurrentSpeed = level.tideSpeed || 36;
      this.dawnBlend = 0;
      this.dawnZoomTimer = 0;
      this._mudSquishTimer = 0;

      // 保证幕二/三直接试玩时冲刺已可用
      if (engine.currentAct >= 1) engine.saveData.unlockedSkills.dash = true;

      // 初始化塌陷铁板与晶壁状态
      (level.platforms || []).forEach((pl) => {
        if (pl.style === "crumble") {
          pl.crumbleState = "solid"; // solid | shaking | broken
          pl.timer = 0;
          pl.broken = false;
          pl.flowStabilized = false;
        }
      });
      (level.crackBarriers || []).forEach((b) => {
        b.broken = false;
        b._whispered = false;
        b._bumpFlash = 0;
      });
    },

    onRespawn(engine) {
      this.dashTimer = 0;
      this.dashBuffer = 0;
      this.dashAvailable = true;
      this.lockedCrystal = null;
      this.homingTarget = null;
      this.shatterDebris = [];
      this.dashCooldown = 0;
      this.afterimages = [];
      this.flowCombo = 0;
      this.flowTimer = 0;
      if (engine && typeof engine.updateHUD === "function") engine.updateHUD();
      (engine.level.platforms || []).forEach((pl) => {
        if (pl.style === "crumble") {
          pl.crumbleState = "solid";
          pl.timer = 0;
          pl.broken = false;
          pl.flowStabilized = false;
        }
      });
      (engine.level.dashCrystals || []).forEach((c) => {
        c.active = true;
        c.respawn = 0;
      });
      if (engine.level.isTideAct) {
        const cp = engine.activeCheckpoint || engine.level.spawn;
        this.tideY = cp.y + 290;
        this.tideStarted = cp.x > 360;
        this._tideCurrentSpeed = engine.level.tideSpeed || 36;
      }
    },

    onSkillAction(engine, slot, isDown) {
      if (slot !== "skill1" || !isDown) return;
      if (!engine.saveData.unlockedSkills.dash) return;
      // 0.08s 冲刺输入缓冲，防止落地瞬间或冷却尾帧吃键
      this.dashBuffer = DASH_BUFFER_TIME;
      this._tryExecuteDash(engine);
    },

    _findLockedCrystal(engine, p) {
      let best = null;
      let bestScore = Infinity;
      const dir = (engine.keys.right ? 1 : 0) - (engine.keys.left ? 1 : 0) || p.facing || 1;
      (engine.level.dashCrystals || []).forEach((c) => {
        if (!c.active) return;
        const dx = c.x - p.x;
        const dy = c.y - (p.y - 20);
        const d = Math.hypot(dx, dy);
        if (d >= LOCK_RANGE) return;
        // 严格限定前方或斜上方弧区：拒绝身后与正脚底，同时保留前方连冲弹升弧顶锁星顺畅度
        if (dx * dir < -18) return;
        if (dy > 175 || (dy > 95 && Math.abs(dx) < dy * 0.55)) return;
        const score = d + (dy < 16 ? -18 : 0);
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      });
      return best;
    },

    _isInMud(lvl, p) {
      return (lvl.mudZones || []).some(
        (m) => p.x > m.x && p.x < m.x + m.w && p.y > m.y - 8 && p.y < m.y + m.h + 10
      );
    },

    _tryExecuteDash(engine) {
      if (this.dashTimer > 0 || this.dashCooldown > 0) return false;
      if (!this.dashAvailable && !engine.player.grounded) return false;

      const p = engine.player;
      const wasInMud = this._isInMud(engine.level, p);
      const target = this.lockedCrystal && this.lockedCrystal.active
        ? this.lockedCrystal
        : this._findLockedCrystal(engine, p);

      if (target) {
        // 单键自动吸附冲刺：朝锁定晶核直线疾掠
        const dx = target.x - p.x;
        const dy = target.y - (p.y - 20);
        const len = Math.hypot(dx, dy) || 1;
        this.dashDirX = dx / len;
        this.dashDirY = dy / len;
        this.homingTarget = target;
        this.dashTimer = HOMING_DASH_DURATION;
        p.facing = dx >= 0 ? 1 : -1;
      } else {
        // 纯水平冲刺：彻底移除 W/S/上/下 对冲刺方向的影响
        let dx = (engine.keys.right ? 1 : 0) - (engine.keys.left ? 1 : 0);
        if (dx === 0) dx = p.facing || 1;
        this.dashDirX = dx;
        this.dashDirY = 0;
        this.homingTarget = null;
        this.dashTimer = DASH_DURATION;
        p.facing = dx > 0 ? 1 : -1;
      }

      this.dashCooldown = 0.2;
      this.dashBuffer = 0;
      this.dashAvailable = false;

      p.vx = this.dashDirX * DASH_SPEED;
      p.vy = this.dashDirY * DASH_SPEED;
      p.grounded = false;
      p.standingPlatform = null;
      p.scaleX = Math.abs(this.dashDirX) > Math.abs(this.dashDirY) ? 1.32 : 0.78;
      p.scaleY = Math.abs(this.dashDirX) > Math.abs(this.dashDirY) ? 0.74 : 1.3;

      engine.sound.playDash();
      engine.triggerShake(3.2, 0.14);
      engine.spawnParticles(p.x, p.y - 18, 12, target ? "#7be0e8" : this.isFlowActive() ? "#ff9b5e" : "#ffd28c", 4.4, 0.42);
      if (wasInMud) {
        for (let i = 0; i < 14; i++) {
          engine.particles.push({
            x: p.x + (Math.random() - 0.5) * 18,
            y: p.y - 4 - Math.random() * 10,
            vx: -this.dashDirX * (60 + Math.random() * 110) + (Math.random() - 0.5) * 70,
            vy: -(70 + Math.random() * 130),
            size: 2.2 + Math.random() * 2.4,
            color: i % 2 === 0 ? "#5c3d68" : "#3e2648",
            life: 0.42 + Math.random() * 0.22,
            maxLife: 0.64,
            noGravity: false
          });
        }
      }
      return true;
    },

    updateAmbientVisuals(engine, rawDt) {
      this.gearPhase += rawDt * (1 - this.dawnBlend);
    },

    update(engine, dt, rawDt) {
      const p = engine.player;
      const lvl = engine.level;

      this.gearPhase += rawDt * (1 - this.dawnBlend);
      if (this.dawnZoomTimer > 0) this.dawnZoomTimer = Math.max(0, this.dawnZoomTimer - rawDt);

      if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
      if (this.dashBuffer > 0) this.dashBuffer = Math.max(0, this.dashBuffer - rawDt);
      if (this.flowTimer > 0) {
        this.flowTimer = Math.max(0, this.flowTimer - dt);
        if (this.flowTimer <= 0) {
          this.flowCombo = 0;
          engine.updateHUD();
        }
      }

      // 更新 240px 内自动锁定晶核
      this.lockedCrystal = engine.saveData.unlockedSkills.dash ? this._findLockedCrystal(engine, p) : null;

      // 落地即恢复空中冲刺，并消费冲刺输入缓冲
      if (p.grounded && this.dashTimer <= 0) this.dashAvailable = true;
      if (this.dashBuffer > 0 && engine.saveData.unlockedSkills.dash) {
        this._tryExecuteDash(engine);
      }

      // 偶发远雷闪光
      if (this.dawnBlend < 0.2) {
        this._lightningTimer -= rawDt;
        if (this._lightningTimer <= 0) {
          this._lightningTimer = 4.5 + Math.random() * 5.5;
          this.lightningAlpha = 0.26;
        }
      }
      if (this.lightningAlpha > 0) this.lightningAlpha = Math.max(0, this.lightningAlpha - rawDt * 1.1);

      // 残影衰减
      for (let i = this.afterimages.length - 1; i >= 0; i--) {
        this.afterimages[i].alpha -= rawDt * 2.8;
        if (this.afterimages[i].alpha <= 0) this.afterimages.splice(i, 1);
      }

      // 冲刺态物理接管（若为晶核吸附则持续修正追踪方向，保证必中）
      const isDashing = this.dashTimer > 0;
      if (isDashing) {
        if (this.homingTarget && this.homingTarget.active) {
          const hdx = this.homingTarget.x - p.x;
          const hdy = this.homingTarget.y - (p.y - 20);
          const hlen = Math.hypot(hdx, hdy) || 1;
          this.dashDirX = hdx / hlen;
          this.dashDirY = hdy / hlen;
        }
        this.dashTimer -= dt;
        p.vx = this.dashDirX * DASH_SPEED;
        p.vy = this.dashDirY * DASH_SPEED;
        this._afterTick++;
        if (this._afterTick % 2 === 0) {
          this.afterimages.push({
            x: p.x,
            y: p.y,
            vx: p.vx,
            vy: p.vy,
            facing: p.facing,
            grounded: p.grounded,
            runCycle: p.runCycle,
            alpha: 0.52,
            color: this.homingTarget ? "#7be0e8" : this.isFlowActive() ? "#ff7a45" : "#ffd28c"
          });
        }
        if (this.dashTimer <= 0) {
          // 丝滑惯性衰减：水平保留 0.68，向上冲刺结束保留 0.55，避免铅块下坠
          p.vx *= 0.68;
          p.vy *= this.dashDirY < 0 ? 0.55 : 0.45;
          this.homingTarget = null;
        }
      } else if (this.isFlowActive() && Math.abs(p.vx) > 120) {
        this._afterTick++;
        if (this._afterTick % 4 === 0) {
          this.afterimages.push({
            x: p.x,
            y: p.y,
            vx: p.vx,
            vy: p.vy,
            facing: p.facing,
            grounded: p.grounded,
            runCycle: p.runCycle,
            alpha: 0.32,
            color: "#ff9b5e"
          });
        }
      }

      // 0.6s 连锁塌陷铁板更新（心流余烬可稳固延长至 0.95s）
      (lvl.platforms || []).forEach((pl) => {
        if (pl.style !== "crumble") return;
        if (pl.crumbleState === "shaking") {
          pl.timer += dt;
          const delay = pl.flowStabilized ? FLOW_CRUMBLE_DELAY : CRUMBLE_DELAY;
          if (Math.random() < 0.32) {
            engine.spawnParticles(pl.x + Math.random() * pl.w, pl.y + 8, 1, pl.flowStabilized ? "#ffcb78" : "#ffae66", 1.8, 0.32);
          }
          if (pl.timer >= delay) {
            pl.crumbleState = "broken";
            pl.broken = true;
            pl.timer = 0;
            pl.flowStabilized = false;
            engine.sound.playPlateCrumble();
            engine.spawnParticles(pl.x + pl.w / 2, pl.y + 8, 14, "#7d889e", 3.4, 0.55);
          }
        } else if (pl.crumbleState === "broken") {
          pl.timer += dt;
          if (pl.timer >= CRUMBLE_RESPAWN) {
            pl.crumbleState = "solid";
            pl.broken = false;
            pl.flowStabilized = false;
            pl.timer = 0;
          }
        }
      });

      // 空中冲刺刷新晶核（撞碎自动触发 40ms 顿帧 + 刷新冲刺 + 干脆向上弹升）
      (lvl.dashCrystals || []).forEach((c) => {
        if (!c.active) {
          c.respawn -= dt;
          if (c.respawn <= 0) c.active = true;
          return;
        }
        if (Math.hypot(p.x - c.x, p.y - 20 - c.y) < 38) {
          c.active = false;
          c.respawn = CRYSTAL_RESPAWN;
          this.dashAvailable = true;
          this.dashCooldown = 0;
          this.dashTimer = 0;
          this.homingTarget = null;
          // 轻柔校正身位并保留充裕水平前冲，便于稳稳落上目标平台
          p.y = Math.min(p.y, c.y + 14);
          p.vy = CRYSTAL_BOUNCE_VY;
          let nextVx = clamp(p.vx * 0.68, -280, 280);
          if (engine.keys.right) nextVx = Math.max(nextVx, 210);
          else if (engine.keys.left) nextVx = Math.min(nextVx, -210);
          p.vx = nextVx;
          p.grounded = false;
          p.scaleX = 0.8;
          p.scaleY = 1.24;
          this.flowCombo = Math.min(5, this.flowCombo + 1);
          this.flowTimer = 4.2;
          engine.hitstopTimer = 0.04;
          engine.sound.playCrystalRefresh();
          engine.spawnParticles(c.x, c.y, 26, "#7be0e8", 5.0, 0.7);
          engine.ripples.push({ x: c.x, y: c.y, r: 10, alpha: 0.9, color: "#7be0e8", lineWidth: 3 });
          engine.updateHUD();
        }
      });

      // 重力泥潭检测（冲刺可挣脱 + 行走节拍泥泞音）
      const inMud = !isDashing && this._isInMud(lvl, p);
      if (inMud && p.grounded && Math.abs(p.vx) > 25) {
        this._mudSquishTimer -= dt;
        if (this._mudSquishTimer <= 0) {
          this._mudSquishTimer = 0.34;
          if (engine.sound && typeof engine.sound.playMudSquish === "function") {
            engine.sound.playMudSquish();
          }
        }
      } else {
        this._mudSquishTimer = 0.08;
      }

      // 晶壁撞击震闪与多边形铁屑碎片物理
      (lvl.crackBarriers || []).forEach((b) => {
        if (b._bumpFlash > 0) b._bumpFlash = Math.max(0, b._bumpFlash - rawDt);
      });
      for (let i = this.shatterDebris.length - 1; i >= 0; i--) {
        const d = this.shatterDebris[i];
        d.x += d.vx * rawDt;
        d.y += d.vy * rawDt;
        d.vy += 680 * rawDt;
        d.rot += d.vrot * rawDt;
        d.life -= rawDt;
        if (d.life <= 0) this.shatterDebris.splice(i, 1);
      }

      // 第三幕暗潮：自适应弹性追逐（远离提速至 92 px/s 紧迫追近，贴近回落至 34 px/s 防突发秒杀）
      let tideIntensity = 0;
      if (lvl.isTideAct) {
        if (p.x > 360) this.tideStarted = true;
        const dist = this.tideY - p.y;
        if (this.tideStarted && this.dawnBlend < 0.3) {
          const targetSpeed = dist > 270
            ? 92
            : dist < 130
            ? 34
            : lerp(34, 92, (dist - 130) / 140);
          this._tideCurrentSpeed = lerp(this._tideCurrentSpeed || 36, targetSpeed, Math.min(1, rawDt * 3.5));
          this.tideY -= this._tideCurrentSpeed * dt;
        }
        tideIntensity = clamp(1 - dist / 420, 0, 1);
        if (lvl.portal && lvl.portal.ready) {
          this.dawnBlend = lerp(this.dawnBlend, 1, rawDt * 1.4);
          tideIntensity = 0;
        }
      }

      const flowBoost = this.isFlowActive() ? 1.12 : 1.0;

      return {
        overridePhysics: isDashing,
        speedMult: inMud ? 0.42 : flowBoost,
        jumpMult: inMud ? 0.56 : 1.0,
        deathY: lvl.isTideAct ? this.tideY + 14 : lvl.deathY,
        tideIntensity,
        dawnBlend: this.dawnBlend,
        targetZoom: this.dawnZoomTimer > 0 ? 0.86 : null
      };
    },

    onLand(engine, plat) {
      if (plat.style === "crumble" && plat.crumbleState === "solid") {
        plat.crumbleState = "shaking";
        plat.flowStabilized = this.isFlowActive();
        plat.timer = 0;
      }
    },

    postUpdate(engine) {
      const p = engine.player;
      if (p.grounded && p.standingPlatform && p.standingPlatform.style === "crumble" && p.standingPlatform.crumbleState === "solid") {
        p.standingPlatform.crumbleState = "shaking";
        p.standingPlatform.flowStabilized = this.isFlowActive();
        p.standingPlatform.timer = 0;
      }
    },

    resolveCollisionsX(engine, p) {
      const lvl = engine.level;
      const flowDash = this.dashTimer > 0 && this.isFlowActive();
      const leadL = flowDash && (p.vx < 0 || this.dashDirX < 0) ? 14 : 0;
      const leadR = flowDash && (p.vx > 0 || this.dashDirX > 0) ? 14 : 0;
      (lvl.crackBarriers || []).forEach((b) => {
        if (b.broken) return;
        const overlap =
          p.x + p.w / 2 + leadR > b.x &&
          p.x - p.w / 2 - leadL < b.x + b.w &&
          p.y > b.y &&
          p.y - p.h < b.y + b.h;
        if (!overlap) return;

        if (this.dashTimer > 0) {
          // 破壁！50ms 爽感顿帧 + 震屏 + 心流叠层 + 多边形铁屑碎块爆散
          b.broken = true;
          this.dashAvailable = true;
          this.flowCombo = Math.min(5, this.flowCombo + 1);
          this.flowTimer = 5.2;
          engine.hitstopTimer = 0.05;
          engine.triggerShake(b.isSummit ? 8 : 5.2, b.isSummit ? 0.5 : 0.24);
          engine.sound.playWallShatter();
          const cx = b.x + b.w / 2;
          const cy = b.y + b.h / 2;
          const dir = Math.sign(p.vx || p.facing) || 1;
          const debrisCount = b.isSummit ? 16 : 12;
          for (let i = 0; i < debrisCount; i++) {
            const life = 0.68 + Math.random() * 0.45;
            this.shatterDebris.push({
              x: cx + (Math.random() - 0.5) * b.w * 0.9,
              y: b.y + Math.random() * b.h,
              vx: dir * (110 + Math.random() * 210) + (Math.random() - 0.5) * 90,
              vy: -110 - Math.random() * 220,
              w: 6 + Math.random() * 10,
              h: 4 + Math.random() * 9,
              rot: Math.random() * Math.PI * 2,
              vrot: (Math.random() - 0.5) * 11,
              life,
              maxLife: life,
              color: b.isSummit
                ? (i % 3 === 0 ? "#ffd98c" : i % 2 === 0 ? "#38445c" : "#1f2536")
                : (i % 3 === 0 ? "#68423a" : i % 2 === 0 ? "#2d2834" : "#1a1822"),
              rim: b.isSummit ? "rgba(255, 224, 146, 0.8)" : "rgba(255, 142, 92, 0.72)"
            });
          }
          engine.spawnParticles(cx, cy, b.isSummit ? 65 : 32, b.isSummit ? "#ffd88e" : "#ff8b5e", 6.2, 0.9);
          engine.ripples.push({ x: cx, y: cy, r: 16, alpha: 1, color: b.isSummit ? "#ffd88e" : "#ff9b5e", lineWidth: 4 });
          if (flowDash) {
            engine.ripples.push({ x: cx, y: cy, r: 22, alpha: 0.92, color: "#ffd28c", lineWidth: 5.2 });
            engine.spawnParticles(cx, cy, 14, "#ffae6b", 7.0, 0.68, true);
          }
          if (b.isSummit && lvl.portal) {
            lvl.portal.ready = true;
            this.dawnZoomTimer = 2.4;
            engine.triggerSlowMo(0.5, 0.28);
            if (engine.diegetic && typeof engine.diegetic.spawnSkyCaption === "function") {
              engine.diegetic.spawnSkyCaption("✦ 乌云碎裂，久违的晨光落在肩头。", 6.8, "#ffe4ad");
            }
            engine.sound.playHarmonyAwaken();
          }
          engine.wakeHUD();
          engine.updateHUD();
        } else {
          if (p.vx > 0) p.x = b.x - p.w / 2;
          else if (p.vx < 0) p.x = b.x + b.w + p.w / 2;
          if (Math.abs(p.vx) > 90 && engine.bumpCooldown <= 0) {
            engine.bumpCooldown = 0.4;
            b._bumpFlash = 0.24;
            engine.sound.playBarrierBump();
            engine.triggerShake(2.6, 0.14);
            engine.spawnParticles(p.vx > 0 ? b.x : b.x + b.w, clamp(p.y - 20, b.y + 12, b.y + b.h - 12), 4, "#ffb882", 2.4, 0.42);
          }
          p.vx = 0;
        }
      });
    },

    getHudBadges(engine) {
      if (!engine.saveData.unlockedSkills.dash) return { primary: null, secondary: null };
      return {
        primary: {
          dot: this.isFlowActive() ? "ember" : "",
          text: this.isFlowActive() ? `心流破壁 ×${this.flowCombo}` : this.dashAvailable ? "冲刺就绪" : "冲刺冷却"
        },
        secondary: engine.level.isTideAct
          ? { dot: "rose", text: `暗潮距离 ${Math.max(0, Math.round(this.tideY - engine.player.y))}` }
          : null
      };
    },

    /* ================= 三幕上楼空间演进 · 2D 动漫/手绘工业高塔背景 ================= */
    drawBackground(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;
      const dawn = this.dawnBlend;
      const act = g.currentAct;

      // 天空 / 内壁基底随幕次演进
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      if (act === 0) {
        skyGrad.addColorStop(0, "#101726");
        skyGrad.addColorStop(0.55, "#192238");
        skyGrad.addColorStop(1, "#121826");
      } else if (act === 1) {
        skyGrad.addColorStop(0, "#11192e");
        skyGrad.addColorStop(0.6, "#1f2a42");
        skyGrad.addColorStop(1, "#141a2b");
      } else {
        skyGrad.addColorStop(0, dawn > 0.05 ? "#2e3660" : "#121b33");
        skyGrad.addColorStop(0.58, dawn > 0.05 ? "#8b5d5a" : "#22304c");
        skyGrad.addColorStop(1, dawn > 0.05 ? "#f0ae6b" : "#182238");
      }
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // 可选绘本视差背景贴图热替换（幕三登高增极轻纵向视差，全屏铺满消除顶缝）
      if (NS.AssetLoader && typeof NS.AssetLoader.drawParallaxLayer === "function") {
        const vertShift = g.level && g.level.verticalCam ? clamp(-g.camera.y * 0.05, -28, 36) : 0;
        const usedFar = NS.AssetLoader.drawParallaxLayer(ctx, "ch1_far", g.camera.x, w, h, 0.12, 1.0, 0.95, vertShift);
        const usedMid = NS.AssetLoader.drawParallaxLayer(ctx, "ch1_mid", g.camera.x, w, h, 0.32, 1.0, 0.95);
        if (usedFar || usedMid) {
          // 冷雨夜对比度薄纱，随破晓 dawnBlend 柔散
          const nightAlpha = lerp(act === 0 ? 0.38 : 0.30, 0.06, dawn);
          ctx.fillStyle = `rgba(10, 16, 30, ${nightAlpha.toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);

          // 按幕次叠回克制中景空间层次（三幕爬塔体验各具气质，零 shadowBlur）
          if (act === 0) {
            const archSpan = 300;
            const off = ((g.camera.x * 0.22) % archSpan + archSpan) % archSpan;
            ctx.save();
            for (let x = -archSpan; x < w + archSpan; x += archSpan) {
              const ax = x - off;
              ctx.fillStyle = "rgba(14, 19, 34, 0.28)";
              ctx.fillRect(ax, 0, 26, h);
              ctx.strokeStyle = "rgba(22, 30, 50, 0.24)";
              ctx.lineWidth = 7;
              ctx.beginPath();
              ctx.arc(ax + archSpan * 0.5 + 13, h * 0.36, archSpan * 0.36, Math.PI, 0);
              ctx.stroke();
              const sway = Math.sin(time * 0.0014 + ax * 0.02) * 4;
              const lx = ax + archSpan * 0.5 + 13 + sway;
              const ly = h * 0.22;
              ctx.strokeStyle = "rgba(18, 24, 38, 0.45)";
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.moveTo(ax + archSpan * 0.5 + 13, 0);
              ctx.lineTo(lx, ly);
              ctx.stroke();
              const lg = ctx.createRadialGradient(lx, ly + 6, 2, lx, ly + 6, 68);
              lg.addColorStop(0, "rgba(255, 210, 138, 0.34)");
              lg.addColorStop(1, "rgba(255, 168, 92, 0)");
              ctx.fillStyle = lg;
              ctx.beginPath();
              ctx.arc(lx, ly + 6, 68, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = "#ffe6b0";
              ctx.beginPath();
              ctx.arc(lx, ly + 5, 2.8, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          } else if (act === 1) {
            ctx.save();
            this.gears.forEach((gr, idx) => {
              const gx = (((gr.x - g.camera.x * 0.2) % (w + 680)) + (w + 680)) % (w + 680) - 240;
              const gy = gr.y - g.camera.y * 0.08 + (idx % 2 === 0 ? 34 : -18);
              this._drawGear(ctx, gx, gy, gr.r, gr.teeth, this.gearPhase * gr.speed, "rgba(176, 122, 78, 0.16)");
            });
            ctx.restore();
          } else {
            ctx.save();
            const cOff = ((g.camera.x * 0.14 + time * 0.016) % 240 + 240) % 240;
            ctx.fillStyle = dawn > 0.25 ? "rgba(255, 216, 168, 0.16)" : "rgba(170, 194, 224, 0.12)";
            for (let x = -240; x <= w + 240; x += 180) {
              ctx.beginPath();
              ctx.ellipse(x - cOff, h * 0.78 + Math.sin(x * 0.02) * 14, 150, 38, 0, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }

          // 破云见晓：整幅水彩画动态叠加暖金晨光洗色 + 斜射体积光柱
          if (dawn > 0.02) {
            const dg = ctx.createLinearGradient(0, 0, 0, h);
            dg.addColorStop(0, `rgba(255, 224, 158, ${(dawn * 0.14).toFixed(3)})`);
            dg.addColorStop(0.55, `rgba(255, 186, 118, ${(dawn * 0.24).toFixed(3)})`);
            dg.addColorStop(1, `rgba(248, 174, 108, ${(dawn * 0.30).toFixed(3)})`);
            ctx.fillStyle = dg;
            ctx.fillRect(0, 0, w, h);

            ctx.save();
            for (let i = 0; i < 4; i++) {
              const bx = w * (0.18 + i * 0.22);
              const rg = ctx.createLinearGradient(bx, 0, bx - 120, h);
              rg.addColorStop(0, `rgba(255, 240, 196, ${(dawn * 0.18).toFixed(3)})`);
              rg.addColorStop(1, "rgba(255, 212, 140, 0)");
              ctx.fillStyle = rg;
              ctx.beginPath();
              ctx.moveTo(bx - 36, 0);
              ctx.lineTo(bx + 54, 0);
              ctx.lineTo(bx - 64, h);
              ctx.lineTo(bx - 190, h);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
          }

          if (this.lightningAlpha > 0.01) {
            ctx.fillStyle = `rgba(214, 232, 255, ${this.lightningAlpha * 0.72})`;
            ctx.fillRect(0, 0, w, h);
          }
          return;
        }
      }

      if (this.lightningAlpha > 0.01) {
        ctx.fillStyle = `rgba(214, 232, 255, ${this.lightningAlpha * 0.72})`;
        ctx.fillRect(0, 0, w, h);
      }

      if (act === 0) {
        // 幕一：塔基底层大厅 —— 潮湿砖石拱墙 + 深井铁管 + 螺旋钢梯剪影 + 昏黄工业吊灯
        const archSpan = 260;
        const off = ((g.camera.x * 0.18) % archSpan + archSpan) % archSpan;
        ctx.save();
        for (let x = -archSpan; x < w + archSpan; x += archSpan) {
          const ax = x - off;
          // 砖石立柱
          ctx.fillStyle = "rgba(22, 30, 48, 0.85)";
          ctx.strokeStyle = "rgba(8, 12, 22, 0.72)";
          ctx.lineWidth = 1.6;
          ctx.fillRect(ax, 0, 34, h);
          ctx.strokeRect(ax, 0, 34, h);
          // 砖缝
          ctx.strokeStyle = "rgba(10, 14, 24, 0.45)";
          ctx.lineWidth = 1;
          for (let by = 24; by < h; by += 26) {
            ctx.beginPath();
            ctx.moveTo(ax, by);
            ctx.lineTo(ax + 34, by);
            ctx.stroke();
          }
          // 拱门
          ctx.strokeStyle = "rgba(38, 50, 74, 0.72)";
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.arc(ax + archSpan * 0.5 + 17, h * 0.34, archSpan * 0.36, Math.PI, 0);
          ctx.stroke();

          // 昏黄摇曳工业吊灯
          const sway = Math.sin(time * 0.0014 + ax * 0.02) * 5;
          const lx = ax + archSpan * 0.5 + 17 + sway;
          const ly = h * 0.24;
          ctx.strokeStyle = "rgba(14, 18, 28, 0.9)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ax + archSpan * 0.5 + 17, 0);
          ctx.lineTo(lx, ly);
          ctx.stroke();
          const lg = ctx.createRadialGradient(lx, ly + 8, 2, lx, ly + 8, 86);
          lg.addColorStop(0, "rgba(255, 206, 132, 0.38)");
          lg.addColorStop(1, "rgba(255, 168, 92, 0)");
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.arc(lx, ly + 8, 86, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#2d3344";
          ctx.beginPath();
          ctx.moveTo(lx - 13, ly + 6);
          ctx.lineTo(lx - 6, ly - 2);
          ctx.lineTo(lx + 6, ly - 2);
          ctx.lineTo(lx + 13, ly + 6);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#ffe2a2";
          ctx.beginPath();
          ctx.arc(lx, ly + 7, 3.6, 0, Math.PI * 2);
          ctx.fill();
        }
        // 背景向上延伸的螺旋钢梯剪影
        const stairX = (((560 - g.camera.x * 0.12) % (w + 480)) + (w + 480)) % (w + 480) - 180;
        ctx.fillStyle = "rgba(11, 16, 28, 0.58)";
        ctx.fillRect(stairX - 8, 0, 16, h);
        for (let sy = h; sy > -20; sy -= 24) {
          const swing = Math.sin(sy * 0.045) * 44;
          ctx.fillStyle = swing >= 0 ? "rgba(38, 48, 68, 0.62)" : "rgba(22, 30, 46, 0.48)";
          ctx.fillRect(stairX + Math.min(0, swing), sy, Math.abs(swing) + 12, 6);
        }
        ctx.restore();
      } else if (act === 1) {
        // 幕二：中塔钟楼齿轮回廊 —— 高挑哥特雨窗 + 巨型铜齿轮 + 交错廊桥
        const winSpan = 340;
        const off = ((g.camera.x * 0.14) % winSpan + winSpan) % winSpan;
        ctx.save();
        for (let x = -winSpan; x < w + winSpan; x += winSpan) {
          const wx = x - off + 80;
          const wy = h * 0.14;
          const ww = 126;
          const wh = h * 0.64;
          // 窗外风暴天色
          const wg = ctx.createLinearGradient(wx, wy, wx, wy + wh);
          wg.addColorStop(0, this.lightningAlpha > 0.04 ? "rgba(180, 210, 255, 0.36)" : "rgba(34, 52, 84, 0.55)");
          wg.addColorStop(1, "rgba(18, 28, 48, 0.3)");
          ctx.fillStyle = wg;
          ctx.strokeStyle = "#0e1526";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(wx, wy + wh);
          ctx.lineTo(wx, wy + 70);
          ctx.quadraticCurveTo(wx, wy, wx + ww / 2, wy - 12);
          ctx.quadraticCurveTo(wx + ww, wy, wx + ww, wy + 70);
          ctx.lineTo(wx + ww, wy + wh);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // 哥特窗棂
          ctx.strokeStyle = "rgba(18, 26, 44, 0.85)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(wx + ww / 2, wy - 10);
          ctx.lineTo(wx + ww / 2, wy + wh);
          for (let ry = wy + 90; ry < wy + wh; ry += 75) {
            ctx.moveTo(wx, ry);
            ctx.lineTo(wx + ww, ry);
          }
          ctx.stroke();
        }
        // 巨型运转铜齿轮群（累加相位驱动，破晓时真实减速停摆）
        this.gears.forEach((gr, idx) => {
          const gx = (((gr.x - g.camera.x * 0.2) % (w + 680)) + (w + 680)) % (w + 680) - 240;
          const gy = gr.y - g.camera.y * 0.08 + (idx % 2 === 0 ? 40 : -20);
          this._drawGear(ctx, gx, gy, gr.r, gr.teeth, this.gearPhase * gr.speed, "rgba(154, 102, 68, 0.32)");
        });
        ctx.restore();
      } else {
        // 幕三：露天云端外墙 —— 减速停摆远轮 + 破晓晨光体积光柱 + 翻涌云海
        ctx.save();
        if (dawn > 0.03) {
          const sunGlow = ctx.createRadialGradient(w * 0.72, h * 0.44, 14, w * 0.72, h * 0.44, w * 0.56);
          sunGlow.addColorStop(0, `rgba(255, 240, 186, ${(dawn * 0.72).toFixed(3)})`);
          sunGlow.addColorStop(0.45, `rgba(255, 168, 96, ${(dawn * 0.36).toFixed(3)})`);
          sunGlow.addColorStop(1, "rgba(255, 140, 80, 0)");
          ctx.fillStyle = sunGlow;
          ctx.fillRect(0, 0, w, h);

          // 3 道斜照柔和体积晨光柱
          [0.52, 0.70, 0.86].forEach((bxFrac, bi) => {
            const topX = w * bxFrac + 80;
            const beamW = 90 + bi * 26;
            const beamGrad = ctx.createLinearGradient(topX, 0, topX - 240, h);
            beamGrad.addColorStop(0, `rgba(255, 238, 186, ${(dawn * (0.20 - bi * 0.025)).toFixed(3)})`);
            beamGrad.addColorStop(0.6, `rgba(255, 206, 134, ${(dawn * 0.08).toFixed(3)})`);
            beamGrad.addColorStop(1, "rgba(255, 196, 120, 0)");
            ctx.fillStyle = beamGrad;
            ctx.beginPath();
            ctx.moveTo(topX, -20);
            ctx.lineTo(topX + beamW, -20);
            ctx.lineTo(topX - 180 + beamW * 1.6, h + 20);
            ctx.lineTo(topX - 260, h + 20);
            ctx.closePath();
            ctx.fill();
          });
        }
        // 远景旧律巨型齿轮剪影（随 dawnBlend 平滑停摆）
        const bgGears = [
          { x: 260, y: h * 0.42, r: 168, teeth: 20, speed: 0.24 },
          { x: 760, y: h * 0.28, r: 120, teeth: 16, speed: -0.30 },
          { x: 1260, y: h * 0.48, r: 195, teeth: 24, speed: 0.18 }
        ];
        bgGears.forEach((gr) => {
          const gx = (((gr.x - g.camera.x * 0.1) % (w + 560)) + (w + 560)) % (w + 560) - 220;
          const col = dawn > 0.25 ? `rgba(120, 82, 74, ${(0.24 - dawn * 0.08).toFixed(3)})` : "rgba(26, 36, 60, 0.34)";
          this._drawGear(ctx, gx, gr.y, gr.r, gr.teeth, this.gearPhase * gr.speed, col);
        });
        // 探出云层的远方塔尖（整数世界槽位枚举，彻底消除镜头移动时的高度回绕闪烁）
        const spSpan = 380;
        const baseSlot = Math.floor((g.camera.x * 0.12) / spSpan) - 1;
        const slotCount = Math.ceil(w / spSpan) + 3;
        ctx.fillStyle = dawn > 0.2 ? "rgba(62, 46, 68, 0.65)" : "rgba(14, 22, 40, 0.78)";
        for (let i = 0; i < slotCount; i++) {
          const slot = baseSlot + i;
          const sx = slot * spSpan - g.camera.x * 0.12 + 130;
          const sh = 140 + (((slot * 37) % 80) + 80) % 80;
          ctx.beginPath();
          ctx.moveTo(sx - 28, h);
          ctx.lineTo(sx - 10, h * 0.68 - sh * 0.45);
          ctx.lineTo(sx, h * 0.68 - sh * 0.72);
          ctx.lineTo(sx + 10, h * 0.68 - sh * 0.45);
          ctx.lineTo(sx + 28, h);
          ctx.closePath();
          ctx.fill();
        }
        // 层层翻涌的手绘云海
        const layers = [
          { y: h * 0.68, speed: 0.08, col: dawn > 0.2 ? "rgba(168, 118, 112, 0.46)" : "rgba(32, 44, 72, 0.56)", rim: dawn > 0.2 ? "rgba(255, 220, 168, 0.52)" : "rgba(110, 140, 188, 0.24)", r: 62 },
          { y: h * 0.8, speed: 0.16, col: dawn > 0.2 ? "rgba(220, 152, 112, 0.52)" : "rgba(22, 32, 54, 0.72)", rim: dawn > 0.2 ? "rgba(255, 238, 194, 0.65)" : "rgba(128, 156, 202, 0.28)", r: 78 }
        ];
        layers.forEach((ly, li) => {
          const cOff = ((g.camera.x * ly.speed + time * 0.012 * (li + 1)) % 140 + 140) % 140;
          ctx.fillStyle = ly.col;
          ctx.strokeStyle = ly.rim;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-140, h);
          for (let x = -140; x <= w + 180; x += 110) {
            const cx = x - cOff;
            const cy = ly.y + Math.sin(cx * 0.015 + li * 2) * 14;
            ctx.arc(cx, cy, ly.r, Math.PI * 1.05, Math.PI * 1.95);
          }
          ctx.lineTo(w + 180, h);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });
        ctx.restore();
      }
    },

    _drawGear(ctx, x, y, r, teeth, angle, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < teeth; i++) {
        const a = (i / teeth) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillRect(r * 0.86, -6, 16, 12);
        ctx.restore();
      }
      // 辐条
      ctx.lineWidth = 7;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * r * 0.8, -Math.sin(a) * r * 0.8);
        ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
        ctx.stroke();
      }
      ctx.restore();
    },

    drawEntities(renderer, ctx, time, isReflection = false) {
      const g = renderer.game;
      const p = g.player;
      const lvl = g.level;

      // 平台（带铆钉、扶手轮廓、硬阴影与漫画墨线描边的湿滑钢桥 + 塌陷铁板）
      (lvl.platforms || []).forEach((pl) => {
        if (pl.broken) {
          ctx.save();
          ctx.setLineDash([5, 6]);
          ctx.strokeStyle = "rgba(255, 155, 94, 0.28)";
          ctx.strokeRect(pl.x, pl.y, pl.w, pl.h);
          ctx.restore();
          return;
        }
        const shakeX = pl.crumbleState === "shaking" ? Math.sin(time * 0.095 + pl.x) * 3.4 : 0;
        const shakeY = pl.crumbleState === "shaking" ? Math.cos(time * 0.12 + pl.x) * 1.8 : 0;
        ctx.save();
        ctx.translate(shakeX, shakeY);
        const isCrumble = pl.style === "crumble";
        const drewBridgeArt = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.drawPlatform3Slice === "function" &&
          NS.AssetLoader.drawPlatform3Slice(
            ctx,
            isCrumble ? "ch1_crumble" : "ch1_bridge",
            pl.x,
            pl.y,
            pl.w,
            pl.h,
            isCrumble
              ? { leftCap: 0.18, rightCap: 0.18, topSurfaceRatio: 0.15, visualHeight: Math.max(pl.h + 18, 46) }
              : { leftCap: 0.22, rightCap: 0.22, topSurfaceRatio: 0.14, visualHeight: Math.max(pl.h + 26, 62) }
          )
        );
        if (drewBridgeArt) {
          if (isCrumble && pl.crumbleState === "shaking") {
            if (pl.flowStabilized) {
              const emberG = ctx.createLinearGradient(pl.x, 0, pl.x + pl.w, 0);
              emberG.addColorStop(0, "rgba(255, 188, 102, 0)");
              emberG.addColorStop(0.2, "rgba(255, 198, 114, 0.72)");
              emberG.addColorStop(0.5, "rgba(255, 234, 176, 0.88)");
              emberG.addColorStop(0.8, "rgba(255, 198, 114, 0.72)");
              emberG.addColorStop(1, "rgba(255, 188, 102, 0)");
              ctx.fillStyle = emberG;
              ctx.fillRect(pl.x, pl.y - 1.5, pl.w, 4);
            }
            // 密集飘落锈火星屑替代红矩形遮罩
            for (let fi = 0; fi < 7; fi++) {
              const cyc = (time * 0.0038 + fi * 0.143 + pl.x * 0.01) % 1;
              const fx = pl.x + 8 + ((fi * 23 + pl.x) % Math.max(18, pl.w - 16));
              const fy = pl.y + pl.h + cyc * 34;
              ctx.save();
              ctx.translate(fx, fy);
              ctx.rotate(time * 0.012 + fi * 1.1);
              ctx.globalAlpha = (1 - cyc) * 0.92;
              ctx.fillStyle = fi % 2 === 0 ? "#ff9e62" : "#ffd89c";
              ctx.fillRect(-2.4, -1.2, 4.8, 2.4);
              ctx.restore();
            }
          } else if (!isCrumble && !isReflection && this.dawnBlend < 0.85) {
            const splashAlpha = (1 - this.dawnBlend) * 0.52;
            ctx.strokeStyle = `rgba(210, 232, 255, ${splashAlpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            for (let sx = pl.x + 26; sx < pl.x + pl.w - 20; sx += 64) {
              const cyc = (time * 0.0022 + sx * 0.037) % 1;
              if (cyc > 0.35) continue;
              const pT = cyc / 0.35;
              const spY = pl.y - 1 - Math.sin(pT * Math.PI) * 4.5;
              const spread = pT * 5.2;
              ctx.beginPath();
              ctx.moveTo(sx - spread, pl.y);
              ctx.lineTo(sx - spread * 0.6, spY);
              ctx.moveTo(sx + spread, pl.y);
              ctx.lineTo(sx + spread * 0.6, spY);
              ctx.stroke();
            }
          }
          ctx.restore();
          return;
        }

        // 钢桥后景扶手轮廓
        if (!isCrumble && pl.w >= 160) {
          ctx.strokeStyle = "rgba(110, 134, 170, 0.24)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(pl.x + 8, pl.y - 16);
          ctx.lineTo(pl.x + pl.w - 8, pl.y - 16);
          for (let rx = pl.x + 12; rx <= pl.x + pl.w - 12; rx += 46) {
            ctx.moveTo(rx, pl.y - 16);
            ctx.lineTo(rx, pl.y);
          }
          ctx.stroke();
        }

        // 柔和垂直暗部阴影（替代生硬黑偏移块，统一微光墨韵绘本风）
        const underGrad = ctx.createLinearGradient(0, pl.y + pl.h, 0, pl.y + pl.h + 16);
        underGrad.addColorStop(0, "rgba(6, 9, 18, 0.42)");
        underGrad.addColorStop(1, "rgba(6, 9, 18, 0)");
        ctx.fillStyle = underGrad;
        ctx.fillRect(pl.x + 2, pl.y + pl.h, Math.max(0, pl.w - 4), 16);

        // 钢桥斜切角撑架与底部暗色斜撑钢梁/垂挂铁链剪影
        if (!isCrumble && pl.w >= 110) {
          ctx.fillStyle = "rgba(18, 25, 42, 0.78)";
          ctx.beginPath();
          ctx.moveTo(pl.x, pl.y + pl.h);
          ctx.lineTo(pl.x + 20, pl.y + pl.h);
          ctx.lineTo(pl.x + 4, pl.y + pl.h + 18);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(pl.x + pl.w, pl.y + pl.h);
          ctx.lineTo(pl.x + pl.w - 20, pl.y + pl.h);
          ctx.lineTo(pl.x + pl.w - 4, pl.y + pl.h + 18);
          ctx.closePath();
          ctx.fill();
        }
        if (!isCrumble && pl.w >= 180) {
          ctx.strokeStyle = "rgba(16, 22, 38, 0.54)";
          ctx.lineWidth = 1.6;
          for (let tx = pl.x + 48; tx < pl.x + pl.w - 56; tx += 92) {
            ctx.beginPath();
            ctx.moveTo(tx, pl.y + pl.h);
            ctx.lineTo(tx + 22, pl.y + pl.h + 22);
            ctx.moveTo(tx + 44, pl.y + pl.h);
            ctx.lineTo(tx + 22, pl.y + pl.h + 22);
            ctx.stroke();
          }
          // 轻微垂挂旧铁链
          ctx.strokeStyle = "rgba(28, 36, 56, 0.58)";
          ctx.lineWidth = 1.3;
          ctx.setLineDash([3, 3]);
          const chainL = pl.x + 30;
          const chainR = pl.x + pl.w - 30;
          ctx.beginPath();
          ctx.moveTo(chainL, pl.y + pl.h + 2);
          ctx.lineTo(chainL, pl.y + pl.h + 28 + (Math.round(pl.x) % 14));
          ctx.moveTo(chainR, pl.y + pl.h + 2);
          ctx.lineTo(chainR, pl.y + pl.h + 22 + (Math.round(pl.w) % 12));
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // 主体钢板 / 锈蚀塌陷铁板（极细绘本墨线描边）
        const bodyGrad = ctx.createLinearGradient(0, pl.y, 0, pl.y + pl.h);
        if (isCrumble) {
          bodyGrad.addColorStop(0, pl.crumbleState === "shaking" ? "#72362a" : "#4f3738");
          bodyGrad.addColorStop(1, pl.crumbleState === "shaking" ? "#451e18" : "#2d1f24");
        } else {
          bodyGrad.addColorStop(0, "#24324d");
          bodyGrad.addColorStop(1, "#141c2e");
        }
        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = "rgba(10, 14, 28, 0.68)";
        ctx.lineWidth = 1.2;
        ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
        ctx.strokeRect(pl.x, pl.y, pl.w, pl.h);

        // 顶面水洼反光条
        ctx.fillStyle = isCrumble ? (pl.crumbleState === "shaking" ? "#ff825c" : "#e39868") : "#8bb3da";
        ctx.fillRect(pl.x + 1, pl.y + 1, pl.w - 2, 2.6);

        // 铆钉细节
        ctx.fillStyle = isCrumble ? "rgba(255, 198, 152, 0.48)" : "rgba(182, 208, 238, 0.40)";
        for (let rv = pl.x + 12; rv < pl.x + pl.w - 8; rv += 28) {
          ctx.beginPath();
          ctx.arc(rv, pl.y + Math.min(11, pl.h * 0.58), 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        if (isCrumble) {
          // 边缘缺口、裂纹与锈迹层次
          ctx.fillStyle = "rgba(128, 64, 42, 0.36)";
          ctx.fillRect(pl.x + 6, pl.y + 4, pl.w * 0.28, pl.h * 0.42);
          ctx.fillRect(pl.x + pl.w * 0.62, pl.y + pl.h * 0.42, pl.w * 0.24, pl.h * 0.46);
          ctx.fillStyle = "rgba(10, 14, 28, 0.65)";
          ctx.beginPath();
          ctx.moveTo(pl.x + pl.w * 0.24, pl.y + pl.h);
          ctx.lineTo(pl.x + pl.w * 0.29, pl.y + pl.h - 4.5);
          ctx.lineTo(pl.x + pl.w * 0.34, pl.y + pl.h);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 226, 196, 0.48)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(pl.x + pl.w * 0.46, pl.y + 2);
          ctx.lineTo(pl.x + pl.w * 0.52, pl.y + pl.h * 0.62);
          ctx.lineTo(pl.x + pl.w * 0.44, pl.y + pl.h - 2);
          ctx.stroke();
        } else if (!isReflection && this.dawnBlend < 0.85) {
          // 桥面程序化雨滴溅起微点（零数组开销，破晓后渐消）
          const splashAlpha = (1 - this.dawnBlend) * 0.52;
          ctx.strokeStyle = `rgba(210, 232, 255, ${splashAlpha.toFixed(3)})`;
          ctx.lineWidth = 1;
          for (let sx = pl.x + 26; sx < pl.x + pl.w - 20; sx += 64) {
            const cyc = (time * 0.0022 + sx * 0.037) % 1;
            if (cyc > 0.35) continue;
            const pT = cyc / 0.35;
            const spY = pl.y - 1 - Math.sin(pT * Math.PI) * 4.5;
            const spread = pT * 5.2;
            ctx.beginPath();
            ctx.moveTo(sx - spread, pl.y);
            ctx.lineTo(sx - spread * 0.6, spY);
            ctx.moveTo(sx + spread, pl.y);
            ctx.lineTo(sx + spread * 0.6, spY);
            ctx.stroke();
          }
        }
        ctx.restore();
      });

      // 重力泥潭（水彩泥潭无缝水平平铺 + 微动气泡，无贴图时回退程序化绘制）
      (lvl.mudZones || []).forEach((m) => {
        ctx.save();
        const mudImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch1_mud")
          : null;
        if (mudImg) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(m.x - 2, m.y - 16, m.w + 4, m.h + 26);
          ctx.clip();
          const drawH = Math.max(m.h + 18, 34);
          const tileW = Math.max(32, drawH * (mudImg.naturalWidth / Math.max(1, mudImg.naturalHeight)));
          for (let mx = m.x - 4; mx < m.x + m.w + 4; mx += tileW) {
            ctx.drawImage(mudImg, mx, m.y - 9, tileW + 1, drawH);
          }
          ctx.restore();
        } else {
        const grad = ctx.createLinearGradient(0, m.y - 4, 0, m.y + m.h);
        grad.addColorStop(0, "rgba(52, 28, 62, 0.88)");
        grad.addColorStop(1, "rgba(18, 10, 26, 0.96)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y + m.h);
        for (let mx = m.x; mx <= m.x + m.w; mx += 16) {
          const wy = m.y + Math.sin(mx * 0.08 + time * 0.0028) * 2.4;
          ctx.lineTo(mx, wy);
        }
        ctx.lineTo(m.x + m.w, m.y + Math.sin((m.x + m.w) * 0.08 + time * 0.0028) * 2.4);
        ctx.lineTo(m.x + m.w, m.y + m.h);
        ctx.closePath();
        ctx.fill();

        // 液面波浪微光反光线
        ctx.strokeStyle = "rgba(202, 134, 178, 0.46)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let mx = m.x + 1; mx <= m.x + m.w - 1; mx += 14) {
          const wy = m.y + Math.sin(mx * 0.08 + time * 0.0028) * 2.4;
          if (mx === m.x + 1) ctx.moveTo(mx, wy);
          else ctx.lineTo(mx, wy);
        }
        ctx.stroke();
        }

        for (let bx = m.x + 14; bx < m.x + m.w - 10; bx += 28) {
          const pop = Math.abs(Math.sin(time * 0.003 + bx)) * 5;
          ctx.fillStyle = "rgba(178, 108, 152, 0.48)";
          ctx.beginPath();
          ctx.arc(bx, m.y - pop * 0.4, 2.2 + pop * 0.22, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // 8 处「低语影怪（心魔）」（保持原有碰撞框不变，230px 内眼眸亮起并推送低语至聊天流，零 shadowBlur）
      (lvl.crackBarriers || []).forEach((b) => {
        if (b.broken) return;
        const cx = b.x + b.w / 2;
        const cy = b.y + b.h / 2;
        const dist = Math.hypot(p.x - cx, p.y - 20 - cy);
        const near = dist <= 230;
        if (!isReflection && near && !b._whispered && b.whisper) {
          b._whispered = true;
          if (g.sound && typeof g.sound.playWhisperBreath === "function") g.sound.playWhisperBreath();
        }
        this._drawShadowMonster(ctx, b, time, near, p);
        if (!isReflection && near && b.whisper) {
          this._drawWhisperFloat(ctx, b.whisper, cx, b.y - 18, dist, time, "#ffceb8");
        }
      });

      // 多边形破壁铁屑碎片渲染（零 shadowBlur）
      if (!isReflection && this.shatterDebris.length > 0) {
        this.shatterDebris.forEach((d) => {
          const a = clamp(d.life / d.maxLife, 0, 1);
          ctx.save();
          ctx.translate(d.x, d.y);
          ctx.rotate(d.rot);
          ctx.globalAlpha = a;
          ctx.fillStyle = d.color;
          ctx.strokeStyle = d.rim;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(-d.w * 0.5, -d.h * 0.4);
          ctx.lineTo(d.w * 0.55, -d.h * 0.5);
          ctx.lineTo(d.w * 0.42, d.h * 0.55);
          ctx.lineTo(-d.w * 0.48, d.h * 0.35);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });
      }

      // 自动锁定引导虚线
      if (this.lockedCrystal && this.lockedCrystal.active && g.saveData.unlockedSkills.dash) {
        const lc = this.lockedCrystal;
        const lcy = lc.y + Math.sin(time * 0.005 + lc.x) * 5;
        ctx.save();
        ctx.strokeStyle = "rgba(123, 224, 232, 0.36)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(g.player.x, g.player.y - 20);
        ctx.lineTo(lc.x, lcy);
        ctx.stroke();
        ctx.restore();
      }

      // 空中冲刺刷新晶核（带旋转青色锁定准星）
      (lvl.dashCrystals || []).forEach((c) => {
        const cy = c.y + Math.sin(time * 0.005 + c.x) * 5;
        ctx.save();
        if (!c.active) {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = "rgba(123, 224, 232, 0.32)";
          ctx.beginPath();
          ctx.arc(c.x, cy, 12, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          return;
        }
        const isLocked = this.lockedCrystal === c && g.saveData.unlockedSkills.dash;
        const glow = ctx.createRadialGradient(c.x, cy, 2, c.x, cy, isLocked ? 42 : 30);
        glow.addColorStop(0, isLocked ? "rgba(148, 246, 255, 0.92)" : "rgba(123, 224, 232, 0.78)");
        glow.addColorStop(1, "rgba(123, 224, 232, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(c.x, cy, isLocked ? 42 : 30, 0, Math.PI * 2);
        ctx.fill();

        if (isLocked) {
          ctx.save();
          ctx.translate(c.x, cy);
          ctx.rotate(time * 0.0032);
          const rr = 22 + Math.sin(time * 0.01) * 2;
          ctx.strokeStyle = "#8ef6ff";
          ctx.lineWidth = 2.2;
          for (let q = 0; q < 4; q++) {
            ctx.beginPath();
            ctx.arc(0, 0, rr, q * (Math.PI / 2) + 0.25, q * (Math.PI / 2) + 1.0);
            ctx.stroke();
          }
          ctx.restore();
        }

        const crystalImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch1_crystal")
          : null;
        if (crystalImg) {
          const pulse = 1 + Math.sin(time * 0.006 + c.x) * 0.05;
          const drawH = (isLocked ? 52 : 44) * pulse;
          const drawW = drawH * (crystalImg.naturalWidth / Math.max(1, crystalImg.naturalHeight));
          ctx.translate(c.x, cy);
          ctx.rotate(Math.sin(time * 0.0025 + c.x * 0.01) * 0.08);
          ctx.drawImage(crystalImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
          ctx.restore();
          return;
        }

        ctx.translate(c.x, cy);
        ctx.rotate(time * 0.002 + c.x * 0.01);
        ctx.fillStyle = "#9ef4ff";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(10, 0);
        ctx.lineTo(0, 13);
        ctx.lineTo(-10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // 第三幕上涨暗潮（连续 lerp 插值 RGB/透明度，无跳色硬分支）
      if (lvl.isTideAct) {
        const d = clamp(this.dawnBlend, 0, 1);
        const tideDrawY = this.tideY + d * 180;
        const c0 = `rgba(${Math.round(lerp(255, 255, d))}, ${Math.round(lerp(86, 224, d))}, ${Math.round(lerp(72, 166, d))}, ${lerp(0.65, 0.42, d).toFixed(3)})`;
        const c1 = `rgba(${Math.round(lerp(52, 255, d))}, ${Math.round(lerp(16, 198, d))}, ${Math.round(lerp(28, 138, d))}, ${lerp(0.92, 0.24, d).toFixed(3)})`;
        const c2 = `rgba(${Math.round(lerp(10, 255, d))}, ${Math.round(lerp(6, 236, d))}, ${Math.round(lerp(14, 198, d))}, ${lerp(0.98, 0.06, d).toFixed(3)})`;
        ctx.save();
        const tGrad = ctx.createLinearGradient(0, tideDrawY, 0, tideDrawY + 260);
        tGrad.addColorStop(0, c0);
        tGrad.addColorStop(0.24, c1);
        tGrad.addColorStop(1, c2);
        ctx.fillStyle = tGrad;
        ctx.beginPath();
        ctx.moveTo(-200, tideDrawY + 420);
        for (let x = -200; x <= lvl.worldWidth + 200; x += 36) {
          ctx.lineTo(x, tideDrawY + Math.sin(x * 0.025 + time * 0.008 * (1 - d * 0.6)) * (6 * (1 - d * 0.5)));
        }
        ctx.lineTo(lvl.worldWidth + 200, tideDrawY + 420);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 极简提示文字
      ctx.save();
      ctx.font = "400 12.5px 'Noto Serif SC', 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(243, 236, 224, 0.78)";
      (lvl.hints || []).forEach((h) => ctx.fillText(h.text, h.x, h.y));
      ctx.restore();
    },

    _drawWhisperFloat(ctx, text, cx, y, dist, time, color) {
      if (dist > 230) return;
      const alpha = clamp(1 - (dist - 120) / 110, 0, 1) * 0.9;
      if (alpha <= 0.03) return;
      const jx = Math.sin(time * 0.011 + cx) * 1.4;
      const jy = Math.cos(time * 0.009 + cx) * 1.0;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "italic 400 12.5px 'Noto Serif SC', 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.fillStyle = color;
      ctx.fillText(text, cx + jx, y + jy);
      ctx.restore();
    },

    _drawShadowMonster(ctx, b, time, near, player) {
      const { x, y, w, h, id, isSummit } = b;
      const cx = x + w / 2;
      const cy = y + h / 2;
      const flash = clamp((b._bumpFlash || 0) / 0.24, 0, 1);
      const tremor = flash > 0 ? Math.sin(time * 0.09) * 3.5 * flash : 0;
      const breathe = Math.sin(time * 0.0032 + x * 0.03) * 2.4;
      const lookX = player ? clamp((player.x - cx) * 0.02, -2.2, 2.2) : 0;
      const pulse = 0.72 + 0.28 * Math.sin(time * 0.0055 + String(id || "").length);
      const mistR = Math.max(0.5, Math.max(w || 0, h || 0) * (isSummit ? 0.85 : 0.72));

      ctx.save();
      ctx.translate(tremor, 0);

      if (isSummit) {
        // 独立终极障碍：破晓乌云裂壁（优先使用自然宽高比水彩贴图，居中落地防挤扁）
        const aura = ctx.createRadialGradient(cx, cy, 8, cx, cy, mistR);
        aura.addColorStop(0, near ? "rgba(255, 214, 128, 0.34)" : "rgba(255, 196, 108, 0.20)");
        aura.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy, mistR, 0, Math.PI * 2);
        ctx.fill();

        const drewSummit = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.drawPropBottomCenter === "function" &&
          NS.AssetLoader.drawPropBottomCenter(ctx, "ch1_summit_wall", cx, y + h + 2, h + 6, {
            alpha: flash > 0 ? 1.0 : near ? 1.0 : 0.94
          })
        );
        if (drewSummit) {
          // 叠加极轻裂隙微光与破晓渗光
          const seepAlpha = near ? 0.14 + 0.08 * pulse : 0.06 + 0.04 * pulse;
          ctx.fillStyle = `rgba(255, 224, 148, ${seepAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(cx - 2, y + 18);
          ctx.lineTo(cx - 88, y + h * 0.44);
          ctx.lineTo(cx - 66, y + h * 0.68);
          ctx.lineTo(cx + 2, y + h * 0.76);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = flash > 0 ? "#fff8e6" : `rgba(255, 232, 168, ${(0.45 + 0.35 * pulse).toFixed(3)})`;
          ctx.lineWidth = near ? 2.2 : 1.4;
          ctx.beginPath();
          ctx.moveTo(cx - 2, y + 18);
          ctx.lineTo(cx + 4, y + h * 0.32);
          ctx.lineTo(cx - 4, y + h * 0.52);
          ctx.lineTo(cx + 2, y + h - 22);
          ctx.stroke();
          if (near && b.label) {
            ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "rgba(245, 232, 196, 0.88)";
            ctx.fillText(b.label, cx, y + h + 16);
          }
          ctx.restore();
          return;
        }

        // 多层厚重乌云石壁轮廓
        const bw = Math.max(w * 0.92, 34);
        ctx.fillStyle = "rgba(18, 22, 36, 0.95)";
        ctx.strokeStyle = flash > 0 ? "#fff2c6" : "rgba(255, 212, 134, 0.48)";
        ctx.lineWidth = flash > 0 ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - bw, y + h);
        ctx.quadraticCurveTo(cx - bw - 10, y + h * 0.74, cx - bw * 0.86, y + h * 0.56);
        ctx.quadraticCurveTo(cx - bw - 14 - breathe * 0.4, y + h * 0.34, cx - bw * 0.74, y + h * 0.14);
        ctx.quadraticCurveTo(cx - bw * 0.2, y - 14 + breathe * 0.4, cx + bw * 0.28, y - 10 - breathe * 0.3);
        ctx.quadraticCurveTo(cx + bw + 8, y + h * 0.18, cx + bw * 0.92, y + h * 0.44);
        ctx.quadraticCurveTo(cx + bw + 14 + breathe * 0.4, y + h * 0.72, cx + bw, y + h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 渗出的金色破晓细光束（靠近时显著增强）
        if (near) {
          ctx.fillStyle = `rgba(255, 224, 148, ${(0.08 + 0.08 * pulse).toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(cx - 2, y + 18);
          ctx.lineTo(cx - bw - 54, y + h * 0.44);
          ctx.lineTo(cx - bw - 34, y + h * 0.68);
          ctx.lineTo(cx + 2, y + h * 0.76);
          ctx.closePath();
          ctx.fill();
        }

        // 贯穿云墙的巨大金色锯齿裂隙
        ctx.strokeStyle = flash > 0 ? "#ffffff" : `rgba(255, 228, 152, ${(0.62 + 0.32 * pulse + (near ? 0.18 : 0)).toFixed(3)})`;
        ctx.lineWidth = near ? 3.8 : 2.6;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(cx - 3, y + 14);
        ctx.lineTo(cx + 5, y + h * 0.28);
        ctx.lineTo(cx - 6, y + h * 0.48);
        ctx.lineTo(cx + 4, y + h * 0.68);
        ctx.lineTo(cx - 2, y + h - 18);
        ctx.stroke();

        ctx.strokeStyle = "#fff8dc";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // 裂隙后凌厉的淡金凝视双瞳
        const eyeY = y + h * 0.34;
        ctx.fillStyle = near ? "#fff6d2" : "rgba(255, 214, 138, 0.76)";
        ctx.beginPath();
        ctx.moveTo(cx - 14 + lookX, eyeY - 2);
        ctx.lineTo(cx - 6 + lookX, eyeY + 1.5);
        ctx.lineTo(cx - 13 + lookX, eyeY + 3.5);
        ctx.closePath();
        ctx.moveTo(cx + 14 + lookX, eyeY - 2);
        ctx.lineTo(cx + 6 + lookX, eyeY + 1.5);
        ctx.lineTo(cx + 13 + lookX, eyeY + 3.5);
        ctx.closePath();
        ctx.fill();

        if (near && b.label) {
          ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(245, 232, 196, 0.88)";
          ctx.fillText(b.label, cx, y + h + 16);
        }
        ctx.restore();
        return;
      }

      // 普通 7 处障碍：「锈铁裂碑」（优先使用自然宽高比水彩贴图，居中落地防挤扁）
      const mist = ctx.createRadialGradient(cx, cy, 4, cx, cy, mistR);
      mist.addColorStop(0, flash > 0 ? "rgba(255, 212, 138, 0.35)" : "rgba(220, 82, 64, 0.22)");
      mist.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.arc(cx, cy, mistR, 0, Math.PI * 2);
      ctx.fill();

      const drewBarrier = Boolean(
        NS.AssetLoader && typeof NS.AssetLoader.drawPropBottomCenter === "function" &&
        NS.AssetLoader.drawPropBottomCenter(ctx, "ch1_barrier", cx, y + h + 2, h + 6, {
          alpha: flash > 0 ? 1.0 : 0.96,
          scaleY: 1 + breathe * 0.008
        })
      );
      if (drewBarrier) {
        // 追踪主角的极轻裂隙余烬微光
        const crackA = near ? 0.48 + 0.28 * pulse : 0.16 + 0.12 * pulse;
        ctx.strokeStyle = flash > 0 ? "#fff6dc" : `rgba(255, 168, 108, ${crackA.toFixed(3)})`;
        ctx.lineWidth = near ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(cx + lookX * 0.6, y + h * 0.22);
        ctx.lineTo(cx + lookX * 1.1 + 2.5, y + h * 0.42);
        ctx.lineTo(cx + lookX * 0.8 - 2.0, y + h * 0.62);
        ctx.lineTo(cx + lookX * 0.4, y + h * 0.78);
        ctx.stroke();
        if (flash > 0) {
          ctx.fillStyle = `rgba(255, 232, 178, ${(flash * 0.35).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(cx, cy, 38, 0, Math.PI * 2);
          ctx.fill();
        }
        if (near && b.label) {
          ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(245, 224, 198, 0.84)";
          ctx.fillText(b.label, cx, y + h + 14);
        }
        ctx.restore();
        return;
      }

      // 碑顶 3 缕缓升火星烟缕
      ctx.strokeStyle = "rgba(255, 146, 98, 0.30)";
      ctx.lineWidth = 1.4;
      for (let i = -1; i <= 1; i++) {
        const wx = cx + i * 7;
        const wy = y + 2 - ((time * 0.025 + i * 19 + x) % 24);
        ctx.globalAlpha = 0.45 * (1 - ((y + 2 - wy) / 24));
        ctx.beginPath();
        ctx.moveTo(wx, y + 6);
        ctx.quadraticCurveTo(wx + Math.sin(time * 0.005 + i) * 5, (y + 6 + wy) * 0.5, wx + i * 2, wy);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      const bw = Math.max(w * 0.68, 17);
      // 错落倾斜的暗铁甲片碑身
      const plateGrad = ctx.createLinearGradient(cx - bw, y, cx + bw, y + h);
      plateGrad.addColorStop(0, "#242230");
      plateGrad.addColorStop(0.55, "#191520");
      plateGrad.addColorStop(1, "#301d1f");
      ctx.fillStyle = plateGrad;
      ctx.strokeStyle = flash > 0 ? "#ffe8b4" : "rgba(255, 138, 96, 0.42)";
      ctx.lineWidth = flash > 0 ? 2.2 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx - bw - 3, y + h);
      ctx.lineTo(cx - bw - 1, y + h * 0.62);
      ctx.lineTo(cx - bw + 3, y + h * 0.58);
      ctx.lineTo(cx - bw - 2, y + h * 0.24);
      ctx.lineTo(cx - bw * 0.55, y + 2 + breathe * 0.4);
      ctx.lineTo(cx + bw * 0.15, y - 5 + breathe * 0.2);
      ctx.lineTo(cx + bw * 0.78, y + 8 + breathe * 0.35);
      ctx.lineTo(cx + bw + 2, y + h * 0.36);
      ctx.lineTo(cx + bw - 2, y + h * 0.68);
      ctx.lineTo(cx + bw + 3, y + h);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 侧翼斜向铁甲接缝线
      ctx.strokeStyle = "rgba(10, 12, 20, 0.68)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx - bw, y + h * 0.38);
      ctx.lineTo(cx + bw, y + h * 0.32);
      ctx.moveTo(cx - bw, y + h * 0.72);
      ctx.lineTo(cx + bw, y + h * 0.68);
      ctx.stroke();

      // 铆钉铁底座（严格接地 y + h）
      ctx.fillStyle = "#2b2936";
      ctx.strokeStyle = "rgba(255, 168, 122, 0.32)";
      ctx.lineWidth = 1.1;
      ctx.fillRect(cx - bw - 6, y + h - 9, (bw + 6) * 2, 9);
      ctx.strokeRect(cx - bw - 6, y + h - 9, (bw + 6) * 2, 9);
      ctx.fillStyle = "#8a7a78";
      ctx.beginPath();
      ctx.arc(cx - bw - 1, y + h - 4.5, 1.4, 0, Math.PI * 2);
      ctx.arc(cx + bw + 1, y + h - 4.5, 1.4, 0, Math.PI * 2);
      ctx.fill();

      // 贯穿碑身的灼热锯齿裂纹 + 裂光核
      const crackAlpha = flash > 0 ? 1 : clamp(0.48 + pulse * 0.32 + (near ? 0.18 : 0), 0, 1);
      ctx.strokeStyle = flash > 0 ? "#fff6dc" : `rgba(255, 136, 86, ${crackAlpha.toFixed(3)})`;
      ctx.lineWidth = flash > 0 ? 3.2 : 2.1;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(cx - 1, y + h - 10);
      ctx.lineTo(cx + 4, y + h * 0.74);
      ctx.lineTo(cx - 4, y + h * 0.56);
      ctx.lineTo(cx + 3, y + h * 0.38);
      ctx.lineTo(cx - 2, y + 14);
      ctx.stroke();

      const coreR = Math.max(0.5, 5.2 + pulse * 1.8 + flash * 3.0);
      ctx.fillStyle = flash > 0 ? "#ffffff" : "#ff9b5e";
      ctx.globalAlpha = crackAlpha;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 8 - coreR);
      ctx.lineTo(cx + coreR * 0.75, cy + 8);
      ctx.lineTo(cx, cy + 8 + coreR);
      ctx.lineTo(cx - coreR * 0.75, cy + 8);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // 裂隙深处转向主角的微光眼眸
      const eyeY = y + h * 0.33 + breathe * 0.25;
      const eyeR = Math.max(0.5, near ? 3.0 : 2.1);
      ctx.fillStyle = near ? "#ffecc2" : "rgba(255, 178, 138, 0.65)";
      ctx.beginPath();
      ctx.ellipse(cx - 5.5 + lookX, eyeY, Math.max(0.5, eyeR * 0.9), eyeR, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 5.5 + lookX, eyeY, Math.max(0.5, eyeR * 0.9), eyeR, 0, 0, Math.PI * 2);
      ctx.fill();

      // 靠近时微弱手写名注
      if (near && b.label) {
        ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(245, 224, 198, 0.84)";
        ctx.fillText(b.label, cx, y + h + 14);
      }
      ctx.restore();
    },

    drawForeground(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;
      const rainAlpha = 0.28 * (1 - this.dawnBlend * 0.85);
      if (rainAlpha > 0.02) {
        ctx.save();
        ctx.strokeStyle = `rgba(182, 212, 245, ${rainAlpha})`;
        ctx.lineWidth = 1.1;
        this.rainDrops.forEach((r) => {
          const rx = ((r.x - time * 0.22) % (w + 120) + (w + 120)) % (w + 120) - 60;
          const ry = ((r.y + time * r.speed * 0.001) % (h + 60)) - 30;
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - r.len * 0.32, ry + r.len);
          ctx.stroke();
        });
        ctx.restore();
      }
      // 破晓后缓缓上升的暖金光屑
      if (this.dawnBlend > 0.05) {
        ctx.save();
        const count = 34;
        for (let i = 0; i < count; i++) {
          const mx = ((i * 97.3 + Math.sin(time * 0.0008 + i) * 28) % (w + 40) + (w + 40)) % (w + 40) - 20;
          const my = ((h + 40 - ((time * (0.028 + (i % 4) * 0.009) + i * 53) % (h + 80))) + (h + 80)) % (h + 80) - 20;
          const sz = 1.4 + (i % 3) * 0.7;
          ctx.globalAlpha = this.dawnBlend * (0.35 + 0.4 * Math.abs(Math.sin(time * 0.002 + i)));
          ctx.fillStyle = i % 2 === 0 ? "#ffe6a6" : "#fff4d2";
          ctx.beginPath();
          ctx.arc(mx, my, sz, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  };

  NS.registerChapter(plugin);
})(window.MirrorStarlake);
