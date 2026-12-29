import { type Kind, LANES, type PageLoad, toLanes } from "@/lib/page-load";

const WIDTH = 1024;
const LEVEL: Record<Kind, number> = { page: 255, style: 210, font: 170, script: 130, image: 90, other: 60 };

const VERTEX = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
// Each request is a band of light. It burns while it loads, leaves an afterglow, and the scrubber lights the moment.
const FRAGMENT = `
precision mediump float;
uniform sampler2D data;
uniform vec2 size;
uniform float at;
uniform vec3 ink;
uniform vec3 spectrum[3];
const float LANES = ${LANES}.;
float level(float x, float lane) {
  return x < 0. || x > 1. ? 0. : texture2D(data, vec2(x, (lane + .5) / LANES)).r;
}
void main() {
  vec2 uv = gl_FragCoord.xy / size;
  float y = (1. - uv.y) * LANES;
  float lane = floor(y);
  float inLane = abs(fract(y) - .5);
  float here = level(uv.x, lane);
  float trail = 0.;
  for (int i = 1; i <= 24; i++) {
    float back = float(i) / 24.;
    trail = max(trail, level(uv.x - back * back * .16, lane) * (1. - back));
  }
  float shown = step(uv.x, at);
  float bar = here > 0. ? smoothstep(.34, .26, inLane) * (.45 + .55 * here) : 0.;
  float glow = trail * exp(-inLane * 5.) * .34;
  float near = exp(-abs(uv.x - at) * 26.);
  float column = step(.5, fract(gl_FragCoord.x / 4.));
  float light = (bar + glow * column) * mix(.13, 1., shown) + near * .16 * column * shown;
  float line = smoothstep(1.6, .4, abs(uv.x - at) * size.x);
  vec3 signal = uv.x < .5 ? mix(spectrum[0], spectrum[1], uv.x * 2.) : mix(spectrum[1], spectrum[2], uv.x * 2. - 1.);
  vec3 color = mix(signal, ink, clamp(near * bar + line, 0., 1.));
  float alpha = clamp(light + line, 0., 1.);
  gl_FragColor = vec4(color * alpha, alpha);
}`;

export interface FieldRenderer {
  /** `at` is a share of the total time, from 0 to 1. */
  draw(at: number): void;
  setColors(ink: string, spectrum: readonly [string, string, string]): void;
}

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

function link(gl: WebGLRenderingContext): WebGLProgram {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("The browser gave up the WebGL context");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw new Error(`The shader does not work here: ${gl.getProgramInfoLog(program)}`);
  return program;
}

/** Throws if this browser cannot run the shader. */
export function createField(gl: WebGLRenderingContext, canvas: HTMLCanvasElement, load: PageLoad): FieldRenderer {
  const program = link(gl);
  // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL method, not a React hook
  gl.useProgram(program);
  const texels = new Uint8Array(WIDTH * LANES);
  for (const span of toLanes(load.spans)) {
    const from = Math.floor((span.start / load.total) * WIDTH);
    const to = Math.max(from + 2, Math.ceil((span.end / load.total) * WIDTH));
    texels.fill(LEVEL[span.kind], span.lane * WIDTH + from, span.lane * WIDTH + Math.min(to, WIDTH));
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, WIDTH, LANES, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, texels);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
    [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const)
    gl.texParameteri(gl.TEXTURE_2D, name, value);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [at, size, ink, spectrum] = [uniform("at"), uniform("size"), uniform("ink"), uniform("spectrum")];

  return {
    draw(share) {
      const scale = Math.min(devicePixelRatio, 1.5);
      const width = Math.round(canvas.clientWidth * scale);
      const height = Math.round(canvas.clientHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size, width, height);
      gl.uniform1f(at, share);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    setColors(inkHex, spectrumHex) {
      gl.uniform3f(ink, ...rgb(inkHex));
      gl.uniform3fv(spectrum, spectrumHex.flatMap(rgb));
    },
  };
}
