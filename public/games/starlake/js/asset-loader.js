/* ============================================================================
   绘本分层贴图与精灵表热替换加载器 (js/asset-loader.js)
   ----------------------------------------------------------------------------
   - 启动时静默探测 assets/art/ 下的 60 个可选绘本美术槽位（已就绪 56 张：远景 / 16 地标 / 2 精灵表 / 20 道具与双平台 / 8 终章 / 6 封面与序章）
   - 任何贴图缺失或加载失败均零报错静默回退至程序化绘制
   - 2D Canvas 在 file:// 协议下正常加载本地水彩贴图（WebGL2 后处理会自动降级防污染）
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const LANDMARK_TYPES = [
    "ch1_clock",
    "ch1_lamp",
    "ch2_postbox",
    "ch2_pavilion",
    "ch2_cliff_arch",
    "ch3_mirror_arch",
    "ch3_sundial",
    "epilogue_mirror"
  ];

  const ART_MANIFEST = {
    // 8 张背景视差层（远景 / 中景）
    ch1_far: "assets/art/ch1_far.webp",
    ch1_mid: "assets/art/ch1_mid.webp",
    ch2_far: "assets/art/ch2_far.webp",
    ch2_mid: "assets/art/ch2_mid.webp",
    ch3_far: "assets/art/ch3_far.webp",
    ch3_mid: "assets/art/ch3_mid.webp",
    ch4_far: "assets/art/ch4_far.webp",
    ch4_mid: "assets/art/ch4_mid.webp",
    // 主角精灵表（4×6 通用动作表 + 1×8 流畅跑步表，每帧 96×96）
    ling_sheet: "assets/art/ling_sheet.png",
    ling_run_sheet: "assets/art/ling_run_sheet.png",
    // 第一章道具与平台
    ch1_bridge: "assets/art/ch1_bridge.webp",
    ch1_crumble: "assets/art/ch1_crumble.webp",
    ch1_barrier: "assets/art/ch1_barrier.webp",
    ch1_summit_wall: "assets/art/ch1_summit_wall.webp",
    ch1_crystal: "assets/art/ch1_crystal.webp",
    ch1_mud: "assets/art/ch1_mud.webp",
    // 第二章道具与平台
    ch2_viaduct: "assets/art/ch2_viaduct.webp",
    ch2_light_tile: "assets/art/ch2_light_tile.webp",
    ch2_gate: "assets/art/ch2_gate.webp",
    ch2_ice_wall: "assets/art/ch2_ice_wall.webp",
    ch2_lantern: "assets/art/ch2_lantern.webp",
    ch2_spirit: "assets/art/ch2_spirit.webp",
    // 第三章 & 终章道具与平台
    ch3_stone: "assets/art/ch3_stone.webp",
    ch3_prism: "assets/art/ch3_prism.webp",
    ch3_prism_real: "assets/art/ch3_prism_real.webp",
    ch3_prism_mirror: "assets/art/ch3_prism_mirror.webp",
    ch3_barrier: "assets/art/ch3_barrier.webp",
    ch3_rune_gate: "assets/art/ch3_rune_gate.webp",
    star_shard: "assets/art/star_shard.webp",
    ch4_lighthouse: "assets/art/ch4_lighthouse.webp",
    // 终章《致此刻的信》专属水彩资产（8 张）
    ch4_future_hold: "assets/art/ch4_future_hold.webp",
    ch4_future_fade: "assets/art/ch4_future_fade.webp",
    ch4_wax_letter: "assets/art/ch4_wax_letter.webp",
    ch4_veil_gate: "assets/art/ch4_veil_gate.webp",
    ch4_shore_decor: "assets/art/ch4_shore_decor.webp",
    ch4_mem_ch1: "assets/art/ch4_mem_ch1.webp",
    ch4_mem_ch2: "assets/art/ch4_mem_ch2.webp",
    ch4_mem_ch3: "assets/art/ch4_mem_ch3.webp",
    // 封面全景底图与序章 5 幕水彩微电影（1920×1080）
    cover_bg: "assets/art/cover_bg.webp",
    prologue_0: "assets/art/prologue_0.webp",
    prologue_1: "assets/art/prologue_1.webp",
    prologue_2: "assets/art/prologue_2.webp",
    prologue_3: "assets/art/prologue_3.webp",
    prologue_4: "assets/art/prologue_4.webp"
  };

  // 16 张标志性地标暗态 / 蜕变亮态贴图
  LANDMARK_TYPES.forEach((t) => {
    ART_MANIFEST[`lm_${t}_dim`] = `assets/art/lm_${t}_dim.webp`;
    ART_MANIFEST[`lm_${t}_lit`] = `assets/art/lm_${t}_lit.webp`;
  });

  const AssetLoader = {
    manifest: ART_MANIFEST,
    images: {},
    status: {},
    _inited: false,
    disabledByFileProtocol: false,

    init() {
      if (this._inited) return;
      this._inited = true;

      const keys = Object.keys(ART_MANIFEST);
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const url = ART_MANIFEST[key];
        this.status[key] = "loading";
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (img.naturalWidth > 0) {
            this.images[key] = img;
            this.status[key] = "ready";
          } else {
            this.status[key] = "missing";
          }
        };
        img.onerror = () => {
          this.status[key] = "missing";
        };
        img.src = url;
      }
    },

    getImage(key) {
      const img = this.images[key];
      if (img && img.complete && img.naturalWidth > 0) return img;
      return null;
    },

    getLoadedCount() {
      return Object.keys(this.images).length;
    },

    /**
     * 无缝平铺绘制已加载的视差背景层。
     * yAnchorRatio >= 0.99 时完整铺满全屏高度并钳制 yOffsetPx 防顶缝/露底；
     * yAnchorRatio < 0.99 时保留中景锚点偏移逻辑不被覆盖。
     * @returns {boolean} true 表示已绘制贴图，false 表示缺失并应回退程序化绘制
     */
    drawParallaxLayer(ctx, key, cameraX, viewW, viewH, parallax, yAnchorRatio = 1, alpha = 1, yOffsetPx = 0) {
      const img = this.getImage(key);
      if (!img) return false;
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const yOff = Number.isFinite(yOffsetPx) ? yOffsetPx : 0;
      let drawH;
      let drawY;
      if (yAnchorRatio >= 0.99) {
        const padY = Math.abs(yOff) * 2 + 4;
        drawH = Math.max(viewH + padY, Math.ceil(viewH * 1.02));
        const rawY = Math.round(viewH - drawH + yOff);
        drawY = Math.min(0, Math.max(viewH - drawH, rawY));
      } else {
        drawH = Math.max(viewH * 0.72, Math.min(viewH, viewH * 0.96));
        drawY = Math.round(viewH * yAnchorRatio - drawH + yOff);
      }
      const drawW = Math.max(320, Math.round(drawH * aspect));
      const offset = (((cameraX * parallax) % drawW) + drawW) % drawW;

      ctx.save();
      ctx.globalAlpha = alpha;
      for (let x = -offset; x < viewW + drawW; x += drawW) {
        ctx.drawImage(img, Math.floor(x), drawY, drawW + 1, Math.ceil(drawH));
      }
      ctx.restore();
      return true;
    },

    /**
     * 按真实水岸垂直比例 (artWaterRatio) 将无缝远景画精准对齐关卡水面 waterScreenY，
     * 确保与实时倒影层及 WebGL2 uWaterY 折射零错位。
     */
    drawHorizonBackdrop(ctx, key, cameraX, viewW, viewH, parallax, waterScreenY, artWaterRatio = 0.72, alpha = 1, startX = 0, topY = 0) {
      const img = this.getImage(key);
      if (!img) return false;
      const ratio = Math.max(0.25, Math.min(0.95, Number.isFinite(artWaterRatio) ? artWaterRatio : 0.72));
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const minHForSky = (waterScreenY - topY) / ratio;
      const drawH = Math.max(viewH * 0.78, minHForSky + 22);
      const drawW = Math.max(480, Math.round(drawH * aspect));
      const drawY = waterScreenY - drawH * ratio;
      const offset = (((cameraX * parallax) % drawW) + drawW) % drawW;
      let xStart = -offset;
      while (xStart > startX) xStart -= drawW;

      ctx.save();
      ctx.globalAlpha = alpha;
      for (let x = xStart; x < startX + viewW + drawW; x += drawW) {
        ctx.drawImage(img, Math.floor(x), drawY, drawW + 1, Math.ceil(drawH));
      }
      ctx.restore();
      return true;
    },

    /**
     * 底部居中锚定并平滑叠化地标暗态/亮态贴图。
     * @returns {boolean} true 表示至少绘制了一态贴图，false 表示回退程序化绘制
     */
    drawLandmarkSprite(ctx, landmarkType, transformProgress, x, y, targetHeight = 128) {
      const dimImg = this.getImage(`lm_${landmarkType}_dim`);
      const litImg = this.getImage(`lm_${landmarkType}_lit`);
      if (!dimImg && !litImg) return false;

      const p = Math.max(0, Math.min(1, Number.isFinite(transformProgress) ? transformProgress : 0));
      const drawOne = (img, a) => {
        if (!img || a <= 0.01) return;
        const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
        const h = targetHeight;
        const w = h * aspect;
        ctx.save();
        ctx.globalAlpha *= a;
        ctx.drawImage(img, x - w * 0.5, y - h, w, h);
        ctx.restore();
      };

      if (dimImg && litImg) {
        drawOne(dimImg, 1 - p);
        drawOne(litImg, p);
      } else if (litImg) {
        drawOne(litImg, 0.55 + p * 0.45);
      } else {
        drawOne(dimImg, 1);
      }
      return true;
    },

    /**
     * 水平 3-Slice 非拉伸拼接平台贴图（左端帽 + 平铺中段 + 右端帽）。
     * topSurfaceRatio 令栏杆/护栏自然立在踏面 pl.y 上方，桥墩/石拱/浮石底锥垂挂在下方。
     * 所有 drawImage 源/目标宽高严格 >= 1，兼容倒影层负缩放。
     */
    drawPlatform3Slice(ctx, key, x, y, w, h, opts = {}) {
      const img = this.getImage(key);
      if (!img || w <= 0 || h <= 0) return false;

      const leftCapRatio = Math.max(0.04, Math.min(0.45, opts.leftCap == null ? 0.2 : opts.leftCap));
      const rightCapRatio = Math.max(0.04, Math.min(0.45, opts.rightCap == null ? 0.2 : opts.rightCap));
      const topSurfaceRatio = Math.max(0, Math.min(0.65, opts.topSurfaceRatio == null ? 0 : opts.topSurfaceRatio));
      const srcHeightRatio = Math.max(0.2, Math.min(1.0, opts.srcHeightRatio == null ? 1.0 : opts.srcHeightRatio));
      const drawH = Math.max(4, opts.visualHeight == null ? h : opts.visualHeight);
      const alpha = opts.alpha == null ? 1 : opts.alpha;

      const sw = img.naturalWidth;
      const sh = Math.max(1, Math.round(img.naturalHeight * srcHeightRatio));
      const sLeftW = Math.max(1, Math.round(sw * leftCapRatio));
      const sRightW = Math.max(1, Math.round(sw * rightCapRatio));
      const sMidW = Math.max(1, sw - sLeftW - sRightW);

      const scale = drawH / sh;
      let dLeftW = Math.max(1, sLeftW * scale);
      let dRightW = Math.max(1, sRightW * scale);
      const dMidNaturalW = Math.max(4, sMidW * scale);
      const drawY = y - drawH * topSurfaceRatio;

      ctx.save();
      if (alpha !== 1) ctx.globalAlpha *= alpha;

      if (w <= dLeftW + dRightW) {
        const halfShrink = w / (dLeftW + dRightW);
        dLeftW = Math.max(1, dLeftW * halfShrink);
        dRightW = Math.max(1, dRightW * halfShrink);
        ctx.drawImage(img, 0, 0, sLeftW, sh, x, drawY, dLeftW + 0.5, drawH);
        ctx.drawImage(img, sw - sRightW, 0, sRightW, sh, x + dLeftW, drawY, Math.max(1, w - dLeftW), drawH);
      } else {
        const midTotalW = w - dLeftW - dRightW;
        // 左端帽
        ctx.drawImage(img, 0, 0, sLeftW, sh, x, drawY, dLeftW + 0.6, drawH);
        // 平铺中段（按自然宽高比重复，末尾裁剪绝不拉伸）
        let cursorX = x + dLeftW;
        const midEndX = x + dLeftW + midTotalW;
        while (cursorX < midEndX - 0.5) {
          const remain = midEndX - cursorX;
          const drawTileW = Math.max(1, Math.min(dMidNaturalW, remain));
          const srcTileW = Math.max(1, Math.round(sMidW * (drawTileW / dMidNaturalW)));
          ctx.drawImage(img, sLeftW, 0, Math.min(sMidW, srcTileW), sh, cursorX, drawY, drawTileW + 0.6, drawH);
          cursorX += drawTileW;
        }
        // 右端帽
        ctx.drawImage(img, sw - sRightW, 0, sRightW, sh, x + w - dRightW, drawY, dRightW, drawH);
      }
      ctx.restore();
      return true;
    },

    /**
     * 按自然宽高比水平居中、底边对齐绘制障碍/闸门/灯塔等立式水彩贴图，
     * 避免被狭小碰撞盒宽高强行挤扁变形。
     */
    drawPropBottomCenter(ctx, key, cx, bottomY, targetH, opts = {}) {
      const img = this.getImage(key);
      if (!img) return false;
      const drawH = Math.max(2, targetH);
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const drawW = Math.max(2, drawH * aspect);
      const alpha = opts.alpha == null ? 1 : opts.alpha;
      const flipX = Boolean(opts.flipX);
      const sx = opts.scaleX == null ? 1 : opts.scaleX;
      const sy = opts.scaleY == null ? 1 : opts.scaleY;

      ctx.save();
      if (alpha !== 1) ctx.globalAlpha *= alpha;
      ctx.translate(cx, bottomY);
      if (flipX || sx !== 1 || sy !== 1) {
        ctx.scale((flipX ? -1 : 1) * sx, sy);
      }
      ctx.drawImage(img, -drawW * 0.5, -drawH, drawW, drawH);
      ctx.restore();
      return true;
    }
  };

  NS.AssetLoader = AssetLoader;
})(window.MirrorStarlake);
