/* ============================================================================
   通用核心渲染器 (CoreRenderer)
   ----------------------------------------------------------------------------
   - 管理动态相机缩放 (Zoom In)、震屏与多层视差管线调度
   - 绘制共享小旅人角色（支持滑翔星翼、摆荡倾斜、物理围巾、眨眼）
   - 全局渲染「跨章留痕」视觉传承：
     * 过第一章：围巾末端余烬微光 + 飘散余烬粒子
     * 过第二章：肩旁常驻绕行随身小光点
     * 过第三章：脚下星光倒影微涟漪
   - 绘制通用星灯检查点、隐藏星屑、传送门、粒子与场景内交互层
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  class CoreRenderer {
    constructor(game) {
      this.game = game;
      this._paperPattern = null;
      // 复用唯一 96×96 离屏画布为「过去之影」手绘精灵着色（零每帧分配、零 shadowBlur）
      try {
        this._tintCanvas = document.createElement("canvas");
        this._tintCanvas.width = 96;
        this._tintCanvas.height = 96;
        this._tintCtx = this._tintCanvas.getContext("2d");
      } catch (e) {
        this._tintCanvas = null;
        this._tintCtx = null;
      }
    }

    /**
     * 使用离屏 96×96 画布绘制带水彩着色层的「过去之影」手绘精灵（保留底层墨线与斗篷笔触）。
     * @returns {boolean} true 表示已用贴图绘制，false 表示回退程序化剪影
     */
    drawTintedTravelerSprite(ctx, x, y, pose, tintColor, alpha, time, tintAlpha = 0.8, skipRunBob = false) {
      if (!this._tintCtx || !this._tintCanvas || !NS.AssetLoader) return false;
      const lingSheet = NS.AssetLoader.getImage("ling_sheet");
      const lingRunSheet = NS.AssetLoader.getImage("ling_run_sheet");
      if (!lingSheet && !lingRunSheet) return false;

      const pr = pose || {};
      const face = pr.facing || 1;
      const grounded = pr.grounded !== false;
      const speedX = Math.abs(pr.vx || 0);
      const runCycle = Math.abs(pr.runCycle || 0);

      let src = lingSheet;
      let sx = 0;
      let sy = 0;
      let runBob = 0;

      if (grounded && speedX > 25 && lingRunSheet) {
        src = lingRunSheet;
        sx = (Math.floor((runCycle / (Math.PI * 2)) * 8) % 8) * 96;
        sy = 0;
        runBob = skipRunBob ? 0 : Math.abs(Math.sin(runCycle)) * 2.0;
      } else if (lingSheet) {
        let row = 0;
        let col = Math.floor((time || 0) / 220) % 6;
        if (!grounded) {
          row = 2;
          const vy = pr.vy || 0;
          if (vy < -520) col = 1;
          else if (vy < -220) col = 2;
          else if (vy <= 140) col = 3;
          else col = 4;
        } else if (speedX > 25) {
          row = 1;
          col = Math.floor(runCycle * 0.85) % 6;
          runBob = skipRunBob ? 0 : Math.abs(Math.sin(runCycle)) * 2.0;
        }
        sx = col * 96;
        sy = row * 96;
      } else {
        return false;
      }

      const tctx = this._tintCtx;
      tctx.globalCompositeOperation = "source-over";
      tctx.globalAlpha = 1;
      tctx.clearRect(0, 0, 96, 96);
      tctx.drawImage(src, sx, sy, 96, 96, 0, 0, 96, 96);
      tctx.globalCompositeOperation = "source-atop";
      tctx.globalAlpha = clamp(tintAlpha, 0.2, 1.0);
      tctx.fillStyle = tintColor || "#8b5cf6";
      tctx.fillRect(0, 0, 96, 96);
      tctx.globalCompositeOperation = "source-over";
      tctx.globalAlpha = 1;

      ctx.save();
      ctx.globalAlpha *= clamp(alpha, 0, 1);
      ctx.translate(x, y);
      ctx.scale(face, 1);
      ctx.drawImage(this._tintCanvas, 0, 0, 96, 96, -30, -57.5 - runBob, 60, 60);
      ctx.restore();
      return true;
    }

    _lerpHexColor(hexA, hexB, t) {
      const u = clamp(t, 0, 1);
      const parse = (h) => {
        const clean = h.replace("#", "");
        return [
          parseInt(clean.slice(0, 2), 16),
          parseInt(clean.slice(2, 4), 16),
          parseInt(clean.slice(4, 6), 16)
        ];
      };
      const [r1, g1, b1] = parse(hexA);
      const [r2, g2, b2] = parse(hexB);
      const toHex = (n) => Math.round(n).toString(16).padStart(2, "0");
      return `#${toHex(lerp(r1, r2, u))}${toHex(lerp(g1, g2, u))}${toHex(lerp(b1, b2, u))}`;
    }

    _getChapterAmbientTint(g) {
      const ch = g.currentChapter;
      const chIdx = g.currentChapterIndex || 0;
      if (chIdx === 0) {
        const dawn = clamp((ch && ch.dawnBlend) || 0, 0, 1);
        return {
          color: this._lerpHexColor("#4a6a9c", "#ffcf8a", dawn),
          alpha: lerp(0.17, 0.15, dawn)
        };
      }
      if (chIdx === 1) {
        return { color: "#f2a868", alpha: 0.16 };
      }
      if (chIdx === 2) {
        const wb = clamp(g.worldBlend || 0, 0, 1);
        return {
          color: this._lerpHexColor("#6b8ec4", "#a87ef0", wb),
          alpha: lerp(0.15, 0.18, wb)
        };
      }
      return { color: "#f0cf92", alpha: 0.14 };
    }

    // 复用唯一 96×96 离屏画布，为手绘主角叠一层克制的环境反光（保留墨线与水彩笔触，零 GC、零 shadowBlur）
    _drawAmbientTintedFrame(ctx, src, sx, sy, dx, dy, dw, dh, tintColor, tintAlpha) {
      if (!this._tintCtx || !this._tintCanvas || !tintColor || tintAlpha <= 0.005) {
        ctx.drawImage(src, sx, sy, 96, 96, dx, dy, dw, dh);
        return;
      }
      const tctx = this._tintCtx;
      tctx.globalCompositeOperation = "source-over";
      tctx.globalAlpha = 1;
      tctx.clearRect(0, 0, 96, 96);
      tctx.drawImage(src, sx, sy, 96, 96, 0, 0, 96, 96);
      tctx.globalCompositeOperation = "source-atop";
      tctx.globalAlpha = clamp(tintAlpha, 0, 0.35);
      tctx.fillStyle = tintColor;
      tctx.fillRect(0, 0, 96, 96);
      tctx.globalCompositeOperation = "source-over";
      tctx.globalAlpha = 1;
      ctx.drawImage(this._tintCanvas, 0, 0, 96, 96, dx, dy, dw, dh);
    }

    _ensurePaperPattern(ctx) {
      if (this._paperPattern) return this._paperPattern;
      try {
        const size = 128;
        const off = document.createElement("canvas");
        off.width = size;
        off.height = size;
        const octx = off.getContext("2d");
        const img = octx.createImageData(size, size);
        const d = img.data;
        let seed = 4219;
        const rand = () => {
          seed = (seed * 16807) % 2147483647;
          return (seed - 1) / 2147483646;
        };
        for (let i = 0; i < size * size; i++) {
          const grain = 128 + (rand() - 0.5) * 38;
          const idx = i * 4;
          d[idx] = Math.min(255, Math.max(0, grain + 6));
          d[idx + 1] = Math.min(255, Math.max(0, grain + 2));
          d[idx + 2] = Math.min(255, Math.max(0, grain - 4));
          d[idx + 3] = 255;
        }
        octx.putImageData(img, 0, 0);
        // 极轻斜向水彩纸纤维纹
        octx.strokeStyle = "rgba(255, 246, 232, 0.09)";
        octx.lineWidth = 0.7;
        for (let f = 0; f < 34; f++) {
          const fx = rand() * size;
          const fy = rand() * size;
          const len = 10 + rand() * 24;
          octx.beginPath();
          octx.moveTo(fx, fy);
          octx.lineTo(fx + len, fy - len * (0.25 + rand() * 0.35));
          octx.stroke();
        }
        octx.strokeStyle = "rgba(28, 22, 36, 0.055)";
        for (let f = 0; f < 22; f++) {
          const fx = rand() * size;
          const fy = rand() * size;
          const len = 8 + rand() * 18;
          octx.beginPath();
          octx.moveTo(fx, fy);
          octx.lineTo(fx + len * 0.8, fy + len * 0.35);
          octx.stroke();
        }
        this._paperPattern = ctx.createPattern(off, "repeat");
      } catch (e) {
        this._paperPattern = null;
      }
      return this._paperPattern;
    }

    drawPaperGrain(ctx, w, h) {
      const pat = this._ensurePaperPattern(ctx);
      if (!pat) return;
      ctx.save();
      ctx.globalCompositeOperation = "overlay";
      ctx.globalAlpha = 0.055;
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    _findGroundBelow(g, x, y) {
      const ch = g.currentChapter;
      const plats = (ch && typeof ch.getSolidPlatforms === "function")
        ? ch.getSolidPlatforms(g)
        : (g.level && g.level.platforms) || [];
      let bestY = null;
      for (let i = 0; i < plats.length; i++) {
        const pl = plats[i];
        if (!pl || pl.broken) continue;
        if (pl.y < y - 2 || pl.y - y > 120) continue;
        if (x >= pl.x - 6 && x <= pl.x + pl.w + 6) {
          if (bestY === null || pl.y < bestY) bestY = pl.y;
        }
      }
      return bestY;
    }

    draw(ctx, time) {
      const g = this.game;
      const w = g.width;
      const h = g.height;
      // 每帧复位基准变换、透明度与混合模式，防止单帧异常导致画布状态泄漏叠影
      ctx.setTransform(g.dpr * g.viewScale, 0, 0, g.dpr * g.viewScale, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      if (g.state === "menu") {
        this.drawCoverBackdrop(ctx, time);
        return;
      }
      const ch = g.currentChapter;
      if (!ch || !g.level) return;

      ctx.save();
      try {
        // 1. 背景层（全屏，轻柔跟随相机缩放提升沉浸感）
        if (typeof ch.drawBackground === "function") {
          ch.drawBackground(this, ctx, time);
        }

        // 2. 相机缩放与震屏变换
        ctx.save();
        try {
          const zoom = g.camera.zoom || 1;
          ctx.translate(w / 2, h / 2);
          ctx.scale(zoom, zoom);
          ctx.translate(-w / 2, -h / 2);

          if (g.shakeTime > 0) {
            const mag = g.shakeIntensity * (g.shakeTime / Math.max(0.01, g.shakeDuration));
            ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 1.6);
          }

          // 3. 实时倒影层（湖面 / 海面 / 雨地反光）
          if (typeof ch.drawReflectionLayer === "function") {
            ch.drawReflectionLayer(this, ctx, time);
          }

          // 4. 世界空间渲染
          ctx.save();
          try {
            ctx.translate(-g.camera.x, -g.camera.y);

            if (typeof ch.drawEntities === "function") {
              ch.drawEntities(this, ctx, time, false);
            }

            // 通用世界元素：检查点 / 星屑 / 传送门 / 场景内交互 / 小旅人 / 粒子
            this.drawCheckpoints(ctx, time);
            this.drawShards(ctx, time);
            this.drawPortal(ctx, time, false);
            g.diegetic.drawWorld(ctx, time);
            this.drawTraveler(ctx, time, false);
            this.drawRipplesAndParticles(ctx, time);
          } finally {
            ctx.restore(); // 退出世界空间
          }

          // 5. 前景氛围遮罩层（暴雨 / 芦苇 / 萤火）
          if (typeof ch.drawForeground === "function") {
            ch.drawForeground(this, ctx, time);
          }
        } finally {
          ctx.restore(); // 退出相机缩放
        }

        // 6. 屏幕空间：重生暗场起伏 + 绘本纸纹肌理 + 暗角（WebGL2 后处理激活时跳过 2D 暗角防止双重压暗）+ 破茧聚光 + 单句诗意字幕
        if (g.respawnAnim && g.respawnAnim.active) {
          const rt = clamp(g.respawnAnim.elapsed / Math.max(0.01, g.respawnAnim.duration), 0, 1);
          const dip = Math.sin(rt * Math.PI) * 0.32;
          if (dip > 0.005) {
            ctx.fillStyle = `rgba(10, 14, 28, ${dip.toFixed(3)})`;
            ctx.fillRect(0, 0, w, h);
          }
        }
        this.drawPaperGrain(ctx, w, h);
        if (!(g.postFX && typeof g.postFX.isActive === "function" && g.postFX.isActive())) {
          this.drawVignette(ctx, w, h, ch.vignetteColor || "rgba(4, 8, 20, 0.44)");
        }
        g.diegetic.drawScreenOverlay(ctx, w, h);
      } finally {
        ctx.restore();
      }
    }

    drawCoverBackdrop(ctx, time) {
      const g = this.game;
      const w = g.width;
      const h = g.height;
      const isPortrait = w < h * 0.92;
      const safeR = (r) => Math.max(0.5, Number.isFinite(r) ? r : 0.5);
      const t = time * 0.001;
      const marks = (g.saveData && g.saveData.completedChapters) || {};

      // 优先使用全幅手绘水彩封面底图（缺失或 file:// 离线时无缝回退至程序化绘制）
      const coverBg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("cover_bg")
        : null;
      if (coverBg) {
        ctx.save();
        const artW = coverBg.naturalWidth || 1920;
        const artH = coverBg.naturalHeight || 1080;
        const baseScale = Math.max(w / artW, h / artH) * 1.015;
        const drawW = artW * baseScale;
        const drawH = artH * baseScale;
        const driftX = Math.sin(t * 0.22) * 5.5;
        const driftY = Math.cos(t * 0.17) * 3.5;
        const drawX = (w - drawW) * 0.5 + driftX;
        const drawY = (h - drawH) * 0.5 + driftY;
        const mapArt = (rx, ry) => ({ x: drawX + rx * drawW, y: drawY + ry * drawH });

        // 1. 全幅水彩全景底图
        ctx.drawImage(coverBg, drawX, drawY, drawW, drawH);

        // 2. 左侧废墟区微斜冷雨丝（裁切在水岸线以上）
        const rainMaxX = mapArt(0.35, 0).x;
        const shoreY = mapArt(0, 0.682).y;
        if (rainMaxX > 0 && shoreY > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, Math.min(w, rainMaxX), Math.min(h, shoreY));
          ctx.clip();
          ctx.strokeStyle = "rgba(196, 218, 240, 0.22)";
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          for (let i = 0; i < 26; i++) {
            const spanX = Math.max(120, Math.min(w, rainMaxX));
            const rx = ((i * 53.7 - t * (34 + (i % 3) * 12)) % spanX + spanX) % spanX;
            const ry = ((i * 41.3 + t * (195 + (i % 4) * 34)) % Math.max(80, shoreY));
            const len = 12 + (i % 4) * 3.5;
            ctx.moveTo(rx, ry);
            ctx.lineTo(rx - len * 0.24, ry + len);
          }
          ctx.stroke();
          ctx.restore();
        }

        // 3. 中央暖灯笼呼吸微晕 + 5 粒慢升微光
        const lanterns = [
          [0.558, 0.606, 20],
          [0.593, 0.548, 16],
          [0.571, 0.550, 14],
          [0.616, 0.511, 15]
        ];
        lanterns.forEach(([lxR, lyR, baseR], idx) => {
          const lp = mapArt(lxR, lyR);
          const pulse = 0.72 + 0.28 * Math.sin(t * 1.4 + idx * 1.7);
          const lr = safeR(baseR * baseScale * 1.15);
          const lg = ctx.createRadialGradient(lp.x, lp.y, 1, lp.x, lp.y, lr);
          lg.addColorStop(0, `rgba(255, 232, 168, ${(0.28 * pulse).toFixed(3)})`);
          lg.addColorStop(0.5, `rgba(245, 178, 98, ${(0.12 * pulse).toFixed(3)})`);
          lg.addColorStop(1, "rgba(245, 178, 98, 0)");
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.arc(lp.x, lp.y, lr, 0, Math.PI * 2);
          ctx.fill();
        });
        for (let i = 0; i < 5; i++) {
          const cyc = (t * 0.055 + i * 0.2) % 1;
          const mp = mapArt(0.50 + i * 0.032 + Math.sin(t * 0.7 + i) * 0.008, 0.65 - cyc * 0.22);
          ctx.fillStyle = "rgba(255, 224, 152, 0.55)";
          ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.68;
          ctx.beginPath();
          ctx.arc(mp.x, mp.y, safeR(1.6), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // 4. 右侧灯塔柔光核心（底图自身已绘光束，仅保留灯室呼吸微晕以防双光束穿帮）
        const lampPos = mapArt(0.8156, 0.4435);
        const lampPulse = 0.8 + 0.2 * Math.sin(t * 1.15);
        const lampHalo = ctx.createRadialGradient(lampPos.x, lampPos.y, 2, lampPos.x, lampPos.y, safeR(54 * baseScale));
        lampHalo.addColorStop(0, `rgba(255, 244, 206, ${(0.42 * lampPulse).toFixed(3)})`);
        lampHalo.addColorStop(0.45, `rgba(245, 210, 140, ${(0.14 * lampPulse).toFixed(3)})`);
        lampHalo.addColorStop(1, "rgba(245, 210, 140, 0)");
        ctx.fillStyle = lampHalo;
        ctx.beginPath();
        ctx.arc(lampPos.x, lampPos.y, safeR(54 * baseScale), 0, Math.PI * 2);
        ctx.fill();

        // 5. 全屏慢浮微光星尘（30 颗，零 shadowBlur）
        for (let i = 0; i < 30; i++) {
          const sx = ((i * 97.3 + Math.sin(t * 0.32 + i * 1.1) * 14) % w + w) % w;
          const sy = ((h - ((t * (7 + (i % 4) * 3) + i * 47) % h)) + h) % h;
          const a = (0.16 + 0.32 * Math.abs(Math.sin(t * 0.8 + i * 1.9))) * (sy < shoreY ? 1 : 0.45);
          ctx.fillStyle = i % 3 === 0 ? "#ffe4ad" : "#cfe9ff";
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.arc(sx, sy, safeR(0.95 + (i % 3) * 0.42), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // 6. 实机「玲」精准立于左下空礁石（竖屏裁切移出视口时隐藏，防悬停水面）
        const rockPos = mapArt(0.215, 0.885);
        if (rockPos.x >= -36 && rockPos.x <= w + 36 && rockPos.y <= h + 20) {
          const lingX = rockPos.x;
          const lingY = rockPos.y;
          const lingScale = clamp(baseScale * 1.85, 0.94, 1.38);

          // 接地接触阴影
          ctx.fillStyle = "rgba(8, 12, 24, 0.46)";
          ctx.beginPath();
          ctx.ellipse(lingX, lingY + 1.5, safeR(16 * lingScale), safeR(4.2 * lingScale), 0, 0, Math.PI * 2);
          ctx.fill();

          // 留痕 #3：脚下柔化星光倒影 + 呼吸微星与涟漪
          if (marks.ch3) {
            this._drawFootStarlight(ctx, lingX, lingY + 2, lingScale, time, true);
          }

          ctx.save();
          ctx.translate(lingX, lingY);
          ctx.scale(lingScale, lingScale);

          const coverLingSheet = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
            ? NS.AssetLoader.getImage("ling_sheet")
            : null;

          // 留痕 #1：水彩渐细余烬丝带与倾斜菱形星火（绝不写入 g.particles）
          if (marks.ch1) {
            const covPts = [
              { x: -4, y: -28 },
              { x: -11, y: -25.5 + Math.sin(t * 2.1) * 1.8 },
              { x: -19, y: -22.2 + Math.sin(t * 2.1 + 0.9) * 2.6 },
              { x: -28, y: -19.0 + Math.cos(t * 1.9) * 3.1 }
            ];
            this._drawTaperedWatercolorRibbon(
              ctx,
              covPts,
              ["#ffe4b2", "#ffae6b", "#e87a4e"],
              "#ff9d5c",
              coverLingSheet ? 2.4 : 3.2,
              coverLingSheet ? 0.6 : 1.1,
              coverLingSheet ? 0.56 : 0.9
            );
            for (let i = 0; i < 8; i++) {
              const phase = (t * 0.88 + i * 0.37) % 1;
              const ex = -25 - phase * 22 + Math.sin(t * 2.8 + i * 1.9) * 3.5;
              const ey = -19 - phase * 23;
              const col = i % 2 === 0 ? "#ffae6b" : "#ffe4b2";
              const ang = Math.sin(t * 1.8 + i * 2.1) * 0.6 + (i % 3 - 1) * 0.35;
              this._drawDiamondSpark(ctx, ex, ey, 1.55 + (1 - phase) * 1.05, ang, col, (1 - phase) * 0.86);
            }
          }

          if (coverLingSheet) {
            const idleCol = Math.floor(time / 220) % 6;
            ctx.drawImage(coverLingSheet, idleCol * 96, 0, 96, 96, -30, -57.5, 60, 60);
          } else {
            ctx.fillStyle = "#1a2442";
            ctx.strokeStyle = "rgba(10, 14, 28, 0.65)";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(-10, -4);
            ctx.quadraticCurveTo(-8.8, -14, -5.8, -25);
            ctx.lineTo(5.8, -25);
            ctx.quadraticCurveTo(8.8, -14, 10, -4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#f5efe2";
            ctx.beginPath();
            ctx.arc(0, -30, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#f5d28c";
            ctx.beginPath();
            ctx.arc(2.8, -30.5, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();

          // 留痕 #2：肩旁常驻手绘迷你光灵（缺失回退暖白微光）
          if (marks.ch2) {
            const ox = lingX - 18 * lingScale + Math.cos(t * 1.6) * 5.5;
            const oy = lingY - 40 * lingScale + Math.sin(t * 2.2) * 4.5;
            this._drawCompanionMiniSpirit(ctx, ox, oy, 20 * lingScale, time);
          }
        }

        // 7. 柔和墨韵暗衬渐变（保障左栏标题与右栏星轨清晰可读，绝不盖死画面）
        const leftScrim = ctx.createLinearGradient(0, 0, w * 0.48, 0);
        leftScrim.addColorStop(0, "rgba(6, 10, 22, 0.44)");
        leftScrim.addColorStop(0.65, "rgba(6, 10, 22, 0.16)");
        leftScrim.addColorStop(1, "rgba(6, 10, 22, 0)");
        ctx.fillStyle = leftScrim;
        ctx.fillRect(0, 0, w * 0.48, h);

        const rightScrim = ctx.createLinearGradient(w * 0.56, 0, w, 0);
        rightScrim.addColorStop(0, "rgba(6, 10, 22, 0)");
        rightScrim.addColorStop(0.55, "rgba(6, 10, 22, 0.14)");
        rightScrim.addColorStop(1, "rgba(6, 10, 22, 0.34)");
        ctx.fillStyle = rightScrim;
        ctx.fillRect(w * 0.56, 0, w * 0.44, h);

        // 8. 绘本纸纹肌理 + 极克制暗角（WebGL2 激活时跳过 2D 暗角防止双重压暗）
        this.drawPaperGrain(ctx, w, h);
        if (!(g.postFX && typeof g.postFX.isActive === "function" && g.postFX.isActive())) {
          this.drawVignette(ctx, w, h, "rgba(4, 7, 18, 0.46)");
        }
        ctx.restore();
        return;
      }

      const waterY = h * (isPortrait ? 0.78 : 0.76);

      ctx.save();

      // 1. 深靛蓝 -> 暮色绛紫 -> 暖暮晚霞天穹
      const sky = ctx.createLinearGradient(0, 0, 0, waterY);
      sky.addColorStop(0, "#080f24");
      sky.addColorStop(0.46, "#1b2042");
      sky.addColorStop(0.76, "#3a294c");
      sky.addColorStop(1, "#6c454e");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, waterY + 2);

      // 2. 两条缓缓流动的水彩极光幕
      [0.24, 0.34].forEach((yb, idx) => {
        const ag = ctx.createLinearGradient(0, h * (yb - 0.12), 0, h * (yb + 0.18));
        ag.addColorStop(0, "rgba(0,0,0,0)");
        ag.addColorStop(0.5, idx === 0 ? "rgba(123, 224, 232, 0.11)" : "rgba(198, 157, 255, 0.10)");
        ag.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = ag;
        ctx.beginPath();
        ctx.moveTo(0, h * (yb + 0.18));
        for (let x = 0; x <= w + 48; x += 48) {
          ctx.lineTo(x, h * yb + Math.sin(x * 0.004 + t * (idx === 0 ? 0.35 : -0.28) + idx * 1.8) * 24);
        }
        ctx.lineTo(w, h * (yb + 0.22));
        ctx.lineTo(0, h * (yb + 0.22));
        ctx.closePath();
        ctx.fill();
      });

      // 3. 闪烁繁星（58 颗，无 shadowBlur）
      for (let i = 0; i < 58; i++) {
        const sx = ((i * 197.3) % w + w) % w;
        const sy = (i * 61.7) % (waterY * 0.72);
        const twinkle = 0.22 + 0.65 * Math.abs(Math.sin(t * 0.85 + i * 1.37));
        ctx.fillStyle = i % 6 === 0 ? "#ffe4ad" : "#eef4ff";
        ctx.globalAlpha = twinkle;
        ctx.beginPath();
        ctx.arc(sx, sy, safeR(i % 7 === 0 ? 1.8 : 1.05), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 4. 中央远景（第二章）：暖橘金落日海平线与 8 盏缓慢升空的祈愿灯笼
      const sunX = w * (isPortrait ? 0.49 : 0.47);
      const sunR = safeR(Math.min(w, h) * (isPortrait ? 0.068 : 0.058));
      const sunHalo = ctx.createRadialGradient(sunX, waterY - sunR * 0.15, 6, sunX, waterY - sunR * 0.15, safeR(sunR * 4.4));
      sunHalo.addColorStop(0, "rgba(255, 236, 182, 0.56)");
      sunHalo.addColorStop(0.32, "rgba(245, 168, 96, 0.26)");
      sunHalo.addColorStop(1, "rgba(245, 140, 82, 0)");
      ctx.fillStyle = sunHalo;
      ctx.beginPath();
      ctx.arc(sunX, waterY - sunR * 0.15, safeR(sunR * 4.4), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffe8b4";
      ctx.beginPath();
      ctx.arc(sunX, waterY - sunR * 0.12, sunR, Math.PI, 0);
      ctx.fill();

      // 远山柔波带
      ctx.fillStyle = "rgba(20, 22, 42, 0.72)";
      ctx.beginPath();
      ctx.moveTo(0, waterY + 2);
      for (let x = 0; x <= w + 64; x += 64) {
        const ridge = Math.abs(Math.sin(x * 0.0052 + 0.8)) * (isPortrait ? 28 : 42);
        ctx.lineTo(x, waterY - ridge);
      }
      ctx.lineTo(w, waterY + 2);
      ctx.closePath();
      ctx.fill();

      // 5. 左侧远景（序章 & 第一章）：雨雾中褪色白银圣城尖塔与半隐残破太阳金轮
      const citX = w * 0.16;
      const citBaseY = waterY - (isPortrait ? 18 : 26);
      const wheelR = safeR(Math.min(w, h) * (isPortrait ? 0.07 : 0.062));
      ctx.save();
      ctx.globalAlpha = 0.62;
      // 岩崖基座稳连水岸
      ctx.fillStyle = "#171c32";
      ctx.beginPath();
      ctx.moveTo(citX - w * 0.18, waterY + 4);
      ctx.lineTo(citX - w * 0.09, citBaseY);
      ctx.lineTo(citX + w * 0.09, citBaseY);
      ctx.lineTo(citX + w * 0.17, waterY + 4);
      ctx.closePath();
      ctx.fill();
      // 半隐残破太阳金轮
      ctx.strokeStyle = "rgba(255, 198, 134, 0.42)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(citX, citBaseY - wheelR * 1.48, wheelR, Math.PI * 0.2, Math.PI * 1.65);
      ctx.stroke();
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(citX, citBaseY - wheelR * 1.48, safeR(wheelR * 1.2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // 圣城尖塔剪影
      ctx.fillStyle = "#222942";
      [[-0.048, 42, 11], [-0.022, 62, 13], [0, 88, 16], [0.025, 58, 12], [0.048, 38, 10]].forEach(([ox, th, bw]) => {
        const sx = citX + w * ox * (isPortrait ? 1.15 : 1);
        const hScale = isPortrait ? 0.72 : 1.0;
        ctx.beginPath();
        ctx.moveTo(sx - bw, citBaseY + 2);
        ctx.lineTo(sx - bw * 0.5, citBaseY - th * 0.7 * hScale);
        ctx.lineTo(sx, citBaseY - th * hScale);
        ctx.lineTo(sx + bw * 0.5, citBaseY - th * 0.7 * hScale);
        ctx.lineTo(sx + bw, citBaseY + 2);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();

      // 6. 右侧远景（第三章 & 终章）：螺旋石砌星塔与缓慢扫过夜空的柔光光束
      const towerX = w * 0.83;
      const towerBaseY = waterY + 2;
      const towerH = Math.min(h * 0.24, isPortrait ? 128 : 162);
      const lampY = towerBaseY - towerH + 14;

      // 缓慢旋转双体积光束
      const sweep = Math.sin(t * 0.42);
      [-Math.PI * 0.82 + sweep * 0.34, -Math.PI * 0.16 + sweep * 0.28].forEach((ang) => {
        ctx.save();
        ctx.translate(towerX, lampY);
        ctx.rotate(ang);
        const bLen = Math.max(w * 0.52, 260);
        const bg = ctx.createLinearGradient(0, 0, bLen, 0);
        bg.addColorStop(0, "rgba(255, 240, 192, 0.28)");
        bg.addColorStop(0.5, "rgba(245, 210, 140, 0.08)");
        bg.addColorStop(1, "rgba(245, 210, 140, 0)");
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(0, -6);
        ctx.lineTo(bLen, -52);
        ctx.lineTo(bLen, 52);
        ctx.lineTo(0, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });

      // 礁石岬角与石塔
      ctx.fillStyle = "#161d34";
      ctx.beginPath();
      ctx.moveTo(towerX - 58, towerBaseY + 6);
      ctx.quadraticCurveTo(towerX, towerBaseY - 18, towerX + 62, towerBaseY + 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#232e4a";
      ctx.strokeStyle = "rgba(245, 210, 140, 0.24)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(towerX - 20, towerBaseY - 4);
      ctx.lineTo(towerX - 10, lampY + 8);
      ctx.lineTo(towerX + 10, lampY + 8);
      ctx.lineTo(towerX + 20, towerBaseY - 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 灯室辉光与锥形塔顶
      const lg = ctx.createRadialGradient(towerX, lampY, 2, towerX, lampY, safeR(62));
      lg.addColorStop(0, "rgba(255, 248, 214, 0.92)");
      lg.addColorStop(0.42, "rgba(245, 210, 140, 0.28)");
      lg.addColorStop(1, "rgba(245, 210, 140, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(towerX, lampY, safeR(62), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#fff8dc";
      ctx.fillRect(towerX - 7, lampY - 7, 14, 14);
      ctx.fillStyle = "#182138";
      ctx.beginPath();
      ctx.moveTo(towerX - 12, lampY - 7);
      ctx.lineTo(towerX, lampY - 22);
      ctx.lineTo(towerX + 12, lampY - 7);
      ctx.closePath();
      ctx.fill();

      // 8 盏缓缓升空的暖黄祈愿灯笼
      for (let i = 0; i < 8; i++) {
        const lx = sunX + (i - 3.5) * (isPortrait ? 24 : 36) + Math.sin(t * 0.55 + i * 1.4) * 10;
        const cycle = ((t * 14 + i * 42) % Math.max(120, waterY * 0.68));
        const ly = waterY - 22 - cycle;
        const la = clamp(1 - cycle / Math.max(120, waterY * 0.68), 0.12, 0.85);
        ctx.save();
        ctx.globalAlpha = la;
        ctx.fillStyle = "#ffdb9a";
        ctx.fillRect(lx - 3, ly - 4, 6, 8);
        ctx.restore();
      }

      // 7. 镜面浅水倒影（约占下方 24%）
      const waterGrad = ctx.createLinearGradient(0, waterY, 0, h);
      waterGrad.addColorStop(0, "#1c2848");
      waterGrad.addColorStop(0.55, "#111a34");
      waterGrad.addColorStop(1, "#060b18");
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, waterY, w, h - waterY);

      // 落日碎金波光倒影
      ctx.strokeStyle = "rgba(255, 214, 142, 0.28)";
      ctx.lineWidth = 1.6;
      for (let y = waterY + 8; y < h; y += 11) {
        const prog = (y - waterY) / Math.max(1, h - waterY);
        const halfW = lerp(sunR * 1.6, sunR * 0.55, prog);
        const shift = Math.sin(t * 1.4 + y * 0.16) * 14;
        ctx.beginPath();
        ctx.moveTo(sunX - halfW + shift, y);
        ctx.lineTo(sunX + halfW + shift * 0.5, y);
        ctx.stroke();
      }

      // 灯塔摇曳水面金色光带
      const refX = towerX - 36 + sweep * 52;
      const refGrad = ctx.createLinearGradient(refX, waterY, refX, h);
      refGrad.addColorStop(0, "rgba(255, 232, 168, 0.22)");
      refGrad.addColorStop(1, "rgba(245, 210, 140, 0)");
      ctx.fillStyle = refGrad;
      ctx.beginPath();
      ctx.moveTo(refX - 20, waterY);
      ctx.lineTo(refX + 20, waterY);
      ctx.lineTo(refX + 68, h);
      ctx.lineTo(refX - 68, h);
      ctx.closePath();
      ctx.fill();

      // 水岸线微光
      ctx.strokeStyle = "rgba(182, 224, 245, 0.34)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, waterY);
      ctx.lineTo(w, waterY);
      ctx.stroke();

      // 8. 主角「玲」站立在左下方水岸剪影上，实时联动跨章留痕（全部基于 time 程序化计算）
      const lingX = w * (isPortrait ? 0.27 : 0.22);
      const lingY = waterY + 6;
      const lingScale = isPortrait ? 1.08 : 1.22;

      // 礁石踏岸剪影
      ctx.fillStyle = "#10172b";
      ctx.beginPath();
      ctx.moveTo(lingX - 48, lingY + 12);
      ctx.quadraticCurveTo(lingX, lingY - 6, lingX + 46, lingY + 10);
      ctx.lineTo(lingX + 64, h);
      ctx.lineTo(lingX - 68, h);
      ctx.closePath();
      ctx.fill();

      // 留痕 #3：第三章通关后脚下柔化星光倒影与呼吸微星
      if (marks.ch3) {
        this._drawFootStarlight(ctx, lingX, lingY + 2, lingScale, time, true);
      }

      // 玲本体（同步绘本级弧线斗篷、肩部披肩、兜帽后垂与分叉围巾尾）
      ctx.save();
      ctx.translate(lingX, lingY);
      ctx.scale(lingScale, lingScale);

      // 物理轻摆长围巾（留痕 #1 水彩余烬渐细丝带，零 shadowBlur）
      const fbTailX = -27;
      const fbTailY = -19 + Math.cos(t * 1.9) * 3.5;
      const fbPts = [
        { x: -4, y: -28 },
        { x: -12, y: -25 + Math.sin(t * 2.1) * 2.0 },
        { x: -20, y: -22 + Math.sin(t * 2.1 + 0.8) * 2.8 },
        { x: fbTailX, y: fbTailY }
      ];
      if (marks.ch1) {
        this._drawTaperedWatercolorRibbon(ctx, fbPts, ["#ffe4b2", "#ffae6b", "#e87a4e"], "#ff9d5c", 3.4, 0.9, 0.92);
        for (let i = 0; i < 8; i++) {
          const phase = (t * 0.9 + i * 0.37) % 1;
          const ex = -24 - phase * 22 + Math.sin(t * 2.8 + i * 1.9) * 4;
          const ey = -19 - phase * 24;
          const col = i % 2 === 0 ? "#ffae6b" : "#ffe4b2";
          const ang = Math.sin(t * 1.8 + i * 2.1) * 0.6 + (i % 3 - 1) * 0.35;
          this._drawDiamondSpark(ctx, ex, ey, 1.55 + (1 - phase) * 1.05, ang, col, (1 - phase) * 0.85);
        }
      } else {
        this._drawTaperedWatercolorRibbon(ctx, fbPts, ["#f5d28c", "#d9a95b"], null, 3.2, 1.2, 0.95);
      }

      // 优先绘制手绘 ling_sheet 行 0 静止呼吸帧（余烬围巾与火星保留在背后）
      const coverLingSheet = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("ling_sheet")
        : null;
      if (coverLingSheet) {
        const idleCol = Math.floor(time / 220) % 6;
        ctx.drawImage(coverLingSheet, idleCol * 96, 0, 96, 96, -30, -57.5, 60, 60);
      } else {
      // 放松双腿（微屈膝绘本轮廓）
      ctx.strokeStyle = "#dce6fa";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(-2.8, -8); ctx.lineTo(-2.6, -4); ctx.lineTo(-2.8, 0);
      ctx.moveTo(2.8, -8); ctx.lineTo(3.2, -4); ctx.lineTo(2.8, 0);
      ctx.stroke();

      // 柔弧深蓝斗篷 + 叠层肩部披肩 + 极细深墨描边
      const cg = ctx.createLinearGradient(0, -25, 0, -4);
      cg.addColorStop(0, "#1e2a4a");
      cg.addColorStop(1, "#131b33");
      ctx.fillStyle = cg;
      ctx.strokeStyle = "rgba(10, 14, 28, 0.65)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-10, -4);
      ctx.quadraticCurveTo(-8.8, -14, -5.8, -25);
      ctx.lineTo(5.8, -25);
      ctx.quadraticCurveTo(8.8, -14, 10, -4);
      ctx.quadraticCurveTo(0, -2.5, -10, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 肩部披肩翻领
      ctx.fillStyle = "#2b3b66";
      ctx.beginPath();
      ctx.moveTo(-7.6, -16.5);
      ctx.quadraticCurveTo(-7, -23.5, -4.5, -25.2);
      ctx.lineTo(4.5, -25.2);
      ctx.quadraticCurveTo(7, -23.5, 7.6, -16.5);
      ctx.quadraticCurveTo(0, -14.2, -7.6, -16.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(123, 224, 232, 0.34)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-7.2, -16.7);
      ctx.quadraticCurveTo(0, -14.5, 7.2, -16.7);
      ctx.stroke();

      // 兜帽后垂轮廓 + 头部 + 额前碎发与微光眼眸
      ctx.fillStyle = "#233258";
      ctx.beginPath();
      ctx.moveTo(-4, -36.5);
      ctx.quadraticCurveTo(-10.8, -32.5, -9.2, -24.5);
      ctx.lineTo(-2.5, -24.8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f5f8ff";
      ctx.strokeStyle = "rgba(10, 14, 28, 0.56)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, -30, 7.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 额前碎发剪影
      ctx.fillStyle = "#1b2440";
      ctx.beginPath();
      ctx.moveTo(-1.5, -36.8);
      ctx.quadraticCurveTo(4.8, -36.2, 6.2, -31.8);
      ctx.quadraticCurveTo(3.4, -33.8, 0.8, -33.0);
      ctx.quadraticCurveTo(-1.2, -34.2, -1.5, -36.8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f5d28c";
      ctx.beginPath();
      ctx.arc(2.8, -30.5, 1.85, 0, Math.PI * 2);
      ctx.fill();
      } // end procedural cover traveler fallback
      ctx.restore();

      // 留痕 #2：第二章通关后肩旁常驻手绘迷你光灵
      if (marks.ch2) {
        const ox = lingX - 18 * lingScale + Math.cos(t * 1.6) * 6;
        const oy = lingY - 40 * lingScale + Math.sin(t * 2.2) * 5;
        this._drawCompanionMiniSpirit(ctx, ox, oy, 20 * lingScale, time);
      }

      // 9. 缓缓上浮的微光尘粒（26 颗）
      for (let i = 0; i < 26; i++) {
        const px = ((i * 83.4 + Math.sin(t * 0.4 + i) * 18) % w + w) % w;
        const py = ((waterY - ((t * (10 + (i % 4) * 4) + i * 37) % waterY)) + waterY) % waterY;
        ctx.fillStyle = i % 3 === 0 ? "rgba(255, 228, 168, 0.45)" : "rgba(182, 232, 255, 0.35)";
        ctx.beginPath();
        ctx.arc(px, py, safeR(1.0 + (i % 3) * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }

      // 10. 绘本纸纹肌理 + 极克制暗角（WebGL2 激活时由 Pass 4 统一渲染，避免双重暗角）
      this.drawPaperGrain(ctx, w, h);
      if (!(g.postFX && typeof g.postFX.isActive === "function" && g.postFX.isActive())) {
        this.drawVignette(ctx, w, h, "rgba(4, 7, 18, 0.48)");
      }
      ctx.restore();
    }

    drawCheckpoints(ctx, time) {
      const g = this.game;
      const cps = g.level.checkpoints || [];
      cps.forEach((cp) => {
        ctx.save();
        if (!cp.active) {
          // 未激活：「未来的自己」面向右侧（未来方向）安静伫立，带手绘柔和墨线与脚下光环
          const bob = Math.sin(time * 0.0026 + cp.x * 0.02) * 1.4;
          const groundAura = ctx.createRadialGradient(cp.x, cp.y, 2, cp.x, cp.y, 32);
          groundAura.addColorStop(0, "rgba(245, 210, 140, 0.34)");
          groundAura.addColorStop(1, "rgba(245, 210, 140, 0)");
          ctx.fillStyle = groundAura;
          ctx.beginPath();
          ctx.ellipse(cp.x, cp.y + 1, 30, 8, 0, 0, Math.PI * 2);
          ctx.fill();

          const cpAlpha = 0.64 + Math.sin(time * 0.003 + cp.x) * 0.08;
          const drewCpSprite = this.drawTintedTravelerSprite(
            ctx,
            cp.x,
            cp.y + bob,
            { vx: 0, vy: 0, facing: 1, grounded: true, runCycle: 0 },
            "#f5d28c",
            cpAlpha,
            time,
            0.72
          );
          if (!drewCpSprite) {
          ctx.save();
          ctx.translate(cp.x, cp.y + bob);
          ctx.globalAlpha = 0.62 + Math.sin(time * 0.003 + cp.x) * 0.08;
          // 虚影斗篷
          const cg = ctx.createLinearGradient(0, -30, 0, -2);
          cg.addColorStop(0, "rgba(230, 240, 255, 0.68)");
          cg.addColorStop(1, "rgba(150, 200, 232, 0.28)");
          ctx.fillStyle = cg;
          ctx.strokeStyle = "rgba(18, 26, 48, 0.42)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-9, -4);
          ctx.lineTo(-5.5, -24);
          ctx.lineTo(5.5, -24);
          ctx.lineTo(9, -4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // 飘向前方（右侧）的半透明围巾
          ctx.strokeStyle = "rgba(245, 218, 156, 0.78)";
          ctx.lineWidth = 2.8;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(-3, -23);
          ctx.quadraticCurveTo(-13, -22 + Math.sin(time * 0.004 + cp.x) * 2.5, -20, -17 + Math.cos(time * 0.0035 + cp.x) * 2.5);
          ctx.stroke();

          // 头部剪影（朝右）
          ctx.fillStyle = "rgba(255, 250, 235, 0.82)";
          ctx.strokeStyle = "rgba(20, 28, 52, 0.68)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(0, -29.5, 6.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#f5d28c";
          ctx.beginPath();
          ctx.arc(2.5, -30, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          } // end procedural checkpoint silhouette fallback
        } else {
          // 激活消散光流（虚影向主角方向汇入）
          const abs = cp.absorbAnim || 1;
          if (abs < 1) {
            const fade = 1 - abs;
            ctx.save();
            ctx.globalAlpha = fade * 0.72;
            ctx.strokeStyle = "#ffe6a6";
            ctx.lineWidth = 2.2;
            for (let i = 0; i < 3; i++) {
              const ox = lerp(cp.x, g.player.x, abs);
              const oy = lerp(cp.y - 16 - i * 8, g.player.y - 20, abs) - Math.sin(abs * Math.PI) * (16 + i * 8);
              ctx.beginPath();
              ctx.arc(ox, oy, 3.2 * fade + 1, 0, Math.PI * 2);
              ctx.fillStyle = i % 2 === 0 ? "#fff4cf" : "#8ef0ff";
              ctx.fill();
            }
            ctx.restore();
          }

          // 原地留下温暖常亮的「淡金星环与缓升微星」
          const pulse = 0.85 + Math.sin(time * 0.004 + cp.x) * 0.15;
          const fg = ctx.createRadialGradient(cp.x, cp.y - 2, 2, cp.x, cp.y - 2, 30 * pulse);
          fg.addColorStop(0, "rgba(255, 238, 186, 0.56)");
          fg.addColorStop(0.55, "rgba(229, 195, 126, 0.18)");
          fg.addColorStop(1, "rgba(229, 195, 126, 0)");
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.ellipse(cp.x, cp.y + 1, 28 * pulse, 8.5, 0, 0, Math.PI * 2);
          ctx.fill();

          const traitCol = (g.saveData.playerTrait && g.saveData.playerTrait.color) || null;
          ctx.strokeStyle = traitCol ? traitCol : "rgba(229, 195, 126, 0.72)";
          ctx.globalAlpha = traitCol ? 0.62 : 1;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.ellipse(cp.x, cp.y + 1, 18, 5.2, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;

          ctx.save();
          ctx.strokeStyle = traitCol ? traitCol : "rgba(245, 224, 178, 0.44)";
          ctx.globalAlpha = traitCol ? 0.42 : 1;
          ctx.lineWidth = 1.0;
          ctx.setLineDash([4, 5]);
          ctx.lineDashOffset = -(time * 0.014);
          ctx.beginPath();
          ctx.ellipse(cp.x, cp.y + 1, 25, 7.2, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // 3 枚缓缓升起的淡金微星火
          for (let si = 0; si < 3; si++) {
            const cyc = (time * 0.00055 + si * 0.33 + cp.x * 0.001) % 1;
            const sx = cp.x + (si - 1) * 11 + Math.sin(time * 0.003 + si * 2.1) * 3.5;
            const sy = cp.y - 6 - cyc * 34;
            const sa = Math.sin(cyc * Math.PI) * 0.85;
            this._drawMiniStar(ctx, sx, sy, si === 1 ? 5.2 : 3.4, si === 1 ? "#fff4cf" : "#e5c37e", sa, time * 0.0008 + si);
          }

          // 世界空间绘本短诗（种在检查点正上方，随距离柔和明暗，无方框、无底盒）
          if (cp.caption) {
            const alpha = clamp(cp.textAlpha == null ? 0.85 : cp.textAlpha, 0, 1);
            if (alpha > 0.02) {
              const tx = cp.x;
              const ty = cp.y - 68 + Math.sin(time * 0.0022 + cp.x * 0.01) * 1.6;
              ctx.save();
              ctx.font = "300 13.5px 'Noto Serif SC', 'Songti SC', 'PingFang SC', serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              const tw = ctx.measureText(cp.caption).width;
              ctx.fillStyle = `rgba(8, 12, 24, ${(0.62 * alpha).toFixed(3)})`;
              ctx.fillText(cp.caption, tx, ty + 1.2);
              ctx.fillStyle = `rgba(255, 244, 214, ${alpha.toFixed(3)})`;
              ctx.fillText(cp.caption, tx, ty);
              ctx.fillStyle = `rgba(245, 210, 140, ${(0.68 * alpha).toFixed(3)})`;
              const starOffsets = [-tw / 2 - 14, tw / 2 + 14];
              for (let si = 0; si < 2; si++) {
                const sx = tx + starOffsets[si];
                ctx.beginPath();
                ctx.moveTo(sx, ty - 3.6);
                ctx.lineTo(sx + 1.1, ty - 1.1);
                ctx.lineTo(sx + 3.6, ty);
                ctx.lineTo(sx + 1.1, ty + 1.1);
                ctx.lineTo(sx, ty + 3.6);
                ctx.lineTo(sx - 1.1, ty + 1.1);
                ctx.lineTo(sx - 3.6, ty);
                ctx.lineTo(sx - 1.1, ty - 1.1);
                ctx.closePath();
                ctx.fill();
              }
              ctx.restore();
            }
          }
        }
        ctx.restore();
      });
    }

    drawShards(ctx, time) {
      const g = this.game;
      (g.level.shards || []).forEach((s) => {
        if (g.saveData.collectedShards.includes(s.id)) return;
        const sy = s.y + Math.sin(time * 0.0042 + s.x) * 6;
        ctx.save();
        const glow = ctx.createRadialGradient(s.x, sy, 2, s.x, sy, 32);
        glow.addColorStop(0, "rgba(245, 210, 140, 0.85)");
        glow.addColorStop(0.5, "rgba(198, 157, 255, 0.25)");
        glow.addColorStop(1, "rgba(245, 210, 140, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(s.x, sy, 32, 0, Math.PI * 2);
        ctx.fill();

        const shardImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("star_shard")
          : null;
        if (shardImg) {
          const pulse = 1 + Math.sin(time * 0.005 + s.x) * 0.06;
          const drawH = 38 * pulse;
          const drawW = drawH * (shardImg.naturalWidth / Math.max(1, shardImg.naturalHeight));
          ctx.translate(s.x, sy);
          ctx.rotate(Math.sin(time * 0.002 + s.x) * 0.16);
          ctx.drawImage(shardImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
          ctx.restore();
          return;
        }

        ctx.translate(s.x, sy);
        ctx.rotate(Math.sin(time * 0.002 + s.x) * 0.24);
        ctx.fillStyle = "#fff9e2";
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(3.2, -3.2);
        ctx.lineTo(10, 0);
        ctx.lineTo(3.2, 3.2);
        ctx.lineTo(0, 10);
        ctx.lineTo(-3.2, 3.2);
        ctx.lineTo(-10, 0);
        ctx.lineTo(-3.2, -3.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
    }

    drawPortal(ctx, time, isReflection) {
      const g = this.game;
      const portal = g.level.portal;
      if (!portal) return;
      if (portal.hiddenUntilReady && !portal.ready) return;

      ctx.save();
      if (portal.type === "lighthouse") {
        // 手绘水彩螺旋石砌海滨星塔 + 缓慢旋转体积光束 + 未来的自己交接火漆信
        const lit = g.saveData.unlockedSkills.merged;
        const hasLighthouseArt = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.getImage === "function" &&
          NS.AssetLoader.getImage("ch4_lighthouse")
        );
        const lampY = hasLighthouseArt ? portal.y - 166 : portal.y - 144;

        // 1. 旋转双道体积光束（仅三影合一后点亮，零 shadowBlur）
        if (lit) {
          const sweep = Math.sin(time * 0.00075);
          const beamAngles = [-Math.PI * 0.78 + sweep * 0.42, -Math.PI * 0.22 + sweep * 0.36];
          beamAngles.forEach((ang) => {
            ctx.save();
            ctx.translate(portal.x, lampY);
            ctx.rotate(ang);
            const bg = ctx.createLinearGradient(0, 0, 520, 0);
            bg.addColorStop(0, "rgba(255, 246, 205, 0.44)");
            bg.addColorStop(0.45, "rgba(245, 210, 140, 0.14)");
            bg.addColorStop(1, "rgba(245, 210, 140, 0)");
            ctx.fillStyle = bg;
            ctx.beginPath();
            ctx.moveTo(0, -10);
            ctx.lineTo(520, -76);
            ctx.lineTo(520, 76);
            ctx.lineTo(0, 10);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          });
        }

        // 2-5. 水彩螺旋石灯塔贴图热替换（保留灯室核心光晕与旋转体积光束，缺失时回退程序化绘制）
        const drewLighthouse = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.drawPropBottomCenter === "function" &&
          NS.AssetLoader.drawPropBottomCenter(ctx, "ch4_lighthouse", portal.x, portal.y + 4, 212, { alpha: lit ? 1.0 : 0.78 })
        );
        if (!drewLighthouse) {
          // 2. 底座礁石台
        ctx.fillStyle = "#1c2640";
        ctx.strokeStyle = "rgba(16, 22, 42, 0.45)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(portal.x - 42, portal.y);
        ctx.lineTo(portal.x - 32, portal.y - 10);
        ctx.lineTo(portal.x + 34, portal.y - 10);
        ctx.lineTo(portal.x + 44, portal.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 3. 螺旋石砌塔身
        const tGrad = ctx.createLinearGradient(portal.x - 28, portal.y, portal.x + 28, portal.y);
        tGrad.addColorStop(0, "#1c2640");
        tGrad.addColorStop(0.48, "#34446b");
        tGrad.addColorStop(1, "#141d34");
        ctx.fillStyle = tGrad;
        ctx.strokeStyle = "rgba(16, 22, 42, 0.45)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(portal.x - 28, portal.y - 8);
        ctx.lineTo(portal.x - 15, portal.y - 126);
        ctx.lineTo(portal.x + 15, portal.y - 126);
        ctx.lineTo(portal.x + 28, portal.y - 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // 手绘石块错缝线条与螺旋条纹
        ctx.strokeStyle = "rgba(12, 18, 34, 0.72)";
        ctx.lineWidth = 1.2;
        for (let row = 1; row <= 6; row++) {
          const frac = row / 7;
          const ry = portal.y - 8 - frac * 118;
          const hw = lerp(27, 15.5, frac);
          ctx.beginPath();
          ctx.moveTo(portal.x - hw, ry);
          ctx.lineTo(portal.x + hw, ry);
          ctx.stroke();
          // 纵向错缝
          const jx = portal.x + ((row % 2 === 0 ? -1 : 1) * hw * 0.34);
          ctx.beginPath();
          ctx.moveTo(jx, ry);
          ctx.lineTo(jx, ry + 16.8);
          ctx.stroke();
        }
        // 暖色斜向石塔纹带
        ctx.strokeStyle = "rgba(245, 210, 140, 0.16)";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(portal.x - 22, portal.y - 34);
        ctx.lineTo(portal.x + 20, portal.y - 60);
        ctx.moveTo(portal.x - 18, portal.y - 88);
        ctx.lineTo(portal.x + 16, portal.y - 110);
        ctx.stroke();

        // 拱形小窗
        [{ y: portal.y - 46, r: 5 }, { y: portal.y - 90, r: 4.5 }].forEach((win) => {
          ctx.fillStyle = lit ? "rgba(255, 232, 174, 0.85)" : "rgba(245, 210, 140, 0.32)";
          ctx.strokeStyle = "#0b1020";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(portal.x, win.y, win.r, Math.PI, 0);
          ctx.lineTo(portal.x + win.r, win.y + win.r * 1.4);
          ctx.lineTo(portal.x - win.r, win.y + win.r * 1.4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });

        // 4. 铁艺观景廊与栏杆
        ctx.fillStyle = "#121a30";
        ctx.strokeStyle = "#090e1c";
        ctx.lineWidth = 1.6;
        ctx.fillRect(portal.x - 23, portal.y - 130, 46, 5);
        ctx.strokeRect(portal.x - 23, portal.y - 130, 46, 5);
        ctx.strokeStyle = "rgba(210, 224, 248, 0.52)";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(portal.x - 21, portal.y - 137, 42, 7);
        for (let rx = portal.x - 15; rx <= portal.x + 15; rx += 6) {
          ctx.beginPath();
          ctx.moveTo(rx, portal.y - 137);
          ctx.lineTo(rx, portal.y - 130);
          ctx.stroke();
        }

        // 5. 玻璃灯室与锥形塔顶星芒
        ctx.fillStyle = lit ? "rgba(255, 246, 206, 0.55)" : "rgba(245, 210, 140, 0.2)";
        ctx.strokeStyle = "#f5d28c";
        ctx.lineWidth = 1.6;
        ctx.fillRect(portal.x - 14, portal.y - 158, 28, 28);
        ctx.strokeRect(portal.x - 14, portal.y - 158, 28, 28);
        ctx.beginPath();
        ctx.moveTo(portal.x - 5, portal.y - 158);
        ctx.lineTo(portal.x - 5, portal.y - 130);
        ctx.moveTo(portal.x + 5, portal.y - 158);
        ctx.lineTo(portal.x + 5, portal.y - 130);
        ctx.stroke();

        // 锥形屋顶
        ctx.fillStyle = "#18213a";
        ctx.strokeStyle = "#0a0f1f";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(portal.x - 18, portal.y - 158);
        ctx.lineTo(portal.x, portal.y - 180);
        ctx.lineTo(portal.x + 18, portal.y - 158);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fff4cb";
        ctx.beginPath();
        ctx.arc(portal.x, portal.y - 182, lit ? 3.8 : 2.4, 0, Math.PI * 2);
        ctx.fill();
        } // end procedural lighthouse fallback

        // 灯室核心光晕
        const breath = 0.5 + 0.5 * Math.sin(time * 0.003);
        const radius = lit ? 132 + breath * 14 : 46 + breath * 10;
        const lg = ctx.createRadialGradient(portal.x, lampY, 4, portal.x, lampY, radius);
        lg.addColorStop(0, lit ? "rgba(255, 252, 224, 0.98)" : "rgba(245, 210, 140, 0.52)");
        lg.addColorStop(0.35, lit ? "rgba(245, 210, 140, 0.42)" : "rgba(245, 210, 140, 0.14)");
        lg.addColorStop(1, "rgba(245, 210, 140, 0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(portal.x, lampY, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#fffef5";
        ctx.beginPath();
        ctx.arc(portal.x, lampY, lit ? 8.5 : 5, 0, Math.PI * 2);
        ctx.fill();

        // 6. 「未来的自己」站立在灯塔左前方手捧火漆信件（0.15~0.55s 原地淡化为颔首态，消除双信穿帮）
        const fx = portal.x - 54;
        const fy = portal.y;
        const isFinalePhase = g.state === "finale" || g.state === "article";
        const fc = isFinalePhase ? (g.finaleClock || 0) : 0;
        let holdAlpha = 1.0;
        let fadeAlpha = 0.0;
        let riseY = 0;
        let futureAlpha = 1.0;
        let nodAngle = 0;
        if (isFinalePhase) {
          if (fc >= 2.9) {
            holdAlpha = 0; fadeAlpha = 0; futureAlpha = 0;
          } else if (fc >= 1.6) {
            const diss = clamp((fc - 1.6) / 1.3, 0, 1);
            holdAlpha = 0;
            fadeAlpha = 1 - diss;
            riseY = -diss * 8;
            futureAlpha = 1 - diss;
            nodAngle = -0.14 * Math.sin(diss * Math.PI);
          } else if (fc >= 0.15) {
            const xf = clamp((fc - 0.15) / 0.4, 0, 1);
            holdAlpha = 1 - xf;
            fadeAlpha = xf;
            futureAlpha = 1;
          }
        }
        const holdImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch4_future_hold")
          : null;
        const fadeImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
          ? NS.AssetLoader.getImage("ch4_future_fade")
          : null;
        const totalArtAlpha = Math.max(holdAlpha, fadeAlpha);
        if ((holdImg || fadeImg) && totalArtAlpha > 0.02) {
          ctx.save();
          if (!isReflection) {
            ctx.fillStyle = `rgba(6, 9, 20, ${(0.42 * totalArtAlpha).toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(fx, fy + 1, 13, 3.6, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          const auraBreath = 0.5 + 0.5 * Math.sin(time * 0.0028);
          const fGlow = ctx.createRadialGradient(fx, fy - 26, 4, fx, fy - 26, 48 + auraBreath * 6);
          fGlow.addColorStop(0, `rgba(255, 248, 224, ${(0.52 * totalArtAlpha).toFixed(3)})`);
          fGlow.addColorStop(0.5, `rgba(245, 210, 140, ${(0.18 * totalArtAlpha).toFixed(3)})`);
          fGlow.addColorStop(1, "rgba(245, 210, 140, 0)");
          ctx.fillStyle = fGlow;
          ctx.beginPath();
          ctx.arc(fx, fy - 26, 48 + auraBreath * 6, 0, Math.PI * 2);
          ctx.fill();

          // 320×320 画布中靴底严格锚定 (160, 312)，绘高 63.6px 恰好为玲站立身高的 1.06×
          const drawSize = 63.6;
          const dx = fx - drawSize * 0.5;
          const dy = fy + riseY - drawSize * (312 / 320);
          if (holdImg && holdAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha *= clamp(holdAlpha, 0, 1);
            ctx.drawImage(holdImg, dx, dy, drawSize, drawSize);
            ctx.restore();
          }
          if (fadeImg && fadeAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha *= clamp(fadeAlpha, 0, 1);
            ctx.drawImage(fadeImg, dx, dy, drawSize, drawSize);
            ctx.restore();
          }
          ctx.restore();
        } else if (futureAlpha > 0.02) {
          ctx.save();
          ctx.translate(fx, fy);
          ctx.globalAlpha *= futureAlpha;
          const fGlow = ctx.createRadialGradient(0, -22, 4, 0, -22, 46);
          fGlow.addColorStop(0, "rgba(255, 248, 224, 0.58)");
          fGlow.addColorStop(0.5, "rgba(245, 210, 140, 0.2)");
          fGlow.addColorStop(1, "rgba(245, 210, 140, 0)");
          ctx.fillStyle = fGlow;
          ctx.beginPath();
          ctx.arc(0, -22, 46, 0, Math.PI * 2);
          ctx.fill();

          // 星芒披风与身体（面向左侧主角）
          const capeGrad = ctx.createLinearGradient(0, -28, 0, -2);
          capeGrad.addColorStop(0, "#fff8e6");
          capeGrad.addColorStop(0.55, "#f5d28c");
          capeGrad.addColorStop(1, "rgba(198, 157, 255, 0.72)");
          ctx.fillStyle = capeGrad;
          ctx.strokeStyle = "#161d34";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-10, -2);
          ctx.lineTo(-6, -26);
          ctx.lineTo(6, -26);
          ctx.lineTo(14, -2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // 披风背尾微摆
          ctx.strokeStyle = "rgba(255, 244, 206, 0.85)";
          ctx.lineWidth = 3.2;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(4, -24);
          ctx.quadraticCurveTo(15, -21 + Math.sin(time * 0.0024) * 3, 24, -14 + Math.cos(time * 0.002) * 3);
          ctx.stroke();

          // 头部（随交接完成微微颔首）
          ctx.save();
          ctx.translate(0, -28);
          ctx.rotate(nodAngle);
          ctx.fillStyle = "#fffdf6";
          ctx.strokeStyle = "#161d34";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, -4, 7.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#f5d28c";
          ctx.beginPath();
          ctx.arc(-2.6, -4.4, 1.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // 手捧发光火漆信件（交接飞出前显示）
          if (!isFinalePhase || fc < 0.15) {
            this._drawWaxLetter(ctx, -12, -18 + Math.sin(time * 0.003) * 1.4, -0.08, 1.0);
          }
          ctx.restore();
        }

        // 7. 交接演出中飞向主角怀中的火漆信件弧线（起点精准对齐 ch4_future_hold 伸出之手）
        if (!isReflection && g.state === "finale" && (g.finaleClock || 0) >= 0.15 && (g.finaleClock || 0) < 1.55) {
          const arcT = clamp(((g.finaleClock || 0) - 0.15) / 1.35, 0, 1);
          const ease = 1 - Math.pow(1 - arcT, 3);
          const x0 = holdImg ? portal.x - 70 : portal.x - 58;
          const y0 = holdImg ? portal.y - 26 : portal.y - 18;
          const x2 = g.player.x + 6;
          const y2 = g.player.y - 18;
          const cx = (x0 + x2) * 0.5;
          const cy = Math.min(y0, y2) - 58;
          const u = 1 - ease;
          const lx = u * u * x0 + 2 * u * ease * cx + ease * ease * x2;
          const ly = u * u * y0 + 2 * u * ease * cy + ease * ease * y2;

          ctx.save();
          ctx.strokeStyle = "rgba(255, 232, 168, 0.55)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(cx, cy, lx, ly);
          ctx.stroke();
          ctx.setLineDash([]);
          this._drawWaxLetter(ctx, lx, ly, Math.sin(ease * Math.PI) * 0.22, 1.05);
          ctx.restore();
        }

        if (!isReflection && lit && g.state === "playing") {
          ctx.fillStyle = "#ffe6a6";
          ctx.font = "400 13px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillText("✦ 走向未来 · 接收来信 ✦", portal.x - 16, hasLighthouseArt ? portal.y - 222 : portal.y - 196);
        }
      } else {
        const py = portal.y - 40;
        const col = portal.color || g.currentChapter.themeColor || "#e5c37e";
        const breath = 0.92 + Math.sin(time * 0.0036) * 0.08;

        // 多层柔光星拱微尘涡流（零 shadowBlur）
        const outerGlow = ctx.createRadialGradient(portal.x, py, 6, portal.x, py, 66 * breath);
        outerGlow.addColorStop(0, col + "b8");
        outerGlow.addColorStop(0.45, col + "3d");
        outerGlow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = outerGlow;
        ctx.beginPath();
        ctx.arc(portal.x, py, 66 * breath, 0, Math.PI * 2);
        ctx.fill();

        // 地面承托星晕
        const baseHalo = ctx.createRadialGradient(portal.x, portal.y, 2, portal.x, portal.y, 34);
        baseHalo.addColorStop(0, col + "72");
        baseHalo.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = baseHalo;
        ctx.beginPath();
        ctx.ellipse(portal.x, portal.y, 32, 7.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // 拱形水彩门光幕
        const archGrad = ctx.createLinearGradient(portal.x, py - 34, portal.x, portal.y);
        archGrad.addColorStop(0, "rgba(255, 248, 226, 0.72)");
        archGrad.addColorStop(0.55, col + "55");
        archGrad.addColorStop(1, "rgba(255, 248, 226, 0.14)");
        ctx.fillStyle = archGrad;
        ctx.beginPath();
        ctx.moveTo(portal.x - 19, portal.y - 2);
        ctx.lineTo(portal.x - 19, py - 8);
        ctx.quadraticCurveTo(portal.x - 19, py - 36, portal.x, py - 40);
        ctx.quadraticCurveTo(portal.x + 19, py - 36, portal.x + 19, py - 8);
        ctx.lineTo(portal.x + 19, portal.y - 2);
        ctx.closePath();
        ctx.fill();

        // 内外双层星拱细墨金描边
        ctx.strokeStyle = "#f5efe2";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(portal.x - 19, portal.y - 2);
        ctx.lineTo(portal.x - 19, py - 8);
        ctx.quadraticCurveTo(portal.x - 19, py - 36, portal.x, py - 40);
        ctx.quadraticCurveTo(portal.x + 19, py - 36, portal.x + 19, py - 8);
        ctx.lineTo(portal.x + 19, portal.y - 2);
        ctx.stroke();

        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha *= 0.72;
        ctx.lineWidth = 1.15;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -(time * 0.018);
        ctx.beginPath();
        ctx.moveTo(portal.x - 25, portal.y - 2);
        ctx.lineTo(portal.x - 25, py - 9);
        ctx.quadraticCurveTo(portal.x - 25, py - 42, portal.x, py - 46);
        ctx.quadraticCurveTo(portal.x + 25, py - 42, portal.x + 25, py - 9);
        ctx.lineTo(portal.x + 25, portal.y - 2);
        ctx.stroke();
        ctx.restore();

        // 涡流环绕微星尘（5 颗）
        for (let si = 0; si < 5; si++) {
          const ang = time * 0.0018 + si * ((Math.PI * 2) / 5);
          const ox = portal.x + Math.cos(ang) * (20 + Math.sin(time * 0.002 + si) * 4);
          const oy = py - 2 + Math.sin(ang) * 28;
          const a = 0.42 + 0.42 * (0.5 + 0.5 * Math.sin(ang));
          this._drawMiniStar(ctx, ox, oy, si % 2 === 0 ? 4.2 : 2.8, si % 2 === 0 ? "#f5efe2" : col, a, ang * 0.4);
        }

        if (!isReflection && portal.label) {
          ctx.fillStyle = "rgba(243, 236, 224, 0.94)";
          ctx.font = "400 13px 'Noto Serif SC', 'Songti SC', serif";
          ctx.textAlign = "center";
          ctx.fillText(portal.label, portal.x, portal.y - 98);
        }
      }
      ctx.restore();
    }

    drawTraveler(ctx, time, isReflection) {
      const g = this.game;
      const p = g.player;
      const marks = g.saveData.completedChapters || {};
      const ch = g.currentChapter;
      const isMirror = Boolean(g.currentChapter.id === "ch3" && g.isMirrorWorld);
      const merged = Boolean((g.currentChapter.id === "ch3" || g.currentChapter.id === "epilogue") && g.saveData.unlockedSkills.merged);
      const inFlow = Boolean(ch.id === "ch1" && ch.isFlowActive && ch.isFlowActive());
      const swinging = Boolean(p.swinging);
      const isRespawning = Boolean(g.respawnAnim && g.respawnAnim.active);
      const ra = isRespawning ? g.respawnAnim : null;
      const rt = isRespawning ? clamp(ra.elapsed / Math.max(0.01, ra.duration), 0, 1) : 0;
      const isCh1Dashing = Boolean(ch.id === "ch1" && ch.dashTimer > 0 && !isRespawning);
      const chargeNode = !isRespawning && g.diegetic && g.diegetic.chargingNode && g.diegetic.chargingNode.charge > 0.02
        ? g.diegetic.chargingNode
        : null;
      const chargeRatio = chargeNode ? clamp(chargeNode.charge, 0, 1) : 0;
      const ambientTint = this._getChapterAmbientTint(g);

      // 跨章留痕 #3：第三章通关后脚下柔化星光倒影与呼吸微星（不与倒影通道重复）
      if (!isReflection && !isRespawning && marks.ch3 && p.grounded) {
        this._drawFootStarlight(ctx, p.x, p.y + 3, 1.0, time, false);
      }

      // 重生飞行期间以渐细水彩星尘丝带取代围巾（防止围巾跨屏拉线）
      if (isRespawning && !isReflection) {
        const ribbonPts = [];
        for (let i = 0; i <= 5; i++) {
          const u = (i / 5) * rt;
          const easeU = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
          ribbonPts.push({
            x: lerp(ra.startX, ra.targetX, easeU),
            y: lerp(ra.startY, ra.targetY, easeU) - Math.sin(u * Math.PI) * 32 - 20
          });
        }
        this._drawTaperedWatercolorRibbon(
          ctx,
          ribbonPts,
          ["#4e6298", "#9fd4f2", "#ffe4ad"],
          "#ffe4ad",
          1.0,
          4.2 * (1 - rt * 0.45),
          0.72 * (1 - rt * 0.55)
        );
      }

      // 第一章冲刺速度线（世界空间，锐利渐细暖金/清青水彩流线）
      if (isCh1Dashing && !isReflection) {
        const ddx = ch.dashDirX || p.facing || 1;
        const ddy = ch.dashDirY || 0;
        const dLen = Math.hypot(ddx, ddy) || 1;
        const ux = ddx / dLen;
        const uy = ddy / dLen;
        const px = -uy;
        const py = ux;
        const linePalette = ch.homingTarget
          ? ["#8ef0ff", "#d9fbff"]
          : ["#ffae6b", "#ffe3a8"];
        ctx.save();
        ctx.lineCap = "round";
        const offsets = [-14, -5, 4, 13];
        for (let i = 0; i < offsets.length; i++) {
          const off = offsets[i];
          const len = i % 2 === 0 ? 44 : 32;
          const sx = p.x - ux * 10 + px * off;
          const sy = p.y - 20 - uy * 10 + py * off;
          const ex = sx - ux * len;
          const ey = sy - uy * len;
          const lg = ctx.createLinearGradient(sx, sy, ex, ey);
          lg.addColorStop(0, linePalette[1]);
          lg.addColorStop(0.55, linePalette[0]);
          lg.addColorStop(1, "rgba(255,255,255,0)");
          ctx.strokeStyle = lg;
          ctx.globalAlpha = i % 2 === 0 ? 0.72 : 0.48;
          ctx.lineWidth = i % 2 === 0 ? 2.4 : 1.6;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 第一章心流残影（优先复用手绘水彩着色残影，缺失回退旧剪影）
      if (!isReflection && ch.afterimages && ch.afterimages.length > 0) {
        ch.afterimages.forEach((ai) => {
          const drewAi = this.drawTintedTravelerSprite(
            ctx,
            ai.x,
            ai.y,
            ai,
            ai.color || "#ff9b5e",
            clamp(ai.alpha, 0, 0.55),
            time,
            0.82
          );
          if (drewAi) return;
          ctx.save();
          ctx.globalAlpha *= clamp(ai.alpha, 0, 0.55);
          ctx.fillStyle = ai.color || "#ff9b5e";
          ctx.beginPath();
          ctx.moveTo(ai.x - 9, ai.y - 4);
          ctx.lineTo(ai.x - 6, ai.y - 25);
          ctx.lineTo(ai.x + 6, ai.y - 25);
          ctx.lineTo(ai.x + 9, ai.y - 4);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.arc(ai.x, ai.y - 30, 6.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      }

      // 脚底接地接触阴影（仅 !isReflection 且非摆荡/重生态，基于真实实体平台检测）
      if (!isReflection && !p.swinging && !isRespawning) {
        const gy = this._findGroundBelow(g, p.x, p.y);
        if (gy !== null) {
          const hFrac = clamp((gy - p.y) / 120, 0, 1);
          const sRx = lerp(11.5, 4.5, hFrac);
          const sRy = lerp(3.4, 1.4, hFrac);
          const sA = lerp(0.46, 0.05, hFrac);
          ctx.save();
          ctx.fillStyle = `rgba(6, 9, 20, ${sA.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(p.x, gy + 1, sRx, sRy, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 物理围巾分层：若手绘精灵表已加载且非重生期间，先在世界空间绘制极细柔光曳风流光丝
      const lingSheet = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("ling_sheet")
        : null;
      const activeTraitColor = g.previewTraitColor || (g.saveData.playerTrait && g.saveData.playerTrait.color) || null;
      const traitFlash = p.traitFlash || 0;
      if (lingSheet && !isRespawning) {
        this._drawPhysicsScarf(ctx, g, p, marks, inFlow, isMirror, merged, activeTraitColor, traitFlash, true);
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      if (isRespawning) {
        ctx.globalAlpha *= rt < 0.3
          ? lerp(0.65, 0.22, rt / 0.3)
          : lerp(0.22, 0.96, (rt - 0.3) / 0.7);
      }
      // 摆荡物理微倾 / 拥抱温柔前倾 / 冲刺前倾 / 蓄力仰倾 / 奔跑微倾
      const chargeFace = chargeNode ? (chargeNode.x >= p.x ? 1 : -1) : (p.facing || 1);
      if (isCh1Dashing) {
        const ddx = ch.dashDirX || p.facing || 1;
        const ddy = ch.dashDirY || 0;
        ctx.rotate(Math.abs(ddy) > 0.2 ? clamp(Math.atan2(ddy, ddx) * 0.32, -0.28, 0.28) : (ddx >= 0 ? 0.16 : -0.16));
      } else if (swinging && p.tilt) ctx.rotate(p.tilt);
      else if (p.embracing) ctx.rotate(0.14 * (p.facing || 1));
      else if (chargeNode) ctx.rotate(-chargeFace * 0.07 * chargeRatio);
      else if (!p.sitting && p.runLean) ctx.rotate(p.runLean);
      if (isCh1Dashing) {
        const mostlyHoriz = Math.abs(ch.dashDirX || 1) >= Math.abs(ch.dashDirY || 0);
        ctx.scale(mostlyHoriz ? 1.24 : 1.12, mostlyHoriz ? 0.80 : 0.90);
      } else {
        ctx.scale(p.scaleX, p.scaleY);
      }

      // 主角光晕
      const haloR = (merged ? 54 : inFlow ? 48 : 36) + (g.previewTraitColor ? 14 : 0) + traitFlash * 22;
      const halo = ctx.createRadialGradient(0, -20, 3, 0, -20, haloR);
      if (activeTraitColor && (g.previewTraitColor || traitFlash > 0.05 || !inFlow)) {
        halo.addColorStop(0, activeTraitColor + (g.previewTraitColor || traitFlash > 0.15 ? "bb" : "68"));
        halo.addColorStop(0.55, activeTraitColor + (g.previewTraitColor || traitFlash > 0.15 ? "48" : "22"));
      } else if (inFlow) {
        halo.addColorStop(0, "rgba(255, 198, 130, 0.6)");
        halo.addColorStop(0.55, "rgba(255, 130, 72, 0.22)");
      } else if (merged) {
        halo.addColorStop(0, "rgba(255, 248, 212, 0.68)");
        halo.addColorStop(0.55, "rgba(245, 210, 140, 0.22)");
      } else {
        halo.addColorStop(0, "rgba(255, 248, 224, 0.42)");
        halo.addColorStop(0.55, "rgba(123, 224, 232, 0.1)");
      }
      halo.addColorStop(1, "rgba(0,0,0,0)");
      const haloBrightness = typeof ch.getHaloBrightness === "function" ? ch.getHaloBrightness() : 1;
      ctx.save();
      ctx.globalAlpha *= clamp(haloBrightness, 0.38, 1.0);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -20 + (p.sitting ? 9 : 0), haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 悬停预览 / 抉择蜕变呼吸光环
      if (activeTraitColor && (g.previewTraitColor || traitFlash > 0.05)) {
        ctx.save();
        ctx.strokeStyle = activeTraitColor;
        ctx.globalAlpha *= clamp(g.previewTraitColor ? 0.78 + Math.sin(time * 0.008) * 0.18 : traitFlash * 0.9, 0, 1);
        ctx.lineWidth = g.previewTraitColor ? 2.4 : 2.8;
        ctx.beginPath();
        ctx.arc(0, -20, 26 + (g.previewTraitColor ? Math.sin(time * 0.007) * 3 : (1 - traitFlash) * 16), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const lingRunSheet = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("ling_run_sheet")
        : null;
      const hasLingArt = Boolean(lingSheet || lingRunSheet);
      // 手绘精灵打坐帧已贴底锚定 y=92，仅保留呼吸微浮，去掉旧矢量用的 +9 下沉偏移
      const sitY = p.sitting
        ? (hasLingArt ? Math.sin(time * 0.0022) * 0.85 : 9 + Math.sin(time * 0.0022) * 0.85)
        : 0;
      const idleBreath = !p.sitting && !p.embracing && p.grounded && Math.abs(p.vx) < 18
        ? Math.sin(time * 0.0028) * 1.15
        : 0;
      const runBob = !p.sitting && p.grounded && Math.abs(p.vx) > 25
        ? Math.abs(Math.sin(p.runCycle)) * 2.2
        : 0;
      const bodyOffsetY = sitY - idleBreath - runBob - chargeRatio * 5.0;
      const riseT = !p.sitting && !p.grounded && p.vy < -80 ? clamp((-p.vy - 80) / 360, 0, 1) : 0;
      const fallT = !p.sitting && !p.grounded && p.vy > 120 ? clamp((p.vy - 120) / 360, 0, 1) : 0;
      const face = chargeNode ? chargeFace : (p.facing || 1);

      // 终章灯塔盘膝打坐呼吸光环
      if (p.sitting) {
        const breath = 0.5 + 0.5 * Math.sin(time * 0.0019);
        ctx.save();
        ctx.strokeStyle = `rgba(245, 210, 140, ${(0.22 + breath * 0.32).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -18 + sitY, 26 + breath * 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 合一星冕
      if (merged) {
        ctx.strokeStyle = "rgba(245, 210, 140, 0.72)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, -32 + bodyOffsetY, 13 + Math.sin(time * 0.004) * 1.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 精灵表精准动作状态机：地面奔跑优先使用 8 帧流畅 ling_run_sheet，其余使用 24 帧 ling_sheet
      if (hasLingArt) {
        const useStardustForm = isRespawning && rt < 0.72;
        const useRun8 = Boolean(
          lingRunSheet &&
          !isRespawning &&
          !p.sitting && !p.meditating && !p.embracing && !p.embraceCalm &&
          !(p.grounded && p.scaleY < 0.88) &&
          p.grounded && Math.abs(p.vx) > 25
        );
        if (useStardustForm) {
          this.drawTintedTravelerSprite(ctx, 0, bodyOffsetY, p, "#ffe4ad", 0.9, time, 0.65, true);
        } else if (useRun8) {
          const runCol = Math.floor((Math.abs(p.runCycle) / (Math.PI * 2)) * 8) % 8; // 与 2π 步频起伏严格锁相
          ctx.save();
          ctx.scale(face, 1);
          this._drawAmbientTintedFrame(
            ctx,
            lingRunSheet,
            runCol * 96,
            0,
            -30,
            -57.5 + bodyOffsetY,
            60,
            60,
            ambientTint.color,
            ambientTint.alpha
          );
          ctx.restore();
        } else if (lingSheet) {
          let row = 0;
          let col = Math.floor(time / 220) % 6; // 行 0：低频自然呼吸 + 眨眼 (~4.5 fps)
          if (p.sitting || p.meditating) {
            row = 3;
            col = Math.floor(time / 440) % 3; // 行 3：仅缓慢循环 col 0..2 盘膝打坐
          } else if (p.embracing) {
            row = 3;
            col = 4; // 张开双臂相拥
          } else if (p.embraceCalm) {
            row = 3;
            col = 5; // 收手合胸释怀
          } else if (p.grounded && p.scaleY < 0.88) {
            row = 2;
            col = 5; // 重落地缓冲下蹲帧
          } else if (!p.grounded) {
            row = 2;
            if (p.vy < -520) col = 1;
            else if (p.vy < -220) col = 2;
            else if (p.vy <= 140) col = 3; // 滞空顶点
            else col = 4; // 加速下落
          } else if (Math.abs(p.vx) > 25) {
            row = 1;
            col = Math.floor(Math.abs(p.runCycle) * 0.85) % 6; // 行 1：与步频同步
          }
          ctx.save();
          ctx.scale(face, 1);
          this._drawAmbientTintedFrame(
            ctx,
            lingSheet,
            col * 96,
            row * 96,
            -30,
            -57.5 + bodyOffsetY,
            60,
            60,
            ambientTint.color,
            ambientTint.alpha
          );
          ctx.restore();
        }
      } else {
      // 双腿（打坐 / 起跳收膝 / 下落悬垂 / 地面二段屈膝步态）
      ctx.strokeStyle = "#dce6fa";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (p.sitting) {
        ctx.beginPath();
        ctx.moveTo(-8, -3);
        ctx.quadraticCurveTo(-13, 0, -2, 0.5);
        ctx.moveTo(8, -3);
        ctx.quadraticCurveTo(13, 0, 2, 0.5);
        ctx.stroke();
      } else if (riseT > 0.05) {
        const tuck = 3.6 * riseT;
        const backX = -face * 1.9 * riseT;
        ctx.beginPath();
        ctx.moveTo(-2.8, -8);
        ctx.lineTo(-2.2 + face * 1.4, -4.6 - tuck * 0.45);
        ctx.lineTo(-2.8 + backX, -tuck);
        ctx.moveTo(2.8, -8);
        ctx.lineTo(3.4 + face * 1.4, -4.8 - tuck * 0.35);
        ctx.lineTo(2.2 + backX, -tuck * 0.85);
        ctx.stroke();
      } else if (fallT > 0.05) {
        const spread = 1.6 * fallT;
        const drop = 0.8 * fallT;
        ctx.beginPath();
        ctx.moveTo(-2.8, -8);
        ctx.lineTo(-3.4 - spread * 0.4, -4);
        ctx.lineTo(-3.0 - spread, drop);
        ctx.moveTo(2.8, -8);
        ctx.lineTo(3.4 + spread * 0.4, -4);
        ctx.lineTo(3.0 + spread, drop);
        ctx.stroke();
      } else if (p.grounded && Math.abs(p.vx) > 25) {
        [0, Math.PI].forEach((offset, li) => {
          const ph = p.runCycle + offset;
          const hipX = li === 0 ? -2.2 : 2.2;
          const footX = Math.sin(ph) * 6.4;
          const footLift = Math.max(0, Math.cos(ph)) * 3.4;
          const kneeX = (hipX + footX) * 0.5 + face * 2.4;
          const kneeY = -4.2 - footLift * 0.38;
          ctx.beginPath();
          ctx.moveTo(hipX, -8.5 + bodyOffsetY * 0.25);
          ctx.lineTo(kneeX, kneeY);
          ctx.lineTo(footX, -footLift);
          ctx.stroke();
        });
      } else {
        ctx.beginPath();
        ctx.moveTo(-2.8, -8.5);
        ctx.lineTo(-2.6, -4.2);
        ctx.lineTo(-3.0, 0);
        ctx.moveTo(2.8, -8.5);
        ctx.lineTo(3.1, -4.2);
        ctx.lineTo(2.9, 0);
        ctx.stroke();
      }

      // 斗篷身体（柔弧贝塞尔轮廓 + 叠层肩部披肩 + 极细深墨描边）
      const flare = p.sitting
        ? 11.4
        : riseT > 0
        ? lerp(10.0, 7.8, riseT)
        : fallT > 0
        ? lerp(10.0, 14.0, fallT)
        : 10.0;
      const bodyTop = -25 + bodyOffsetY;
      const bodyBottom = p.sitting
        ? -1
        : riseT > 0
        ? lerp(-4, -2.2, riseT)
        : fallT > 0
        ? lerp(-4, -7.2, fallT)
        : -4;
      const hemBillow = fallT > 0.05 ? Math.sin(time * 0.016) * 1.8 * fallT : 0;
      const cloakGrad = ctx.createLinearGradient(0, bodyTop, 0, bodyBottom);
      cloakGrad.addColorStop(0, merged ? "#2b355c" : inFlow ? "#3b2320" : "#1e2a4a");
      cloakGrad.addColorStop(1, merged ? "#4b3d6d" : inFlow ? "#6e2e1f" : "#131b33");
      ctx.fillStyle = cloakGrad;
      ctx.strokeStyle = "rgba(10, 14, 28, 0.65)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-flare, bodyBottom);
      ctx.quadraticCurveTo(-flare * 0.86, (bodyTop + bodyBottom) * 0.5, -5.8, bodyTop);
      ctx.lineTo(5.8, bodyTop);
      ctx.quadraticCurveTo(flare * 0.86, (bodyTop + bodyBottom) * 0.5, flare, bodyBottom);
      ctx.quadraticCurveTo(0, bodyBottom + (fallT > 0.05 ? -2.6 * fallT + hemBillow : 1.5), -flare, bodyBottom);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 肩部略浅叠层披肩翻领
      const mantleY = bodyTop + 8.6;
      const mantleW = flare * 0.72;
      ctx.fillStyle = merged ? "#414e7d" : inFlow ? "#5c3329" : "#2b3b66";
      ctx.beginPath();
      ctx.moveTo(-mantleW, mantleY);
      ctx.quadraticCurveTo(-mantleW * 0.92, bodyTop + 2.2, -4.6, bodyTop - 0.3);
      ctx.lineTo(4.6, bodyTop - 0.3);
      ctx.quadraticCurveTo(mantleW * 0.92, bodyTop + 2.2, mantleW, mantleY);
      ctx.quadraticCurveTo(0, mantleY + 2.4, -mantleW, mantleY);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(10, 14, 28, 0.42)";
      ctx.lineWidth = 1.0;
      ctx.stroke();

      // 斗篷下摆微光镶边
      ctx.strokeStyle = inFlow
        ? "rgba(255, 165, 102, 0.85)"
        : isMirror
        ? "rgba(198, 157, 255, 0.68)"
        : merged
        ? "rgba(245, 210, 140, 0.82)"
        : "rgba(123, 224, 232, 0.48)";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-flare + 1, bodyBottom - 0.4);
      ctx.quadraticCurveTo(0, bodyBottom + (fallT > 0.05 ? -2.6 * fallT + hemBillow : 1.5) - 0.4, flare - 1, bodyBottom - 0.4);
      ctx.stroke();

      // 拥抱动作轻柔斗篷臂弧
      if (p.embracing) {
        ctx.strokeStyle = "rgba(255, 236, 186, 0.82)";
        ctx.lineWidth = 2.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(face * 4, bodyTop + 6);
        ctx.quadraticCurveTo(face * 15, bodyTop + 10, face * 13, bodyTop + 17);
        ctx.stroke();
      }

      // 柔和兜帽后垂轮廓
      ctx.fillStyle = merged ? "#34406c" : inFlow ? "#4a2a24" : "#233258";
      ctx.strokeStyle = "rgba(10, 14, 28, 0.56)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-face * 3.2, -36.6 + bodyOffsetY);
      ctx.quadraticCurveTo(-face * 10.8, -32.2 + bodyOffsetY, -face * 9.0, -24.2 + bodyOffsetY);
      ctx.lineTo(-face * 2.2, -24.6 + bodyOffsetY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 头部 + 额前碎发剪影 + 眨眼
      ctx.fillStyle = "#f5f8ff";
      ctx.strokeStyle = "rgba(10, 14, 28, 0.56)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(0, -30 + bodyOffsetY, 7.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = inFlow ? "#3b2320" : "#1b2440";
      ctx.beginPath();
      ctx.moveTo(-face * 1.6, -36.8 + bodyOffsetY);
      ctx.quadraticCurveTo(face * 4.8, -36.2 + bodyOffsetY, face * 6.2, -31.8 + bodyOffsetY);
      ctx.quadraticCurveTo(face * 3.2, -33.7 + bodyOffsetY, face * 0.6, -33.0 + bodyOffsetY);
      ctx.quadraticCurveTo(-face * 1.2, -34.2 + bodyOffsetY, -face * 1.6, -36.8 + bodyOffsetY);
      ctx.closePath();
      ctx.fill();

      const blink = Math.sin(time * 0.0011) > 0.985;
      ctx.fillStyle = inFlow ? "#ffbd6b" : isMirror ? "#c69dff" : "#f5d28c";
      if (p.meditating) {
        // 宁静双目微闭
        ctx.save();
        ctx.strokeStyle = "#f5d28c";
        ctx.lineWidth = 1.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(face * 2.6, -30.8 + bodyOffsetY, 2.1, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
        ctx.restore();
      } else if (blink) ctx.fillRect(face * 1.5, -30.5 + bodyOffsetY, 3.2, 1.1);
      else {
        ctx.beginPath();
        ctx.arc(face * 2.8, -30.5 + bodyOffsetY, 1.85, 0, Math.PI * 2);
        ctx.fill();
      }
      } // end procedural traveler body fallback

      ctx.restore();

      // 怀抱发光火漆信件
      if (p.holdingLetter) {
        this._drawWaxLetter(ctx, p.x + p.facing * 4, p.y - 14 + sitY, p.facing * 0.1, 0.92);
      }

      // 地标长按共鸣蓄力：身体四周环绕上升的淡金细椭圆水彩光环流
      if (chargeNode && !isReflection) {
        ctx.save();
        const baseAlpha = ctx.globalAlpha;
        for (let i = 0; i < 3; i++) {
          const u = ((time * 0.0014 + i / 3) % 1);
          const ringY = p.y - 4 - u * 42;
          const ringRx = 14 + Math.sin(u * Math.PI) * 9 * (0.6 + chargeRatio * 0.4);
          const ringRy = 3.2 + chargeRatio * 2.2;
          ctx.strokeStyle = i % 2 === 0 ? "#ffe4a6" : "#fff4d2";
          ctx.globalAlpha = baseAlpha * chargeRatio * Math.sin(u * Math.PI) * 0.58;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(p.x, ringY, Math.max(0.5, ringRx), Math.max(0.5, ringRy), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 物理飘动围巾（无手绘精灵表且非重生期间走前景原版粗围巾；有精灵表时已在底层绘制柔光流光丝）
      if (!lingSheet && !isRespawning) {
        this._drawPhysicsScarf(ctx, g, p, marks, inFlow, isMirror, merged, activeTraitColor, traitFlash, false);
      }

      // 跨章留痕 #2：过第二章后肩旁常驻手绘迷你光灵（终章天空之镜同步倒映，第二章本体光灵存在时避免重复）
      if ((!isReflection || ch.id === "epilogue") && marks.ch2 && ch.id !== "ch2") {
        const ox = Number.isFinite(p.companionX) ? p.companionX : p.x - p.facing * 22;
        const oy = Number.isFinite(p.companionY) ? p.companionY : p.y - (p.sitting ? 34 : 44);
        this._drawCompanionMiniSpirit(ctx, ox, oy, 20, time);
      }
    }

    _drawDiamondSpark(ctx, x, y, size, angle, color, alpha) {
      if (alpha <= 0.01) return;
      const len = Math.max(0.8, size * 1.9);
      const wid = Math.max(0.5, size * 0.72);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha *= clamp(alpha, 0, 1);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -len);
      ctx.lineTo(wid, 0);
      ctx.lineTo(0, len);
      ctx.lineTo(-wid, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawMiniStar(ctx, x, y, r, color, alpha, rot = 0) {
      if (alpha <= 0.01 || r <= 0.2) return;
      const inner = r * 0.26;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha *= clamp(alpha, 0, 1);
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const rr = i % 2 === 0 ? r : inner;
        const px = Math.cos(ang) * rr;
        const py = Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawCompanionMiniSpirit(ctx, x, y, targetH, time) {
      const safeR = (r) => Math.max(0.5, Number.isFinite(r) ? r : 0.5);
      const breath = 1 + Math.sin(time * 0.0032) * 0.06;
      const haloR = safeR(targetH * 0.95 * breath);
      ctx.save();
      const wg = ctx.createRadialGradient(x, y, 1, x, y, haloR);
      wg.addColorStop(0, "rgba(255, 244, 206, 0.50)");
      wg.addColorStop(0.48, "rgba(245, 200, 122, 0.18)");
      wg.addColorStop(1, "rgba(245, 200, 122, 0)");
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(x, y, haloR, 0, Math.PI * 2);
      ctx.fill();

      const spiritImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("ch2_spirit")
        : null;
      if (spiritImg) {
        const drawH = targetH * breath;
        const drawW = drawH * (spiritImg.naturalWidth / Math.max(1, spiritImg.naturalHeight));
        ctx.drawImage(spiritImg, x - drawW * 0.5, y - drawH * 0.5, drawW, drawH);
      } else {
        ctx.fillStyle = "#fff8e8";
        ctx.beginPath();
        ctx.arc(x, y, safeR(3.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawFootStarlight(ctx, x, y, scale, time, showRipple = false) {
      const safeR = (r) => Math.max(0.5, Number.isFinite(r) ? r : 0.5);
      const t = time * 0.001;
      ctx.save();
      const footGlow = ctx.createRadialGradient(x, y + 1, 2, x, y + 1, safeR((32 + Math.sin(time * 0.004) * 3) * scale));
      footGlow.addColorStop(0, "rgba(216, 194, 255, 0.34)");
      footGlow.addColorStop(0.55, "rgba(123, 224, 232, 0.14)");
      footGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = footGlow;
      ctx.beginPath();
      ctx.ellipse(x, y + 1, safeR(30 * scale), safeR(7.5 * scale), 0, 0, Math.PI * 2);
      ctx.fill();

      if (showRipple) {
        const rp = (t * 0.55) % 1;
        ctx.strokeStyle = `rgba(210, 190, 255, ${((1 - rp) * 0.44).toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(x, y + 1, safeR((12 + rp * 30) * scale), safeR((3.2 + rp * 6.5) * scale), 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      const shardImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("star_shard")
        : null;
      const layout = [
        [-17, -2, 10.5, 0.0, "#ffe8b4"],
        [15, -1, 9.5, 2.1, "#d8c2ff"],
        [1, 4, 11.5, 4.2, "#c2efff"]
      ];
      const baseAlpha = ctx.globalAlpha;
      for (let i = 0; i < layout.length; i++) {
        const [ox, oy, baseSize, ph, col] = layout[i];
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + ph);
        const sx = x + ox * scale;
        const sy = y + (oy - pulse * 1.5) * scale;
        const alpha = 0.42 + 0.44 * pulse;
        if (shardImg) {
          const drawSize = baseSize * scale * (0.86 + 0.18 * pulse);
          const drawW = drawSize * (shardImg.naturalWidth / Math.max(1, shardImg.naturalHeight));
          ctx.globalAlpha = baseAlpha * alpha;
          ctx.drawImage(shardImg, sx - drawW * 0.5, sy - drawSize * 0.5, drawW, drawSize);
        } else {
          ctx.globalAlpha = baseAlpha;
          this._drawMiniStar(ctx, sx, sy, baseSize * 0.46 * scale * (0.86 + 0.18 * pulse), col, alpha, ph * 0.12);
        }
      }
      ctx.restore();
    }

    _drawTaperedWatercolorRibbon(ctx, pts, colorStops, glowCol, widthStart, widthEnd, alphaStart) {
      if (!pts || pts.length < 2) return;
      const n = pts.length;
      const pickColor = (u) => {
        if (!colorStops || colorStops.length === 0) return "#ffe4b2";
        if (colorStops.length === 1) return colorStops[0];
        const idx = clamp(Math.floor(u * colorStops.length), 0, colorStops.length - 1);
        return colorStops[idx];
      };
      ctx.save();
      const baseAlpha = ctx.globalAlpha;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (let i = 0; i < n - 1; i++) {
        const u = n > 2 ? i / (n - 2) : 0;
        const p0 = i === 0
          ? pts[0]
          : { x: (pts[i - 1].x + pts[i].x) * 0.5, y: (pts[i - 1].y + pts[i].y) * 0.5 };
        const ctrl = pts[i];
        const p1 = i === n - 2
          ? pts[n - 1]
          : { x: (pts[i].x + pts[i + 1].x) * 0.5, y: (pts[i].y + pts[i + 1].y) * 0.5 };

        if (glowCol) {
          ctx.strokeStyle = glowCol;
          ctx.lineWidth = lerp(widthStart * 1.9, Math.max(1.2, widthEnd * 2.2), u);
          ctx.globalAlpha = baseAlpha * lerp(0.15, 0.02, u);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.quadraticCurveTo(ctrl.x, ctrl.y, p1.x, p1.y);
          ctx.stroke();
        }
        ctx.strokeStyle = pickColor(u);
        ctx.lineWidth = lerp(widthStart, widthEnd, u);
        ctx.globalAlpha = baseAlpha * lerp(alphaStart, 0.08, u);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(ctrl.x, ctrl.y, p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawPhysicsScarf(ctx, g, p, marks, inFlow, isMirror, merged, activeTraitColor, traitFlash, subtleMode = false) {
      if (!p.scarf || p.scarf.length < 2) return;
      let glowCol = null;
      let stops = ["#f5d28c", "#d9a95b"];
      if (activeTraitColor && (g.previewTraitColor || traitFlash > 0.15)) {
        stops = ["#f5efe2", activeTraitColor, activeTraitColor];
        glowCol = activeTraitColor;
      } else if (marks.ch1 || inFlow) {
        stops = ["#ffe4b2", "#ffae6b", "#e87a4e"];
        glowCol = "#ff9d5c";
      } else if (isMirror) {
        stops = ["#e5cfff", "#9a6ef0"];
      } else if (merged) {
        stops = ["#fff5cc", "#f5d28c", "#7be0e8"];
        glowCol = "#f5d28c";
      }

      // 手绘精灵生效态：平滑中点二次贝塞尔渐细水彩流光（去除外层 globalAlpha=0.42 避免二次压暗）
      if (subtleMode) {
        this._drawTaperedWatercolorRibbon(ctx, p.scarf, stops, glowCol, 2.4, 0.6, 0.52);
        return;
      }

      ctx.save();
      const s0 = p.scarf[0];
      const sEnd = p.scarf[p.scarf.length - 1];
      const scarfGrad = ctx.createLinearGradient(s0.x, s0.y, sEnd.x, sEnd.y);
      if (stops.length === 2) {
        scarfGrad.addColorStop(0, stops[0]);
        scarfGrad.addColorStop(1, stops[1]);
      } else {
        scarfGrad.addColorStop(0, stops[0]);
        scarfGrad.addColorStop(0.55, stops[1]);
        scarfGrad.addColorStop(1, stops[2]);
      }
      const traceScarf = () => {
        ctx.beginPath();
        p.scarf.forEach((node, idx) => {
          if (idx === 0) ctx.moveTo(node.x, node.y);
          else ctx.lineTo(node.x, node.y);
        });
      };
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (glowCol) {
        ctx.save();
        ctx.globalAlpha *= 0.25;
        ctx.strokeStyle = glowCol;
        ctx.lineWidth = merged ? 9.5 : 8.0;
        traceScarf();
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = scarfGrad;
      ctx.lineWidth = merged ? 4.4 : 3.7;
      traceScarf();
      ctx.stroke();

      // 围巾尾端极轻飘带分叉
      const sPrev = p.scarf[Math.max(0, p.scarf.length - 2)];
      const dx = sEnd.x - sPrev.x;
      const dy = sEnd.y - sPrev.y;
      const dLen = Math.hypot(dx, dy) || 1;
      const ux = dx / dLen;
      const uy = dy / dLen;
      const px = -uy;
      const py = ux;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(sEnd.x, sEnd.y);
      ctx.lineTo(sEnd.x + ux * 6.2 + px * 3.0, sEnd.y + uy * 6.2 + py * 3.0);
      ctx.moveTo(sEnd.x, sEnd.y);
      ctx.lineTo(sEnd.x + ux * 5.2 - px * 2.8, sEnd.y + uy * 5.2 - py * 2.8);
      ctx.stroke();
      ctx.restore();
    }

    drawRipplesAndParticles(ctx, time = 0) {
      const g = this.game;
      g.ripples.forEach((rp) => {
        ctx.save();
        ctx.strokeStyle = rp.color || "#f5d28c";
        ctx.globalAlpha *= clamp(rp.alpha, 0, 1);
        ctx.lineWidth = rp.lineWidth || 3;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, Math.max(2, rp.r), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      g.particles.forEach((pt) => {
        const a = clamp(pt.life / pt.maxLife, 0, 1);
        if (pt.shape === "diamond") {
          this._drawDiamondSpark(ctx, pt.x, pt.y, pt.size, pt.angle || 0, pt.color, a);
        } else if (pt.shape === "star4") {
          const tw = 0.55 + 0.45 * Math.sin(time * 0.012 + (pt.phase || 0));
          this._drawMiniStar(ctx, pt.x, pt.y, pt.size * (0.85 + 0.25 * tw), pt.color, a * tw, (pt.phase || 0) * 0.15);
        } else if (pt.shape === "droplet") {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(Math.atan2(pt.vy || 0, pt.vx || 1));
          ctx.globalAlpha *= a * 0.85;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, Math.max(0.8, pt.size * 1.45), Math.max(0.5, pt.size * 0.62), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (pt.shape === "splashArc") {
          const prog = 1 - a;
          const r = Math.max(1.2, pt.size * (0.75 + prog * 1.15));
          const dir = pt.arcDir >= 0 ? 1 : -1;
          ctx.save();
          ctx.strokeStyle = pt.color;
          ctx.globalAlpha *= a * 0.68;
          ctx.lineWidth = 1.4 * (0.55 + a * 0.45);
          ctx.lineCap = "round";
          ctx.beginPath();
          if (dir > 0) ctx.arc(pt.x, pt.y, r, -Math.PI * 0.55, -Math.PI * 0.05);
          else ctx.arc(pt.x, pt.y, r, -Math.PI * 0.95, -Math.PI * 0.45);
          ctx.stroke();
          ctx.restore();
        } else if (pt.shape === "dust") {
          const prog = 1 - a;
          ctx.save();
          ctx.globalAlpha *= a * 0.42;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(0.8, pt.size * (0.85 + prog * 0.75)), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.save();
          ctx.globalAlpha *= a;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      });
    }

    drawVignette(ctx, w, h, edgeColor) {
      const vig = ctx.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.34,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.78
      );
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, edgeColor);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    _drawWaxLetter(ctx, x, y, angle = 0, scale = 1) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);
      const lg = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      lg.addColorStop(0, "rgba(255, 240, 186, 0.72)");
      lg.addColorStop(1, "rgba(245, 210, 140, 0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();

      const letterImg = NS.AssetLoader && typeof NS.AssetLoader.getImage === "function"
        ? NS.AssetLoader.getImage("ch4_wax_letter")
        : null;
      if (letterImg) {
        const drawW = 28;
        const drawH = drawW * (letterImg.naturalHeight / Math.max(1, letterImg.naturalWidth));
        ctx.drawImage(letterImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
        ctx.restore();
        return;
      }

      ctx.fillStyle = "#fff7e2";
      ctx.strokeStyle = "#2b2118";
      ctx.lineWidth = 1.4;
      ctx.fillRect(-8, -5.5, 16, 11);
      ctx.strokeRect(-8, -5.5, 16, 11);
      ctx.beginPath();
      ctx.moveTo(-8, -5.5);
      ctx.lineTo(0, 0.8);
      ctx.lineTo(8, -5.5);
      ctx.stroke();
      ctx.fillStyle = "#d95b5b";
      ctx.beginPath();
      ctx.arc(0, 0.8, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    roundRect(ctx, x, y, w, h, r) {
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

  NS.CoreRenderer = CoreRenderer;
})(window.MirrorStarlake);
