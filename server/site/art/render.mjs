// node render.mjs <playwright-core folder> <output folder>: writes the raw light, carving and depth layers of each drawing.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(`${process.argv[2]}/`)("playwright-core");
const SHOTS = {
  read: { scene: 0, w: 1200, h: 1400, cam: [1.1, 1.3, 9.4], aim: [0, 0.36, 0.3], zoom: 1.84 },
  reader: { scene: 0, w: 1000, h: 1300, cam: [1.1, 1.3, 9.4], aim: [0, 0.36, 0.3], zoom: 1.94 },
  away: { scene: 1, w: 1000, h: 1300, cam: [0.7, 1.0, 9.4], aim: [0, 0.36, 0], zoom: 1.94 },
  give: { scene: 2, w: 1100, h: 1300, cam: [0.5, 1.0, 9.4], aim: [0.2, 0.36, 0], zoom: 1.94 },
  lock: { scene: 3, w: 900, h: 1000, cam: [0, 0.5, 5], aim: [0, 0, 0], zoom: 1.85 },
  books: { scene: 4, w: 1200, h: 900, cam: [0, 0.9, 5], aim: [0, -0.1, 0], zoom: 1.75 },
};
for (const shot of Object.values(SHOTS)) { shot.w *= 2; shot.h *= 2; } // woodcut.py expects this size
const only = process.argv.slice(4);
const browser = await chromium.launch({ channel: "chrome", args: [`--use-angle=${process.env.ANGLE ?? "gl"}`, "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
for (const [name, shot] of Object.entries(SHOTS)) {
  if (only.length && !only.includes(name)) continue;
  const layers = await page.evaluate(([code, shot]) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: shot.w, height: shot.h });
    const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true });
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0,1);}"], [gl.FRAGMENT_SHADER, code]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const at = (n) => gl.getUniformLocation(program, n);
    gl.uniform2f(at("size"), shot.w, shot.h);
    gl.uniform1i(at("scene"), shot.scene);
    gl.uniform3f(at("cam"), ...shot.cam);
    gl.uniform3f(at("aim"), ...shot.aim);
    gl.uniform1f(at("zoom"), shot.zoom);
    gl.enable(gl.SCISSOR_TEST);
    return [0, 1, 2, 3].map((pass) => {
      gl.uniform1i(at("pass"), pass);
      for (let y = 0; y < shot.h; y += 50) { gl.scissor(0, y, shot.w, 50); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.finish(); } // short jobs, so the graphics driver does not give up
      const bytes = new Uint8Array(shot.w * shot.h * 4);
      gl.readPixels(0, 0, shot.w, shot.h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      let text = "";
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(text);
    });
  }, [readFileSync(new URL("scene.glsl", import.meta.url), "utf8"), shot]);
  console.log(name, Math.round(performance.now() / 1000), "s");
  writeFileSync(`${process.argv[3]}/${name}.raw`, Buffer.concat(layers.map((l) => Buffer.from(l, "base64"))));
  writeFileSync(`${process.argv[3]}/${name}.json`, JSON.stringify({ w: shot.w, h: shot.h }));
}
await browser.close();
