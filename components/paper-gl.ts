/**
 * Draws one sheet of paper made of small flat facets. At 0 it is crumpled into a ball, at 1 it
 * lies open with soft creases. Plain WebGL, so it needs no extra package.
 */
export interface Paper {
  resize(width: number, height: number): void;
  draw(open: number): void;
  destroy(): void;
}

const CELL = 44; // pixels between creases
const BALL = 112; // radius of the ball in pixels

const VERTEX = `#version 300 es
precision highp float;
in vec2 flatAt; in vec3 ballAt; in vec2 noise;
uniform vec2 view; uniform vec2 centre; uniform float open;
out vec3 at;
void main() {
  // The middle opens first and the far ends last, each part at its own moment, the way real paper gives way.
  float far = min(length(flatAt - centre) / 900.0, 1.0);
  float wait = noise.x * 0.1 + far * 0.4;
  float t = clamp((open - wait) / 0.5, 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  float turn = (1.0 - t) * 0.6 + open * 0.5 * (1.0 - t);
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec3 ball = ballAt; ball.xy = spin * ball.xy + centre;
  vec3 sheet = vec3(flatAt, (noise.y - 0.5) * mix(96.0, 5.0, t));
  vec3 p = mix(ball, sheet, t);
  at = p;
  gl_Position = vec4(p.xy * (1.0 + p.z * 0.0004) / (view * 0.5), -p.z / 1000.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 at; out vec4 colour;
void main() {
  vec3 n = normalize(cross(dFdx(at), dFdy(at)));
  if (n.z < 0.0) n = -n;
  float light = max(dot(n, normalize(vec3(-0.45, 0.6, 0.85))), 0.0);
  vec3 paper = vec3(0.984, 0.965, 0.894);
  vec3 shade = vec3(0.62, 0.64, 0.53);
  colour = vec4(mix(shade, paper, smoothstep(0.12, 0.76, light)), 1.0);
}`;

/** The same number for the same input, so the creases stay put when the sheet changes size. */
const random = (x: number, y: number, seed: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

export function createPaper(canvas: HTMLCanvasElement, margin: number): Paper | null {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  let offset = 0;
  for (const [name, size] of [["flatAt", 2], ["ballAt", 3], ["noise", 2]] as const) {
    const place = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, size, gl.FLOAT, false, 28, offset);
    offset += size * 4;
  }
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [view, centre, open] = [uniform("view"), uniform("centre"), uniform("open")];
  let count = 0;

  function resize(width: number, height: number) {
    if (!gl || width === 0 || height === 0) return;
    const [w, h] = [width + margin * 2, height + margin * 2];
    const scale = Math.min(window.devicePixelRatio || 1, 2, 4096 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(view, w, h);
    // The ball lies near the top of its place, where the reader arrives first.
    gl.uniform2f(centre, 0, height / 2 - Math.min(height / 2, 210));

    const columns = Math.max(4, Math.round(width / CELL));
    const rows = Math.max(4, Math.round(height / CELL));
    const point = (c: number, r: number) => {
      const edgeX = c === 0 || c === columns;
      const edgeY = r === 0 || r === rows;
      const [a, b] = [random(c, r, 1) - 0.5, random(c, r, 2) - 0.5];
      const x = (c / columns - 0.5) * width + (a * CELL * (edgeX ? 0.16 : 0.75));
      const y = (0.5 - r / rows) * height + (b * CELL * (edgeY ? 0.16 : 0.75));
      // Wrapped around a bumpy ball: across the sheet goes round it, down the sheet goes top to bottom.
      const round = (c / columns) * Math.PI * 2 + a * 0.5;
      const down = Math.acos(1 - 2 * Math.min(0.99, Math.max(0.01, r / rows + (b * 0.7) / rows)));
      const radius = BALL * (0.72 + 0.4 * random(c % columns, r, 3));
      return [x, y,
        Math.sin(down) * Math.sin(round) * radius, Math.cos(down) * radius, Math.sin(down) * Math.cos(round) * radius,
        (random(c >> 2, r >> 2, 4) + random(c, r, 5) * 0.35) / 1.35, random(c, r, 6)];
    };
    const data: number[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        const [p, q, s, t] = [point(c, r), point(c + 1, r), point(c, r + 1), point(c + 1, r + 1)];
        if (random(c, r, 7) > 0.5) data.push(...p, ...s, ...q, ...q, ...s, ...t);
        else data.push(...p, ...s, ...t, ...p, ...t, ...q);
      }
    }
    count = data.length / 7;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  }

  return {
    resize,
    draw(amount) {
      if (count === 0) return;
      gl.uniform1f(open, amount);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    },
    destroy() {
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    },
  };
}
