/* ============================================================================
   第二章插件 · 感情《同频之海》(js/chapters/ch2-sea.js)
   ----------------------------------------------------------------------------
   场景：暮色海上高架桥、暖橙过渡深紫天幕、升空灯笼、周期性远景列车剪影、实时海面倒影
   深度机制：
   - 伴行光灵 + 物理光丝摆荡 (Shift/K/右键)：真实 2D 钟摆惯性 + 抛射起跳
   - 双轨机关 (非叙事点短按 E 零延迟派发/召回光灵)：压住远程开关 / 停驻折射中继
   - 共鸣折射 (F/J)：释放金色声波，经伴行光灵二次放大折射击碎「沉默之墙」
   - 第三幕高潮：光灵化作起伏流动光桥托举主角跨过 760px 断崖，登岸化为常驻随身微光
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const SWING_LOCK_RANGE = 285;
  const DISPATCH_RANGE = 460;
  const RECALL_MAX_DIST = 580;

  const plugin = {
    id: "ch2",
    index: 1,
    themeColor: "#f5c27b",
    vignetteColor: "rgba(18, 10, 28, 0.42)",
    touchConfig: { skill1: "摆荡", skill2: "折射", interact: "派发" },
    _lastInteractLabel: null,

    _syncInteractLabel(label) {
      if (this._lastInteractLabel === label) return;
      this._lastInteractLabel = label;
      const bi = typeof document !== "undefined" ? document.getElementById("btnInteract") : null;
      if (bi) bi.textContent = label;
    },

    spirit: { x: 100, y: 400, mode: "follow", target: null },
    swingAnchor: null,
    ropeLen: 150,
    waves: [],
    bridgeTiles: [],
    bridgeChimeRings: [],
    relayGuide: null,
    shatterDebris: [],
    wishLanterns: Array.from({ length: 22 }, (_, i) => ({
      x: i * 110 + Math.random() * 80,
      y: Math.random() * 520,
      speed: 14 + Math.random() * 18,
      size: 4 + (i % 3) * 2,
      phase: i * 1.1
    })),
    fireflies: Array.from({ length: 26 }, (_, i) => ({
      x: i * 90,
      y: 220 + (i % 4) * 70,
      phase: i * 1.4
    })),
    trainX: -400,
    coastWarmth: 0.15,
    targetWarmth: 0.15,
    breezeParticles: [],

    addWarmth(engine, amount = 0.18) {
      this.targetWarmth = clamp(this.targetWarmth + amount, 0, 1);
      for (let i = 0; i < 14; i++) {
        this.breezeParticles.push({
          x: Math.random() * engine.width,
          y: engine.height * (0.18 + Math.random() * 0.62),
          vx: 85 + Math.random() * 110,
          vy: -12 - Math.random() * 22,
          size: 2 + Math.random() * 2.6,
          life: 1.4 + Math.random() * 0.8,
          maxLife: 2.2
        });
      }
    },

    buildAct(actIndex) {
      /* ---------------- 第一幕：灯海牵引 ---------------- */
      if (actIndex === 0) {
        return {
          seaY: 560,
          worldWidth: 3180,
          deathY: 625,
          camMaxY: 220,
          spawn: { x: 95, y: 470 },
          platforms: [
            { x: -100, y: 470, w: 620, h: 90, style: "viaduct" },
            // 单灯笼摆荡对岸
            { x: 910, y: 450, w: 300, h: 110, style: "viaduct" }, // 检查点1
            // 双灯笼连续钟摆接力海沟
            { x: 1990, y: 430, w: 420, h: 130, style: "viaduct" },
            // 空间抉择 + 出口
            { x: 2510, y: 430, w: 560, h: 130, style: "viaduct" }
          ],
          lanternAnchors: [
            { id: "la1", x: 710, y: 265 },
            { id: "la2", x: 1410, y: 255 },
            { id: "la3", x: 1745, y: 235 }
          ],
          spiritSwitches: [],
          silenceWalls: [],
          gates: [],
          checkpoints: [
            { id: "cp_ch2_1", x: 990, y: 450, active: false, caption: "那时候的风很暖，让人误以为一切都会停在原地。" }
          ],
          shards: [
            { id: "ch2_s1", x: 1580, y: 175 }
          ],
          cocoonTriggers: [
            {
              skill: "tether",
              skillName: "光丝摆荡",
              slots: ["skill1"],
              keyLabel: "Shift / K / 右键",
              prompt: "破茧觉醒 · 按住锚定灯笼荡过海沟",
              color: "#f5c27b",
              x1: 425, x2: 525, y1: 360, y2: 490
            }
          ],
          storyNodes: [
            {
              id: "node_ch2_1",
              x: 2740,
              y: 430,
              color: "#f5c27b",
              landmarkType: "ch2_postbox",
              promptLabel: "长按 E 共鸣 · 暮海旧邮筒",
              caption: "旧邮筒面朝橘色落日，装满那些还没来得及寄出的改天。",
              choiceId: "ch2_c1"
            }
          ],
          hints: [
            { x: 710, y: 215, text: "借灯笼光丝荡过海沟" },
            { x: 1580, y: 140, text: "双灯笼连荡接力" }
          ],
          portal: { x: 2980, y: 430, label: "驶入同频海域", color: "#f5c27b" }
        };
      }

      /* ---------------- 第二幕：边界与同频（双轨机关 + 共鸣折射） ---------------- */
      if (actIndex === 1) {
        return {
          seaY: 560,
          worldWidth: 3560,
          deathY: 625,
          camMaxY: 220,
          spawn: { x: 95, y: 470 },
          platforms: [
            { x: -80, y: 470, w: 860, h: 90, style: "viaduct" },
            { x: 870, y: 460, w: 880, h: 100, style: "viaduct" }, // 沉默之墙 + 折射中继
            // 摆荡接双轨复合挑战
            { x: 2150, y: 440, w: 660, h: 120, style: "viaduct" },
            // 隐藏星屑2高台
            { x: 1545, y: 265, w: 130, h: 18, style: "viaduct_slim" },
            // 出口抉择台
            { x: 2905, y: 430, w: 560, h: 130, style: "viaduct" }
          ],
          lanternAnchors: [
            { id: "la2_1", x: 1945, y: 260 }
          ],
          spiritSwitches: [
            { id: "sw_gate1", x: 420, y: 285, role: "gate", targetGate: "g2_1", active: false, label: "按 E 轻唤光灵驻守" },
            { id: "sw_relay1", x: 1330, y: 265, role: "relay", active: false, label: "按 E 请光灵停驻折射" },
            { id: "sw_relay2", x: 2495, y: 255, role: "relay", active: false, label: "按 E 令光灵留此同频" }
          ],
          gates: [
            { id: "g2_1", x: 640, y: 310, w: 26, h: 160, open: false, openProgress: 0 }
          ],
          silenceWalls: [
            { id: "swall1", x: 1350, y: 290, w: 30, h: 170, broken: false, label: "欲言又止", whisper: "等挑一个彻底放晴的日子，再把话慢慢说完吧……" },
            { id: "swall2", x: 2515, y: 270, w: 30, h: 170, broken: false, label: "来日方长", whisper: "以后有的是时间，不急在这一天……" }
          ],
          checkpoints: [
            { id: "cp_ch2_2", x: 960, y: 460, active: false, caption: "我们总习惯把今天押给以后，却忘了潮水不会等人。" },
            { id: "cp_ch2_2b", x: 2220, y: 440, active: false, caption: "有些错开没有谁违约，只是风各自换了方向。" }
          ],
          shards: [
            { id: "ch2_s2", x: 1610, y: 220 },
            { id: "ch2_s3", x: 1945, y: 175 }
          ],
          cocoonTriggers: [
            {
              skill: "refract",
              skillName: "共鸣折射",
              slots: ["skill2"],
              keyLabel: "F / J",
              prompt: "破茧觉醒 · 释放共鸣波经光灵折射破壁",
              color: "#7be0e8",
              x1: 1120, x2: 1270, y1: 320, y2: 470
            }
          ],
          storyNodes: [
            {
              id: "node_ch2_2",
              x: 3120,
              y: 430,
              color: "#f5c27b",
              landmarkType: "ch2_pavilion",
              promptLabel: "长按 E 共鸣 · 潮汐风灯亭",
              caption: "风灯在潮声里依次亮起，有些靠近从不向时间索要诺言。",
              choiceId: "ch2_c2"
            }
          ],
          hints: [
            { x: 420, y: 245, text: "轻唤光灵（E）" },
            { x: 1260, y: 218, text: "与光灵同频折射（F/J）" }
          ],
          portal: { x: 3365, y: 430, label: "前往断海尽头", color: "#f5c27b" }
        };
      }

      /* ---------------- 第三幕：光桥渡海（加长 1520px · 32 砖 32 音高潮演出！） ---------------- */
      return {
        seaY: 540,
        worldWidth: 3060,
        deathY: 620,
        camMaxY: 200,
        isBridgeAct: true,
        spawn: { x: 110, y: 455 },
        platforms: [
          { x: -120, y: 455, w: 680, h: 95, style: "viaduct" },
          // 1520px 宽无锚点终极断崖（560 .. 2080）由光灵化桥托举！
          { x: 2080, y: 455, w: 860, h: 95, style: "viaduct" }
        ],
        lanternAnchors: [],
        spiritSwitches: [],
        silenceWalls: [],
        gates: [],
        checkpoints: [],
        shards: [],
        cocoonTriggers: [],
        storyNodes: [
          {
            id: "node_ch2_bridge",
            x: 470,
            y: 455,
            color: "#ffe099",
            landmarkType: "ch2_cliff_arch",
            promptLabel: "长按 E 唤醒光桥 · 听潮石亭",
            badgeLabel: "✦ 听潮石亭",
            caption: "潮起潮落带走了许多约定，可走过的路不会作假。",
            event: "startBridge"
          }
        ],
        hints: [
          { x: 470, y: 342, text: "在听潮石亭前共鸣（长按 E）" }
        ],
        portal: { x: 2720, y: 455, label: "步入镜面星湖", color: "#c69dff", hiddenUntilReady: true, ready: false }
      };
    },

    onActLoad(engine, level) {
      this.swingAnchor = null;
      this.waves = [];
      this.bridgeTiles = [];
      this.bridgeChimeRings = [];
      this.relayGuide = null;
      this.shatterDebris = [];
      this._lastInteractLabel = null;
      this._syncInteractLabel("派发");
      this.spirit = {
        x: engine.player.x + 28,
        y: engine.player.y - 44,
        mode: "follow",
        target: null,
        bridgeActive: false,
        bridgeFinished: false,
        bridgeMidWhispered: false,
        wkLanternSpawned: false,
        nearShoreLanternsSpawned: false
      };
      this.wishLanterns = this.wishLanterns.filter((ln) => !ln.worldRise);
      this.breezeParticles = [];
      const initWarm = engine.currentAct === 0 ? 0.15 : engine.currentAct === 1 ? 0.35 : 0.6;
      this.coastWarmth = initWarm;
      this.targetWarmth = initWarm;
      (level.lanternAnchors || []).forEach((la) => (la._warmed = false));
      (level.spiritSwitches || []).forEach((sw) => (sw._warmed = false));
      (level.silenceWalls || []).forEach((sw) => {
        sw.broken = false;
        sw._whispered = false;
      });
      (level.gates || []).forEach((gate) => {
        gate.open = false;
        gate.openProgress = 0;
        gate.graceTimer = 0;
      });
      if (engine.currentAct >= 1) {
        engine.saveData.unlockedSkills.tether = true;
        engine.saveData.unlockedSkills.refract = true;
      }
      if (level.isBridgeAct) {
        for (let i = 0; i < 32; i++) {
          this.bridgeTiles.push({
            x: 560 + i * 47.5,
            y: 455,
            w: 48,
            h: 14,
            alpha: 0,
            lit: false,
            dissolved: false
          });
        }
        this.bridgeChimeRings = [
          { id: "br_1", x: 920, y: 392, triggered: false, pulse: 0, chord: [392.0, 493.88, 587.33] },
          { id: "br_2", x: 1320, y: 386, triggered: false, pulse: 0, chord: [493.88, 587.33, 783.99] },
          { id: "br_3", x: 1720, y: 392, triggered: false, pulse: 0, chord: [587.33, 783.99, 987.77] }
        ];
      }
    },

    onRespawn(engine) {
      this.swingAnchor = null;
      this.relayGuide = null;
      this.shatterDebris = [];
      this._lastInteractLabel = null;
      this._syncInteractLabel("派发");
      engine.player.swinging = false;
      (engine.level.gates || []).forEach((gate) => {
        gate.open = false;
        gate.openProgress = 0;
        gate.graceTimer = 0;
      });
      // 修复光桥落海重生软锁：未抵达对岸时自动重置桥砖并保持领航模式
      if (engine.level && engine.level.isBridgeAct && this.spirit.bridgeActive && !this.spirit.bridgeFinished) {
        this.bridgeTiles.forEach((tile) => {
          tile.lit = false;
          tile.dissolved = false;
          tile.alpha = 0;
        });
        (this.bridgeChimeRings || []).forEach((r) => {
          r.triggered = false;
          r.pulse = 0;
        });
        this.spirit.mode = "bridge";
        this.spirit.target = null;
        this.spirit.wkLanternSpawned = false;
        this.spirit.nearShoreLanternsSpawned = false;
        this.spirit.bridgeMidWhispered = false;
      } else {
        this.spirit.mode = "follow";
        this.spirit.target = null;
      }
      this.spirit.x = engine.player.x + 28;
      this.spirit.y = engine.player.y - 44;
    },

    onNodeEvent(engine, eventName) {
      if (eventName === "startBridge" && !this.spirit.bridgeActive) {
        this.spirit.bridgeActive = true;
        this.spirit.mode = "bridge";
        this.trainX = engine.camera.x * 0.16 - 240;
        this.addWarmth(engine, 0.35);
        engine.sound.playHarmonyAwaken();
        engine.spawnParticles(this.spirit.x, this.spirit.y, 40, "#ffe099", 5.5, 1.1);
        engine.wakeHUD();
      }
    },

    onSkillAction(engine, slot, isDown) {
      const p = engine.player;
      const lvl = engine.level;

      // 主技能：光丝摆荡（按住锁定灯笼，松手抛射）
      if (slot === "skill1") {
        if (!engine.saveData.unlockedSkills.tether) return;
        if (isDown) {
          let best = null;
          let bestD = SWING_LOCK_RANGE;
          (lvl.lanternAnchors || []).forEach((la) => {
            const d = Math.hypot(p.x - la.x, p.y - 20 - la.y);
            if (d < bestD) {
              bestD = d;
              best = la;
            }
          });
          if (best) {
            this.swingAnchor = best;
            this.ropeLen = clamp(bestD, 95, 220);
            this.spirit.mode = "swing";
            this.spirit.target = best;
            p.swinging = true;
            p.grounded = false;
            p.standingPlatform = null;

            // 挂绳瞬间顺势初速度：若水平切向速度过低，自动补足顺势摆幅避免原地干晃
            const rx = p.x - best.x;
            const ry = p.y - 20 - best.y;
            const d = Math.hypot(rx, ry) || 1;
            const nx = rx / d;
            const ny = ry / d;
            const tx = ny;
            const ty = -nx;
            const vt = p.vx * tx + p.vy * ty;
            if (Math.abs(vt) < 230) {
              const dir = engine.keys.right ? 1 : engine.keys.left ? -1 : p.facing || 1;
              const targetVt = Math.max(270, Math.abs(vt)) * dir;
              p.vx = tx * targetVt;
              p.vy = ty * targetVt;
              p.facing = dir;
            }

            if (!best._warmed) {
              best._warmed = true;
              this.addWarmth(engine, 0.18);
            }
            engine.sound.playTetherLatch();
            engine.spawnParticles(best.x, best.y, 14, "#f5c27b", 3.5, 0.5);
          }
        } else if (this.swingAnchor) {
          this._releaseSwing(engine, true);
        }
        return;
      }

      // 副技能：共鸣折射 (F / J) — 放宽原始声波半径至 255，稳稳触及头顶中继点
      if (slot === "skill2" && isDown) {
        if (!engine.saveData.unlockedSkills.refract) return;
        this.waves.push({
          x: p.x,
          y: p.y - 20,
          r: 14,
          maxR: 255,
          speed: 540,
          color: "#f5c27b",
          refracted: false,
          hitSpirit: false,
          bouncedWalls: []
        });
        engine.sound.playRefractPulse();
        return;
      }

      // 零延迟 E 键派发 / 召回光灵（仅在非叙事节点范围内触发！）
      if (slot === "interactTap" && isDown) {
        if (this.spirit.mode === "bridge") return;
        if (this.spirit.mode === "dispatch") {
          this.spirit.mode = "follow";
          this.spirit.target = null;
          engine.sound.playSpiritDispatch();
          engine.updateHUD();
          return;
        }
        let best = null;
        let bestD = DISPATCH_RANGE;
        (lvl.spiritSwitches || []).forEach((sw) => {
          const d = Math.hypot(p.x - sw.x, p.y - sw.y);
          if (d < bestD) {
            bestD = d;
            best = sw;
          }
        });
        if (best) {
          this.spirit.mode = "dispatch";
          this.spirit.target = best;
          engine.sound.playSpiritDispatch();
          engine.spawnParticles(best.x, best.y, 12, "#7be0e8", 3.2, 0.5);
          engine.updateHUD();
        } else {
          // 轻柔回鸣提示（无黑框）
          this.waves.push({
            x: this.spirit.x,
            y: this.spirit.y,
            r: 8,
            maxR: 72,
            speed: 260,
            color: "#ffe4ad",
            refracted: true,
            decorative: true
          });
        }
      }
    },

    _triggerBridgeRing(engine, ring) {
      if (!ring || ring.triggered) return;
      ring.triggered = true;
      ring.pulse = 1.0;
      this.addWarmth(engine, 0.08);
      if (engine.sound && typeof engine.sound.triggerMusicDuck === "function") {
        engine.sound.triggerMusicDuck(1.4);
      }
      (ring.chord || []).forEach((freq, i) => {
        setTimeout(() => {
          if (engine.sound && typeof engine.sound.playSoftPiano === "function") {
            engine.sound.playSoftPiano(freq, 1.85, 0.064, null, false);
          }
          if (engine.sound && typeof engine.sound.playCelesta === "function") {
            engine.sound.playCelesta(freq * 2, 1.35, 0.022, null, false);
          }
        }, i * 75);
      });
      for (let i = 0; i < 3; i++) {
        this.wishLanterns.push({
          x: ring.x + (i - 1) * 34,
          y: ring.y - 10 - i * 8,
          speed: 24 + i * 5,
          size: i === 1 ? 11.5 : 8.5,
          phase: i * 1.4,
          worldRise: true
        });
      }
      engine.ripples.push({ x: ring.x, y: ring.y, r: 16, alpha: 0.96, color: "#ffe4a8", lineWidth: 3.2 });
      engine.spawnParticles(ring.x, ring.y, 24, "#ffe29e", 4.2, 0.95, true);
    },

    _releaseSwing(engine, giveLift) {
      const p = engine.player;
      this.swingAnchor = null;
      p.swinging = false;
      p.tilt = 0;
      if (this.spirit.mode === "swing") {
        this.spirit.mode = "follow";
        this.spirit.target = null;
      }
      if (giveLift) {
        const dir = p.vx >= 0 ? 1 : -1;
        p.vx = clamp(p.vx * 1.15 + dir * 65, -470, 470);
        p.vy = Math.min(p.vy - 125, -525);
        engine.sound.playSwingRelease();
        engine.spawnParticles(p.x, p.y - 18, 12, "#f5c27b", 3.6, 0.45);
      }
    },

    getSolidPlatforms(engine) {
      const base = engine.level.platforms || [];
      if (!engine.level.isBridgeAct) return base;
      const activeBridge = this.bridgeTiles.filter((t) => t.lit && !t.dissolved);
      return base.concat(activeBridge);
    },

    update(engine, dt, rawDt) {
      const p = engine.player;
      const lvl = engine.level;

      // 远景列车周期行驶 + 海岸暖意平滑演变
      this.trainX += rawDt * 120;
      if (this.trainX > lvl.worldWidth + 600) this.trainX = -520;
      this.coastWarmth = lerp(this.coastWarmth, this.targetWarmth, Math.min(1, rawDt * 1.4));
      for (let i = this.breezeParticles.length - 1; i >= 0; i--) {
        const bp = this.breezeParticles[i];
        bp.x += bp.vx * rawDt;
        bp.y += bp.vy * rawDt;
        bp.life -= rawDt;
        if (bp.life <= 0) this.breezeParticles.splice(i, 1);
      }

      // 世界坐标缓升祈愿灯笼 + 冰晶碎裂薄片物理
      this.wishLanterns.forEach((ln) => {
        if (ln.worldRise) ln.y -= rawDt * ln.speed;
      });
      for (let i = this.shatterDebris.length - 1; i >= 0; i--) {
        const d = this.shatterDebris[i];
        d.x += d.vx * rawDt;
        d.y += d.vy * rawDt;
        d.vy += 520 * rawDt;
        d.rot += d.vrot * rawDt;
        d.life -= rawDt;
        if (d.life <= 0) this.shatterDebris.splice(i, 1);
      }

      // 物理光丝钟摆动力学
      let swinging = false;
      if (this.swingAnchor) {
        swinging = true;
        const a = this.swingAnchor;
        if (engine.jumpJustPressed) {
          this._releaseSwing(engine, true);
          swinging = false;
        } else {
          // 自动微收过长的绳长，防止摆荡蹭海面
          const maxSafeLen = Math.min(158, lvl.seaY - 58 - a.y);
          if (this.ropeLen > maxSafeLen) {
            this.ropeLen = lerp(this.ropeLen, Math.max(95, maxSafeLen), Math.min(1, dt * 6));
          }

          // 施加重力与 A/D 摆荡推力（修正 Y 轴向下坐标系的右向切向量 tx = ny, ty = -nx）
          p.vy += 1500 * dt;
          let rx = p.x - a.x;
          let ry = p.y - 20 - a.y;
          let dist = Math.hypot(rx, ry) || 1;
          const nx = rx / dist;
          const ny = ry / dist;
          const tx = ny;
          const ty = -nx;

          const pump = (engine.keys.right ? 1 : 0) - (engine.keys.left ? 1 : 0);
          p.vx += tx * pump * 780 * dt;
          p.vy += ty * pump * 780 * dt;
          if (pump !== 0) p.facing = pump > 0 ? 1 : -1;

          // 投影速度至切向，保持严格钟摆弧线并加入轻微阻尼与限速
          const radialV = p.vx * nx + p.vy * ny;
          if (radialV > 0 || dist >= this.ropeLen) {
            p.vx -= radialV * nx;
            p.vy -= radialV * ny;
          }
          let vt = p.vx * tx + p.vy * ty;
          vt = clamp(vt * 0.996, -560, 560);
          p.vx = tx * vt;
          p.vy = ty * vt;

          // 位置积分并锁定摆长
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          rx = p.x - a.x;
          ry = p.y - 20 - a.y;
          dist = Math.hypot(rx, ry) || 1;
          if (dist > this.ropeLen) {
            p.x = a.x + (rx / dist) * this.ropeLen;
            p.y = a.y + (ry / dist) * this.ropeLen + 20;
          }
          const targetTilt = clamp(Math.atan2(rx, Math.max(40, ry)) * -0.42 + (vt / 560) * 0.24, -0.58, 0.58);
          p.tilt = lerp(p.tilt || 0, targetTilt, Math.min(1, dt * 14));
          this.spirit.x = lerp(this.spirit.x, a.x, Math.min(1, rawDt * 18));
          this.spirit.y = lerp(this.spirit.y, a.y, Math.min(1, rawDt * 18));
        }
      }

      // 伴行光灵移动策略
      if (!swinging) {
        if (this.spirit.mode === "dispatch" && this.spirit.target) {
          this.spirit.x = lerp(this.spirit.x, this.spirit.target.x, Math.min(1, rawDt * 9.5));
          this.spirit.y = lerp(this.spirit.y, this.spirit.target.y, Math.min(1, rawDt * 9.5));
          if (Math.hypot(p.x - this.spirit.x, p.y - this.spirit.y) > RECALL_MAX_DIST) {
            this.spirit.mode = "follow";
            this.spirit.target = null;
            engine.updateHUD();
          }
        } else if (this.spirit.mode === "bridge") {
          const leadX = clamp(p.x + 125, 575, 2070);
          this.spirit.x = lerp(this.spirit.x, leadX, Math.min(1, rawDt * 6));
          this.spirit.y = lerp(this.spirit.y, 444 + Math.sin(engine.actClock * 4) * 5, Math.min(1, rawDt * 8));

          // 逐块铺展 32 砖光桥（1:1 映射 32 音 G 大调双乐段）并在身后化作绘本灯笼升空
          this.bridgeTiles.forEach((tile, idx) => {
            if (!tile.lit && this.spirit.x >= tile.x - 16) {
              tile.lit = true;
              tile.alpha = 1;
              engine.sound.playBridgeTile(idx);
              engine.spawnParticles(tile.x + tile.w / 2, tile.y, 6, "#ffe099", 2.2, 0.65);
            }
            if (tile.lit && !tile.dissolved && p.x > tile.x + 195) {
              tile.alpha -= rawDt * 0.85;
              if (tile.alpha <= 0.08) {
                tile.dissolved = true;
                this.wishLanterns.push({
                  x: tile.x + 24,
                  y: tile.y - 6,
                  speed: 26 + Math.random() * 14,
                  size: 7.5 + Math.random() * 2,
                  phase: Math.random() * 6,
                  worldRise: true
                });
              }
            }
          });

          // 1/4 处：1 盏主灯 + 2 盏伴生小灯升起
          if (p.x >= 880 && !this.spirit.wkLanternSpawned) {
            this.spirit.wkLanternSpawned = true;
            this.wishLanterns.push(
              { x: p.x + 130, y: 430, speed: 22, size: 13, phase: 0, worldRise: true },
              { x: p.x + 84, y: 446, speed: 28, size: 8.5, phase: 1.4, worldRise: true },
              { x: p.x + 186, y: 442, speed: 25, size: 9.5, phase: 2.7, worldRise: true }
            );
          }

          // 1/2 海心：浮现诗意字幕，并让远景列车温柔驶入视野中央
          if (p.x >= 1320 && !this.spirit.bridgeMidWhispered) {
            this.spirit.bridgeMidWhispered = true;
            this.addWarmth(engine, 0.2);
            const trainScreenX = this.trainX - engine.camera.x * 0.16;
            if (trainScreenX > engine.width * 0.72 || trainScreenX < -240) {
              this.trainX = engine.camera.x * 0.16 - 120;
            }
            engine.diegetic.spawnSkyCaption("哪怕最后没能一起走到对岸，这一段光也没有白亮。", 9.0, "#ffe4ad");
          }

          // 3/4 近岸：前方升起 5 盏错落暖金祈愿灯阵
          if (p.x >= 1740 && !this.spirit.nearShoreLanternsSpawned) {
            this.spirit.nearShoreLanternsSpawned = true;
            this.addWarmth(engine, 0.22);
            for (let i = 0; i < 5; i++) {
              this.wishLanterns.push({
                x: p.x + 140 + i * 74,
                y: 448 - (i % 2) * 18,
                speed: 20 + i * 3.5,
                size: 8.5 + (i === 2 ? 4.5 : (i % 2) * 1.5),
                phase: i * 1.15,
                worldRise: true
              });
            }
          }

          if (p.x >= 2090 && !this.spirit.bridgeFinished) {
            this.spirit.bridgeFinished = true;
            this.spirit.mode = "follow";
            if (lvl.portal) lvl.portal.ready = true;
            engine.saveData.completedChapters.ch2 = true;
            NS.SaveManager.save(engine.saveData);
            engine.sound.playHarmonyAwaken();
            engine.diegetic.spawnSkyCaption("✦ 暮海已过，它留下的微光静静停在了肩旁。", 9.5, "#ffe4ad");
            engine.wakeHUD();
          }
        } else {
          // 温柔跟随
          const tx = p.x - p.facing * 32;
          const ty = p.y - 46 + Math.sin(engine.actClock * 3.5) * 7;
          this.spirit.x = lerp(this.spirit.x, tx, Math.min(1, rawDt * 6.5));
          this.spirit.y = lerp(this.spirit.y, ty, Math.min(1, rawDt * 6.5));
        }
      }

      // 双轨开关与动态闸门检测（1.4s 余晖缓冲，断线或召回后平滑降回关闭并防夹推离）
      const nearLandmark = engine.diegetic && typeof engine.diegetic.getNearestResonanceNode === "function"
        ? engine.diegetic.getNearestResonanceNode(p)
        : null;
      this._syncInteractLabel(nearLandmark ? "共鸣" : "派发");

      (lvl.spiritSwitches || []).forEach((sw) => {
        sw.active = this.spirit.mode === "dispatch" && Math.hypot(this.spirit.x - sw.x, this.spirit.y - sw.y) < 34;
        if (sw.active && !sw._warmed) {
          sw._warmed = true;
          this.addWarmth(engine, 0.18);
        }
      });
      (lvl.gates || []).forEach((gate) => {
        const linked = (lvl.spiritSwitches || []).find((sw) => sw.targetGate === gate.id);
        const shouldOpen = Boolean(linked && linked.active);
        if (shouldOpen) {
          gate.graceTimer = 1.4;
          if (!gate.open) {
            gate.open = true;
            engine.sound.playGateOpen();
          }
        } else {
          gate.graceTimer = Math.max(0, (gate.graceTimer || 0) - dt);
          if (gate.graceTimer <= 0 && gate.open) {
            gate.open = false;
          }
        }
        gate.openProgress = lerp(gate.openProgress, gate.open ? 1 : 0, Math.min(1, dt * (gate.open ? 4.5 : 2.8)));
        // 临界防夹推离（即使主角静止站立在门框内也会在重新生效前被轻柔推出）
        if (gate.openProgress <= 0.75 && p.x + p.w / 2 > gate.x && p.x - p.w / 2 < gate.x + gate.w && p.y > gate.y && p.y - p.h < gate.y + gate.h) {
          const center = gate.x + gate.w * 0.5;
          p.x = p.x < center ? gate.x - p.w / 2 - 2 : gate.x + gate.w + p.w / 2 + 2;
          p.vx = 0;
        }
      });

      if (this.relayGuide) {
        this.relayGuide.age += rawDt;
        if (this.relayGuide.age >= this.relayGuide.duration) this.relayGuide = null;
      }

      // 幕三光桥 3 处「潮汐唤灯」节拍互动（起跳触碰或 F/J 声波共鸣）
      if (lvl.isBridgeAct && this.spirit.bridgeActive && this.bridgeChimeRings.length > 0) {
        this.bridgeChimeRings.forEach((ring) => {
          if (ring.pulse > 0) ring.pulse = Math.max(0, ring.pulse - rawDt * 1.4);
          if (!ring.triggered && Math.hypot(p.x - ring.x, p.y - 20 - ring.y) < 38) {
            this._triggerBridgeRing(engine, ring);
          }
        });
      }

      // 共鸣声波 & 真·中继点二次放大折射击碎「沉默之墙」
      const activeRelay = (lvl.spiritSwitches || []).find((sw) => sw.role === "relay" && sw.active);
      for (let i = this.waves.length - 1; i >= 0; i--) {
        const w = this.waves[i];
        w.r += w.speed * dt;

        if (lvl.isBridgeAct && this.spirit.bridgeActive && !w.decorative) {
          this.bridgeChimeRings.forEach((ring) => {
            if (!ring.triggered && w.r >= Math.hypot(ring.x - w.x, ring.y - w.y) - 12) {
              this._triggerBridgeRing(engine, ring);
            }
          });
        }

        // 原始声波触及停驻在 relay 中继点上的光灵 -> 触发可破壁的折射放大波！
        if (!w.refracted && !w.hitSpirit && !w.decorative && activeRelay) {
          const dRelay = Math.hypot(activeRelay.x - w.x, activeRelay.y - w.y);
          if (w.r >= dRelay - 12) {
            w.hitSpirit = true;
            this.waves.push({
              x: activeRelay.x,
              y: activeRelay.y,
              r: 16,
              maxR: 320,
              speed: 620,
              color: "#7be0e8",
              refracted: true
            });
            engine.sound.playRefractBoom();
            engine.spawnParticles(activeRelay.x, activeRelay.y, 24, "#7be0e8", 4.6, 0.7);
            engine.triggerShake(3.6, 0.2);
          }
        }

        // 未经中继放大的原始声波触及沉默之墙 -> 温和弹开并亮起指向中继点的淡青引导微丝
        if (!w.refracted && !w.decorative) {
          if (!w.bouncedWalls) w.bouncedWalls = [];
          (lvl.silenceWalls || []).forEach((swall) => {
            if (swall.broken || w.bouncedWalls.includes(swall.id)) return;
            const cx = swall.x + swall.w / 2;
            const cy = swall.y + swall.h / 2;
            const dWall = Math.hypot(cx - w.x, cy - w.y);
            if (w.r < dWall - 8) return;
            const hasActiveRelayNear = Boolean(activeRelay && Math.hypot(activeRelay.x - cx, activeRelay.y - cy) <= 320);
            if (hasActiveRelayNear) return;
            w.bouncedWalls.push(swall.id);
            engine.ripples.push({ x: w.x < cx ? swall.x : swall.x + swall.w, y: clamp(w.y, swall.y + 18, swall.y + swall.h - 18), r: 10, alpha: 0.72, color: "#8fd8f0", lineWidth: 2.2 });
            if (engine.sound && typeof engine.sound.playBarrierBump === "function") engine.sound.playBarrierBump();
            const nearestRelay = (lvl.spiritSwitches || []).reduce((best, sw) => {
              if (sw.role !== "relay") return best;
              const d = Math.hypot(sw.x - cx, sw.y - cy);
              if (d > 320) return best;
              if (!best || d < best.d) return { sw, d };
              return best;
            }, null);
            if (nearestRelay) {
              this.relayGuide = { sx: cx, sy: cy, tx: nearestRelay.sw.x, ty: nearestRelay.sw.y, age: 0, duration: 1.5 };
            }
          });
        }

        // 只有折射后的光灵波能击碎「沉默之墙」
        if (w.refracted && !w.decorative) {
          (lvl.silenceWalls || []).forEach((swall) => {
            if (swall.broken) return;
            const cx = swall.x + swall.w / 2;
            const cy = swall.y + swall.h / 2;
            if (Math.hypot(cx - w.x, cy - w.y) <= w.r + 22) {
              swall.broken = true;
              this.addWarmth(engine, 0.18);
              engine.hitstopTimer = 0.04;
              engine.triggerShake(4.8, 0.25);
              engine.sound.playWallShatter();
              for (let s = 0; s < 14; s++) {
                const life = 0.72 + Math.random() * 0.45;
                this.shatterDebris.push({
                  x: cx + (Math.random() - 0.5) * swall.w * 0.9,
                  y: swall.y + Math.random() * swall.h,
                  vx: (Math.random() - 0.5) * 280,
                  vy: -130 - Math.random() * 200,
                  size: 5 + Math.random() * 8,
                  rot: Math.random() * Math.PI * 2,
                  vrot: (Math.random() - 0.5) * 9,
                  life,
                  maxLife: life,
                  color: s % 2 === 0 ? "rgba(168, 232, 255, 0.84)" : "rgba(255, 232, 178, 0.78)"
                });
              }
              engine.spawnParticles(cx, cy, 42, "#ffd996", 5.8, 0.95);
            }
          });
        }

        if (w.r >= w.maxR) this.waves.splice(i, 1);
      }

      return {
        overridePhysics: swinging,
        skipPlatforms: swinging,
        deathY: lvl.deathY,
        windIntensity: swinging ? 0.55 : 0.1,
        coastWarmth: this.coastWarmth,
        targetZoom: this.spirit.mode === "bridge" && !this.spirit.bridgeFinished ? 0.90 : null
      };
    },

    resolveCollisionsX(engine, p) {
      const lvl = engine.level;
      (lvl.gates || []).forEach((gate) => {
        if (gate.openProgress > 0.75) return;
        if (p.x + p.w / 2 > gate.x && p.x - p.w / 2 < gate.x + gate.w && p.y > gate.y && p.y - p.h < gate.y + gate.h) {
          if (p.vx > 0) p.x = gate.x - p.w / 2;
          else if (p.vx < 0) p.x = gate.x + gate.w + p.w / 2;
          else {
            const center = gate.x + gate.w * 0.5;
            p.x = p.x < center ? gate.x - p.w / 2 - 2 : gate.x + gate.w + p.w / 2 + 2;
          }
          p.vx = 0;
        }
      });
      (lvl.silenceWalls || []).forEach((sw) => {
        if (sw.broken) return;
        if (p.x + p.w / 2 > sw.x && p.x - p.w / 2 < sw.x + sw.w && p.y > sw.y && p.y - p.h < sw.y + sw.h) {
          if (p.vx > 0) p.x = sw.x - p.w / 2;
          else if (p.vx < 0) p.x = sw.x + sw.w + p.w / 2;
          if (Math.abs(p.vx) > 90 && engine.bumpCooldown <= 0) {
            engine.bumpCooldown = 0.45;
            engine.sound.playBarrierBump();
          }
          p.vx = 0;
        }
      });
    },

    getHudBadges(engine) {
      const dist = Math.round(Math.hypot(engine.player.x - this.spirit.x, engine.player.y - this.spirit.y));
      return {
        primary: {
          dot: this.spirit.mode === "swing" ? "cyan" : this.spirit.mode === "dispatch" ? "violet" : "",
          text: this.spirit.mode === "swing" ? "光丝摆荡中" : this.spirit.mode === "dispatch" ? `光灵驻守 · 距 ${dist}` : this.spirit.mode === "bridge" ? "光桥展开中" : "光灵相伴"
        },
        secondary: engine.saveData.unlockedSkills.refract
          ? { dot: "cyan", text: engine.inputMode === "touch" ? "共鸣折射" : "共鸣折射 F/J" }
          : null
      };
    },

    /* ================= 2D 动漫风橘色日落海岸 + 与微光互动动态变景 ================= */
    drawBackground(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;
      const wm = clamp(this.coastWarmth, 0, 1);
      const mixRGB = (a, b, t) =>
        `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;

      // 天空渐变：灰紫冷暮 -> 炽烈橘金日落 -> 绚丽橙粉晚霞
      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, mixRGB([26, 26, 52], [46, 28, 72], wm));
      skyGrad.addColorStop(0.38, mixRGB([76, 54, 86], [166, 72, 76], wm));
      skyGrad.addColorStop(0.7, mixRGB([148, 96, 86], [242, 134, 72], wm));
      skyGrad.addColorStop(1, mixRGB([206, 152, 114], [255, 206, 128], wm));
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // 可选绘本视差背景贴图热替换（严格对齐缩放后的海面屏坐标与裁切后 artWaterRatio = 0.6577）
      const zoom = g.camera.zoom || 1;
      const seaScreenY = (g.level.seaY - g.camera.y - h * 0.5) * zoom + h * 0.5;
      const usedFar = Boolean(
        NS.AssetLoader && typeof NS.AssetLoader.drawHorizonBackdrop === "function" &&
        NS.AssetLoader.drawHorizonBackdrop(ctx, "ch2_far", g.camera.x, w, h, 0.12, seaScreenY, 0.6577, 0.96)
      );
      if (NS.AssetLoader && typeof NS.AssetLoader.drawParallaxLayer === "function") {
        NS.AssetLoader.drawParallaxLayer(ctx, "ch2_mid", g.camera.x, w, h, 0.32, 0.90, 0.95);
      }

      if (usedFar) {
        // 叠加 coastWarmth 暖橘晚霞动态洗色 + 顶部暮紫层次
        const wGrad = ctx.createLinearGradient(0, 0, 0, h);
        wGrad.addColorStop(0, `rgba(28, 22, 52, ${lerp(0.24, 0.06, wm).toFixed(3)})`);
        wGrad.addColorStop(0.55, `rgba(255, 168, 96, ${lerp(0.02, 0.14, wm).toFixed(3)})`);
        wGrad.addColorStop(1, `rgba(255, 198, 126, ${lerp(0.02, 0.16, wm).toFixed(3)})`);
        ctx.fillStyle = wGrad;
        ctx.fillRect(0, 0, w, h);
      } else {
        // 熔金落日与大气光环（无手绘远景时回退程序化绘制）
      const sx = w * 0.68;
      const sy = h * lerp(0.58, 0.52, wm);
      const sunR = lerp(38, 52, wm);
      const haloR = lerp(155, 260, wm);
      const sunGlow = ctx.createRadialGradient(sx, sy, sunR * 0.4, sx, sy, haloR);
      sunGlow.addColorStop(0, `rgba(255, 246, 210, ${(0.75 + wm * 0.22).toFixed(3)})`);
      sunGlow.addColorStop(0.34, `rgba(255, 166, 92, ${(0.28 + wm * 0.26).toFixed(3)})`);
      sunGlow.addColorStop(1, "rgba(255, 138, 72, 0)");
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = mixRGB([248, 224, 186], [255, 244, 206], wm);
      ctx.beginPath();
      ctx.arc(sx, sy, sunR, 0, Math.PI * 2);
      ctx.fill();

      // 多层手绘动漫积雨云（顶部橘金高光镶边）
      const cloudLayers = [
        { y: h * 0.42, p: 0.08, r: 58, col: mixRGB([84, 62, 86], [182, 86, 82], wm), rim: `rgba(255, 214, 148, ${(0.35 + wm * 0.55).toFixed(3)})` },
        { y: h * 0.52, p: 0.12, r: 44, col: mixRGB([112, 74, 86], [228, 122, 80], wm), rim: `rgba(255, 234, 178, ${(0.4 + wm * 0.5).toFixed(3)})` }
      ];
      cloudLayers.forEach((cl, ci) => {
        const cOff = ((g.camera.x * cl.p) % 210 + 210) % 210;
        ctx.save();
        ctx.fillStyle = cl.col;
        ctx.strokeStyle = cl.rim;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let x = -210; x <= w + 240; x += 170) {
          const cx = x - cOff + ci * 75;
          const cy = cl.y + Math.sin(cx * 0.01 + ci) * 10;
          ctx.moveTo(cx - cl.r * 1.1, cy + cl.r * 0.35);
          ctx.arc(cx - cl.r * 0.45, cy + 4, cl.r * 0.58, Math.PI * 0.92, Math.PI * 1.95);
          ctx.arc(cx + cl.r * 0.12, cy - cl.r * 0.24, cl.r * 0.72, Math.PI * 1.02, Math.PI * 1.92);
          ctx.arc(cx + cl.r * 0.72, cy + 8, cl.r * 0.48, Math.PI * 1.05, Math.PI * 0.12);
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // 远方海岸礁石山岬与小灯塔剪影
      const horizonY = clamp(g.level.seaY - g.camera.y - 42, h * 0.55, h * 0.82);
      ctx.save();
      const headX = w * 0.18 - ((g.camera.x * 0.09) % (w + 300)) * 0.25;
      ctx.fillStyle = mixRGB([40, 32, 54], [62, 34, 48], wm);
      ctx.beginPath();
      ctx.moveTo(headX - 180, horizonY + 10);
      ctx.quadraticCurveTo(headX - 60, horizonY - 62, headX + 80, horizonY - 40);
      ctx.quadraticCurveTo(headX + 190, horizonY - 18, headX + 260, horizonY + 10);
      ctx.closePath();
      ctx.fill();
      // 小海堤灯塔剪影
      ctx.fillRect(headX + 52, horizonY - 76, 8, 38);
      ctx.fillStyle = "#fff2c2";
      ctx.beginPath();
      ctx.arc(headX + 56, horizonY - 78, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      } // end procedural sun/clouds/headland fallback

      // 暖橘互动微风粒子
      if (this.breezeParticles.length > 0) {
        ctx.save();
        this.breezeParticles.forEach((bp) => {
          ctx.globalAlpha = clamp(bp.life / bp.maxLife, 0, 1) * 0.8;
          ctx.fillStyle = "#ffe0a2";
          ctx.beginPath();
          ctx.arc(bp.x, bp.y, bp.size, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.restore();
      }

      // 远景背景漂浮祈愿灯笼（柔晕水彩小灯轮廓替换方块，worldRise 灯笼在 drawEntities 绘制防重影）
      this.wishLanterns.forEach((ln) => {
        if (ln.worldRise) return;
        const lx = (((ln.x - g.camera.x * 0.14) % (w + 160)) + (w + 160)) % (w + 160) - 80;
        const ly = (((ln.y - time * 0.001 * ln.speed) % (h * 0.85)) + h * 0.85) % (h * 0.85);
        const hr = Math.max(0.5, ln.size * 2.2);
        const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, hr);
        lg.addColorStop(0, "rgba(255, 234, 178, 0.48)");
        lg.addColorStop(0.5, "rgba(245, 188, 112, 0.16)");
        lg.addColorStop(1, "rgba(245, 188, 112, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, hr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255, 224, 158, 0.72)";
        ctx.beginPath();
        ctx.ellipse(lx, ly, Math.max(0.5, ln.size * 0.48), Math.max(0.5, ln.size * 0.62), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 198, 128, 0.42)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(lx, ly + ln.size * 0.62);
        ctx.lineTo(lx + Math.sin(time * 0.002 + ln.phase) * 1.4, ly + ln.size * 1.05);
        ctx.stroke();
      });

      // 远景海上高架桥与周期发光列车剪影（ch2_far 已绘水彩桥与列车，生效时隐藏避免双列车重影）
      if (!usedFar) {
        const horizonY = clamp(g.level.seaY - g.camera.y - 42, h * 0.55, h * 0.82);
        ctx.fillStyle = "rgba(32, 22, 42, 0.65)";
        ctx.fillRect(0, horizonY, w, 7);
        for (let x = -((g.camera.x * 0.16) % 90); x < w + 90; x += 90) {
          ctx.fillRect(x, horizonY, 9, h - horizonY);
        }

        const trainScreenX = (this.trainX - g.camera.x * 0.16);
        if (trainScreenX > -320 && trainScreenX < w + 120) {
          for (let c = 0; c < 6; c++) {
            const cx = trainScreenX + c * 38;
            ctx.fillStyle = "rgba(24, 16, 36, 0.9)";
            ctx.fillRect(cx, horizonY - 12, 34, 11);
            ctx.fillStyle = "rgba(255, 228, 164, 0.92)";
            for (let wx = 4; wx < 30; wx += 9) ctx.fillRect(cx + wx, horizonY - 9, 5, 4);
          }
        }
      }
    },

    drawReflectionLayer(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;
      const seaY = g.level.seaY;
      const seaScreenY = seaY - g.camera.y;
      const zoom = Math.max(0.25, g.camera.zoom || 1);
      const padX = Math.max(0, (w / zoom - w) * 0.5) + 48;
      const padBottom = Math.max(0, (h / zoom - h) * 0.5) + 48;
      const viewLeft = -padX;
      const viewW = w + padX * 2;
      const viewBottom = h + padBottom;
      if (seaScreenY >= viewBottom) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(viewLeft, seaScreenY, viewW, Math.max(1, viewBottom - seaScreenY));
      ctx.clip();

      const waterGrad = ctx.createLinearGradient(0, seaScreenY, 0, viewBottom);
      waterGrad.addColorStop(0, "rgba(116, 62, 74, 0.9)");
      waterGrad.addColorStop(0.5, "rgba(34, 24, 52, 0.96)");
      waterGrad.addColorStop(1, "#0d0c1f");
      ctx.fillStyle = waterGrad;
      ctx.fillRect(viewLeft, seaScreenY, viewW, Math.max(1, viewBottom - seaScreenY));

      // 实时倒影世界实体
      ctx.save();
      ctx.translate(-g.camera.x, seaScreenY);
      ctx.scale(1, -0.72);
      ctx.translate(0, -seaY);
      ctx.globalAlpha = 0.28;
      this.drawEntities(renderer, ctx, time, true);
      renderer.drawTraveler(ctx, time, true);
      ctx.restore();

      // 海岸线白色拍岸浪花 + 碎金波光（随 coastWarmth 增强）
      const wm = clamp(this.coastWarmth, 0, 1);
      ctx.strokeStyle = `rgba(255, 248, 236, ${(0.28 + wm * 0.16).toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let x = viewLeft; x <= viewLeft + viewW; x += 28) {
        const wy = seaScreenY + 3 + Math.sin(x * 0.03 + time * 0.004) * 2.2;
        if (x === viewLeft) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 214, 138, ${(0.18 + wm * 0.36).toFixed(3)})`;
      ctx.lineWidth = 1.6;
      for (let y = seaScreenY + 10; y < viewBottom; y += 11) {
        const shift = Math.sin(time * 0.0024 + y * 0.16) * 22;
        const spread = lerp(65, 165, wm);
        ctx.beginPath();
        ctx.moveTo(w * 0.68 - spread + shift, y);
        ctx.lineTo(w * 0.68 + spread + shift * 0.6, y);
        ctx.stroke();
      }
      ctx.restore();
    },

    drawEntities(renderer, ctx, time, isReflection = false) {
      const g = renderer.game;
      const p = g.player;
      const lvl = g.level;

      // 高架桥石墩平台（3-Slice 水彩无缝拼接：栏杆立于 pl.y 之上，slim 细台截去巨墩）
      (lvl.platforms || []).forEach((pl) => {
        ctx.save();
        const isSlim = pl.style === "viaduct_slim";
        const drewViaduct = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.drawPlatform3Slice === "function" &&
          NS.AssetLoader.drawPlatform3Slice(
            ctx,
            "ch2_viaduct",
            pl.x,
            pl.y,
            pl.w,
            pl.h,
            isSlim
              ? { leftCap: 0.16, rightCap: 0.16, topSurfaceRatio: 0.58, srcHeightRatio: 0.56, visualHeight: 40 }
              : { leftCap: 0.16, rightCap: 0.16, topSurfaceRatio: 0.34, visualHeight: Math.max(pl.h + 28, 92) }
          )
        );
        if (drewViaduct) {
          ctx.restore();
          return;
        }

        // 复古海堤低铁艺栏杆轮廓（仅 viaduct 且非倒影）
        if (pl.style === "viaduct" && !isReflection) {
          ctx.strokeStyle = "rgba(26, 18, 38, 0.68)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(pl.x + 6, pl.y - 11);
          ctx.lineTo(pl.x + pl.w - 6, pl.y - 11);
          ctx.moveTo(pl.x + 6, pl.y - 5.5);
          ctx.lineTo(pl.x + pl.w - 6, pl.y - 5.5);
          for (let rx = pl.x + 12; rx < pl.x + pl.w - 6; rx += 28) {
            ctx.moveTo(rx, pl.y - 12);
            ctx.lineTo(rx, pl.y);
          }
          ctx.stroke();
          ctx.strokeStyle = "rgba(255, 212, 148, 0.22)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(pl.x + 6, pl.y - 11.8);
          ctx.lineTo(pl.x + pl.w - 6, pl.y - 11.8);
          ctx.stroke();
        }

        const stoneGrad = ctx.createLinearGradient(0, pl.y, 0, pl.y + pl.h);
        stoneGrad.addColorStop(0, "#2e223d");
        stoneGrad.addColorStop(0.6, "#221a32");
        stoneGrad.addColorStop(1, "#161124");
        ctx.fillStyle = stoneGrad;
        ctx.fillRect(pl.x, pl.y, pl.w, pl.h);

        // 手绘石砖横缝与错落竖缝
        ctx.strokeStyle = "rgba(10, 7, 18, 0.28)";
        ctx.lineWidth = 1;
        for (let row = 0; row * 18 + 14 < pl.h; row++) {
          const ry = pl.y + 14 + row * 18;
          ctx.beginPath();
          ctx.moveTo(pl.x + 1, ry);
          ctx.lineTo(pl.x + pl.w - 1, ry);
          const stagger = (row % 2) * 20;
          for (let bx = pl.x + 22 + stagger; bx < pl.x + pl.w - 6; bx += 40) {
            ctx.moveTo(bx, ry - 18 < pl.y + 5 ? pl.y + 5 : ry - 18);
            ctx.lineTo(bx, ry);
          }
          ctx.stroke();
          ctx.strokeStyle = "rgba(255, 224, 178, 0.06)";
          ctx.beginPath();
          ctx.moveTo(pl.x + 2, ry + 1);
          ctx.lineTo(pl.x + pl.w - 2, ry + 1);
          ctx.stroke();
          ctx.strokeStyle = "rgba(10, 7, 18, 0.28)";
        }

        // 桥墩拱洞柔和暗部渐变
        if (pl.style === "viaduct") {
          for (let ax = pl.x + 36; ax < pl.x + pl.w - 40; ax += 88) {
            const acx = ax + 24;
            const acy = pl.y + pl.h;
            const archGrad = ctx.createLinearGradient(0, acy - 28, 0, acy);
            archGrad.addColorStop(0, "rgba(10, 8, 22, 0.62)");
            archGrad.addColorStop(0.65, "rgba(28, 20, 42, 0.42)");
            archGrad.addColorStop(1, "rgba(245, 194, 123, 0.14)");
            ctx.fillStyle = archGrad;
            ctx.beginPath();
            ctx.arc(acx, acy, 24, Math.PI, 0);
            ctx.fill();
            ctx.strokeStyle = "rgba(255, 206, 138, 0.20)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(acx, acy, 24, Math.PI + 0.08, -0.08);
            ctx.stroke();
          }
        }

        // 桥面暖橘倒角石缘、两端复古石柱墩头、矮桥灯与海面浪雾过渡
        ctx.fillStyle = "#e89c58";
        ctx.fillRect(pl.x + 2, pl.y + 2, pl.w - 4, 2.2);
        ctx.fillStyle = "#ffd494";
        ctx.beginPath();
        ctx.moveTo(pl.x + 2.5, pl.y);
        ctx.lineTo(pl.x + pl.w - 2.5, pl.y);
        ctx.lineTo(pl.x + pl.w, pl.y + 2.6);
        ctx.lineTo(pl.x, pl.y + 2.6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(14, 10, 24, 0.72)";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(pl.x + 0.6, pl.y + 0.6, pl.w - 1.2, pl.h - 1.2);

        if (pl.style === "viaduct") {
          // 桥墩底部与海面交接处柔和浪雾过渡
          const mistBottom = Math.min(pl.y + pl.h, lvl.seaY || pl.y + pl.h);
          if (mistBottom >= pl.y + pl.h - 18) {
            const mistGrad = ctx.createLinearGradient(0, pl.y + pl.h - 24, 0, pl.y + pl.h + 4);
            mistGrad.addColorStop(0, "rgba(255, 224, 186, 0)");
            mistGrad.addColorStop(1, "rgba(255, 232, 204, 0.24)");
            ctx.fillStyle = mistGrad;
            ctx.fillRect(pl.x - 4, pl.y + pl.h - 24, pl.w + 8, 28);
          }

          if (!isReflection && pl.w >= 180) {
            // 两端复古石柱墩头
            [pl.x + 4, pl.x + pl.w - 14].forEach((bx) => {
              ctx.fillStyle = "#3a2c4a";
              ctx.strokeStyle = "rgba(14, 10, 24, 0.68)";
              ctx.lineWidth = 1.1;
              ctx.fillRect(bx, pl.y - 16, 10, 16);
              ctx.strokeRect(bx, pl.y - 16, 10, 16);
              ctx.fillStyle = "#ffd494";
              ctx.fillRect(bx - 1.5, pl.y - 18.5, 13, 3);
            });

            // 沿桥栏点缀 1~3 盏随风微亮的矮桥灯（零 shadowBlur）
            const lampCount = pl.w >= 620 ? 3 : pl.w >= 340 ? 2 : 1;
            for (let li = 0; li < lampCount; li++) {
              const lx = pl.x + pl.w * ((li + 1) / (lampCount + 1));
              const ly = pl.y - 17;
              const flicker = 0.88 + 0.12 * Math.sin(time * 0.004 + lx * 0.05);
              ctx.strokeStyle = "rgba(26, 18, 38, 0.78)";
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(lx, pl.y);
              ctx.lineTo(lx, ly);
              ctx.stroke();

              const lg = ctx.createRadialGradient(lx, ly - 1, 1, lx, ly - 1, 22 * flicker);
              lg.addColorStop(0, "rgba(255, 242, 198, 0.72)");
              lg.addColorStop(0.5, "rgba(245, 196, 118, 0.24)");
              lg.addColorStop(1, "rgba(245, 196, 118, 0)");
              ctx.fillStyle = lg;
              ctx.beginPath();
              ctx.arc(lx, ly - 1, 22 * flicker, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = "#fff5d2";
              ctx.beginPath();
              ctx.arc(lx, ly - 1, 2.3, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();
      });

      // 第三幕：璀璨流动光桥（三层半透明暖金柔光 + 桥底垂落光丝，零 shadowBlur）
      if (lvl.isBridgeAct) {
        const seaY = lvl.seaY || 540;
        this.bridgeTiles.forEach((tile) => {
          if (!tile.lit || tile.dissolved) return;
          ctx.save();
          ctx.globalAlpha *= clamp(tile.alpha, 0, 1);
          const bob = Math.sin(time * 0.005 + tile.x * 0.03) * 3;
          // 垂落海面的纤细光柱丝
          const beamG = ctx.createLinearGradient(0, tile.y + bob + 6, 0, seaY);
          beamG.addColorStop(0, "rgba(255, 224, 152, 0.22)");
          beamG.addColorStop(1, "rgba(255, 210, 128, 0)");
          ctx.fillStyle = beamG;
          ctx.fillRect(tile.x + 12, tile.y + bob + 6, tile.w - 24, Math.max(0, seaY - (tile.y + bob + 6)));

          const tileImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
            ? NS.AssetLoader.getImage("ch2_light_tile")
            : null;
          if (tileImg) {
            ctx.drawImage(tileImg, tile.x - 10, tile.y + bob - 8, tile.w + 20, 26);
          } else {
            ctx.fillStyle = "rgba(255, 206, 118, 0.18)";
            ctx.fillRect(tile.x - 4, tile.y + bob - 5, tile.w + 8, 18);
            ctx.fillStyle = "rgba(255, 226, 152, 0.44)";
            ctx.fillRect(tile.x - 1, tile.y + bob - 2, tile.w + 2, 12);
            ctx.fillStyle = "rgba(255, 244, 206, 0.90)";
            ctx.fillRect(tile.x + 2, tile.y + bob, tile.w - 4, 7);
            ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
            ctx.fillRect(tile.x + 4, tile.y + bob, tile.w - 8, 1.3);
          }
          ctx.restore();
        });
      }

      // 世界坐标升空绘本祈愿灯笼（同步映入海面倒影，零 shadowBlur）
      this.wishLanterns.forEach((ln) => {
        if (!ln.worldRise) return;
        const lx = ln.x + Math.sin(time * 0.0014 + ln.phase) * 14;
        const ly = ln.y;
        const lw = ln.size * 1.45;
        const lh = ln.size * 1.72;
        const glowR = ln.size * 3.1;
        ctx.save();
        const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, glowR);
        lg.addColorStop(0, "rgba(255, 244, 204, 0.68)");
        lg.addColorStop(0.45, "rgba(245, 194, 123, 0.24)");
        lg.addColorStop(1, "rgba(245, 194, 123, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, glowR, 0, Math.PI * 2);
        ctx.fill();

        const lanternImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch2_lantern")
          : null;
        if (lanternImg) {
          const lh = Math.max(22, ln.size * 3.1);
          const lw = lh * (lanternImg.naturalWidth / Math.max(1, lanternImg.naturalHeight));
          ctx.drawImage(lanternImg, lx - lw * 0.5, ly - lh * 0.5, lw, lh);
        } else {
        const bodyGrad = ctx.createLinearGradient(0, ly - lh / 2, 0, ly + lh / 2);
        bodyGrad.addColorStop(0, "rgba(255, 240, 196, 0.92)");
        bodyGrad.addColorStop(1, "rgba(245, 182, 108, 0.82)");
        ctx.fillStyle = bodyGrad;
        renderer.roundRect(ctx, lx - lw / 2, ly - lh / 2, lw, lh, 3.2);
        ctx.fill();
        ctx.strokeStyle = "rgba(86, 48, 30, 0.36)";
        ctx.lineWidth = 0.9;
        ctx.stroke();

        ctx.fillStyle = "rgba(104, 62, 42, 0.72)";
        ctx.fillRect(lx - lw * 0.36, ly - lh / 2 - 1.6, lw * 0.72, 2.2);

        const sway = Math.sin(time * 0.003 + ln.phase) * 2.2;
        ctx.strokeStyle = "rgba(255, 202, 128, 0.68)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(lx, ly + lh / 2);
        ctx.lineTo(lx + sway, ly + lh / 2 + Math.min(10, ln.size * 0.95));
        ctx.stroke();
        }
        ctx.restore();
      });

      // 空中灯笼摆荡锚点（常驻细古金悬环与星芒锚心，与纯装饰升空灯笼清晰区分）
      (lvl.lanternAnchors || []).forEach((la) => {
        const d = Math.hypot(p.x - la.x, p.y - 20 - la.y);
        const inRange = d < SWING_LOCK_RANGE && g.saveData.unlockedSkills.tether;
        ctx.save();
        const glow = ctx.createRadialGradient(la.x, la.y, 4, la.x, la.y, inRange ? 54 : 36);
        glow.addColorStop(0, inRange ? "rgba(255, 226, 156, 0.82)" : "rgba(255, 196, 120, 0.45)");
        glow.addColorStop(1, "rgba(255, 196, 120, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(la.x, la.y, inRange ? 54 : 36, 0, Math.PI * 2);
        ctx.fill();

        // 常驻细古金悬环（即使不在锁定范围内也一眼认出可抓取）
        ctx.strokeStyle = inRange ? "rgba(255, 232, 168, 0.82)" : "rgba(229, 195, 126, 0.50)";
        ctx.lineWidth = inRange ? 1.5 : 1.1;
        ctx.beginPath();
        ctx.arc(la.x, la.y, 22, 0, Math.PI * 2);
        ctx.stroke();

        if (inRange && !isReflection) {
          ctx.strokeStyle = "rgba(245, 194, 123, 0.72)";
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(la.x, la.y, 28, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        const lanternAnchorImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch2_lantern")
          : null;
        if (lanternAnchorImg) {
          const lh = inRange ? 46 : 40;
          const lw = lh * (lanternAnchorImg.naturalWidth / Math.max(1, lanternAnchorImg.naturalHeight));
          ctx.drawImage(lanternAnchorImg, la.x - lw * 0.5, la.y - lh * 0.44, lw, lh);
        } else {
          ctx.fillStyle = "#fff4d4";
          ctx.fillRect(la.x - 7, la.y - 9, 14, 18);
        }
        // 锚心四角星芒（提示可挂接光丝）
        if (!isReflection) {
          const ar = inRange ? 5.6 : 4.0;
          ctx.fillStyle = inRange ? "#fff4cf" : "rgba(255, 228, 164, 0.84)";
          ctx.beginPath();
          ctx.moveTo(la.x, la.y - ar - 2);
          ctx.lineTo(la.x + ar * 0.34, la.y - ar * 0.34 - 2);
          ctx.lineTo(la.x + ar, la.y - 2);
          ctx.lineTo(la.x + ar * 0.34, la.y + ar * 0.34 - 2);
          ctx.lineTo(la.x, la.y + ar - 2);
          ctx.lineTo(la.x - ar * 0.34, la.y + ar * 0.34 - 2);
          ctx.lineTo(la.x - ar, la.y - 2);
          ctx.lineTo(la.x - ar * 0.34, la.y - ar * 0.34 - 2);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      });

      // 呼吸预瞄微丝：未摆荡时仅指向 SWING_LOCK_RANGE 内唯一最近的灯笼（零 shadowBlur）
      if (!isReflection && !this.swingAnchor && g.saveData.unlockedSkills.tether) {
        let bestAnchor = null;
        let bestD = SWING_LOCK_RANGE;
        (lvl.lanternAnchors || []).forEach((la) => {
          const d = Math.hypot(p.x - la.x, p.y - 20 - la.y);
          if (d < bestD) {
            bestD = d;
            bestAnchor = la;
          }
        });
        if (bestAnchor) {
          const closeness = clamp(1 - bestD / SWING_LOCK_RANGE, 0, 1);
          const pulse = 0.5 + 0.5 * Math.sin(time * 0.0052);
          const wireAlpha = lerp(0.16, 0.34, closeness * 0.65 + pulse * 0.35);
          const sx = p.x;
          const sy = p.y - 20;
          const tx = bestAnchor.x;
          const ty = bestAnchor.y;
          const sag = 10 + (1 - closeness) * 14 + Math.sin(time * 0.004) * 3;
          const mx = (sx + tx) * 0.5;
          const my = (sy + ty) * 0.5 + sag;

          ctx.save();
          ctx.lineCap = "round";
          ctx.strokeStyle = `rgba(255, 224, 156, ${(wireAlpha * 0.42).toFixed(3)})`;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(mx, my, tx, ty);
          ctx.stroke();

          ctx.strokeStyle = `rgba(255, 240, 200, ${wireAlpha.toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([4, 6]);
          ctx.lineDashOffset = -(time * 0.022);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(mx, my, tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.lineDashOffset = 0;

          ctx.fillStyle = `rgba(255, 236, 182, ${(wireAlpha + 0.2).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(tx, ty, Math.max(0.5, 2.6 + pulse * 1.1), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 双轨开关 / 折射中继点（旋转古金星纹法阵底座）
      (lvl.spiritSwitches || []).forEach((sw) => {
        const nearDispatch = Math.hypot(p.x - sw.x, p.y - sw.y) < DISPATCH_RANGE;
        const ringCol = sw.active ? "#7be0e8" : nearDispatch ? "#f5d28c" : "rgba(229, 195, 126, 0.48)";
        const rot = time * (sw.active ? 0.0014 : 0.0005);
        ctx.save();
        ctx.translate(sw.x, sw.y);
        const sg = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
        sg.addColorStop(0, sw.active ? "rgba(123, 224, 232, 0.28)" : "rgba(229, 195, 126, 0.16)");
        sg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, 28, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.rotate(rot);
        ctx.strokeStyle = ringCol;
        ctx.lineWidth = sw.active ? 2.0 : 1.3;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 20 + Math.sin(time * 0.004) * 1.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = ringCol;
        ctx.lineWidth = 1.0;
        ctx.globalAlpha *= sw.active ? 0.9 : 0.55;
        ctx.strokeRect(-8, -8, 16, 16);
        ctx.rotate(Math.PI * 0.25);
        ctx.strokeRect(-8, -8, 16, 16);
        ctx.restore();

        ctx.fillStyle = sw.active ? "#a8f4ff" : "#f5d28c";
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(2, -2);
        ctx.lineTo(6, 0);
        ctx.lineTo(2, 2);
        ctx.lineTo(0, 6);
        ctx.lineTo(-2, 2);
        ctx.lineTo(-6, 0);
        ctx.lineTo(-2, -2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        if (!isReflection && nearDispatch && !sw.active) {
          const swLabel = g.inputMode === "touch"
            ? (sw.label || "").replace(/长按\s*E/g, "按住「共鸣」").replace(/按\s*E/g, "点按「派发」")
            : sw.label;
          ctx.save();
          ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#f5e4bc";
          ctx.fillText(swLabel, sw.x, sw.y - 30);
          ctx.restore();
        }
        // 中继点激活后，向最近沉默之墙浮现淡青星纹瞄准虚线，清晰传达“声波 -> 中继放大 -> 破壁”
        if (!isReflection && sw.role === "relay" && sw.active) {
          const targetWall = (lvl.silenceWalls || []).reduce((best, swall) => {
            if (swall.broken) return best;
            const d = Math.hypot(swall.x + swall.w * 0.5 - sw.x, swall.y + swall.h * 0.5 - sw.y);
            if (d > 320) return best;
            if (!best || d < best.d) return { swall, d };
            return best;
          }, null);
          if (targetWall) {
            const wx = targetWall.swall.x + targetWall.swall.w * 0.5;
            const wy = targetWall.swall.y + targetWall.swall.h * 0.45;
            ctx.save();
            ctx.strokeStyle = `rgba(123, 224, 232, ${(0.45 + 0.25 * Math.sin(time * 0.005)).toFixed(3)})`;
            ctx.lineWidth = 1.6;
            ctx.setLineDash([5, 7]);
            ctx.lineDashOffset = -(time * 0.025);
            ctx.beginPath();
            ctx.moveTo(sw.x, sw.y);
            ctx.lineTo(wx, wy);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        }
      });

      // 未驻守中继时的淡青引导微丝
      if (!isReflection && this.relayGuide) {
        const rg = this.relayGuide;
        const alpha = clamp(1 - rg.age / rg.duration, 0, 1);
        const mx = (rg.sx + rg.tx) * 0.5;
        const my = Math.min(rg.sy, rg.ty) - 42;
        ctx.save();
        ctx.globalAlpha *= alpha * 0.85;
        ctx.strokeStyle = "#8ef0ff";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -(time * 0.03);
        ctx.beginPath();
        ctx.moveTo(rg.sx, rg.sy);
        ctx.quadraticCurveTo(mx, my, rg.tx, rg.ty);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(rg.tx, rg.ty, 22 + (1 - alpha) * 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 复古海港锻铁格栅海闸门（水彩贴图就绪时隐藏旧矩形铁梁/滑轮）
      (lvl.gates || []).forEach((gate) => {
        const curH = gate.h * (1 - gate.openProgress);
        const cx = gate.x + gate.w / 2;
        const gateImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch2_gate")
          : null;
        ctx.save();
        if (!gateImg) {
          // 顶部铁横梁与双小滑轮（仅程序化回退时绘制）
          ctx.fillStyle = "#263042";
          ctx.strokeStyle = "rgba(123, 224, 232, 0.5)";
          ctx.lineWidth = 1.2;
          ctx.fillRect(gate.x - 5, gate.y - 8, gate.w + 10, 9);
          ctx.strokeRect(gate.x - 5, gate.y - 8, gate.w + 10, 9);
          [gate.x + 4, gate.x + gate.w - 4].forEach((px) => {
            ctx.fillStyle = "#48586e";
            ctx.beginPath();
            ctx.arc(px, gate.y - 3.5, 3, 0, Math.PI * 2);
            ctx.fill();
          });
        }

        if (curH > 2) {
          if (gateImg) {
            ctx.save();
            const drawH = gate.h + 14;
            const drawW = drawH * (gateImg.naturalWidth / Math.max(1, gateImg.naturalHeight));
            ctx.beginPath();
            ctx.rect(cx - drawW * 0.55, gate.y - 8, drawW * 1.1, curH + 10);
            ctx.clip();
            ctx.drawImage(gateImg, cx - drawW * 0.5, gate.y - gate.h * gate.openProgress - 8, drawW, drawH);
            ctx.restore();
          } else {
          const fillG = ctx.createLinearGradient(gate.x, gate.y, gate.x + gate.w, gate.y);
          fillG.addColorStop(0, "rgba(22, 42, 62, 0.85)");
          fillG.addColorStop(0.5, "rgba(72, 168, 192, 0.34)");
          fillG.addColorStop(1, "rgba(22, 42, 62, 0.85)");
          ctx.fillStyle = fillG;
          ctx.fillRect(gate.x, gate.y, gate.w, curH);

          // 3 根竖向锻铁栏杆 + 2 道横向箍环
          ctx.strokeStyle = "rgba(138, 224, 236, 0.72)";
          ctx.lineWidth = 2.0;
          [0.2, 0.5, 0.8].forEach((u) => {
            ctx.beginPath();
            ctx.moveTo(gate.x + gate.w * u, gate.y);
            ctx.lineTo(gate.x + gate.w * u, gate.y + curH);
            ctx.stroke();
          });
          ctx.strokeStyle = "#3a4d62";
          ctx.lineWidth = 2.2;
          [0.32, 0.72].forEach((u) => {
            if (curH > gate.h * u) {
              ctx.beginPath();
              ctx.moveTo(gate.x - 2, gate.y + curH * u);
              ctx.lineTo(gate.x + gate.w + 2, gate.y + curH * u);
              ctx.stroke();
            }
          });

          // 中心青蓝封印菱印（随开启进度渐隐）
          if (curH > 44) {
            ctx.globalAlpha *= clamp(1 - gate.openProgress * 1.4, 0, 1);
            const sy = gate.y + curH * 0.5;
            ctx.fillStyle = "#b8f4ff";
            ctx.beginPath();
            ctx.moveTo(cx, sy - 9);
            ctx.lineTo(cx + 6.5, sy);
            ctx.lineTo(cx, sy + 9);
            ctx.lineTo(cx - 6.5, sy);
            ctx.closePath();
            ctx.fill();
          }
          }
        }
        // 余晖倒计时暖金细条（仅当开关已断开、正在 1.4s 缓冲中时提示）
        if (!isReflection && gate.open && gate.graceTimer > 0) {
          const linked = (lvl.spiritSwitches || []).find((sw) => sw.targetGate === gate.id);
          if (!(linked && linked.active)) {
            const frac = clamp(gate.graceTimer / 1.4, 0, 1);
            const bw = 46;
            ctx.fillStyle = "rgba(18, 24, 38, 0.55)";
            ctx.fillRect(cx - bw * 0.5, gate.y - 16, bw, 3.5);
            ctx.fillStyle = "#ffd98c";
            ctx.fillRect(cx - bw * 0.5, gate.y - 16, bw * frac, 3.5);
          }
        }
        ctx.restore();
      });

      // 沉默之墙：「潮汐冰晶沉默障」（多面体海蓝冰晶簇 + 内部暗潮漩涡 + 3 枚共鸣音叉印，零 shadowBlur）
      (lvl.silenceWalls || []).forEach((sw) => {
        if (sw.broken) return;
        const cx = sw.x + sw.w / 2;
        const cy = sw.y + sw.h / 2;
        const dist = Math.hypot(p.x - cx, p.y - 20 - cy);
        const near = dist <= 230;
        if (!isReflection && near && !sw._whispered && sw.whisper) {
          sw._whispered = true;
          if (g.sound && typeof g.sound.playWhisperBreath === "function") g.sound.playWhisperBreath();
        }
        const waveNear = this.waves.length > 0;
        const vib = (near || waveNear ? 1.8 : 0.4) * Math.sin(time * (waveNear ? 0.032 : 0.008) + sw.x);
        const bw = Math.max(sw.w * 0.72, 18);
        const mistR = Math.max(0.5, Math.max(sw.w || 0, sw.h || 0) * 0.72);

        ctx.save();
        const mist = ctx.createRadialGradient(cx, cy, 4, cx, cy, mistR);
        mist.addColorStop(0, waveNear ? "rgba(123, 224, 232, 0.34)" : "rgba(74, 152, 212, 0.25)");
        mist.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = mist;
        ctx.beginPath();
        ctx.arc(cx, cy, mistR, 0, Math.PI * 2);
        ctx.fill();

        // 优先绘制自然宽高比水彩冰晶墙，居中接地防挤扁
        const drewIceWall = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.drawPropBottomCenter === "function" &&
          NS.AssetLoader.drawPropBottomCenter(ctx, "ch2_ice_wall", cx + vib * 0.6, sw.y + sw.h + 4, sw.h + 18, {
            alpha: near || waveNear ? 1.0 : 0.94
          })
        );
        if (!drewIceWall) {
        // 底座寒雾冰须（紧贴桥面）
        ctx.fillStyle = "rgba(42, 74, 112, 0.72)";
        ctx.beginPath();
        ctx.moveTo(cx - bw - 12, sw.y + sw.h);
        ctx.lineTo(cx - bw - 4, sw.y + sw.h - 22);
        ctx.lineTo(cx - 4, sw.y + sw.h - 14);
        ctx.lineTo(cx + bw + 5, sw.y + sw.h - 26);
        ctx.lineTo(cx + bw + 12, sw.y + sw.h);
        ctx.closePath();
        ctx.fill();

        // 主体多面体海蓝冰晶簇
        const iceG = ctx.createLinearGradient(cx - bw, sw.y, cx + bw, sw.y + sw.h);
        iceG.addColorStop(0, "rgba(122, 206, 240, 0.74)");
        iceG.addColorStop(0.42, "rgba(32, 68, 112, 0.86)");
        iceG.addColorStop(1, "rgba(18, 36, 66, 0.92)");
        ctx.fillStyle = iceG;
        ctx.strokeStyle = near || waveNear ? "rgba(196, 242, 255, 0.82)" : "rgba(132, 208, 245, 0.52)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx - bw + 2, sw.y + sw.h);
        ctx.lineTo(cx - bw - 5, sw.y + sw.h * 0.64);
        ctx.lineTo(cx - bw + 1, sw.y + sw.h * 0.28);
        ctx.lineTo(cx - bw * 0.28, sw.y + 8);
        ctx.lineTo(cx + 2, sw.y - 6);
        ctx.lineTo(cx + bw * 0.52, sw.y + 18);
        ctx.lineTo(cx + bw + 4, sw.y + sw.h * 0.44);
        ctx.lineTo(cx + bw - 1, sw.y + sw.h * 0.78);
        ctx.lineTo(cx + bw - 2, sw.y + sw.h);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 折光切面高光斜线
        ctx.strokeStyle = "rgba(220, 248, 255, 0.44)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(cx - bw * 0.28, sw.y + 8);
        ctx.lineTo(cx + 4, sw.y + sw.h * 0.46);
        ctx.lineTo(cx - bw + 3, sw.y + sw.h * 0.68);
        ctx.moveTo(cx + 2, sw.y - 6);
        ctx.lineTo(cx + 4, sw.y + sw.h * 0.46);
        ctx.lineTo(cx + bw - 1, sw.y + sw.h * 0.78);
        ctx.stroke();

        // 垂直排布的 3 枚「共鸣音叉环」（提示声波折射可击碎）
        for (let i = 0; i < 3; i++) {
          const gy = sw.y + sw.h * (0.28 + i * 0.22);
          const pulse = 0.65 + 0.35 * Math.sin(time * 0.006 + i * 1.4);
          const ringR = Math.max(0.5, (near || waveNear ? 7.2 : 5.4) + pulse * 1.4);
          ctx.strokeStyle = waveNear
            ? "#ffffff"
            : `rgba(140, 232, 255, ${(0.52 + pulse * 0.38).toFixed(3)})`;
          ctx.lineWidth = waveNear ? 2.0 : 1.4;
          ctx.beginPath();
          ctx.arc(cx + vib * (i % 2 === 0 ? 1 : -1), gy, ringR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#e6fbff";
          ctx.beginPath();
          ctx.arc(cx + vib * (i % 2 === 0 ? 1 : -1), gy, 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
        } // end procedural ice wall fallback

        // 共鸣音叉环（贴图态声波靠近或邻近时柔和浮现，保持清晰交互反馈）
        if (!drewIceWall || near || waveNear) {
          for (let i = 0; i < 3; i++) {
            const gy = sw.y + sw.h * (0.28 + i * 0.22);
            const pulse = 0.65 + 0.35 * Math.sin(time * 0.006 + i * 1.4);
            const ringR = Math.max(0.5, (near || waveNear ? 7.6 : 5.4) + pulse * 1.6);
            ctx.strokeStyle = waveNear
              ? "#f5efe2"
              : `rgba(140, 232, 255, ${((drewIceWall ? 0.68 : 0.52) + pulse * 0.26).toFixed(3)})`;
            ctx.lineWidth = waveNear ? 2.0 : 1.4;
            ctx.beginPath();
            ctx.arc(cx + vib * (i % 2 === 0 ? 1 : -1), gy, ringR, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.restore();

        if (!isReflection && near) {
          if (sw.whisper) {
            const jx = Math.sin(time * 0.01 + cx) * 1.4;
            const alpha = clamp(1 - (dist - 120) / 110, 0, 1) * 0.9;
            ctx.save();
            ctx.globalAlpha *= alpha;
            ctx.font = "italic 400 12.5px 'Noto Serif SC', 'Songti SC', serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "#e6f2fa";
            ctx.fillText(sw.whisper, cx + jx, sw.y - 16);
            ctx.restore();
          }
          if (sw.label) {
            ctx.save();
            ctx.font = "400 11.5px 'Noto Serif SC', 'Songti SC', serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "rgba(214, 234, 248, 0.80)";
            ctx.fillText(sw.label, cx, sw.y + sw.h + 14);
            ctx.restore();
          }
        }
      });

      // 爆散冰晶菱片渲染（零 shadowBlur）
      if (!isReflection && this.shatterDebris.length > 0) {
        this.shatterDebris.forEach((d) => {
          const a = clamp(d.life / d.maxLife, 0, 1);
          ctx.save();
          ctx.translate(d.x, d.y);
          ctx.rotate(d.rot);
          ctx.globalAlpha *= a;
          ctx.fillStyle = d.color;
          ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(0, -d.size);
          ctx.lineTo(d.size * 0.65, 0);
          ctx.lineTo(0, d.size);
          ctx.lineTo(-d.size * 0.65, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });
      }

      // 共鸣声波 & 折射波
      this.waves.forEach((w) => {
        const waveR = Math.max(0.5, w.r || 0.5);
        const alpha = clamp(1 - waveR / Math.max(1, w.maxR || 1), 0, 1);
        ctx.save();
        ctx.strokeStyle = w.color;
        ctx.globalAlpha *= alpha * 0.9;
        ctx.lineWidth = w.refracted ? 3.8 : 2.5;
        ctx.beginPath();
        ctx.arc(w.x, w.y, waveR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      // 连接主角与伴行光灵的光丝（摆荡态以 (p.x, p.y) 为轴按 p.tilt 旋转至抬手锚点；远距派发 > 420px 时出现微颤并转冷紫）
      if (!isReflection) {
        const face = p.facing || 1;
        let anchorX = p.x + face * 3;
        let anchorY = p.y - 24;
        if (this.swingAnchor) {
          const tilt = p.tilt || 0;
          const cosT = Math.cos(tilt);
          const sinT = Math.sin(tilt);
          const lx = face * 6;
          const ly = -33;
          anchorX = p.x + lx * cosT - ly * sinT;
          anchorY = p.y + lx * sinT + ly * cosT;
        }
        const dist = Math.hypot(anchorX - this.spirit.x, anchorY - this.spirit.y);
        const strained = this.spirit.mode === "dispatch" && dist > 420;
        const t = clamp((dist - 140) / 260, 0, 1);
        const strainT = strained ? clamp((dist - 420) / 140, 0, 1) : 0;
        const r = Math.round(lerp(245, strained ? 196 : 178, strained ? Math.max(t, 0.72) : t));
        const gg = Math.round(lerp(198, strained ? 128 : 128, strained ? Math.max(t, 0.72) : t));
        const bb = Math.round(lerp(122, 248, strained ? Math.max(t, 0.85) : t));
        ctx.save();
        ctx.strokeStyle = `rgba(${r}, ${gg}, ${bb}, ${this.swingAnchor ? 0.92 : strained ? 0.82 : 0.62})`;
        ctx.lineWidth = this.swingAnchor ? 2.6 : strained ? 1.9 : 1.7;
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY);
        if (this.swingAnchor) {
          ctx.lineTo(this.spirit.x, this.spirit.y);
        } else if (strained) {
          const segs = 6;
          const dx = this.spirit.x - anchorX;
          const dy = this.spirit.y - anchorY;
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          const amp = 2.5 + strainT * 4.5;
          for (let seg = 1; seg <= segs; seg++) {
            const u = seg / segs;
            const edgeFade = Math.sin(u * Math.PI);
            const jitter = Math.sin(time * 0.042 + seg * 2.1) * amp * edgeFade;
            ctx.lineTo(anchorX + dx * u + nx * jitter, anchorY + dy * u + ny * jitter);
          }
        } else {
          ctx.quadraticCurveTo((anchorX + this.spirit.x) / 2, (anchorY + this.spirit.y) / 2 + 12, this.spirit.x, this.spirit.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 伴行光灵本体
      ctx.save();
      const sg = ctx.createRadialGradient(this.spirit.x, this.spirit.y, 2, this.spirit.x, this.spirit.y, 30);
      sg.addColorStop(0, "rgba(255, 248, 212, 0.92)");
      sg.addColorStop(0.5, "rgba(245, 194, 123, 0.36)");
      sg.addColorStop(1, "rgba(245, 194, 123, 0)");
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(this.spirit.x, this.spirit.y, 30, 0, Math.PI * 2);
      ctx.fill();
      const spiritImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("ch2_spirit")
        : null;
      if (spiritImg) {
        const pulse = 1 + Math.sin(time * 0.0055) * 0.06;
        const sh = 42 * pulse;
        const sw = sh * (spiritImg.naturalWidth / Math.max(1, spiritImg.naturalHeight));
        ctx.drawImage(spiritImg, this.spirit.x - sw * 0.5, this.spirit.y - sh * 0.58, sw, sh);
      } else {
        ctx.fillStyle = "#fffef5";
        ctx.beginPath();
        ctx.arc(this.spirit.x, this.spirit.y, 5.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (!isReflection && lvl.isBridgeAct && this.bridgeChimeRings.length > 0) {
        this.bridgeChimeRings.forEach((ring) => {
          const bob = Math.sin(time * 0.0028 + ring.x * 0.01) * 4;
          const ry = ring.y + bob;
          const prog = ring.triggered ? 1 - ring.pulse : 0;
          const alpha = ring.triggered ? clamp(ring.pulse, 0, 1) * 0.85 : 0.72 + Math.sin(time * 0.004 + ring.x) * 0.16;
          if (alpha <= 0.02) return;
          ctx.save();
          ctx.globalAlpha *= alpha;
          const rr = ring.triggered ? 18 + prog * 28 : 16 + Math.sin(time * 0.0036 + ring.x) * 1.6;
          ctx.strokeStyle = "#ffe4a8";
          ctx.lineWidth = ring.triggered ? 2.4 : 1.6;
          ctx.beginPath();
          ctx.arc(ring.x, ry, Math.max(1, rr), 0, Math.PI * 2);
          ctx.stroke();
          if (!ring.triggered) {
            ctx.fillStyle = "#fff4d0";
            ctx.beginPath();
            ctx.moveTo(ring.x, ry - 5.5);
            ctx.lineTo(ring.x + 1.8, ry - 1.8);
            ctx.lineTo(ring.x + 5.5, ry);
            ctx.lineTo(ring.x + 1.8, ry + 1.8);
            ctx.lineTo(ring.x, ry + 5.5);
            ctx.lineTo(ring.x - 1.8, ry + 1.8);
            ctx.lineTo(ring.x - 5.5, ry);
            ctx.lineTo(ring.x - 1.8, ry - 1.8);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        });
      }

      if (!isReflection) {
        ctx.save();
        ctx.font = "400 12.5px 'Noto Serif SC', 'Songti SC', serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(245, 232, 200, 0.82)";
        (lvl.hints || []).forEach((h) => {
          const text = g.inputMode === "touch"
            ? (h.text || "")
                .replace(/长按\s*E/g, "按住「共鸣」")
                .replace(/按\s*E/g, "点按「派发」")
                .replace(/F\s*\/\s*J/g, "「折射」")
                .replace(/\bE\b/g, "「派发」")
            : h.text;
          ctx.fillText(text, h.x, h.y);
        });
        ctx.restore();
      }
    },

    drawForeground(renderer, ctx, time) {
      const g = renderer.game;
      ctx.save();
      this.fireflies.forEach((f) => {
        const fx = (((f.x - g.camera.x * 0.65) % (g.width + 120)) + (g.width + 120)) % (g.width + 120) - 60;
        const fy = f.y + Math.sin(time * 0.002 + f.phase) * 14;
        ctx.fillStyle = `rgba(255, 224, 152, ${0.25 + 0.45 * Math.abs(Math.sin(time * 0.003 + f.phase))})`;
        ctx.beginPath();
        ctx.arc(fx, fy, 2.1, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
  };

  NS.registerChapter(plugin);
})(window.MirrorStarlake);
