/**
 * Home hero effect: the photograph rendered through a small WebGL shader.
 *
 *   - reveal: on load the image "develops" from a soft monochrome haze
 *   - water: the pointer leaves ripples that refract the photograph
 *   - life: a very slow drift, light parallax and fine film grain
 *
 * Progressive enhancement: the <img> underneath is the real content (and the
 * LCP element). The canvas only fades in once the same image is decoded, and
 * is skipped for reduced-motion users or when WebGL is unavailable.
 */

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform vec2 u_img;
uniform float u_time;
uniform float u_reveal;
uniform vec2 u_mouse;
uniform vec3 u_drops[6];   // xy = position, z = age in seconds
uniform float u_power[6];

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}
// object-fit: cover, in UV space
vec2 cover(vec2 uv) {
  float rs = u_res.x / u_res.y, ri = u_img.x / u_img.y;
  vec2 s = rs > ri ? vec2(1.0, ri / rs) : vec2(rs / ri, 1.0);
  return (uv - 0.5) * s + 0.5;
}
vec3 sample(vec2 uv) {
  return texture2D(u_tex, cover(clamp(uv, 0.0, 1.0))).rgb;
}

void main() {
  vec2 asp = vec2(u_res.x / u_res.y, 1.0);
  vec2 uv = v_uv;

  // Slow breathing zoom that settles as the image is revealed, plus parallax.
  float zoom = 1.035 + 0.05 * (1.0 - u_reveal) + 0.006 * sin(u_time * 0.17);
  uv = (uv - 0.5) / zoom + 0.5;
  uv += (u_mouse - 0.5) * -0.010;

  // Ripples: expanding rings that fade with age and distance.
  vec2 disp = vec2(0.0);
  float crest = 0.0;
  for (int i = 0; i < 6; i++) {
    float age = u_drops[i].z;
    if (age < 0.0) continue;
    vec2 d = (v_uv - u_drops[i].xy) * asp;
    float dist = length(d);
    float radius = age * 0.42;
    float ring = sin((dist - radius) * 46.0) * exp(-abs(dist - radius) * 9.0);
    float life = exp(-age * 1.15) * u_power[i];
    disp += normalize(d + 1e-5) * ring * life;
    crest += ring * life;
  }

  // Haze: flowing noise, strong before the reveal and barely there after.
  vec2 flow = vec2(fbm(v_uv * 2.6 + vec2(u_time * 0.04, 0.0)), fbm(v_uv * 2.6 + vec2(7.3, u_time * 0.05))) - 0.5;
  float haze = 1.0 - u_reveal;
  vec2 offset = disp * 0.011 + flow * (0.0035 + 0.07 * haze);

  // Chromatic split along the displacement gives the ripples a glassy edge.
  float split = 0.0025 * abs(crest) + 0.006 * haze;
  vec2 dir = normalize(offset + 1e-5);
  vec3 col = vec3(
    sample(uv + offset + dir * split).r,
    sample(uv + offset).g,
    sample(uv + offset - dir * split).b
  );

  // Light catching the ripple crests.
  col += crest * 0.05;

  // Develop from a dim monochrome to full colour.
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma) * 0.55, col, smoothstep(0.0, 1.0, u_reveal));

  // Vignette and film grain.
  float vig = smoothstep(1.25, 0.35, length((v_uv - 0.5) * vec2(1.0, 1.15)));
  col *= mix(0.86, 1.0, vig);
  col += (hash(v_uv * u_res + fract(u_time) * 100.0) - 0.5) * 0.035;

  gl_FragColor = vec4(col, 1.0);
}`;

const MAX_DROPS = 6;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader error');
  return s;
}

export function initHero(root: HTMLElement): void {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas[data-hero-canvas]');
  const img = root.querySelector<HTMLImageElement>('img');
  if (!canvas || !img) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const gl = canvas.getContext('webgl', {antialias: false, alpha: false, powerPreference: 'low-power'});
  if (!gl) return;

  let program: WebGLProgram;
  try {
    program = gl.createProgram()!;
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'link error');
  } catch (err) {
    console.warn('[hero] effect disabled:', err);
    return;
  }
  gl.useProgram(program);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(program, 'a_pos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u = (name: string) => gl.getUniformLocation(program, name);
  const uRes = u('u_res');
  const uImg = u('u_img');
  const uTime = u('u_time');
  const uReveal = u('u_reveal');
  const uMouse = u('u_mouse');
  const uDrops = u('u_drops');
  const uPower = u('u_power');

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  // Ripple state: a small ring buffer of drops.
  const drops = new Float32Array(MAX_DROPS * 3).fill(-1);
  const born = new Float64Array(MAX_DROPS).fill(-1);
  const power = new Float32Array(MAX_DROPS);
  let next = 0;
  const addDrop = (x: number, y: number, strength: number, now: number) => {
    drops[next * 3] = x;
    drops[next * 3 + 1] = y;
    born[next] = now;
    power[next] = strength;
    next = (next + 1) % MAX_DROPS;
  };

  const mouse = {x: 0.5, y: 0.5, tx: 0.5, ty: 0.5};
  let lastDrop = 0;
  let lastX = 0.5;
  let lastY = 0.5;
  const onPointer = (e: PointerEvent) => {
    const r = root.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = 1 - (e.clientY - r.top) / r.height;
    mouse.tx = x;
    mouse.ty = y;
    const now = performance.now();
    const moved = Math.hypot(x - lastX, y - lastY);
    // Drop a ripple when the pointer has travelled a little, not every frame.
    if (now - lastDrop > 140 && moved > 0.035) {
      addDrop(x, y, Math.min(1, 0.35 + moved * 4), now);
      lastDrop = now;
      lastX = x;
      lastY = y;
    }
  };
  root.addEventListener('pointermove', onPointer, {passive: true});
  root.addEventListener(
    'pointerdown',
    (e) => {
      const r = root.getBoundingClientRect();
      addDrop((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height, 1, performance.now());
    },
    {passive: true},
  );

  const resize = () => {
    // Cap the backing store: the effect is soft, extra pixels buy nothing.
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    gl.uniform2f(uRes, w, h);
  };
  new ResizeObserver(resize).observe(canvas);

  let running = false;
  let visible = true;
  let raf = 0;
  let start = 0;
  let idleDrop = 0;

  const frame = (now: number) => {
    raf = 0;
    if (!running || !visible || document.hidden) return;
    const t = (now - start) / 1000;
    mouse.x += (mouse.tx - mouse.x) * 0.06;
    mouse.y += (mouse.ty - mouse.y) * 0.06;
    for (let i = 0; i < MAX_DROPS; i++) drops[i * 3 + 2] = born[i]! < 0 ? -1 : (now - born[i]!) / 1000;

    // An occasional quiet ripple so the image is alive without a pointer.
    if (now - idleDrop > 5200) {
      addDrop(0.2 + Math.random() * 0.6, 0.25 + Math.random() * 0.5, 0.45, now);
      idleDrop = now;
    }

    const reveal = Math.min(1, t / 2.4);
    gl.uniform1f(uTime, t);
    gl.uniform1f(uReveal, 1 - Math.pow(1 - reveal, 3));
    gl.uniform2f(uMouse, mouse.x, mouse.y);
    gl.uniform3fv(uDrops, drops);
    gl.uniform1fv(uPower, power);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (!raf && running && visible && !document.hidden) raf = requestAnimationFrame(frame);
  };

  new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    kick();
  }).observe(root);
  document.addEventListener('visibilitychange', kick);

  const begin = async () => {
    try {
      await img.decode();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    } catch (err) {
      console.warn('[hero] effect disabled:', err);
      return;
    }
    gl.uniform2f(uImg, img.naturalWidth, img.naturalHeight);
    resize();
    start = performance.now();
    idleDrop = start - 3600; // first idle ripple shortly after the reveal
    running = true;
    canvas.dataset.ready = 'true';
    kick();
  };
  if (img.complete && img.naturalWidth > 0) void begin();
  else img.addEventListener('load', () => void begin(), {once: true});

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    running = false;
    delete canvas.dataset.ready; // fall back to the plain image
  });
}
