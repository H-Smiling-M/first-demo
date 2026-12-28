/* ============================================================================
   独立终章插件 · 《致此刻的信》(js/chapters/ch4-epilogue.js)
   ----------------------------------------------------------------------------
   自原第三章第四幕独立而出：
   - 完整星镜圣拱（长按 E 0.8s 共鸣蜕变 + 星徽命名仪式）
   - 4.2s 三段式「星图归位 · 三影合一」演出
   - 螺旋石砌星塔与旋转金色灯塔光束
   - 「未来的自己」火漆信件交接 & 湖畔盘膝打坐慢动作特写
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const plugin = {
    id: "epilogue",
    index: 3,
    themeColor: "#ffe29e",
    vignetteColor: "rgba(10, 12, 26, 0.34)",
    touchConfig: { skill1: null, skill2: null, interact: "共鸣" },

    waterRipples: [],
    memorySlices: [],
    stardust: Array.from({ length: 62 }, () => ({
      x: Math.random() * 1900,
      y: Math.random() * 520,
      size: 1.0 + Math.random() * 2.1,
      speed: 12 + Math.random() * 22,
      phase: Math.random() * Math.PI * 2
    })),

    getHaloBrightness() {
      return 1.12;
    },

    buildAct() {
      return {
        lakeY: 470,
        deathY: 540,
        camMaxY: 160,
        worldWidth: 2200,
        isSanctuary: true,
        spawn: { x: 120, y: 470 },
        platforms: [
          { id: "a4_water", x: -160, y: 470, w: 2500, h: 40, world: "both", style: "water" }
        ],
        barriers: [],
        plates: [],
        gates: [
          { id: "g4_sanctuary", x: 1370, y: 260, w: 22, h: 210, required: [], requiresMerged: true, open: false, openProgress: 0 }
        ],
        updrafts: [],
        checkpoints: [],
        shards: [],
        cocoonTriggers: [],
        storyNodes: [
          {
            id: "node_ch3_final",
            x: 1180,
            y: 470,
            color: "#ffe29e",
            landmarkType: "epilogue_mirror",
            promptLabel: "长按 E 共鸣 · 完整星镜圣拱",
            badgeLabel: "✦ 圣拱共鸣",
            caption: "潮水已退，星镜静立眼前，准备点亮新一岁的星灯。",
            choiceId: "ch3_c4"
          }
        ],
        hints: [],
        portal: { x: 1860, y: 470, type: "lighthouse", label: "迎接未来的来信" }
      };
    },

    onActLoad(engine, level) {
      this.waterRipples = [];
      this.memorySlices = [
        { id: "mem_ch1", x: 360, kind: "ch1", triggered: false, reveal: 0.16, note: 0 },
        { id: "mem_ch2", x: 660, kind: "ch2", triggered: false, reveal: 0.16, note: 1 },
        { id: "mem_ch3", x: 940, kind: "ch3", triggered: false, reveal: 0.16, note: 2 }
      ];
      engine.isMirrorWorld = false;
      engine.worldBlend = 0;

      if (engine.saveData.unlockedSkills.merged) {
        const g4 = level.gates.find((g) => g.requiresMerged);
        if (g4) {
          g4.open = true;
          g4.openProgress = 1;
        }
        const n = (level.storyNodes || [])[0];
        if (n) {
          n.activated = true;
          n.transformProgress = 1;
        }
      }
    },

    onRespawn() {},

    onSkillAction() {},

    getSolidPlatforms(engine) {
      return engine.level.platforms || [];
    },

    getShadowPose() {
      return null;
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
    },

    beginThreeWayMerge(engine) {
      engine.state = "merging";
      const node = (engine.level.storyNodes || [])[0];
      if (node) node.activated = true;

      engine.mergeAnim = {
        active: true,
        progress: 0,
        burstDone: false,
        rippleClock: 0,
        shadowStartX: engine.player.x - 160,
        shadowStartY: engine.player.y
      };
      engine.camera.targetZoom = 1.28;
      engine.camera.focusBiasX = 0;
      engine.camera.focusBiasY = -36;
      engine.sound.playMerge();
      engine.diegetic.spawnSkyCaption("过去、倒影与此刻，正在退潮后的湖面上慢慢合拢……", 8.0, "#ffe29e");
    },

    updateMerging(engine, rawDt) {
      const m = engine.mergeAnim;
      const p = engine.player;
      const t = Math.min(1, m.progress + rawDt / 4.2);
      m.progress = t;
      this.updateAmbientVisuals(engine, rawDt);

      // 同步推动圣拱蜕变
      const node = (engine.level.storyNodes || [])[0];
      if (node && node.activated) {
        node.transformProgress = Math.max(node.transformProgress || 0, Math.min(1, t * 1.35));
      }

      if (t < 0.35) {
        engine.camera.targetZoom = 1.28;
        engine.camera.focusBiasX = 0;
        engine.camera.focusBiasY = -36;
      }

      if (t >= 0.35 && t < 0.78) {
        if (Math.random() < 0.85) {
          const ang = Math.random() * Math.PI * 2;
          const dist = 70 + Math.random() * 90;
          const sx = p.x + Math.cos(ang) * dist;
          const sy = p.y - 20 + Math.sin(ang) * dist * 0.72;
          engine.particles.push({
            x: sx,
            y: sy,
            vx: (p.x - sx) * 2.1 - Math.sin(ang) * 42,
            vy: (p.y - 20 - sy) * 2.1 + Math.cos(ang) * 28,
            size: 1.8 + Math.random() * 2.2,
            color: Math.random() > 0.35 ? "#ffe29e" : "#8ef0ff",
            life: 0.56,
            maxLife: 0.56,
            noGravity: true
          });
        }
        m.rippleClock = (m.rippleClock || 0) + rawDt;
        if (m.rippleClock >= 0.42) {
          m.rippleClock = 0;
          this.waterRipples.push({ x: p.x, rx: 10, alpha: 0.92, color: "rgba(255, 226, 158, 0.82)" });
        }
      }

      const g4 = engine.level.gates.find((g) => g.requiresMerged);
      if (t >= 0.78) {
        if (!m.burstDone) {
          m.burstDone = true;
          engine.saveData.unlockedSkills.merged = true;
          engine.triggerShake(5.2, 0.42);
          engine.ripples.push({ x: p.x, y: p.y - 20, r: 16, alpha: 1, color: "#fff8dc", lineWidth: 5 });
          engine.ripples.push({ x: p.x, y: p.y - 20, r: 30, alpha: 0.92, color: "#ffe29e", lineWidth: 3.5 });
          engine.spawnParticles(p.x, p.y - 20, 48, "#ffe29e", 6.2, 1.55, true);
          engine.spawnParticles(p.x, p.y - 20, 32, "#8ef0ff", 5.0, 1.35, true);
          this.waterRipples.push({ x: p.x, rx: 14, alpha: 1, color: "rgba(255, 245, 200, 0.9)" });
          if (g4) {
            g4.open = true;
            for (let i = 0; i < 30; i++) {
              engine.particles.push({
                x: g4.x + g4.w * 0.5 + (Math.random() - 0.5) * 16,
                y: g4.y + Math.random() * g4.h,
                vx: 30 + Math.random() * 68,
                vy: -20 - Math.random() * 52,
                size: 2.2 + Math.random() * 2.4,
                color: Math.random() > 0.35 ? "#ffe29e" : "#fff4cf",
                life: 1.4 + Math.random() * 0.6,
                maxLife: 2.0,
                noGravity: true
              });
            }
          }
        }
        if (g4) g4.openProgress = Math.min(1, g4.openProgress + rawDt * 1.1);
        engine.camera.targetZoom = 1.0;
        engine.camera.focusBiasX = 0;
        engine.camera.focusBiasY = 0;
      }

      if (t >= 1) {
        m.active = false;
        engine.saveData.unlockedSkills.merged = true;
        engine.state = "playing";
        NS.SaveManager.save(engine.saveData);
        engine.updateHUD();
        engine.resize();
        engine.diegetic.spawnSkyCaption(`✦ 星徽「${engine.saveData.selfWord || "当下"}」已升入夜空，走向灯塔接收来信吧。`, 9.5, "#ffe29e", "微光");
      }
    },

    update(engine, dt, rawDt) {
      engine.worldBlend = lerp(engine.worldBlend, 0, Math.min(1, rawDt * 6));
      this.updateAmbientVisuals(engine, rawDt);

      // 回忆长廊：平时极克制静沉湖底(0.16)，靠近柔滑浮显至 0.68，触发后保持不低于 0.38
      const p = engine.player;
      (this.memorySlices || []).forEach((m) => {
        const dist = Math.abs(p.x - m.x);
        const near = clamp(1 - dist / 260, 0, 1);
        const baseReveal = 0.16 + near * 0.52;
        const targetReveal = m.triggered ? Math.max(0.38, baseReveal) : baseReveal;
        m.reveal = lerp(m.reveal, targetReveal, Math.min(1, rawDt * 3.8));
        if (!m.triggered && dist < 62) {
          m.triggered = true;
          this.waterRipples.push({ x: m.x, rx: 8, alpha: 0.95, color: "rgba(255, 228, 168, 0.85)" });
          this.waterRipples.push({ x: m.x, rx: 20, alpha: 0.65, color: "rgba(180, 232, 255, 0.62)" });
          for (let i = 0; i < 10; i++) {
            engine.particles.push({
              x: m.x + (Math.random() - 0.5) * 44,
              y: engine.level.lakeY - 2,
              vx: (Math.random() - 0.5) * 18,
              vy: -18 - Math.random() * 28,
              size: 1.4 + Math.random() * 1.8,
              color: i % 2 === 0 ? "#ffe4a8" : "#c6eaff",
              life: 1.1 + Math.random() * 0.5,
              maxLife: 1.6,
              noGravity: true
            });
          }
          if (engine.sound && typeof engine.sound.playMemoryChime === "function") {
            engine.sound.playMemoryChime(m.note);
          }
        }
      });

      return { deathY: engine.level.deathY, windIntensity: 0 };
    },

    onFootstep(engine, p) {
      if (p.onWater) {
        this.waterRipples.push({
          x: p.x, rx: 6, alpha: 0.85,
          color: "rgba(255, 226, 158, 0.78)"
        });
      }
    },

    onLand(engine) {
      if (engine.player.onWater) {
        this.waterRipples.push({ x: engine.player.x, rx: 7, alpha: 0.88, color: "rgba(255, 226, 158, 0.82)" });
      }
    },

    onJump(engine) {
      if (engine.player.onWater) {
        this.waterRipples.push({ x: engine.player.x, rx: 7, alpha: 0.82, color: "rgba(255, 226, 158, 0.76)" });
      }
    },

    resolveCollisionsX(engine, p) {
      (engine.level.gates || []).forEach((gate) => {
        if (gate.open) return;
        if (p.x + p.w / 2 > gate.x && p.x - p.w / 2 < gate.x + gate.w && p.y > gate.y && p.y - p.h < gate.y + gate.h) {
          if (p.vx > 0) p.x = gate.x - p.w / 2;
          else if (p.vx < 0) p.x = gate.x + gate.w + p.w / 2;
          p.vx = 0;
        }
      });
    },

    postUpdate(engine, dt) {
      (engine.level.gates || []).forEach((gate) => {
        if (gate.open) gate.openProgress = Math.min(1, gate.openProgress + dt * 2.2);
      });
    },

    getHudBadges(engine) {
      return {
        primary: { dot: "", text: engine.saveData.unlockedSkills.merged ? "星徽合一" : "星湖圣殿" },
        secondary: null
      };
    },

    drawBackground(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;

      const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
      skyGrad.addColorStop(0, "#0e1734");
      skyGrad.addColorStop(0.55, "#1f2e52");
      skyGrad.addColorStop(0.84, "#35496c");
      skyGrad.addColorStop(1, "#0b1224");
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, h);

      // 可选绘本视差背景贴图热替换（严格对齐裁切后的 artWaterRatio = 0.8356）
      const lakeScreenY = g.level.lakeY - g.camera.y;
      const usedFar = Boolean(
        NS.AssetLoader && typeof NS.AssetLoader.drawHorizonBackdrop === "function" &&
        NS.AssetLoader.drawHorizonBackdrop(ctx, "ch4_far", g.camera.x, w, h, 0.12, lakeScreenY, 0.8356, 0.94)
      );
      if (NS.AssetLoader && typeof NS.AssetLoader.drawParallaxLayer === "function") {
        NS.AssetLoader.drawParallaxLayer(ctx, "ch4_mid", g.camera.x, w, h, 0.32, 0.94, 0.94);
      }
      if (usedFar) {
        // 暮蓝星夜薄纱，平衡明亮水彩云海与前景星座/繁星/灯塔的对比度
        const duskVeil = ctx.createLinearGradient(0, 0, 0, h);
        duskVeil.addColorStop(0, "rgba(10, 18, 42, 0.48)");
        duskVeil.addColorStop(0.55, "rgba(12, 20, 46, 0.34)");
        duskVeil.addColorStop(1, "rgba(12, 20, 46, 0.18)");
        ctx.fillStyle = duskVeil;
        ctx.fillRect(0, 0, w, h);
      }

      // 柔和星盘月环
      const mx = w * 0.5;
      const my = h * 0.24;
      const glow = ctx.createRadialGradient(mx, my, 12, mx, my, 175);
      glow.addColorStop(0, "rgba(255, 236, 184, 0.32)");
      glow.addColorStop(0.5, "rgba(198, 175, 255, 0.12)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(mx, my, 175, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff8e4";
      ctx.beginPath();
      ctx.arc(mx, my, 32, 0, Math.PI * 2);
      ctx.fill();

      // 柔光水彩极光幕
      [0.2, 0.29, 0.15].forEach((yb, idx) => {
        const grad = ctx.createLinearGradient(0, h * (yb - 0.1), 0, h * (yb + 0.26));
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(0.5, idx === 1 ? "rgba(255, 224, 152, 0.11)" : "rgba(148, 226, 240, 0.12)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, h * (yb + 0.28));
        for (let x = 0; x <= w + 40; x += 40) {
          ctx.lineTo(x, h * yb + Math.sin(x * 0.0042 + time * 0.0005 * (idx % 2 ? -1 : 1) + idx * 1.4) * 28);
        }
        ctx.lineTo(w, h * (yb + 0.3));
        ctx.lineTo(0, h * (yb + 0.3));
        ctx.closePath();
        ctx.fill();
      });

      // 繁星
      for (let i = 0; i < 72; i++) {
        const sx = (((i * 197.3 - g.camera.x * 0.035) % (w + 90)) + (w + 90)) % (w + 90) - 45;
        const sy = (i * 67.9) % (h * 0.62);
        ctx.fillStyle = i % 5 === 0 ? "#ffe29e" : "#eef4ff";
        ctx.globalAlpha = clamp(0.26 + 0.64 * Math.abs(Math.sin(time * 0.0014 + i)), 0.1, 1);
        ctx.beginPath();
        ctx.arc(sx, sy, i % 6 === 0 ? 1.8 : 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 自我星徽星座（合并演出阶段 1 逐颗点亮连线）
      if (g.saveData.unlockedSkills.merged || g.mergeAnim.active) {
        const merging = g.mergeAnim.active;
        const mT = merging ? g.mergeAnim.progress : 1;
        const data = NS.generateConstellation(g.saveData.selfWord, g.saveData.insights.length);
        const cx = w * 0.5;
        const cy = h * 0.24;
        const starCount = data.stars.length;
        const revealFloat = merging ? clamp(mT / 0.35, 0, 1) * starCount : starCount;
        const litCount = Math.ceil(revealFloat);
        ctx.save();
        ctx.strokeStyle = "rgba(255, 226, 158, 0.72)";
        ctx.lineWidth = 1.4;
        data.edges.forEach(([a, bIdx]) => {
          if (merging && Math.max(a, bIdx) >= litCount) return;
          const s1 = data.stars[a];
          const s2 = data.stars[bIdx];
          ctx.beginPath();
          ctx.moveTo(cx + (s1.x - 0.5) * 240, cy + (s1.y - 0.5) * 130);
          ctx.lineTo(cx + (s2.x - 0.5) * 240, cy + (s2.y - 0.5) * 130);
          ctx.stroke();
        });
        data.stars.forEach((st, idx) => {
          if (merging && idx >= litCount) return;
          const sx = cx + (st.x - 0.5) * 240;
          const sy = cy + (st.y - 0.5) * 130;
          const starBloom = merging ? clamp(revealFloat - idx, 0.3, 1.35) : 1;
          const sg = ctx.createRadialGradient(sx, sy, 1, sx, sy, st.r * 5.2);
          sg.addColorStop(0, st.major ? "rgba(255, 248, 218, 0.68)" : "rgba(198, 175, 255, 0.55)");
          sg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = sg;
          ctx.globalAlpha = clamp(starBloom, 0, 1);
          ctx.beginPath();
          ctx.arc(sx, sy, st.r * 5.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = st.major ? "#fffdf2" : "#dfd0ff";
          ctx.beginPath();
          ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
          ctx.fill();
        });
        ctx.globalAlpha = merging ? clamp((mT - 0.25) / 0.25, 0, 1) : 1;
        ctx.fillStyle = "#ffe29e";
        ctx.font = "400 19px 'Noto Serif SC', 'Songti SC', serif";
        ctx.textAlign = "center";
        ctx.fillText(`✦ ${data.word} ✦`, cx, cy + 88);
        ctx.restore();
      }

      // 柔和水彩远山（手绘远景生效时隐藏）
      if (!usedFar) {
        const horizonY = clamp(g.level.lakeY - g.camera.y, h * 0.55, h * 0.92);
        ctx.save();
        ctx.fillStyle = "rgba(14, 24, 48, 0.68)";
        ctx.beginPath();
        ctx.moveTo(0, h);
        const step = 140;
        const offset = ((g.camera.x * 0.14) % step + step) % step;
        for (let x = -step; x <= w + step * 2; x += step) {
          const idx = Math.floor((x + g.camera.x * 0.14) / step);
          ctx.lineTo(x - offset, horizonY - Math.abs(Math.sin(idx * 1.45)) * 68);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    },

    _drawMemorySlice(ctx, m, sx, lakeScreenY, time) {
      const a = clamp(m.reveal, 0, 1);
      const sway = Math.sin(time * 0.0018 + m.x * 0.02) * 3.5;
      const safeR = (r) => Math.max(0.5, r);

      // 优先使用柔和晕边水彩回忆圆画（中心下沉至 lakeScreenY + 86 防顶缘裁切，自然浸入深蓝湖底）
      const memImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage(`ch4_mem_${m.kind}`)
        : null;
      if (memImg) {
        const cy = lakeScreenY + 86;
        const breath = 1 + Math.sin(time * 0.002 + m.x * 0.01) * 0.022;
        const diam = 152 * breath;
        const drawW = diam * (memImg.naturalWidth / Math.max(1, memImg.naturalHeight));
        const mx = sx + sway * 0.45;

        ctx.save();
        // 水底柔光池
        const poolCol = m.kind === "ch1"
          ? "rgba(138, 178, 224, 0.22)"
          : m.kind === "ch2"
          ? "rgba(245, 184, 118, 0.22)"
          : "rgba(182, 162, 255, 0.22)";
        const pool = ctx.createRadialGradient(mx, cy, 8, mx, cy, safeR(diam * 0.62));
        pool.addColorStop(0, poolCol);
        pool.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.globalAlpha = a;
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.ellipse(mx, cy, safeR(diam * 0.62), safeR(diam * 0.56), 0, 0, Math.PI * 2);
        ctx.fill();

        // 水彩圆画本体
        ctx.globalAlpha = a;
        ctx.drawImage(memImg, mx - drawW * 0.5, cy - diam * 0.5, drawW, diam);

        // 轻柔深蓝湖水浸润薄纱（融入湖底而非浮贴在水面上）
        const wash = ctx.createRadialGradient(mx, cy, safeR(diam * 0.16), mx, cy, safeR(diam * 0.52));
        wash.addColorStop(0, "rgba(12, 28, 56, 0.14)");
        wash.addColorStop(1, "rgba(10, 22, 46, 0.36)");
        ctx.fillStyle = wash;
        ctx.beginPath();
        ctx.ellipse(mx, cy, safeR(diam * 0.52), safeR(diam * 0.50), 0, 0, Math.PI * 2);
        ctx.fill();

        // 极细暖金水波涟漪环
        ctx.strokeStyle = `rgba(255, 228, 168, ${(0.32 * a).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(mx, cy + diam * 0.04, safeR(diam * 0.46 + Math.sin(time * 0.0024 + m.x) * 3), safeR(diam * 0.40), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
      }

      const cy = lakeScreenY + 66;
      ctx.save();
      ctx.globalAlpha = a;

      if (m.kind === "ch1") {
        // 第一章倒影：停摆的旧钟轮与冷雨波纹
        const pool = ctx.createRadialGradient(sx, cy, 6, sx, cy, 78);
        pool.addColorStop(0, "rgba(148, 186, 232, 0.20)");
        pool.addColorStop(0.55, "rgba(255, 168, 110, 0.08)");
        pool.addColorStop(1, "rgba(148, 186, 232, 0)");
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.ellipse(sx, cy, 78, 52, 0, 0, Math.PI * 2);
        ctx.fill();

        const gx = sx + sway * 0.6;
        ctx.strokeStyle = "rgba(205, 222, 248, 0.52)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(gx, cy, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "rgba(255, 176, 118, 0.42)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(gx, cy, 8, 0, Math.PI * 2);
        ctx.stroke();

        // 8 枚停摆齿纹与 6 根辐条（静止不旋转）
        ctx.strokeStyle = "rgba(205, 222, 248, 0.46)";
        ctx.lineWidth = 2.2;
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(gx + Math.cos(ang) * 26, cy + Math.sin(ang) * 26);
          ctx.lineTo(gx + Math.cos(ang) * 32, cy + Math.sin(ang) * 32);
          ctx.stroke();
        }
        ctx.lineWidth = 1.0;
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + 0.25;
          ctx.beginPath();
          ctx.moveTo(gx + Math.cos(ang) * 8, cy + Math.sin(ang) * 8);
          ctx.lineTo(gx + Math.cos(ang) * 26, cy + Math.sin(ang) * 26);
          ctx.stroke();
        }
        // 停在 10:10 的指针
        ctx.strokeStyle = "rgba(255, 206, 152, 0.68)";
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(gx, cy);
        ctx.lineTo(gx - 12, cy - 8);
        ctx.moveTo(gx, cy);
        ctx.lineTo(gx + 16, cy - 11);
        ctx.stroke();

        // 5 缕冷雨斜纹与 2 圈细小水滴涟漪
        ctx.strokeStyle = "rgba(182, 214, 250, 0.36)";
        ctx.lineWidth = 1.0;
        for (let i = -2; i <= 2; i++) {
          const rx = sx + i * 21 + Math.sin(time * 0.001 + i) * 2;
          const ry = lakeScreenY + 14 + ((i + 5) % 3) * 14;
          ctx.beginPath();
          ctx.moveTo(rx + 4, ry);
          ctx.lineTo(rx - 4, ry + 18);
          ctx.stroke();
        }
        ctx.strokeStyle = "rgba(182, 214, 250, 0.34)";
        ctx.beginPath();
        ctx.ellipse(sx - 24, lakeScreenY + 18, 12, 3.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(sx + 28, lakeScreenY + 22, 10, 2.6, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (m.kind === "ch2") {
        // 第二章倒影：橘色落日、远景列车与升空暖灯
        const pool = ctx.createRadialGradient(sx, cy, 8, sx, cy, 84);
        pool.addColorStop(0, "rgba(255, 188, 118, 0.24)");
        pool.addColorStop(0.55, "rgba(196, 112, 148, 0.10)");
        pool.addColorStop(1, "rgba(196, 112, 148, 0)");
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.ellipse(sx, cy, 84, 54, 0, 0, Math.PI * 2);
        ctx.fill();

        const sunY = cy + 6;
        const sunGrad = ctx.createRadialGradient(sx, sunY, 3, sx, sunY, 24);
        sunGrad.addColorStop(0, "rgba(255, 224, 152, 0.56)");
        sunGrad.addColorStop(0.65, "rgba(245, 154, 108, 0.28)");
        sunGrad.addColorStop(1, "rgba(245, 154, 108, 0)");
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(sx, sunY, 24, Math.PI, 0, false);
        ctx.fill();

        // 细线桥拱与缓缓驶过的小列车（4 节暖窗）
        const bridgeY = sunY + 4;
        ctx.strokeStyle = "rgba(255, 208, 148, 0.42)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx - 56, bridgeY);
        ctx.lineTo(sx + 56, bridgeY);
        ctx.stroke();
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.arc(sx + i * 30, bridgeY + 12, 12, Math.PI, 0, false);
          ctx.stroke();
        }
        const trainX = sx + Math.sin(time * 0.00055) * 28 - 18;
        ctx.fillStyle = "rgba(56, 36, 62, 0.55)";
        ctx.fillRect(trainX, bridgeY - 6, 36, 5.5);
        ctx.fillStyle = "rgba(255, 232, 166, 0.72)";
        for (let c = 0; c < 4; c++) {
          ctx.fillRect(trainX + 4 + c * 8, bridgeY - 4.4, 4.5, 2.4);
        }

        // 3 盏轻柔漂浮的暖金祈愿灯
        for (let i = 0; i < 3; i++) {
          const lx = sx + (i - 1) * 28 + Math.sin(time * 0.0014 + i * 2.1) * 4;
          const ly = cy - 18 - ((time * 0.012 + i * 14) % 24) * 0.55;
          ctx.fillStyle = "rgba(255, 224, 152, 0.58)";
          ctx.beginPath();
          ctx.ellipse(lx, ly, safeR(3.0), safeR(4.0), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // 第三章倒影：两道并肩而行的光影轮廓
        const pool = ctx.createRadialGradient(sx, cy, 8, sx, cy, 80);
        pool.addColorStop(0, "rgba(198, 157, 255, 0.22)");
        pool.addColorStop(0.55, "rgba(123, 224, 232, 0.12)");
        pool.addColorStop(1, "rgba(123, 224, 232, 0)");
        ctx.fillStyle = pool;
        ctx.beginPath();
        ctx.ellipse(sx, cy, 80, 52, 0, 0, Math.PI * 2);
        ctx.fill();

        const drawEchoSilhouette = (ox, mainCol, eyeCol) => {
          ctx.save();
          ctx.translate(ox + sway * 0.45, cy + 20);
          ctx.fillStyle = mainCol;
          ctx.beginPath();
          ctx.moveTo(-8, 0);
          ctx.quadraticCurveTo(-6.5, -14, -4, -22);
          ctx.lineTo(4, -22);
          ctx.quadraticCurveTo(6.5, -14, 8, 0);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.arc(0, -27, 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = eyeCol;
          ctx.beginPath();
          ctx.arc(1.8, -27.5, 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };

        drawEchoSilhouette(sx - 15, "rgba(255, 240, 206, 0.56)", "rgba(255, 255, 255, 0.85)");
        drawEchoSilhouette(sx + 15, "rgba(176, 150, 248, 0.48)", "rgba(142, 240, 255, 0.82)");

        // 肩间柔光连线弧
        ctx.strokeStyle = "rgba(232, 222, 255, 0.52)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sx - 11 + sway * 0.45, cy + 2);
        ctx.quadraticCurveTo(sx + sway * 0.45, cy - 8, sx + 11 + sway * 0.45, cy + 2);
        ctx.stroke();

        // 5 颗微闪星尘
        for (let i = 0; i < 5; i++) {
          const ang = i * 1.28 + 0.35;
          const tw = 0.55 + 0.45 * Math.sin(time * 0.0028 + i * 1.7);
          ctx.fillStyle = i % 2 === 0
            ? `rgba(255, 238, 188, ${(tw * 0.72).toFixed(3)})`
            : `rgba(142, 240, 255, ${(tw * 0.68).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(ang) * 34, cy - 4 + Math.sin(ang) * 20, safeR(1.3 + tw * 0.7), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    },

    drawReflectionLayer(renderer, ctx, time) {
      const g = renderer.game;
      const w = g.width;
      const h = g.height;
      const lakeY = g.level.lakeY;
      const lakeScreenY = lakeY - g.camera.y;
      if (lakeScreenY >= h) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, lakeScreenY, w, h - lakeScreenY);
      ctx.clip();

      const waterGrad = ctx.createLinearGradient(0, lakeScreenY, 0, h);
      waterGrad.addColorStop(0, "#1c3358");
      waterGrad.addColorStop(1, "#070c1a");
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, lakeScreenY, w, h - lakeScreenY);

      ctx.save();
      ctx.translate(-g.camera.x, lakeScreenY);
      ctx.scale(1, -0.78);
      ctx.translate(0, -lakeY);
      ctx.globalAlpha = 0.44;
      this.drawEntities(renderer, ctx, time, true);
      renderer.drawPortal(ctx, time, true);
      renderer.drawTraveler(ctx, time, true);
      ctx.restore();

      // 终章「回忆长廊」：三处水下记忆倒影切片（纯视觉，零 shadowBlur）
      (this.memorySlices || []).forEach((m) => {
        if (m.reveal <= 0.02) return;
        const sx = m.x - g.camera.x;
        if (sx < -160 || sx > w + 160) return;
        this._drawMemorySlice(ctx, m, sx, lakeScreenY, time);
      });

      // 浅水涟漪
      this.waterRipples.forEach((wr) => {
        ctx.save();
        ctx.strokeStyle = wr.color;
        ctx.globalAlpha = clamp(wr.alpha, 0, 1);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(wr.x - g.camera.x, lakeScreenY + 4, wr.rx, wr.rx * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      // 灯塔旋转光束映射的水面金色光带
      if (g.saveData.unlockedSkills.merged && g.level.portal) {
        const px = g.level.portal.x - g.camera.x;
        const sweep = Math.sin(time * 0.00075);
        [-220 + sweep * 120, 190 + sweep * 95].forEach((offsetX) => {
          const cx = px + offsetX;
          const rg = ctx.createLinearGradient(cx, lakeScreenY, cx, h);
          rg.addColorStop(0, "rgba(255, 236, 178, 0.3)");
          rg.addColorStop(0.55, "rgba(245, 210, 140, 0.09)");
          rg.addColorStop(1, "rgba(245, 210, 140, 0)");
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.moveTo(cx - 28, lakeScreenY);
          ctx.lineTo(cx + 28, lakeScreenY);
          ctx.lineTo(cx + 96, h);
          ctx.lineTo(cx - 96, h);
          ctx.closePath();
          ctx.fill();
        });
      }
      ctx.restore();

      ctx.strokeStyle = "rgba(255, 228, 170, 0.52)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, lakeScreenY);
      ctx.lineTo(w, lakeScreenY);
      ctx.stroke();
    },

    drawEntities(renderer, ctx, time, isReflection) {
      const g = renderer.game;
      const lvl = g.level;

      // 镜面水面踏光
      (lvl.platforms || []).forEach((plat) => {
        if (plat.style === "water") {
          ctx.fillStyle = "rgba(255, 236, 190, 0.48)";
          ctx.fillRect(plat.x, plat.y - 1, plat.w, 2);
        }
      });

      // 退潮岸石与暖灯海岬装饰（位于门/角色后景并同步映入水面倒影；严格避开玲打坐与未来人双脚）
      if (NS.AssetLoader && typeof NS.AssetLoader.drawPropBottomCenter === "function") {
        const portal = lvl.portal;
        if (portal) {
          // 灯塔礁石海岬基座（重心偏右，不遮挡 portal.x - 106 打坐与 portal.x - 54 未来人站位）
          NS.AssetLoader.drawPropBottomCenter(ctx, "ch4_shore_decor", portal.x + 68, lvl.lakeY + 18, 76, {
            alpha: 0.94
          });
        }
        // 圣拱与灯塔之间的退潮浅滩岸石点缀
        NS.AssetLoader.drawPropBottomCenter(ctx, "ch4_shore_decor", 1545, lvl.lakeY + 12, 54, {
          flipX: true,
          alpha: 0.84
        });
      }

      // 圣殿界幕（优先使用手绘星辉圣幕门 ch4_veil_gate，其次 ch3_rune_gate，最后程序化兜底）
      (lvl.gates || []).forEach((gate) => {
        const curH = gate.h * (1 - gate.openProgress);
        if (curH <= 2) return;
        const cx = gate.x + gate.w / 2;
        const veilImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch4_veil_gate")
          : null;
        if (veilImg) {
          const drawH = gate.h + 28;
          const drawW = drawH * (veilImg.naturalWidth / Math.max(1, veilImg.naturalHeight));
          const fadeAlpha = clamp(1 - gate.openProgress * 1.15, 0, 1);
          if (fadeAlpha <= 0.01) return;
          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          ctx.drawImage(veilImg, cx - drawW * 0.5, gate.y + gate.h + 4 - drawH - gate.openProgress * 18, drawW, drawH);
          ctx.restore();
          return;
        }
        const runeImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch3_rune_gate")
          : null;
        if (runeImg) {
          ctx.save();
          const drawH = gate.h + 22;
          const drawW = drawH * (runeImg.naturalWidth / Math.max(1, runeImg.naturalHeight));
          ctx.beginPath();
          ctx.rect(cx - drawW * 0.55, gate.y - 16, drawW * 1.1, curH + 18);
          ctx.clip();
          ctx.globalAlpha = clamp(1 - gate.openProgress * 0.85, 0.15, 1);
          ctx.drawImage(runeImg, cx - drawW * 0.5, gate.y - 14 - gate.h * gate.openProgress, drawW, drawH);
          ctx.restore();
          return;
        }
        const gx = gate.x;
        const gy = gate.y + (gate.h - curH);
        const grad = ctx.createLinearGradient(gx, gy, gx + gate.w, gy + curH);
        grad.addColorStop(0, "rgba(255, 226, 158, 0.34)");
        grad.addColorStop(1, "rgba(198, 175, 255, 0.16)");
        ctx.fillStyle = grad;
        ctx.strokeStyle = "rgba(255, 226, 158, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.fillRect(gx, gy, gate.w, curH);
        ctx.strokeRect(gx, gy, gate.w, curH);
      });

      // 4.2s 三影合一光丝演出
      if (g.mergeAnim.active) {
        const t = g.mergeAnim.progress;
        const conv = clamp((t - 0.35) / 0.43, 0, 1);
        const easeConv = 1 - Math.pow(1 - conv, 3);
        const spiral = Math.sin(conv * Math.PI) * 28;
        const sx = lerp(g.mergeAnim.shadowStartX, g.player.x, easeConv);
        const sy = lerp(g.mergeAnim.shadowStartY, g.player.y, easeConv) - spiral * 0.35;
        const rx = g.player.x + Math.sin(conv * Math.PI * 1.5) * 34 * (1 - easeConv);
        const ry = lerp(g.level.lakeY + 46, g.player.y, easeConv);
        const starWorldX = g.camera.x + g.width * 0.5;
        const starWorldY = g.camera.y + g.height * 0.24;

        if (!isReflection && t < 0.78) {
          const threadAlpha = clamp(t / 0.22, 0, 1) * (1 - clamp((t - 0.68) / 0.12, 0, 1));
          ctx.save();
          ctx.globalAlpha = threadAlpha * 0.88;
          ctx.lineWidth = 2.1;
          ctx.strokeStyle = "#ffe29e";
          ctx.beginPath();
          ctx.moveTo(sx, sy - 18);
          ctx.quadraticCurveTo((sx + g.player.x) * 0.5, sy - 58, g.player.x, g.player.y - 20);
          ctx.stroke();

          ctx.strokeStyle = "#8ef0ff";
          ctx.beginPath();
          ctx.moveTo(rx, ry - 14);
          ctx.quadraticCurveTo(rx + 28 * (1 - easeConv), (ry + g.player.y) * 0.5, g.player.x, g.player.y - 20);
          ctx.stroke();

          ctx.strokeStyle = "#e7d2ff";
          ctx.beginPath();
          ctx.moveTo(starWorldX, starWorldY + 24);
          ctx.quadraticCurveTo(lerp(starWorldX, g.player.x, 0.35) + 46, lerp(starWorldY, g.player.y, 0.52), g.player.x, g.player.y - 20);
          ctx.stroke();
          ctx.restore();
        }
        if (t < 0.82) {
          const shAlpha = 1 - clamp((t - 0.68) / 0.14, 0, 1);
          this._drawShadow(ctx, sx, sy, "#ffe29e", shAlpha * 0.92, renderer, time, 1);
          this._drawShadow(ctx, rx, ry, "#9eeeff", shAlpha * 0.72, renderer, time, -1);
        }
      }
    },

    _drawShadow(ctx, x, y, color, alpha, renderer = null, time = 0, facing = 1) {
      if (renderer && typeof renderer.drawTintedTravelerSprite === "function") {
        const pose = { vx: 0, vy: 0, facing, grounded: true, runCycle: 0 };
        if (renderer.drawTintedTravelerSprite(ctx, x, y, pose, color, alpha, time, 0.8)) {
          return;
        }
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 2);
      ctx.lineTo(x - 6, y - 24);
      ctx.lineTo(x + 6, y - 24);
      ctx.lineTo(x + 9, y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y - 30, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },

    drawForeground(renderer, ctx) {
      const g = renderer.game;
      ctx.save();
      this.stardust.forEach((s) => {
        ctx.fillStyle = "rgba(255, 232, 178, 0.52)";
        ctx.beginPath();
        ctx.arc((((s.x - g.camera.x * 0.55) % g.width) + g.width) % g.width, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      });
      if (g.mergeAnim.active) {
        const t = g.mergeAnim.progress;
        const spotAlpha = t < 0.78 ? clamp(t / 0.25, 0, 1) * 0.45 : lerp(0.45, 0, (t - 0.78) / 0.22);
        const sx = g.player.x - g.camera.x;
        const sy = g.player.y - 20 - g.camera.y;
        const sg = ctx.createRadialGradient(sx, sy, 85, sx, sy, Math.max(g.width, g.height) * 0.62);
        sg.addColorStop(0, "rgba(0,0,0,0)");
        sg.addColorStop(1, `rgba(6, 9, 22, ${spotAlpha.toFixed(3)})`);
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, g.width, g.height);
      }
      ctx.restore();
    }
  };

  NS.registerChapter(plugin);
})(window.MirrorStarlake);
