// The air around a hovering drone, drawn with even dots.
// The path of the tip vortices is Landgrebe's fit to measured rotors (J. Am. Helicopter Soc. 17, 1972):
// they shrink to 0.78 of the radius and sink slowly until the next blade passes, then faster.
// Shown about 700 times slower than it happens.
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 at;
uniform int part;            // 0 drone, 1 what hides, 2 blades, 3 blade faces, 4 tip vortices, 5 sheet, 6 worms
uniform float psi, dot_, first, count;
uniform float fine;          // 1 on a small drawing: one clean line of dots for each vortex, and longer worms
uniform vec2 size;           // of the canvas, in css pixels
uniform vec3 put;            // where the drone sits, and pixels per millimetre
uniform vec2 turn;
uniform vec4 words[4];
uniform vec3 touch;
flat out float job;
const float PI=3.14159265, R=120.65, DIST=1900.;
const float SPAN=PI*7.2,CT=.0122, K1=-.0255, K2=-.0883, SHRINK=.474;
const vec3 HUB[4]=vec3[4](vec3(141.4,141.4,1.),vec3(141.4,-141.4,-1.),vec3(-141.4,141.4,-1.),vec3(-141.4,-141.4,1.));
const float LEAD[4]=float[4](.55,2.2,-.35,1.15);
float rnd(float n){n=fract(n*.1031);n*=n+33.33;n*=n+n;return fract(n);}
vec3 rnd3(float n){return vec3(rnd(n),rnd(n+71.7),rnd(n+313.1));}
// chord and twist of the propeller, smooth through its measured stations
const float QS[8]=float[8](.05,.15,.25,.4,.6,.8,.95,1.),CH[8]=float[8](13.,15.,20.,22.,19.,15.,11.,3.),TW[8]=float[8](40.,42.1,28.1,17.7,11.1,7.7,6.,5.6);
float smoothly(float v[8],float q){
  int i=0;for(int k=1;k<7;k++)if(q>QS[k])i=k;
  int h=max(i-1,0),j=min(i+2,7);float d=QS[i+1]-QS[i],t=clamp((q-QS[i])/d,0.,1.);
  float m0=(v[i+1]-v[h])/(QS[i+1]-QS[h])*d,m1=(v[j]-v[i])/(QS[j]-QS[i])*d;
  return mix(mix(v[i],v[i]+m0/3.,t),mix(v[i+1]-m1/3.,v[i+1],t),t*t*(3.-2.*t));
}
float chord(float q){return q>.96?smoothly(CH,.96)*sqrt(max(1.-pow((q-.96)/.04,2.),.02)):smoothly(CH,q);}
float pitch(float q){return radians(smoothly(TW,q));}
// the front edge runs almost straight and the tip bends back
float swept(float q){return 8.6-smoothly(CH,q)*.5+3.2*sin(PI*clamp((q-.12)/.8,0.,1.))-9.*pow(clamp((q-.8)/.2,0.,1.),2.);}
vec3 blade(vec3 hub,float a,float q,float c){
  float w=pitch(q),l=c*chord(q);
  vec2 u=vec2(cos(a),sin(a)),v=vec2(-u.y,u.x)*hub.z;
  return vec3(hub.xy+u*q*R+v*(l*cos(w)+swept(q)),43.6+l*sin(w)+chord(q)*.045*(1.-4.*c*c)+2.2*q*q);
}
float sink(float age){return R*(age<PI?K1*age:K1*PI+K2*(age-PI));}
float reach(float age){return R*(.78+.22*exp(-SHRINK*age));}
vec4 show(vec3 p){
  // the same eye as the baked picture, turned a little by the pointer
  float az=radians(24.)+turn.x,el=radians(17.)+turn.y;
  vec3 back=vec3(cos(el)*cos(az),-cos(el)*sin(az),sin(el)),right=vec3(sin(az),cos(az),0.),up=cross(back,right);
  p-=vec3(0.,0.,-20.);
  float z=DIST-dot(p,back),k=put.z*DIST/z;
  vec2 s=vec2(put.x+dot(p,right)*k,put.y-dot(p,up)*k);
  float depth=(z-1300.)/1200.;
  if(part==1||part==3)depth+=.0012;
  else{
    // the dots leave room for the words and give way to the pointer
    float keep=1.;
    for(int i=0;i<4;i++){vec4 r=words[i];if(r.z<=r.x)continue;vec2 d=max(max(r.xy-s,s-r.zw),0.);keep=min(keep,smoothstep(0.,34.,length(d)+14.*(rnd(float(gl_VertexID)+.7)-.5))*step(.01,length(d)));}
    if(rnd(float(gl_VertexID)+9.1)>keep)return vec4(9.,9.,0.,1.);
    if(part>3){
      depth+=.25;   // the air never covers a part of the drone
      // only the air moves aside for the pointer, and it stays off the gripper so that the load reads clearly
      vec2 e=s-touch.xy;float l=length(e);s+=e/max(l,.001)*touch.z*exp(-l*l/2600.);
      vec3 c=vec3(-6.,0.,-62.);vec2 j=vec2(put.x+dot(c,right)*put.z,put.y-dot(c,up)*put.z);
      if(length((s-j)/put.z)<56.+9.*rnd(float(gl_VertexID)+3.3))return vec4(9.,9.,0.,1.);
    }
  }
  return vec4(s.x/size.x*2.-1.,1.-s.y/size.y*2.,depth*2.-1.,1.);
}
void main(){
  float n=float(gl_VertexID),h=rnd(n+.5);
  vec3 p=vec3(0.);float keep=1.;job=0.;
  gl_PointSize=dot_+2.;
  if(part==0){
    float z=at.z*32767.;job=mod(floor(z+.5),2.);
    p=at*32767./40.;
  }else if(part==1){
    p=at*32767./40.;
  }else if(part==2){
    int k=int(mod(n,8.));vec3 hub=HUB[k/2];
    float i=floor(n/8.),q=.13+.87*sqrt(mix(.01,1.,fract(i*.7548777))),c=fract(i*.5698403)-.5;
    float a=hub.z*psi+LEAD[k/2]+PI*float(k%2);
    p=blade(hub,a,q,c);
    // light from the front left, brighter along the leading edge
    float w=pitch(q);vec2 u=vec2(-sin(a),cos(a))*hub.z;
    vec3 nrm=normalize(vec3(-u*sin(w+(.5-abs(c+.5))*.3),cos(w)));
    float lit=pow(max(dot(nrm,normalize(vec3(.4,-.7,.75))),0.),2.);
    keep=(.34+.7*lit+(c>.36?.6:0.))*chord(q)/21.;
  }else if(part==3){
    int v=gl_VertexID,k=v/72%8;vec3 hub=HUB[k/2];
    float a=hub.z*psi+LEAD[k/2]+PI*float(k%2);
    int s=v%72/6,c=v%6;
    float q=.12+.88*float(s+(c==1||c==2||c==4?1:0))/12.;
    p=blade(hub,a,q,(c==2||c==4||c==5)?.47:-.47);
  }else if(part==4){
    // Each dot belongs to one bit of air. It leaves a blade tip, sinks, and circles the core on one of five threads.
    int k=int(mod(n,8.));vec3 hub=HUB[k/2];
    float i=floor(n/8.),m=floor(count/8.),thread=mod(i,fine>0.?1.:5.);
    float age=fract((i+.5)/m+psi/SPAN)*SPAN;
    float a=hub.z*(psi-age)+LEAD[k/2]+PI*float(k%2);
    vec2 u=vec2(cos(a),sin(a));
    float near=max(0.,dot(u,normalize(-hub.xy)));   // the side that meets the other rotors frays first
    float old=age+3.6*near*near*smoothstep(PI,PI*2.,age);
    float fray=smoothstep(PI*3.1,PI*6.4,old),rad=(1.4+6.2*sqrt(age/SPAN))*(1.-.88*fine);
    float whirl=1.2566*thread+34.*log(1.+.8*age);
    float wave=smoothstep(PI*1.6,PI*4.6,old)*(sin(a*6.+hub.x+float(k)*2.1+age*.5)*.6+sin(a*11.-hub.y*2.+float(k)*4.)*.4);
    vec3 loose=(rnd3(n+8.2)-.5)*fray;
    float r=reach(age)+rad*cos(whirl)+5.*wave+44.*loose.x;
    p=vec3(hub.xy+u*r+vec2(-u.y,u.x)*30.*loose.y,43.6+sink(age)+rad*sin(whirl)+6.*wave*cos(a*4.+float(k))+46.*loose.z);
    keep=mix(.86*(1.-.35*smoothstep(PI,PI*4.,age)),1.,fine)*smoothstep(0.,.04,age)*pow(1.-smoothstep(PI*3.4,SPAN,old),1.3);
  }else if(part==5){
    // the thin sheet that leaves the rest of the blade: it sinks fastest near the tip
    int k=int(mod(n,8.));vec3 hub=HUB[k/2];
    float span=PI*.95,i=floor(n/8.),m=floor(count/8.),row=mod(i,11.);
    float age=fract((i+.5)/m+psi/span)*span;
    float a=hub.z*(psi-age)+LEAD[k/2]+PI*float(k%2),q=.24+.064*row;
    p=vec3(hub.xy+vec2(cos(a),sin(a))*q*R*(1.-.045*age),43.6-2.2*sqrt(CT/2.)*R*age*q*q);
    keep=.75*smoothstep(0.,.10,age)*pow(1.-age/span,1.5);
  }else{
    // where the helices break, short curved threads are left, in a hollow sheath that thins out
    const float LONG=9.;
    float w=floor(n/LONG),s=(mod(n,LONG)+.5)/LONG-.5;
    vec3 r1=rnd3(w*1.7+.3),r2=rnd3(w*2.3+40.),r3=rnd3(w*3.1+90.);
    int k=int(mod(w,4.));vec3 hub=HUB[k];
    float from=PI*4.,span=PI*(2.+11.*r3.x*r3.x);
    float life=fract(r1.x+psi/span),age=from+life*span;
    float a=6.2832*r1.y+hub.z*.05*age,g=sqrt(-2.*log(max(r2.x,.02)))*cos(6.2832*r2.y);
    float r=reach(age)*(1.+.10*g)+4.*sin(age*.5+w);
    vec2 u=vec2(cos(a),sin(a));
    vec3 c=vec3(hub.xy+u*r,43.6+sink(age)+30.*(r2.z-.5));
    vec3 along=normalize(vec3(-u.y,u.x,0.)*(r3.y-.2)*2.4+vec3(0.,0.,1.)*(r3.z-.5)*1.5+vec3(u,0.)*(r1.z-.5));
    vec3 side=normalize(cross(along,vec3(u,.3)));
    float len=(14.+20.*r2.x*r2.x)*(1.+.6*fine)*smoothstep(0.,.2,life);
    p=c+along*s*len+side*(s*s*4.-.33)*len*.34*(.35+.9*sin(age*.45+w));
    keep=step(abs(s)*2.,smoothstep(0.,.16,life)*(1.-smoothstep(.5,1.,life))*1.02);
    if(r1.z>1.-.66*smoothstep(PI*4.6,PI*12.,age))keep=0.;
  }
  gl_Position=show(p);
  if(h>keep||n<first)gl_Position=vec4(9.,9.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform highp int part;
flat in float job;
out vec4 color;
void main(){
  if(part==1||part==3){color=vec4(.0275,.0275,.0275,1.);return;}
  float w=fwidth(gl_PointCoord.x),a=clamp((.5-length(gl_PointCoord-.5))/w-.5,0.,1.);   // one pixel of soft edge round a dot of the wanted size
  if(a<.02)discard;
  color=vec4(mix(vec3(1.),vec3(.459,1.,.729),job),a);
}`;
export async function hover(section) {
  const canvas = section.querySelector('canvas'), stage = section.querySelector('.stage'), words = [...section.querySelectorAll('[data-clear]')];
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: true });
  if (!gl) throw Error('no WebGL');
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u = name => gl.getUniformLocation(program, name);
  const U = Object.fromEntries(['part', 'psi', 'dot_', 'first', 'count', 'fine', 'size', 'put', 'turn', 'words', 'touch'].map(n => [n, u(n)]));
  const drone = gl.createVertexArray(), none = gl.createVertexArray();
  gl.bindVertexArray(drone); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 6, 0);
  // Three sets of dots, for three sizes of drawing. A small drawing fetches a file with only its own set.
  let big, mid, small, faces, whole = false;
  const wide = () => stage.getBoundingClientRect().width / 640 > .8;
  async function load(all) {
    const res = await fetch(new URL(all ? 'dots/drone.bin' : 'dots/drone-liten.bin', import.meta.url));
    if (!res.ok) throw Error('drone ' + res.status);
    const bytes = await res.arrayBuffer();
    [big, mid, small, faces] = new Uint32Array(bytes, 0, 4); whole = all;
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bytes, 16), gl.STATIC_DRAW);
  }
  await load(wide());
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.clearColor(.0275, .0275, .0275, 1);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let W, H, dpr, frame = 0, last = 0, psi = 4.4, seen = false, paused = false;
  const aim = [0, 0], tilt = [0, 0], touch = [-999, -999, 0];
  const wake = () => { if (seen && !frame && !document.hidden) frame = requestAnimationFrame(draw); };
  function measure() {
    W = canvas.clientWidth; H = canvas.clientHeight; dpr = Math.min(devicePixelRatio, 3, Math.sqrt(6e6 / W / H));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const o = canvas.getBoundingClientRect(), b = stage.getBoundingClientRect(), mm = b.width / 640;
    gl.uniform2f(U.size, W, H); gl.uniform3f(U.put, b.left - o.left + b.width / 2, b.top - o.top + mm * 150, mm);
    const r = words.flatMap(w => { const c = w.getBoundingClientRect(); return [c.left - o.left - 8, c.top - o.top - 4, c.right - o.left + 8, c.bottom - o.top + 4]; });
    while (r.length < 16) r.push(1, 1, 0, 0);
    gl.uniform4fv(U.words, r.slice(0, 16));
    measure.mm = mm; wake();
    if (!whole && wide()) { whole = true; load(true).then(wake, console.error); }
  }
  function draw(ts) {
    frame = 0; const dt = Math.min(.05, (ts - last) / 1000); last = ts;
    if (!calm.matches && !paused) psi += dt * .82;
    for (let i = 0; i < 2; i++) tilt[i] += (aim[i] - tilt[i]) * (1 - Math.exp(-dt * 4));
    touch[2] += ((touch.on || 0) - touch[2]) * (1 - Math.exp(-dt * 6));
    const mm = measure.mm, area = Math.min(1.25, mm * mm / 1.5);
    gl.viewport(0, 0, canvas.width, canvas.height); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(U.psi, psi); gl.uniform1f(U.dot_, dpr * Math.max(1.25, Math.min(1.45, 1.1 + mm * .15))); gl.uniform2f(U.turn, tilt[0], tilt[1]); gl.uniform3fv(U.touch, touch);
    const pass = (part, mode, first, n) => { gl.uniform1i(U.part, part); gl.uniform1f(U.first, part ? 0 : first); gl.uniform1f(U.count, n); gl.drawArrays(mode, first, n); };
    gl.bindVertexArray(drone);
    pass(1, gl.TRIANGLES, big + mid + small, faces);
    gl.bindVertexArray(none); pass(3, gl.TRIANGLES, 0, 576);
    gl.depthMask(false); gl.bindVertexArray(drone);
    if (whole && big && mm > 1.45) pass(0, gl.POINTS, 0, big); else if (whole && big && mm > .8) pass(0, gl.POINTS, big, mid); else pass(0, gl.POINTS, big + mid, small);
    gl.bindVertexArray(none);
    const fine = mm > .8 ? 0 : 1; gl.uniform1f(U.fine, fine);
    // on a small drawing the vortex dots sit 2.1 pixels apart along the line, so that each turn reads as a ring
    for (const [part, n] of [[2, 14000 * area], [4, fine ? 8520 * mm : 44000 * area], [5, 11000 * area], [6, 8100 * area * (1 + .7 * fine)]]) pass(part, gl.POINTS, 0, Math.round(n / 8) * 8);
    if (!(calm.matches || paused) || Math.abs(aim[0] - tilt[0]) + Math.abs(aim[1] - tilt[1]) > 1e-4 || (!touch.on && touch[2] > .01)) wake();
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = performance.now(); wake(); }).observe(canvas);
  new ResizeObserver(measure).observe(section); document.fonts.ready.then(measure);
  document.addEventListener('visibilitychange', wake); calm.onchange = wake;
  // over text the drone holds its angle and the air is let go
  const letGo = () => { touch.on = false; wake(); };
  function point(at, x, y, turn, push) {
    if (calm.matches) return;
    if (!at || at.closest('.words,.key')) return letGo();
    const b = canvas.getBoundingClientRect(); aim[0] = (x / innerWidth - .5) * turn; aim[1] = (y / innerHeight - .5) * -.09;
    touch[0] = x - b.left; touch[1] = y - b.top; touch.on = push; wake();
  }
  section.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') point(e.target, e.clientX, e.clientY, .16, 16); });
  section.addEventListener('pointerleave', letGo);
  // A finger does the same as the mouse, and turns the drone further. The page scrolls as usual.
  const finger = e => { const t = e.touches[0]; point(document.elementFromPoint(t.clientX, t.clientY), t.clientX, t.clientY, .5, 30); };
  for (const n of ['touchstart', 'touchmove']) section.addEventListener(n, finger, { passive: true });
  for (const n of ['touchend', 'touchcancel']) section.addEventListener(n, letGo);
  const button = section.querySelector('button');
  if (button) {
    button.hidden = calm.matches;
    button.onclick = () => { paused = !paused; [button.textContent, button.dataset.play] = [button.dataset.play, button.textContent]; last = performance.now(); wake(); };
  }
}
