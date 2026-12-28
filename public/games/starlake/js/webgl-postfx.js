/* ============================================================================
   WebGL2 电影级四 Pass 后处理管线 (js/webgl-postfx.js)
   ----------------------------------------------------------------------------
   - 双画布零侵入架构：读取底层 2D #gameCanvas -> 输出至覆盖层 #fxCanvas
   - Pass 1: 半分辨率 Soft-knee 高光提取（保守阈值保护底部字幕不糊字）
   - Pass 2/3: 半分辨率 9-tap 可分离高斯模糊 (H -> V)
   - Pass 4: 水面实时正弦折射 + 边缘微弱色散 + Bloom 叠加 + 克制 ACES 柔光 + 胶片微粒暗角
   - 自动降级：WebGL2 不可用 / 上下文丢失 / 画布污染 / 轻量模式时无缝退回纯 2D
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const VERT_SRC = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

  // Pass 1: 保守软膝高光提取（避免白色/浅金诗意字幕泛白糊字）
  const BRIGHT_FRAG = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform float uThreshold;
uniform float uKnee;
void main() {
  vec3 col = texture(uScene, vUv).rgb;
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float soft = clamp(luma - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / max(4.0 * uKnee, 0.0001);
  float contrib = max(soft, luma - uThreshold) / max(luma, 0.0001);
  vec3 bright = col * clamp(contrib, 0.0, 1.0);
  // 极克制饱和度微提，让光灵/星核/灯笼高光更通透而非发灰
  float bluma = dot(bright, vec3(0.2126, 0.7152, 0.0722));
  bright = mix(vec3(bluma), bright, 1.18);
  // 保护底部单句字幕区域不产生刺眼 Bloom 泛白
  float screenY = 1.0 - vUv.y;
  float textSafe = 1.0 - smoothstep(0.84, 0.94, screenY) * 0.68;
  outColor = vec4(max(bright, vec3(0.0)) * textSafe, 1.0);
}
`;

  // Pass 2 & 3: 9-tap 可分离高斯模糊
  const BLUR_FRAG = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  outColor = vec4(sum, 1.0);
}
`;

  // Pass 4: 水面实时折射 + 微弱色散 + Bloom 合成 + 克制 ACES 柔光 + 暗角微粒
  const COMPOSITE_FRAG = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uTime;
uniform float uWaterY;
uniform float uWaterStrength;
uniform float uWaterSafeLeft;
uniform float uBloomIntensity;
uniform vec3 uBloomTint;
uniform float uVignetteStrength;

vec3 acesTone(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  // screenY: 0=屏幕顶端, 1=屏幕底端（配合 UNPACK_FLIP_Y_WEBGL=true）
  float screenY = 1.0 - vUv.y;
  vec2 uv = vUv;
  float waterMask = 0.0;

  if (screenY > uWaterY && uWaterStrength > 0.001) {
    float depth = screenY - uWaterY;
    float shoreMask = smoothstep(0.0, 0.032, depth);
    // 屏幕最底缘轻微收敛，保证底部字幕锐利清晰
    float bottomSafe = 1.0 - smoothstep(0.84, 0.97, screenY);
    waterMask = shoreMask * bottomSafe * uWaterStrength;
    float waveA = sin(depth * 78.0 - uTime * 2.4 + vUv.x * 11.0);
    float waveB = sin(depth * 145.0 + uTime * 3.1 - vUv.x * 19.0);
    float wave = (waveA * 0.65 + waveB * 0.35) * 0.0026 * waterMask;
    if (uWaterSafeLeft > 0.001) {
      float safeX = smoothstep(uWaterSafeLeft - 0.08, uWaterSafeLeft + 0.06, vUv.x);
      float safeY = smoothstep(0.67, 0.72, screenY);
      float maskScale = mix(1.0, safeX, safeY);
      waterMask *= maskScale;
      wave *= maskScale;
    }
    uv.x = clamp(uv.x + wave, 0.001, 0.999);
  }

  vec3 col;
  if (waterMask > 0.001) {
    float disp = 0.0011 * waterMask;
    float r = texture(uScene, vec2(clamp(uv.x + disp, 0.001, 0.999), uv.y)).r;
    float g = texture(uScene, uv).g;
    float b = texture(uScene, vec2(clamp(uv.x - disp, 0.001, 0.999), uv.y)).b;
    col = vec3(r, g, b);
  } else {
    col = texture(uScene, uv).rgb;
  }

  vec3 bloom = texture(uBloom, uv).rgb * uBloomTint * uBloomIntensity;
  col += bloom;

  // 极克制 ACES 柔光曲线（0.22 混合权重），保留深靛墨韵与锐利字形
  col = mix(col, acesTone(col), 0.22);

  // 极轻胶片微粒（消除大面积渐变色带）
  float grain = (hash12(gl_FragCoord.xy + fract(uTime * 0.13) * 100.0) - 0.5) * 0.011;
  col += vec3(grain);

  // 统一柔光暗角（2D 端在 postFX 激活时跳过 drawVignette，杜绝双重压暗）
  vec2 centered = (vUv - 0.5) * vec2(1.05, 1.0);
  float dist = dot(centered, centered);
  float vig = 1.0 - smoothstep(0.18, 0.78, dist) * uVignetteStrength;
  col *= vig;

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn("[WebGLPostFX] shader compile failed:", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function linkProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("[WebGLPostFX] program link failed:", gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function createTexture(gl, w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (w > 0 && h > 0) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return tex;
  }

  class WebGLPostFX {
    constructor(sourceCanvas, fxCanvas) {
      this.sourceCanvas = sourceCanvas;
      this.fxCanvas = fxCanvas;
      this.gl = null;
      this.supported = false;
      this.enabled = true;
      this.contextLost = false;
      this.tainted = false;
      this.fxW = 0;
      this.fxH = 0;
      this.halfW = 0;
      this.halfH = 0;
      this._lastRawW = 0;
      this._lastRawH = 0;
      this._lastMaxDpr = 1.5;
      this._initGL();
      this._bindContextEvents();
    }

    _bindContextEvents() {
      if (!this.fxCanvas) return;
      this.fxCanvas.addEventListener("webglcontextlost", (e) => {
        e.preventDefault();
        this.contextLost = true;
        this._syncDisplay();
      });
      this.fxCanvas.addEventListener("webglcontextrestored", () => {
        this.contextLost = false;
        this.fxW = 0;
        this.fxH = 0;
        this._initGL();
        if (this._lastRawW > 0 && this._lastRawH > 0) {
          this.resize(this._lastRawW, this._lastRawH, this._lastMaxDpr);
        }
        this._syncDisplay();
      });
    }

    _initGL() {
      if (!this.fxCanvas || !this.sourceCanvas) return;
      // file:// 离线双击时仅关闭 WebGL2 后处理以防 texImage2D 污染，放行 2D Canvas 正常渲染水彩贴图
      if (typeof location !== "undefined" && location.protocol === "file:") {
        this.supported = false;
        this._syncDisplay();
        return;
      }
      let gl = null;
      try {
        gl = this.fxCanvas.getContext("webgl2", {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false,
          powerPreference: "high-performance"
        });
      } catch (e) {
        gl = null;
      }
      if (!gl) {
        this.supported = false;
        this._syncDisplay();
        return;
      }

      const brightProg = linkProgram(gl, VERT_SRC, BRIGHT_FRAG);
      const blurProg = linkProgram(gl, VERT_SRC, BLUR_FRAG);
      const compositeProg = linkProgram(gl, VERT_SRC, COMPOSITE_FRAG);
      if (!brightProg || !blurProg || !compositeProg) {
        this.supported = false;
        this._syncDisplay();
        return;
      }

      this.gl = gl;
      this.vao = gl.createVertexArray();
      this.brightProg = brightProg;
      this.blurProg = blurProg;
      this.compositeProg = compositeProg;

      this.uBright = {
        scene: gl.getUniformLocation(brightProg, "uScene"),
        threshold: gl.getUniformLocation(brightProg, "uThreshold"),
        knee: gl.getUniformLocation(brightProg, "uKnee")
      };
      this.uBlur = {
        tex: gl.getUniformLocation(blurProg, "uTex"),
        dir: gl.getUniformLocation(blurProg, "uDir")
      };
      this.uComp = {
        scene: gl.getUniformLocation(compositeProg, "uScene"),
        bloom: gl.getUniformLocation(compositeProg, "uBloom"),
        time: gl.getUniformLocation(compositeProg, "uTime"),
        waterY: gl.getUniformLocation(compositeProg, "uWaterY"),
        waterStrength: gl.getUniformLocation(compositeProg, "uWaterStrength"),
        waterSafeLeft: gl.getUniformLocation(compositeProg, "uWaterSafeLeft"),
        bloomIntensity: gl.getUniformLocation(compositeProg, "uBloomIntensity"),
        bloomTint: gl.getUniformLocation(compositeProg, "uBloomTint"),
        vignetteStrength: gl.getUniformLocation(compositeProg, "uVignetteStrength")
      };

      this.sceneTex = createTexture(gl, 0, 0);
      this.fboA = gl.createFramebuffer();
      this.fboB = gl.createFramebuffer();
      this.texA = createTexture(gl, 1, 1);
      this.texB = createTexture(gl, 1, 1);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texA, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texB, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.supported = true;
      this._syncDisplay();
    }

    _syncDisplay() {
      if (!this.fxCanvas) return;
      this.fxCanvas.style.display = this.isActive() ? "block" : "none";
    }

    isActive() {
      return Boolean(this.supported && this.enabled && !this.contextLost && !this.tainted);
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      this._syncDisplay();
    }

    resize(rawW, rawH, maxDpr = 1.5) {
      this._lastRawW = rawW;
      this._lastRawH = rawH;
      this._lastMaxDpr = maxDpr;
      if (!this.fxCanvas || !this.gl || !this.supported) return;
      const fxDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const w = Math.max(1, Math.floor((rawW || 1) * fxDpr));
      const h = Math.max(1, Math.floor((rawH || 1) * fxDpr));
      if (w === this.fxW && h === this.fxH) return;

      this.fxW = w;
      this.fxH = h;
      this.halfW = Math.max(1, Math.floor(w * 0.5));
      this.halfH = Math.max(1, Math.floor(h * 0.5));
      this.fxCanvas.width = w;
      this.fxCanvas.height = h;

      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.texA);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.halfW, this.halfH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, this.texB);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, this.halfW, this.halfH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    render(timeMs, params) {
      if (!this.isActive() || !this.gl) return;
      if (this.fxW <= 0 || this.fxH <= 0) return;

      const gl = this.gl;
      const p = params || {};
      const waterY = typeof p.uWaterY === "number" ? p.uWaterY : 1.2;
      const waterStrength = typeof p.waterStrength === "number" ? p.waterStrength : 0.0;
      const waterSafeLeft = typeof p.waterSafeLeft === "number" ? p.waterSafeLeft : 0.0;
      const bloomIntensity = typeof p.bloomIntensity === "number" ? p.bloomIntensity : 0.55;
      const bloomThreshold = typeof p.bloomThreshold === "number" ? p.bloomThreshold : 0.72;
      const bloomTint = Array.isArray(p.bloomTint) && p.bloomTint.length === 3 ? p.bloomTint : [1.0, 0.96, 0.90];
      const vignetteStrength = typeof p.vignetteStrength === "number" ? p.vignetteStrength : 0.36;

      // 上传 2D 源画布到纹理（防 Tainted Canvas 报错降级）
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.sourceCanvas);
      } catch (err) {
        this.tainted = true;
        this._syncDisplay();
        console.warn("[WebGLPostFX] source canvas tainted, falling back to 2D:", err);
        return;
      }

      gl.bindVertexArray(this.vao);

      // Pass 1: 半分辨率高光提取 -> fboA
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
      gl.viewport(0, 0, this.halfW, this.halfH);
      gl.useProgram(this.brightProg);
      gl.uniform1i(this.uBright.scene, 0);
      gl.uniform1f(this.uBright.threshold, bloomThreshold);
      gl.uniform1f(this.uBright.knee, 0.18);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 2: 水平高斯模糊 fboA -> fboB
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB);
      gl.useProgram(this.blurProg);
      gl.bindTexture(gl.TEXTURE_2D, this.texA);
      gl.uniform1i(this.uBlur.tex, 0);
      gl.uniform2f(this.uBlur.dir, 1.0 / this.halfW, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 3: 垂直高斯模糊 fboB -> fboA
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
      gl.bindTexture(gl.TEXTURE_2D, this.texB);
      gl.uniform2f(this.uBlur.dir, 0.0, 1.0 / this.halfH);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // Pass 4: 最终合成输出至 #fxCanvas
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.fxW, this.fxH);
      gl.useProgram(this.compositeProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.uniform1i(this.uComp.scene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.texA);
      gl.uniform1i(this.uComp.bloom, 1);
      gl.uniform1f(this.uComp.time, (timeMs || 0) * 0.001);
      gl.uniform1f(this.uComp.waterY, waterY);
      gl.uniform1f(this.uComp.waterStrength, waterStrength);
      gl.uniform1f(this.uComp.waterSafeLeft, waterSafeLeft);
      gl.uniform1f(this.uComp.bloomIntensity, bloomIntensity);
      gl.uniform3f(this.uComp.bloomTint, bloomTint[0], bloomTint[1], bloomTint[2]);
      gl.uniform1f(this.uComp.vignetteStrength, vignetteStrength);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  NS.WebGLPostFX = WebGLPostFX;
})(window.MirrorStarlake);
