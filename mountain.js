// Kebnekaise in dots. The dots settle once, then give way to the pointer.
const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 at;
layout(location=1) in float ink;
uniform float aspect, px, settle, push;
uniform vec2 mouse;
uniform vec4 words[2];
out float opacity;
float rnd(float n){return fract(sin(n*1.193)*4375.13);}
void main(){
  float h=rnd(float(gl_VertexID)+.3),s=ink*2.55;
  vec3 p=vec3((at.x-.5)*5.,(at.y-.5)*2.5,at.z*6.);
  vec2 q=p.xy*max(1.05,aspect*.53)+vec2(0.,-.04)+.023*mouse*(1.-p.z);
  float up=smoothstep(h*.52,h*.52+.48,settle);
  q+=vec2(.042*sin(h*62.+p.x*4.),-.22)*(1.-up);
  s*=up;
  for(int i=0;i<2;i++){vec2 d=max(max(words[i].xy-q,q-words[i].zw),0.);s*=smoothstep(0.,.085,length(d)+.025*(h-.5));}
  vec2 away=q-mouse*vec2(aspect,1.);
  q+=away*exp(-dot(away,away)*100.)*.29*push;
  s*=1.-smoothstep(.75,.92,q.y);
  gl_Position=vec4(q.x/aspect,q.y,0.,1.);
  opacity=clamp(s*1.18,0.,1.);
  gl_PointSize=1.+px*clamp(s,.54,2.1);
  if(s<.08)gl_Position.x=3.;
}`;
const fragment = `#version 300 es
precision highp float;
in float opacity;
out vec4 color;
void main(){
  float w=fwidth(gl_PointCoord.x);
  color=vec4(.016,.02,.025,opacity*(1.-smoothstep(.5-w*1.12,.5,length(gl_PointCoord-.5))));
}`;
export async function mountain(header) {
  const canvas = header.querySelector('canvas'), title = header.querySelector('h1'), lines = [...header.querySelectorAll('.intro img, h1')];
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) throw Error('no WebGL');
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u = Object.fromEntries(['aspect', 'px', 'settle', 'push', 'mouse', 'words'].map(n => [n, gl.getUniformLocation(program, n)]));
  const res = await fetch(new URL('dots/fjall.bin', import.meta.url));
  if (!res.ok) throw Error('mountain ' + res.status);
  const bytes = await res.arrayBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 8, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_BYTE, true, 8, 6);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(1, 1, 1, 1);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let start, frame = 0, w, h, px, words = Array(8).fill(9), seen = true, push = 0, on = 0;
  const mouse = [0, 0], aim = [0, 0];
  const wake = () => { if (seen && !frame) frame = requestAnimationFrame(draw); };
  function measure() {
    w = canvas.clientWidth; h = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio, 2, Math.sqrt(4300000 / w / h));
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); px = dpr * Math.max(1.33, h * .00225);
    const o = canvas.getBoundingClientRect().top;
    words = lines.flatMap(e => { const b = e.getBoundingClientRect(); return [(2 * b.left - w) / h, 1 - 2 * (b.bottom - o) / h, (2 * b.right - w) / h, 1 - 2 * (b.top - o) / h]; });
    words[7] = Math.max(words[7], words[1]);                       // no strip of rock between the logo and the line under it
    wake();
  }
  function draw(ts) {
    frame = 0; start ??= ts;
    const settle = calm.matches ? 1 : Math.min(1, (ts - start) / 1350 + .07);
    mouse.forEach((v, i) => mouse[i] = calm.matches ? 0 : v + (aim[i] - v) * .18);
    push = calm.matches ? 0 : push + (on - push) * .18;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(u.aspect, w / h); gl.uniform1f(u.px, px); gl.uniform1f(u.settle, settle); gl.uniform1f(u.push, push); gl.uniform2fv(u.mouse, mouse); gl.uniform4fv(u.words, words);
    gl.drawArrays(gl.POINTS, 0, bytes.byteLength / 8);
    canvas.style.opacity = 1;
    if (settle < 1 || (!calm.matches && (Math.abs(on - push) > .004 || mouse.some((v, i) => Math.abs(v - aim[i]) > .001)))) wake();
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; wake(); }).observe(canvas);
  new ResizeObserver(measure).observe(canvas);
  document.fonts.ready.then(measure);
  calm.onchange = wake;
  // Over text the view holds still and the dots are let go. The gap between the name and the line under it counts as text.
  const text = e => e.target.closest('a,img,.place') || (e.target.closest('.intro') && e.clientX < title.getBoundingClientRect().right);
  const letGo = () => { on = 0; wake(); };
  header.onpointermove = e => {
    if (calm.matches || e.pointerType === 'touch') return;
    if (text(e)) return letGo();
    on = 1;
    aim[0] = 2 * e.clientX / w - 1; aim[1] = 1 - 2 * (e.clientY + scrollY) / h; wake();
  };
  header.onpointerleave = letGo;
}
