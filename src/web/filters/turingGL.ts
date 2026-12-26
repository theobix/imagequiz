/**
 * The reversed-Turing iteration on the GPU (WebGL2, float textures):
 * per t: sharpen x ← clip(x + 4(x − G_2s x)), blur x ← G_0.62s x,
 * even out x ← x − 0.10·min(1, t/20)·(G_7s x − 0.5).
 * Returns RGBA8 frames for the requested t values, or null if WebGL2 floats are unavailable.
 */

const VS = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const BLUR = `#version 300 es
precision highp float;
uniform sampler2D src;
uniform vec2 dir;
uniform float sigma;
uniform int radius;
out vec4 o;
void main() {
  ivec2 size = textureSize(src, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 d = ivec2(dir);
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  float k = -0.5 / (sigma * sigma);
  for (int i = -radius; i <= radius; i++) {
    ivec2 q = clamp(p + d * i, ivec2(0), size - 1);
    float w = exp(float(i * i) * k);
    acc += texelFetch(src, q, 0).rgb * w;
    wsum += w;
  }
  o = vec4(acc / wsum, 1.0);
}`;

const SHARPEN = `#version 300 es
precision highp float;
uniform sampler2D x;
uniform sampler2D g;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 v = texelFetch(x, p, 0).rgb;
  o = vec4(clamp(v + 4.0 * (v - texelFetch(g, p, 0).rgb), 0.0, 1.0), 1.0);
}`;

const EVEN = `#version 300 es
precision highp float;
uniform sampler2D x;
uniform sampler2D g;
uniform float a;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  o = vec4(texelFetch(x, p, 0).rgb - a * (texelFetch(g, p, 0).rgb - 0.5), 1.0);
}`;

const SHOW = `#version 300 es
precision highp float;
uniform sampler2D x;
uniform float contrast;
out vec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 v = texelFetch(x, p, 0).rgb;
  o = vec4(clamp(contrast * (v - 0.5) + 0.5, 0.0, 1.0), 1.0);
}`;

export function turingGL(rgba: Uint8ClampedArray, w: number, h: number, keep: number[]): Map<number, ImageData> | null {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  try {
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const vs = shader(gl.VERTEX_SHADER, VS);
    const program = (fs: string) => {
      const p = gl.createProgram()!;
      gl.attachShader(p, vs);
      gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(p, 0, 'p');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
      return p;
    };
    const blurP = program(BLUR);
    const sharpenP = program(SHARPEN);
    const evenP = program(EVEN);
    const showP = program(SHOW);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, w, h);

    const target = (internal: number, format: number, type: number, data: ArrayBufferView | null) => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
      const fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('fbo');
      return { tex, fb };
    };
    const init = new Float32Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      init[i * 4] = rgba[i * 4] / 255;
      init[i * 4 + 1] = rgba[i * 4 + 1] / 255;
      init[i * 4 + 2] = rgba[i * 4 + 2] / 255;
      init[i * 4 + 3] = 1;
    }
    let X = target(gl.RGBA32F, gl.RGBA, gl.FLOAT, init);
    let Y = target(gl.RGBA32F, gl.RGBA, gl.FLOAT, null);
    const T1 = target(gl.RGBA32F, gl.RGBA, gl.FLOAT, null);
    const G = target(gl.RGBA32F, gl.RGBA, gl.FLOAT, null);
    const OUT = target(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null);

    const bindTex = (p: WebGLProgram, name: string, unit: number, tex: WebGLTexture) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(gl.getUniformLocation(p, name), unit);
    };
    const draw = (fb: WebGLFramebuffer) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    /** G_sigma(src) → dst (two separable passes through T1). */
    const blur = (src: WebGLTexture, dst: WebGLFramebuffer, sigma: number) => {
      gl.useProgram(blurP);
      gl.uniform1f(gl.getUniformLocation(blurP, 'sigma'), sigma);
      gl.uniform1i(gl.getUniformLocation(blurP, 'radius'), Math.ceil(sigma * 3));
      bindTex(blurP, 'src', 0, src);
      gl.uniform2f(gl.getUniformLocation(blurP, 'dir'), 1, 0);
      draw(T1.fb);
      bindTex(blurP, 'src', 0, T1.tex);
      gl.uniform2f(gl.getUniformLocation(blurP, 'dir'), 0, 1);
      draw(dst);
    };

    const frames = new Map<number, ImageData>();
    const want = new Set(keep);
    const last = Math.max(...keep);
    for (let t = 1; t <= last; t++) {
      const s = 1.3 + 3.6 * Math.pow(Math.min(1, t / 70), 0.8);
      // sharpen
      blur(X.tex, G.fb, 2 * s);
      gl.useProgram(sharpenP);
      bindTex(sharpenP, 'x', 0, X.tex);
      bindTex(sharpenP, 'g', 1, G.tex);
      draw(Y.fb);
      [X, Y] = [Y, X];
      // blur
      blur(X.tex, Y.fb, 0.62 * s);
      [X, Y] = [Y, X];
      // even out light
      blur(X.tex, G.fb, 7 * s);
      gl.useProgram(evenP);
      bindTex(evenP, 'x', 0, X.tex);
      bindTex(evenP, 'g', 1, G.tex);
      gl.uniform1f(gl.getUniformLocation(evenP, 'a'), 0.1 * Math.min(1, t / 20));
      draw(Y.fb);
      [X, Y] = [Y, X];
      if (want.has(t)) {
        gl.useProgram(showP);
        bindTex(showP, 'x', 0, X.tex);
        gl.uniform1f(gl.getUniformLocation(showP, 'contrast'), t > 4 ? 1.5 : 1);
        draw(OUT.fb);
        const px = new Uint8ClampedArray(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
        frames.set(t, new ImageData(px, w, h));
      }
    }
    return frames;
  } catch (e) {
    console.warn('Turing på GPU feilet, bruker CPU', e);
    return null;
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
