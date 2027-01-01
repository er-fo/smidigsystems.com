// Draws recorded flights with even dots. The files hold where the drone is and how it leans, 20 times a second; the light, the
// camera, the propellers and the ground are worked out here. All lengths are metres, and z is up.
const blade = `
const float PI=3.14159265, R=.12065;
const vec3 HUB[4]=vec3[4](vec3(.1414,.1414,1.),vec3(.1414,-.1414,-1.),vec3(-.1414,.1414,-1.),vec3(-.1414,-.1414,1.));
const float LEAD[4]=float[4](.55,2.2,-.35,1.15);
const float QS[8]=float[8](.05,.15,.25,.4,.6,.8,.95,1.),CH[8]=float[8](13.,15.,20.,22.,19.,15.,11.,3.),TW[8]=float[8](40.,42.1,28.1,17.7,11.1,7.7,6.,5.6);
float through(float v[8],float q){int i=0;for(int k=1;k<7;k++)if(q>QS[k])i=k;return mix(v[i],v[i+1],smoothstep(0.,1.,(q-QS[i])/(QS[i+1]-QS[i])));}
float chord(float q){return (q>.96?through(CH,.96)*sqrt(max(1.-pow((q-.96)/.04,2.),.02)):through(CH,q))*.001;}
float swept(float q){return .0086-through(CH,q)*.0005+.0032*sin(PI*clamp((q-.12)/.8,0.,1.))-.009*pow(clamp((q-.8)/.2,0.,1.),2.);}
vec3 on(int k,float a,float q,float c){
  float w=radians(through(TW,q)),l=c*chord(q);vec2 u=vec2(cos(a),sin(a)),v=vec2(-u.y,u.x)*HUB[k].z;
  return vec3(HUB[k].xy+u*q*R+v*(l*cos(w)+swept(q)),.0436+l*sin(w)+chord(q)*.045*(1.-4.*c*c)+.0022*q*q);
}`;
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 at;      // a place on the thing
layout(location=1) in vec2 way;     // how its surface faces, the ball folded out to a square
layout(location=2) in float lit;    // how light the spot is
layout(location=3) in float reach;  // how far apart the dots lie when this one is set, in millimetres
layout(location=4) in vec3 side;    // the same as way, for the shape that hides
layout(location=5) in uvec2 which;  // a side of a box, and which piece of it
uniform int part;                   // 0 dots on a thing, 1 what hides, 2 blades, 3 blade faces, 4 their trail, 5 the deck, 6 the ground, 7 dots on boxes, 8 boxes that hide, 9 a road
uniform highp sampler2D sides;      // four for each side of a box: see boxes(). Or the middle of the car's lane, every other metre: see street()
uniform vec3 spot[8];               // the places to go to: from what height to what, and how much of it is done
uniform mat3 turn;uniform vec3 put;uniform float unit;   // where the thing is
uniform mat3 look;uniform vec3 eye;uniform float focal;uniform vec2 size;   // the camera: right, up and ahead; css pixels
uniform float dot_,area,grow,behind,gone,psi,gain;
uniform vec3 lamp[5];uniform float power[5];
uniform vec3 deck;                  // half its length and width, and how high its top lies over its middle
uniform mat3 drone;uniform vec3 from;   // the drone, for its shadow
uniform vec4 grid;                  // course of the lines, how far apart they are, and css pixels between dots
uniform vec4 words[2];               // css pixels that the dots keep clear of
uniform float soft;                 // how far in from the edge the dots thin out
uniform ivec2 rows;                 // lines each way, and steps in a block
uniform float start;                // where along the road its first place is
flat out float job;
${blade}
const vec4 AWAY=vec4(9.,9.,0.,1.);
const vec2 EDGE=vec2(3.75,5.75);     // how far the road reaches to the right and to the left of the middle of the car's lane
uniform vec4 field;                  // the ground beside a road: dots for each css pixel, from how far off they come, where all are there, and where the last are gone
float rnd(float n){n=fract(n*.1031);n*=n+33.33;n*=n+n;return fract(n);}
vec4 seen(vec3 p,float more){
  vec3 q=(p-eye)*look;float z=q.z,far=80.,near=.25;if(z<near)return AWAY;
  return vec4(q.xy*2.*focal/size,((far+near)/(far-near)-2.*far*near/(far-near)/(z+more))*z,z);
}
float shade(vec3 n,vec3 back,float first){
  float e=.05;
  for(int i=0;i<5;i++){float d=max(dot(n,lamp[i]),0.);e+=power[i]*(d+.10*pow(max(dot(n,normalize(lamp[i]+back)),0.),18.)/.10*.35)*(i==0?first:1.);}
  return e;
}
float cover(float l){return clamp(pow(l,1.12)*1.12,0.,.80);}
// how much of the big lamp the drone takes, at a place under it
float shadow(vec3 p){
  vec3 o=(p-from)*drone,d=lamp[0]*drone;if(d.z<.05||o.z>0.)return 0.;
  float t=(.02-o.z)/d.z,soft=.012+.10*t;vec2 q=o.xy+d.xy*t,a=abs(q);
  float b=length(max(a-vec2(.085,.02),0.))-.022;
  vec2 c=vec2(.1414);float h=clamp(dot(a,c)/dot(c,c),0.,1.);b=min(b,length(a-c*h)-.010);b=min(b,length(a-c)-.019);
  float disc=1.-smoothstep(R-soft,R+soft,length(a-c));
  return max(1.-smoothstep(-soft,soft,b),.30*disc);
}
// a place on the road: so far along it, and so far to the left of the middle of the car's lane
vec3 onroad(float s,float y){float k=(s-start)*.5,i=floor(k);vec4 a=texelFetch(sides,ivec2(int(i),0),0),b=texelFetch(sides,ivec2(int(i)+1,0),0),m=mix(a,b,k-i);return vec3(m.xy+vec2(-sin(m.z),cos(m.z))*y,0.);}
vec4 told(int i){int f=int(which.x);return texelFetch(sides,ivec2(f%256*4+i,f/256),0);}
void main(){
  int n=gl_VertexID;float h=rnd(float(n)+.5+float(gl_InstanceID)*37.3),ok=1.;job=0.;vec3 p;gl_PointSize=1.;
  if(part==1){
    vec3 s=turn*side;p=put+turn*(at*unit);float z=max(dot(p-eye,look[2]),.3);
    gl_Position=seen(p+s*grow*z/focal,behind);return;
  }
  if(part==0){
    p=put+turn*(at*unit);
    vec2 f=way/127.;vec3 s=vec3(f,1.-abs(f.x)-abs(f.y));if(s.z<0.)s.xy=(1.-abs(s.yx))*vec2(s.x<0.?-1.:1.,s.y<0.?-1.:1.);
    s=turn*normalize(s);vec3 back=eye-p;float z=dot(-back,look[2]);back=normalize(back);
    float c=dot(s,back),own=pow(floor(lit*.5)/127.,2.),k=focal/z*.001;job=mod(lit,2.);
    float want=clamp(pow(own*1.5,.66)*1.22,.06,.86);
    ok=c<.02?0.:reach*reach*k*k*max(c,.12)/want*cover(own*gain*shade(s,back,1.))/area;
  }else if(part==2){
    int b=gl_InstanceID,k=b/2,i=n;vec2 e=at.xy/65535.;float q=.13+.87*e.x,a=HUB[k].z*psi+LEAD[k]+PI*float(b%2);
    vec3 m=on(k,a,q,e.y-.5),t=on(k,a,q,e.y-.45)-m,l=on(k,a,min(q+.02,1.),e.y-.5)-m;p=put+turn*m;
    vec3 s=turn*normalize(cross(l,t));vec3 back=eye-p;float z=dot(-back,look[2]);back=normalize(back);if(dot(s,back)<0.)s=-s;
    ok=.0019/float(i+1)*pow(focal/z,2.)*max(dot(s,back),.12)*cover(.34*shade(s,back,1.)+(e.y>.84?.34:0.))/area;
  }else if(part==3){
    int k=n/72%8;float a=HUB[k/2].z*psi+LEAD[k/2]+PI*float(k%2);int s=n%72/6,c=n%6;
    p=put+turn*on(k/2,a,.12+.88*float(s+(c==1||c==2||c==4?1:0))/12.,(c==2||c==4||c==5)?.47:-.47);
    float z=max(dot(p-eye,look[2]),.3);p+=look[1]*(c==2||c==4||c==5?1.:-1.)*grow*z/focal*.7;gl_Position=seen(p,behind);return;
  }else if(part==4){
    // where the blades have just been, thinning out
    int b=n%24,k=b/6,i=n/24,m=rows.y;float q=b%3==0?1.:b%3==1?.84:.66,s=(float(i)+1.)/float(m),z=dot(put-eye,look[2]);
    float a=HUB[k].z*(psi-2.6*s)+LEAD[k]+PI*float(b/3%2);
    p=put+turn*vec3(HUB[k].xy+vec2(cos(a),sin(a))*q*R,.0458);
    ok=i<m&&fract(float(i)*q)<q&&rnd(float(b)*7.7+floor(float(i)+.5)+3.)>pow(s,.8)*(q>.9?1.:1.15)&&(q>.9||R*focal/z>34.)?2.:0.;
  }else if(part==5){
    const float TILE=.25;int m=rows.x;vec2 e=(at.xy/65535.+vec2(gl_InstanceID%m,gl_InstanceID/m)-.5*float(m))*TILE;p=put+turn*vec3(e,deck.z);
    vec3 s=turn[2],back=eye-p;float z=dot(-back,look[2]);back=normalize(back);
    // the mark to land on: an H in a ring, with a bare edge round it
    float r=length(e),ring=abs(r-.350)-.030,bar=max(abs(abs(e.y)-.092)-.030,abs(e.x)-.165),mid=max(abs(e.x)-.030,abs(e.y)-.092),g=min(ring,min(bar,mid)),px=z/focal;
    if(g<0.)job=1.;
    float dark=shadow(p),l=job>.5?.58*(1.-.6*dark):.10*shade(s,back,1.-dark)*(1.-.6*dark);
    if(g>0.&&g<max(.012,2.6*px)/max(sqrt(dot(s,back)),.4))l=0.;
    vec2 edge=deck.xy-abs(e);if(abs(min(edge.x,edge.y)-.026)<max(.004,1.*px))l=0.;       // the seam round the plate
    if(abs(e.x)>deck.x-.004||abs(e.y)>deck.y-.004)l=0.;
    ok=dot(s,back)<.02?0.:TILE*TILE/float(n+1)*pow(focal/z,2.)*dot(s,back)*cover(l)/area;
  }else if(part==8){
    vec4 m=told(0),u=told(1),v=told(2);vec2 c=vec2(n==1||n==2||n==4?1.:-1.,n==2||n==4||n==5?1.:-1.);p=m.xyz+u.xyz*c.x+v.xyz*c.y;
    float z=max(dot(p-eye,look[2]),.3);p+=(normalize(u.xyz)*c.x+normalize(v.xyz)*c.y)*grow*z/focal;
    vec3 q=(p-eye)*look;const float far=80.,near=.25;gl_Position=vec4(q.xy*2.*focal/size,((far+near)*q.z-2.*far*near*(1.-behind/max(q.z,near)))/(far-near),q.z);return;   // it may reach behind the camera
  }else if(part==7){
    // one piece of a side. The square of dots is cut in strips, laid end to end, so that a long thin piece takes no more dots than a square one
    vec4 m=told(0),u=told(1),v=told(2),r=told(3);vec2 wide=vec2(length(u.xyz),length(v.xyz));int code=int(u.w),piece=int(which.y);ivec2 many=ivec2(code%32,code/32%32);
    h=rnd(float(n)+.5+float(int(which.x)*7+piece)*37.3);
    float k=float(code/1024),row;vec2 bit=2.*wide/vec2(many),e=fract(at.xy/65535.+vec2(rnd(float(which.x)+.3),rnd(float(piece)*3.1+float(which.x)*1.7+.7)));
    float T=max(bit.x/k,bit.y*k);row=floor(e.y*k);vec2 g=vec2(row+e.x,(e.y*k-row)/k)*T;
    vec2 q=g+bit*vec2(piece%many.x,piece/many.x)-wide;p=m.xyz+u.xyz*(q.x/wide.x)+v.xyz*(q.y/wide.y);
    vec3 s=normalize(cross(u.xyz,v.xyz)),back=eye-p;float z=dot(-back,look[2]);back=normalize(back);float c=dot(s,back),px=z/focal,own=m.w,l;
    if(own>7.){ // the mark on the ground: a ring
      job=1.;float far=length(q)/wide.x;l=abs(far-.86)<.09?.8:v.w>.5&&far<.70*sqrt(spot[int(v.w)-1].z)?.30:0.;
    }else{
      vec2 edge=wide-abs(q);float gap=min(edge.x,edge.y);
      if(own>3.){own-=4.;vec2 t=abs(q-vec2(wide.x*.52,-wide.y*.22))-vec2(.075,.052);float d=max(t.x,t.y);if(d<0.)own=1.1;else if(d<max(.006,1.2*px))own=0.;}
      float deep=max(r.z-dot(p.xy,r.xy),0.),shut=exp(-6.*deep)*mix(.30,1.,smoothstep(.0,.34,r.w-p.z))*mix(.55,1.,smoothstep(0.,.35,p.z));
      l=own*shut*shade(s,back,1.-shadow(p));
      if(v.w>.5){vec3 o=spot[int(v.w)-1];if(o.z>0.&&(p.z-o.x)/(o.y-o.x)+(rnd(float(n)*3.3+float(piece)+float(which.x)*.37)-.5)*.2<o.z*1.2-.1){job=1.;l=max(1.9*l,.52*sqrt(shut)*step(.01,own));}}
      if(gap<max(.0025,.8*px/max(c,.35)))l=0.;
    }
    ok=c<.02||g.x>bit.x||g.y>bit.y?0.:T*T/float(n+1)*pow(focal/z,2.)*c*cover(l)/area;
  }else if(part==9){
    // one piece of the road: a bit of a line, a post at the edge, or a square of the ground beside it. Far away a line keeps enough dots along it to be seen
    int kind=int(which.y);float id=float(which.x),own=rnd(id*3.7+float(kind)*17.1);vec2 e=fract(at.xy/65535.+vec2(own,rnd(id*1.9+float(kind)*5.3+.4)));
    if(kind>4){
      const float T=8.;float r=float(kind-5),y=mod(r,2.)<.5?-EDGE.x-T*(floor(r*.5)+e.y):EDGE.y+T*(floor(r*.5)+e.y);p=onroad(start+T*(id+e.x),y);
      vec3 back=eye-p;float z=dot(-back,look[2]),far=length(back);
      ok=T*T*pow(focal/z,2.)*back.z/far*field.x*smoothstep(field.y,field.z,far)*(1.-smoothstep(field.w*.35,field.w,far))/(float(n)+own);
    }else if(kind>2){
      const float w=.10,T=.35;float k=3.,row=floor(e.y*k);vec2 g=vec2(row+e.x,(e.y*k-row)/k)*T;float s=start+100.*id+40.,y=kind==3?-EDGE.x-1.:EDGE.y+1.;   // the strip stands on end: g.x is up
      p=onroad(s,y);float z=max(dot(p-eye,look[2]),.3);p+=vec3(look[0].xy,0.)*(g.y-w*.5)+vec3(0.,0.,g.x);
      bool band=g.x>.70&&g.x<.95,lamp_=g.x>.71&&g.x<.89&&abs(g.y-w*.5)<.028;
      ok=g.y>w||band&&!lamp_?0.:max(T*T*pow(focal/z,2.)*.62/area,1.05*focal/z/3.2)/(float(n)+own);
    }else{
      float L=3.,w=kind==0?.15:.30,k=kind==0?4.:3.,T=max(L/k,w*k),row=floor(e.y*k);vec2 g=vec2(row+e.x,(e.y*k-row)/k)*T;
      float s=start+(kind==0?12.:3.)*id+g.x,y=kind==0?1.75:kind==1?-1.90:5.40;p=onroad(s,y+g.y-w*.5);
      vec3 back=eye-p;float z=dot(-back,look[2]),far=length(back);vec3 l=onroad(s+.5,y)-onroad(s-.5,y),m=l-look[2]*dot(l,look[2])-(p-eye-look[2]*z)*dot(l,look[2])/z;
      ok=g.x>L||g.y>w?0.:max(T*T*pow(focal/z,2.)*back.z/far*(kind==0?.66:.40)/area,L*length(m)*focal/z/3.4)*(1.-smoothstep(150.,330.,far))/(float(n)+own);
    }
  }else{
    // lines on the ground. Their dots stay where they are; every second one goes when they would sit too close
    int M=rows.y,per=M*6,line=n/per,j=n%per,ax=line%2;line/=2;
    int b=j<M*2?0:(j-M*2)/M+1,i=b==0?j-M:(j-M*2)%M;if(b>0)i=i<M/2?-M+i:i;      // the first block runs from -M to M, the others only outside the one before
    vec2 along=ax==0?grid.xy:vec2(-grid.y,grid.x),across=vec2(-along.y,along.x);
    float cu=dot(eye.xy,along),v=(floor(dot(eye.xy,across)/grid.z)+float(line-rows.x/2))*grid.z,off=v-dot(eye.xy,across),d0=length(vec2(off,eye.z));
    float s0=exp2(floor(log2(grid.w*.7*d0/focal))),s=s0*exp2(float(b)),id=floor(cu/s)+float(i),u=id*s,away=abs(u-cu),l=1.;
    if(b>0&&away<=float(M)*s*.5)l=0.;if(away>float(M)*s)l=0.;
    for(int k=0;k<9;k++){if(mod(id,2.)>.5)break;id*=.5;s*=2.;}
    p=vec3(along*u+across*v,0.);float far=length(vec2(off,u-cu))/(grid.z*float(rows.x)*.5),d=d0*d0+(u-cu)*(u-cu);
    ok=l*s*focal*d0/d/(grid.w*(1.+1.1*smoothstep(.15,.95,far))*(.8+.4*rnd(u*61.7+v*17.3+(ax==0?0.:5.))));if(far>1.)ok=0.;
  }
  vec4 g=ok<1.||h<gone?AWAY:seen(p,0.);if(part==9)g.z=min(g.z,g.w*.9999);
  if(g.x<8.){
    vec2 a=vec2(g.x/g.w*.5+.5,.5-g.y/g.w*.5)*size,b=min(a,size-a);float r=rnd(float(n)*1.7+float(gl_InstanceID)*11.3+2.1);
    if(min(b.x,b.y)<soft*r)g=AWAY;
    for(int i=0;i<2;i++){vec4 w=words[i];vec2 d=max(max(w.xy-a,a-w.zw),0.);if(w.z>w.x&&length(d)<18.*r)g=AWAY;}
  }
  gl_Position=g;
  gl_PointSize=dot_*(part==6||part==4?1.:mix(.6,1.,smoothstep(1.,1.12,ok)))+2.;
}`;
const fragment = `#version 300 es
precision highp float;
uniform highp int part;
flat in float job;
out vec4 color;
void main(){
  if(part==1||part==3||part==8){color=vec4(.0275,.0275,.0275,1.);return;}
  float w=fwidth(gl_PointCoord.x),a=clamp((.5-length(gl_PointCoord-.5))/w-.5,0.,1.);
  if(a<.02)discard;
  color=vec4(mix(vec3(1.),vec3(.459,1.,.729),job),a);
}`;

// --- small sums ---
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => a.map(v => v / Math.hypot(...a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ease = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// a turn is kept as three columns, one after another
const course = a => [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const rolled = a => [Math.cos(a), 0, -Math.sin(a), 0, 1, 0, Math.sin(a), 0, Math.cos(a)];
const moved = (m, v) => [0, 1, 2].map(i => m[i] * v[0] + m[3 + i] * v[1] + m[6 + i] * v[2]);
const both = (m, n) => [0, 3, 6].flatMap(i => moved(m, n.slice(i, i + 3)));
const leaning = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)];
/** evens out a row of numbers or places over so many of them */
function calm(row, wide) {
  const n = Math.ceil(wide * 3), w = Array.from({ length: 2 * n + 1 }, (_, i) => Math.exp(-.5 * ((i - n) / wide) ** 2)), sum = w.reduce((a, b) => a + b);
  return row.map((_, i) => w.reduce((o, k, j) => add(o, row[Math.min(row.length - 1, Math.max(0, i + j - n))], k / sum), row[0].map(() => 0)));
}

// --- files ---
/** a smooth way through places 2 mm apart, `wide` numbers for each moment, and the turn between two moments */
const smooth = (a, wide, i, n, k, u) => smoothly(a, wide, i, n, k, u, 3).map(v => v * .002);
function smoothly(a, wide, i, n, k, u, many) {
  const row = k => Array.from({ length: many }, (_, j) => a[k * wide + i + j]), p1 = row(k), p2 = row(k + 1), p0 = k ? row(k - 1) : add(p1, add(p2, p1, -1), -1), p3 = k < n - 2 ? row(k + 2) : add(p2, add(p2, p1, -1));
  return p1.map((_, j) => p1[j] + .5 * u * (p2[j] - p0[j] + u * (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j] + u * (3 * (p1[j] - p2[j]) + p3[j] - p0[j]))));
}
const tilt = (a, wide, k, u) => leaning(unit([3, 4, 5, 6].map(i => a[k * wide + i] * (1 - u) + a[(k + 1) * wide + i] * u)));
/** a flight with a moving deck: where everything is at any moment */
function flight(bytes) {
  const [n, rate, long, wide, high] = new Float32Array(bytes, 0, 8), a = new Int16Array(bytes, 32);
  return {
    lasts: (n - 1) / rate, rate, long, wide, high, count: n,
    at(t) {
      const x = Math.min(Math.max(t * rate, 0), n - 1), k = Math.min(Math.floor(x), n - 2), u = x - k;
      let turn = a[(k + 1) * 11 + 10] - a[k * 11 + 10]; const full = 2e4 * Math.PI; turn -= Math.round(turn / full) * full;
      return { p: smooth(a, 11, 0, n, k, u), turn: tilt(a, 11, k, u), deck: smooth(a, 11, 7, n, k, u), way: (a[k * 11 + 10] + turn * u) / 1e4 };
    },
  };
}

/** a flight behind a car on a road. The road follows from three numbers. Where the car is along it and across it is kept, and the drone as seen from there */
function drive(bytes) {
  const [n, rate, speed, swing, long, gone] = new Float32Array(bytes, 0, 8), a = new Int16Array(bytes, 32), way = s => swing * Math.sin(2 * Math.PI * (s / long + gone)), BIT = 2, start = -96, lasts = (n - 1) / rate;
  // the middle of the lane, every other metre, from behind the car to far ahead of where it stops
  const line = [[0, 0, way(start), 0]]; while (start + line.length * BIT < lasts * speed + 400) { const [x, y] = line.at(-1), h = way(start + (line.length - .5) * BIT); line.push([x + Math.cos(h) * BIT, y + Math.sin(h) * BIT, way(start + line.length * BIT), 0]); }
  /** a place so far along the road and so far to the left of the lane */
  const on = (s, y = 0) => { const k = (s - start) / BIT, i = Math.floor(k), [u, v, h] = line[i].map((v, j) => v + (line[i + 1][j] - v) * (k - i)); return [u - Math.sin(h) * y, v + Math.cos(h) * y, 0]; };
  const when = t => { const x = Math.min(Math.max(t * rate, 0), n - 1), k = Math.min(Math.floor(x), n - 2); return [x, k, x - k]; };
  /** how far along the road the car is, and how far to the left of its first lane */
  const car = t => { const [x, k, u] = when(t), c = smoothly(a, 9, 7, n, k, u, 2); return [x / rate * speed + c[0] * .004, c[1] * .002]; };
  /** the car's course: along the road, and across it while it changes lane */
  const points = t => { const e = .1, b = Math.max(0, t - e), [s, y] = car(b), [s2, y2] = car(Math.min(lasts, b + 2 * e)); return way(car(t)[0]) + Math.atan((y2 - y) / (s2 - s)); };
  return {
    lasts, rate, count: n, way, line, start, on, car,
    at(t) {
      const [, k, u] = when(t), [s, y] = car(t), b = Math.min(Math.max(t, .1), lasts - .1), deck = on(s, y), turn = course(way(s)), off = smooth(a, 9, 0, n, k, u);
      return { far: s, aside: y, off, deck, course: points(t), bend: (points(b + .1) - points(b - .1)) / (car(b + .1)[0] - car(b - .1)[0]), p: add(deck, moved(turn, off)), turn: both(turn, tilt(a, 9, k, u)) };
    },
  };
}

/** a flight in a room where all but the drone stands still */
function room(bytes) {
  const [n, rate, boxes, marks] = new Float32Array(bytes, 0, 4), a = new Int16Array(bytes, 32, n * 7), rest = new Float32Array(bytes, 32 + Math.ceil(n * 14 / 4) * 4), cut = (from, many, m) => Array.from({ length: many }, (_, i) => Array.from(rest.subarray(from + i * m, from + i * m + m)));
  return {
    lasts: (n - 1) / rate, rate, count: n, boxes: cut(0, boxes, 6), marks: cut(boxes * 6, marks, 5),
    at(t) { const x = Math.min(Math.max(t * rate, 0), n - 1), k = Math.min(Math.floor(x), n - 2); return { p: smooth(a, 7, 0, n, k, x - k), turn: tilt(a, 7, k, x - k) }; },
  };
}

// --- the brush: one canvas that nobody sees, and what it draws is copied to the scene that moves ---
const LAMPS = [[125, 42, 1.30], [-150, 10, .10], [25, 22, .62], [-60, 70, .22], [180, -45, .03]];     // where they are, seen along the camera, and how strong
export function brush() {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: true, powerPreference: 'high-performance' });
  if (!gl) throw Error('no WebGL');
  const program = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  }
  gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const U = {}; for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(program, i); U[name.replace('[0]', '')] = gl.getUniformLocation(program, name); }
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(.0275, .0275, .0275, 1);
  const none = gl.createVertexArray(); gl.vertexAttribI4ui(5, 0, 0, 0, 0);
  const fill = (kind, data) => { gl.bindBuffer(kind, gl.createBuffer()); gl.bufferData(kind, data, gl.STATIC_DRAW); };
  const feed = (i, many, type, data) => { fill(gl.ARRAY_BUFFER, data); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, many, type, false, 0, 0); };
  /** a thing from a file: its dots, and the shape that hides what is behind it */
  function thing(bytes) {
    const [n, v, f, step] = new Uint32Array(bytes, 0, 4), knots = new Float32Array(bytes, 16, 64), reach = new Float32Array(n), up = x => Math.ceil(x / 4) * 4; let o = 272;
    const next = (Kind, many) => { const a = new Kind(bytes, o, many); o += up(a.byteLength); return a; };
    const at = next(Int16Array, n * 3), way = next(Int8Array, n * 2), lit = next(Uint8Array, n), corners = next(Int16Array, v * 3), faces = next(Uint16Array, f * 3), where = Array.from(knots, (_, k) => Math.round((n - 1) ** (k / 63)));
    for (let k = 0; k < 63; k++) for (let i = where[k]; i <= where[k + 1]; i++) reach[i] = where[k + 1] > where[k] ? knots[k] + (knots[k + 1] - knots[k]) * (i - where[k]) / (where[k + 1] - where[k]) : knots[k];
    reach[0] = knots[0];
    const side = new Float32Array(v * 3);
    for (let i = 0; i < f * 3; i += 3) {
      const [a, b, c] = [0, 1, 2].map(j => Array.from(corners.subarray(faces[i + j] * 3, faces[i + j] * 3 + 3))), s = cross(add(b, a, -1), add(c, a, -1));
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) side[faces[i + j] * 3 + k] += s[k];
    }
    for (let i = 0; i < v * 3; i += 3) { const l = Math.hypot(side[i], side[i + 1], side[i + 2]) || 1; for (let k = 0; k < 3; k++) side[i + k] /= l; }
    const dots = gl.createVertexArray(); gl.bindVertexArray(dots); feed(0, 3, gl.SHORT, at); feed(1, 2, gl.BYTE, way); feed(2, 1, gl.UNSIGNED_BYTE, lit); feed(3, 1, gl.FLOAT, reach);
    const hull = gl.createVertexArray(); gl.bindVertexArray(hull); feed(0, 3, gl.SHORT, corners); feed(4, 3, gl.FLOAT, side); fill(gl.ELEMENT_ARRAY_BUFFER, faces); gl.bindVertexArray(null);
    return { dots, hull, n, f: f * 3, unit: step * 1e-9 };
  }
  const set = (t, turn, put) => { gl.uniformMatrix3fv(U.turn, false, turn); gl.uniform3fv(U.put, put); if (t) gl.uniform1f(U.unit, t.unit); };
  const as = (part, grow = 0, behind = 0) => { gl.uniform1i(U.part, part); gl.uniform1f(U.grow, grow); gl.uniform1f(U.behind, behind); };
  /** dots for flat things: a square to lay edge to edge, and a blade */
  function even(bytes) {
    const at = (from, n) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); feed(0, 2, gl.UNSIGNED_SHORT, new Uint16Array(bytes, from * 4, n * 2)); gl.bindVertexArray(null); return v; };
    const square = at(0, 4096), box = gl.createVertexArray(), side = gl.createVertexArray(); gl.bindVertexArray(box); feed(0, 2, gl.UNSIGNED_SHORT, new Uint16Array(bytes, 0, 8192));
    for (const v of [box, side]) { gl.bindVertexArray(v); gl.enableVertexAttribArray(5); gl.vertexAttribDivisor(5, 1); } gl.bindVertexArray(null);
    return { square, box, side, blade: at(4096, 640) };
  }
  /** boxes: { at: middle, size, turn: course, own: how light it is, layer, out, front, roof, mark, label, sides }. The way `out` of a rack, how far out its
      front is and where the next level is tell how much light gets in. `ring` makes a mark on the ground of it instead */
  function boxes(list) {
    const rows = [], keep = [];
    for (const b of list) {
      const turn = b.lean || course(b.turn || 0), h = b.size.map(v => v / 2);
      for (const i of b.ring ? [2] : [0, 1, 2]) for (const s of b.ring ? [1] : [1, -1]) {
        if (b.sides && !b.sides.includes('xyz'[i] + (s > 0 ? '+' : '-'))) continue;
        let j = (i + 1) % 3, k = (i + 2) % 3, a = [0, 0, 0], c = [0, 0, 0], sign = s; const n = [0, 0, 0]; n[i] = s;
        if (h[j] < h[k] || (i === 1 && b.label)) { [j, k] = [k, j]; sign = -s; }
        a[j] = h[j] * sign; c[k] = h[k]; if (i === 1 && b.label) { j = 0; k = 2; a = [-h[0] * s, 0, 0]; c = [0, 0, h[2]]; }
        const L = 2 * h[j], H = 2 * h[k], nv = Math.max(1, Math.ceil(H / .6)), strip = H / nv, nu = Math.max(1, Math.ceil(L / Math.max(.6, Math.min(6 * strip, 1.2)))), bit = L / nu, cut = Math.max(1, Math.round(Math.sqrt(bit / strip)));
        const middle = add(b.at, moved(turn, n.map((v, q) => v * h[q]))), out = b.out || [0, 0];
        rows.push(...middle, b.ring ? 8 : (b.own ?? .4) + (b.label && i === 1 ? 4 : 0), ...moved(turn, a), nu + 32 * nv + 1024 * cut, ...moved(turn, c), b.mark ? b.mark : 0, ...out, b.front ?? 0, b.roof ?? 99);
        const u = moved(turn, a), v = moved(turn, c), own = b.ring ? 1 : b.own ?? .4, pieces = Array.from({ length: nu * nv }, (_, q) => {
          const x = (q % nu + .5) / nu * 2 - 1, y = (Math.floor(q / nu) + .5) / nv * 2 - 1, patch = b.label && i === 1 && Math.abs(x - .52) * h[j] < bit / 2 + .09 && Math.abs(y + .22) * h[k] < strip / 2 + .07;
          return [...middle.map((m, w) => m + u[w] * x + v[w] * y), patch ? Math.max(own, 1.1) : own];
        }).flat();
        keep.push({ middle, n: moved(turn, n), r: Math.hypot(h[j], h[k]), pieces, small: Math.hypot(bit, strip) / 2, T: Math.max(bit / cut, strip * cut), layer: b.layer || 0, ring: b.ring, mark: b.mark || 0 });
      }
    }
    const high = Math.ceil(keep.length / 256), all = new Float32Array(high * 4096); all.set(rows);
    const texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, high, 0, gl.RGBA, gl.FLOAT, all); for (const k of ['MIN', 'MAG']) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}_FILTER`], gl.NEAREST);
    const layers = 1 + Math.max(...keep.map(f => f.layer)), names = gl.createBuffer();
    return { texture, keep, layers, names };
  }
  /** those sides that can be seen, layer by layer, and their pieces in groups by how many dots they need at most: near, turned towards us and well lit takes many */
  function visible(o, cam, W, H, area, lamps, spots) {
    const groups = Array.from({ length: o.layers }, () => Array.from({ length: 15 }, () => [])), hull = Array.from({ length: o.layers }, () => []), half = Math.hypot(W, H) / 2 / cam.focal;
    const [ex, ey, ez] = cam.eye, [ax, ay, az] = cam.ahead;
    /** how deep a ball lies before the camera, or 0 when it is out of the picture */
    const depth = (x, y, z, r) => { const deep = x * ax + y * ay + z * az; if (deep < .25 - r) return 0; const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - deep * deep)); return off - r * 1.5 > half * Math.max(deep, 0) + r * half ? 0 : Math.max(.3, deep - r); };
    for (let i = 0; i < o.keep.length; i++) {
      const f = o.keep[i], [nx, ny, nz] = f.n, m = f.middle, c = (ex - m[0]) * nx + (ey - m[1]) * ny + (ez - m[2]) * nz; if (c <= .004 || !depth(m[0] - ex, m[1] - ey, m[2] - ez, f.r)) continue;
      if (!f.ring) hull[f.layer].push(i, 0);
      let plain = .05; for (const { to, power } of lamps) plain += power * Math.max(0, nx * to[0] + ny * to[1] + nz * to[2]);
      const done = spots?.[f.mark - 1]?.[2] > 0, most = f.T * f.T * cam.focal ** 2 / area, q = f.pieces;
      for (let k = 0; k < q.length; k += 4) {
        const x = q[k] - ex, y = q[k + 1] - ey, z = q[k + 2] - ez, near = depth(x, y, z, f.small); if (!near) continue;
        const far = Math.sqrt(x * x + y * y + z * z); let l = plain;
        for (const { to, power } of lamps) { const hx = to[0] - x / far, hy = to[1] - y / far, hz = to[2] - z / far, g = (nx * hx + ny * hy + nz * hz) / Math.sqrt(hx * hx + hy * hy + hz * hz) + .08; if (g > .7) l += .35 * power * Math.min(1, g) ** 18; }
        l *= q[k + 3]; if (done) l = Math.max(1.9 * l, .52);
        const n = most / near / near * Math.min(1, c / Math.max(.3, far - f.small)) * Math.min(.8, 1.12 * l ** 1.12);
        if (n >= 1) groups[f.layer][Math.min(14, Math.max(0, Math.ceil(2 * Math.log2(n / 32))))].push(i, k / 4);
      }
    }
    return { groups, hull };
  }
  /** a road for the picture: its middle line, for the shader to read */
  function street({ line, start }) {
    const all = new Float32Array(4096), texture = gl.createTexture(); all.set(line.flat()); gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, 1, 0, gl.RGBA, gl.FLOAT, all);
    for (const k of ['MIN', 'MAG']) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${k}_FILTER`], gl.NEAREST);
    return { texture, line, start, names: gl.createBuffer() };
  }
  /** the pieces of the road that can be seen, in groups by how many dots they need at most. Kinds: 0 the line between the lanes, 1 and 2 the lines at the edges, 3 and 4 posts, from 5 on the ground beside the road, right and left in turn */
  function pieces({ line, start }, cam, W, H, area, field) {
    const groups = Array.from({ length: 15 }, () => []), wide = Math.hypot(W, H) / 2 / cam.focal, end = (line.length - 2) * 2, { eye, ahead, focal } = cam;
    const look = (kind, step, long, first, y, small, reach, need) => {
      for (let i = 0, s = first; s + long < end; i++, s += step) {
        const [x0, y0, h] = line[Math.floor((s + long / 2) / 2)], x = x0 - Math.sin(h) * y - eye[0], v = y0 + Math.cos(h) * y - eye[1], far = Math.hypot(x, v, eye[2]); if (far - small > reach) continue;
        const deep = x * ahead[0] + v * ahead[1] - eye[2] * ahead[2]; if (deep < -small || Math.sqrt(Math.max(0, far * far - deep * deep)) - 1.6 * small > wide * (Math.max(deep, 0) + small)) continue;
        const n = need(Math.max(.6, deep - small), Math.max(eye[2], far - small)); if (n > .02) groups[Math.min(14, Math.max(0, Math.ceil(2 * Math.log2(n / 32))))].push(i, kind);
      }
    };
    for (const [kind, step, y, T] of [[0, 12, 1.75, .75], [1, 3, -1.9, 1], [2, 3, 5.4, 1]]) look(kind, step, 3, 0, y, 1.8, 330, (z, far) => Math.max(T * T * (focal / z) ** 2 * Math.min(1, eye[2] / far) * .66 / area, 3 * focal / z / 3.4));
    for (const [kind, y] of [[3, -4.75], [4, 6.75]]) look(kind, 100, 0, 40, y, 1.2, 330, z => Math.max(.1225 * (focal / z) ** 2 * .62 / area, 1.05 * focal / z / 3.2));
    for (let r = 0; r < 26; r++) look(5 + r, 8, 8, 0, r % 2 ? 5.75 + 8 * ((r >> 1) + .5) : -3.75 - 8 * ((r >> 1) + .5), 5.7, field[3], (z, far) => 64 * (focal / z) ** 2 * Math.min(1, eye[2] / far) * field[0]);
    return groups;
  }
  const laid = (part, which, n, times) => { gl.bindVertexArray(which); gl.uniform1i(U.part, part); gl.drawArraysInstanced(gl.POINTS, 0, n, times); };
  const free = (part, mode, n) => { gl.bindVertexArray(none); gl.uniform1i(U.part, part); gl.drawArrays(mode, 0, n); };
  /** one picture. s: { drone, and maybe car and wheels: things with turn and put, and size when the car's top is a deck to land on; or boxes, as boxes() gave them, and spots; or a road, from street(), and field: how close the dots beside it lie and how far from the camera they come, are all there, and are gone; lamps; cam; psi; gone; W, H, dpr } */
  function draw(s) {
    const { W, H, dpr, cam } = s, w = Math.round(W * dpr), h = Math.round(H * dpr); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const dotted = Math.max(1.25, Math.min(1.7, .95 + H / 1100)), gap = Math.max(5.2, Math.min(8.5, 3.6 + H / 170)), yaw = Math.atan2(cam.ahead[1], cam.ahead[0]);
    gl.viewport(0, 0, w, h); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(U.look, false, [...cam.right, ...cam.up, ...cam.ahead]); gl.uniform3fv(U.eye, cam.eye); gl.uniform1f(U.focal, cam.focal); gl.uniform2f(U.size, W, H);
    gl.uniform1f(U.dot_, dotted * dpr); gl.uniform1f(U.area, Math.PI * dotted * dotted / 4); gl.uniform1f(U.gone, s.gone); gl.uniform1f(U.psi, s.psi);
    const lamps = (s.lamps || LAMPS).map(([a, e, power]) => { a = a * Math.PI / 180 + yaw; e *= Math.PI / 180; return { to: [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], power }; }); gl.uniform3fv(U.lamp, lamps.flatMap(l => l.to)); gl.uniform1fv(U.power, lamps.map(l => l.power));
    gl.uniformMatrix3fv(U.drone, false, s.drone.turn); gl.uniform3fv(U.from, s.drone.put); if (s.size) gl.uniform3fv(U.deck, s.size);
    const words = [...(s.words || []).flat()]; while (words.length < 8) words.push(1, 1, 0, 0);
    gl.uniform4fv(U.words, words.slice(0, 8)); gl.uniform1f(U.soft, s.soft || 0);
    const hide = (o, grow, behind) => { set(o.thing, o.turn, o.put); as(1, grow, behind); gl.bindVertexArray(o.thing.hull); gl.drawElements(gl.TRIANGLES, o.thing.f, gl.UNSIGNED_SHORT, 0); };
    const spin = (grow, behind) => { set(null, s.drone.turn, s.drone.put); as(3, grow, behind); free(3, gl.TRIANGLES, 576); };
    const dots = (o, gain) => { set(o.thing, o.turn, o.put); as(0); gl.uniform1f(U.gain, gain); gl.bindVertexArray(o.thing.dots); gl.drawArrays(gl.POINTS, 0, o.thing.n); };
    const things = s.car ? [...s.wheels, s.car] : [], only = work => { gl.depthMask(true); gl.colorMask(false, false, false, false); work(); gl.colorMask(true, true, true, true); gl.depthMask(false); };
    const seen = s.boxes && visible(s.boxes, cam, W, H, Math.PI * dotted * dotted / 4, lamps, s.spots), marked = (vao, part, list, n, grow, behind) => {
      if (!list.length) return; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, (s.boxes || s.road).names); gl.bufferData(gl.ARRAY_BUFFER, new Uint16Array(list), gl.STREAM_DRAW); gl.vertexAttribIPointer(5, 2, gl.UNSIGNED_SHORT, 0, 0);
      as(part, grow, behind); gl.drawArraysInstanced(part === 8 ? gl.TRIANGLES : gl.POINTS, 0, n, list.length / 2);
    };
    if (seen) { gl.bindTexture(gl.TEXTURE_2D, s.boxes.texture); gl.uniform3fv(U.spot, Array.from({ length: 24 }, (_, i) => s.spots?.[Math.floor(i / 3)]?.[i % 3] ?? 0)); marked(s.even.side, 8, seen.hull.flat(), 6, 0, .004); }
    const layer = i => { seen.groups[i].forEach((g, k) => marked(s.even.box, 7, g, Math.round(32 * 2 ** (k / 2)))); only(() => marked(s.even.side, 8, seen.hull[i], 6, 2.2, 0)); };
    // first everything that hides, then the dots, the nearest thing first. After each thing its shape is widened, so that a dark edge runs round it
    hide(s.drone, 0, .0012); spin(0, .0012); things.forEach(o => hide(o, 0, .004));
    gl.depthMask(false); for (let i = 0; i < (s.front || 0); i++) layer(i);
    dots(s.drone, s.gain || 1.7);
    const k = cam.focal / Math.max(.5, dot(add(s.drone.put, cam.eye, -1), cam.ahead)), arc = Math.max(2, Math.round(2.6 * .12065 * k / (dotted * 2.1)));
    set(null, s.drone.turn, s.drone.put); as(2); laid(2, s.even.blade, 640, 8);
    gl.uniform2i(U.rows, 0, arc); free(4, gl.POINTS, 24 * arc);
    only(() => { hide(s.drone, s.edge || 3.2, 0); spin((s.edge || 3.2) * .75, 0); });
    if (seen) for (let i = s.front || 0; i < s.boxes.layers; i++) layer(i);
    if (s.car) {
    s.wheels.forEach(o => dots(o, 1)); only(() => s.wheels.forEach(o => hide(o, 2., .02)));
    dots(s.car, 1); if (s.size) { set(null, s.car.turn, s.car.put); as(5); const m = Math.ceil(Math.max(...s.size) / .125); gl.uniform2i(U.rows, m, 0); const near = cam.focal / Math.max(.6, dot(add(s.car.put, cam.eye, -1), cam.ahead) - .9); laid(5, s.even.square, Math.min(4096, Math.ceil(.0625 * near * near * .7 / (Math.PI * dotted * dotted / 4))), m * m); }
    only(() => things.forEach(o => hide(o, 3.2, 0)));
    }
    if (s.road) {
      const field = s.field; gl.uniform4fv(U.field, field); gl.uniform1f(U.start, s.road.start); gl.bindTexture(gl.TEXTURE_2D, s.road.texture);
      pieces(s.road, cam, W, H, Math.PI * dotted * dotted / 4, field).forEach((g, k) => marked(s.even.box, 9, g, Math.min(4096, Math.round(32 * 2 ** (k / 2))))); gl.depthMask(true); return;
    }
    const lines = 26, M = Math.ceil(cam.focal / gap * 1.5 / 2) * 2; gl.uniform2i(U.rows, lines, M); gl.uniform4f(U.grid, Math.cos(s.lines), Math.sin(s.lines), 2, gap); as(6); free(6, gl.POINTS, lines * 2 * M * 6);
    gl.depthMask(true);
  }
  const kept = {}, read = { 'jamn.bin': even, 'landar.bin': flight, 'fordon.bin': drive, 'lagerrundan.bin': room, 'hinder.bin': room };
  const load = name => kept[name] ||= fetch(new URL('dots/' + name, import.meta.url)).then(r => { if (!r.ok) throw Error(name + ' ' + r.status); return r.arrayBuffer(); }).then(read[name] || thing);
  return { canvas, gl, load, draw, boxes, street };
}

// --- the jobs. shown: from when to when a tile shows the flight, still: the moment it shows when it stands still, both in seconds, or from the end if below nought ---
const WHEEL = .185, HALF = .062, DOWN = .56;     // a wheel's radius and half its width, and how far under the deck's middle the ground is: see carrier.py
const POSTS = [[112, 36, 1.45], [-150, 12, .12], [30, 20, .40], [-60, 70, .24], [180, -45, .03]];
const ROAD = [[125, 42, 1.30], [-105, 18, .90], [25, 22, .62], [-60, 70, .22], [180, -45, .03]];     // more from the right, since the camera sees that side of the car
const AISLE = [[118, 50, 1.05], [-118, 50, .80], [20, 15, .34], [-60, 70, .20], [180, -45, .03]];     // lamps on both sides above
export const jobs = {
  landar: {
    files: ['landar.bin', 'jamn.bin', 'drone-runt.bin', 'vagn.bin', 'hjul.bin'], shown: [-7.6], still: -1.2,
    ready([go, even, drone, car, wheel]) {
      const hx = go.long / 2, hy = go.wide / 2, start = go.at(0).deck;
      const feet = [1, -1].flatMap(a => [1, -1].map(b => [a * (hx - WHEEL - .028), b * (hy - HALF - .006), WHEEL - DOWN]));
      return {
        go,
        at(t) {
          const s = go.at(t), turn = course(s.way), far = Math.hypot(s.deck[0] - start[0], s.deck[1] - start[1]);
          return { even, drone: { thing: drone, turn: s.turn, put: s.p }, car: { thing: car, turn, put: s.deck }, wheels: feet.map((o, i) => ({ thing: wheel, turn: both(turn, rolled(far / WHEEL + i * 1.7)), put: add(s.deck, moved(turn, o)) })), size: [hx, hy, .1], lines: s.way };
        },
        /** the camera goes with the vehicle, on the side of it that the drone doesn't come from, and moves in as the two meet */
        camera(W, H) {
          const all = Array.from({ length: go.count }, (_, k) => go.at(k / go.rate)), end = go.lasts, wide = W / H, focal = 1.866 * Math.min(H, W / 1.25);
          const title = Math.min(130, .8 * Math.max(0, H - W)), room = (H - title) * .47;      // on an upright screen both keep under the title
          const mean = all.filter((_, k) => { const t = end - k / go.rate; return t > 2 && t < 8; }).reduce((o, s) => add(o, unit([s.p[0] - s.deck[0], s.p[1] - s.deck[1], 0])), [0, 0, 0]);
          const from = Math.atan2(mean[1], mean[0]) + Math.PI, way = all.at(-1).way, side = Math.cos(from + .55 - way) > Math.cos(from - .55 - way) ? 1 : -1;
          const row = all.map((s, k) => {
            const left = end - k / go.rate, near = 1 - ease(.3, 5, left), a = from + side * (.42 + .30 * near), e = .40 + .10 * near, back = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], ahead = back.map(v => -v), right = unit(cross(ahead, [0, 0, 1])), up = cross(right, ahead);
            const rel = add(s.p, s.deck, -1), part = Math.min(1, 3.2 / Math.hypot(...rel)), at = w => add(rel.map(v => v * w * part), [0, 0, .06 * near]), car = [[0, 0, -.16 + .2 * near], .86 - .62 * near];
            const fits = ([p, r], aim, D) => { const q = add(p, aim, -1), m = focal / (D - dot(q, back)); return Math.abs(dot(q, right) * m) + r * m < W * .47 && Math.abs(dot(q, up) * m) + r * m * .8 < room; };
            // near enough to see it well. When the drone is too far off to fit, the vehicle stays in the picture and the drone flies into it
            let D = 2.3, w = .46 - .10 * near; while (D < 6.4 && !(fits([rel, .30], at(w), D) && fits(car, at(w), D))) D += .1;
            while (w > 0 && !fits(car, at(w), D)) w -= .02;
            const aim = at(w);
            return [a, e, D, ...aim];
          });
          const steady = calm(row, go.rate * .8);
          return (t, [round, over] = [0, 0]) => {
            const x = Math.min(Math.max(t * go.rate, 0), go.count - 1), k = Math.min(Math.floor(x), go.count - 2), v = steady[k].map((v, i) => v + (steady[k + 1][i] - v) * (x - k)), a = v[0] + round, e = v[1] + over, s = go.at(t).deck;
            const back = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)], ahead = back.map(v => -v), right = unit(cross(ahead, [0, 0, 1])), up = cross(right, ahead); return { eye: add(add(add(s, v.slice(3)), back, v[2]), up, title / 2 * v[2] / focal), ahead, right, up, focal };
          };
        },
      };
    },
  },
};
/** a row of numbers below 1 that is the same at every visit */
function luck(n) { return () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** where the camera is and what it looks at, for a drone that is among things that stand still */
function eyed(eye, at, focal, [round, over] = [0, 0]) {
  let back = add(eye, at, -1); const far = Math.hypot(...back), a = Math.atan2(back[1], back[0]) + round, e = Math.asin(back[2] / far) + over;
  back = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)]; const ahead = back.map(v => -v), right = unit(cross(ahead, [0, 0, 1])); return { eye: add(at, back, far), ahead, right, up: cross(right, ahead), focal };
}
const along = (rows, x) => { x = Math.min(Math.max(x, 0), rows.length - 1); const k = Math.min(Math.floor(x), rows.length - 2); return rows[k].map((v, i) => v + (rows[k + 1][i] - v) * (x - k)); };

const BAY = 1.2, LEVELS = [0, 1.2, 2.32];               // a bay's width, and how high the pallets stand
/** what stands in a rack: posts, beams and loaded pallets. Nothing reaches outside the box that the drone flew past */
function rack([x, y, , long, deep, high], out, marks, pick) {
  const list = [], bays = Math.floor((long - .08) / BAY), first = x - bays * BAY / 2, face = out * y + deep / 2, common = { out: [0, out], front: face };
  const put = (cx, d, cz, sx, sy, sz, more) => list.push({ at: [cx, y + out * (deep / 2 - d), cz], size: [sx, sy, sz], ...common, ...more });
  for (let k = 0; k <= bays; k++) for (const d of [.04, deep - .04]) put(first + k * BAY, d, high / 2, .075, .075, high, { own: .62, sides: 'x-y+y-x+z+' });
  for (let k = 0; k < bays; k++) for (const z of LEVELS.slice(1)) for (const d of [.03, deep - .03]) put(first + (k + .5) * BAY, d, z - .06, BAY - .08, .05, .115, { own: 1.05, sides: 'y+y-z+z-' });
  for (const k of [0, bays]) for (let i = 0; i < 4; i++) {      // what holds the front and back posts of the ends together
    const z = .28 + i * .9; put(first + k * BAY, deep / 2, z, .03, deep - .12, .045, { own: .5, sides: 'x+x-z+' });
    if (i < 3) { const run = deep - .12, rise = .9, l = Math.hypot(run, rise), c = run / l * (i % 2 ? 1 : -1), s = rise / l; list.push({ at: [first + k * BAY, y, z + .45], size: [.03, l - .05, .04], lean: [1, 0, 0, 0, c, s, 0, -s, c], own: .5, sides: 'x+x-z+z-' }); }
  }
  for (let k = 0; k < bays; k++) LEVELS.forEach((z, i) => {
    const cx = first + (k + .5) * BAY, mark = 1 + marks.findIndex(m => Math.abs(m[0] - cx) < BAY / 2 && m[2] > z && m[2] < (LEVELS[i + 1] ?? high)), roof = LEVELS[i + 1] ? LEVELS[i + 1] - .12 : 99, kind = pick(), tall = Math.min(LEVELS[i + 1] ? .9 : high - z, .9), turn = (pick() - .5) * .03;
    if (kind > .93 && !mark) return;                            // an empty place here and there
    const load = (dx, dz, sx, sz, more) => { const c = Math.cos(turn), s = Math.sin(turn); put(cx + dx * c, .47 - out * dx * s, z + dz + sz / 2, sx, .8, sz, { layer: 1, roof, mark, turn, ...more }); }, tone = .30 + .34 * pick();
    load(0, .10, 1, .04, { own: .55 }); load(0, 0, 1, .022, { own: .45 }); for (const dx of [-.44, 0, .44]) load(dx, .022, .12, .078, { own: .45 });
    if (kind < .22) { load(0, .144, .98, tall - .2 - .12 * pick(), { own: .62, label: true }); return; }        // one wrapped block
    const across = kind < .62 ? 2 : 3, rows = across === 2 ? 2 : 3, most = (tall - .2) / rows, full = pick() < .72;
    for (let r = 0; r < rows; r++) for (let c = 0; c < across; c++) {
      if (r === rows - 1 && !full && c >= 1 + Math.floor(pick() * (across - 1))) continue;
      const wide = .98 / across; load(-.49 + wide * (c + .5), .144 + r * most, wide - .008, most - .006, { own: tone * (.8 + .4 * pick()), label: across === 2 && pick() < .6 });
    }
  });
  return list;
}
Object.assign(jobs, {
  lagerrundan: {
    files: ['lagerrundan.bin', 'jamn.bin', 'drone-runt.bin'], shown: [1, 15.4], still: 14, whole: true,
    ready([go, even, drone], boxes) {
      const pick = luck(11), inside = (m, b) => Math.abs(m[1] - b[1]) < b[4] / 2 + 1.6 && Math.abs(m[0] - b[0]) < b[3] / 2;
      // of the two racks at an aisle, a place belongs to the one that the drone stands nearer
      const near = go.marks.map(m => go.boxes.reduce((a, b, i) => Math.abs(m[1] - b[1]) < Math.abs(m[1] - go.boxes[a][1]) ? i : a, 0));
      const list = go.boxes.flatMap((b, i) => { const by = go.marks.filter(m => inside(m, b)), own = go.marks.map((m, k) => near[k] === i ? m : [1e9, 0, 0]); return rack(b, Math.sign(by.reduce((o, m) => o + m[1] - b[1], 0)), own, pick); });
      const all = boxes(list), level = go.marks.map(m => { const i = LEVELS.findLastIndex(z => m[2] > z); return [LEVELS[i], LEVELS[i] + .95]; });
      const lane = go.marks.map(m => m[1]), middle = [...new Set(lane.map((y, i) => (y + lane[i ^ 1]) / 2))];
      return {
        go, list,
        at(t) { const s = go.at(t); return { even, drone: { thing: drone, turn: s.turn, put: s.p }, boxes: all, spots: go.marks.map((m, i) => [...level[i], Math.min(1, Math.max(0, (t - m[3]) / (m[4] - m[3])))]), lamps: AISLE, gain: 2.5, edge: 6, lines: 0 }; },
        /** the camera flies behind the drone and always looks the same way down the aisles, so nobody loses their bearings */
        camera(W, H) {
          const focal = Math.min(1.12 * H, W / 2 / Math.tan(.63)), far = 2.15, end = Math.max(...go.boxes.map(b => b[3])) / 2;
          const rows = calm(Array.from({ length: go.count }, (_, k) => {
            const { p } = go.at(k / go.rate), at = middle.reduce((a, b) => Math.abs(b - p[1]) < Math.abs(a - p[1]) ? b : a), y = p[0] > -end ? at : p[1], now = go.marks.findIndex(m => k / go.rate > m[3] - .6 && k / go.rate < m[4]);
            // while the drone stands at a place, the camera slides away from it, to see it better
            const aside = now < 0 ? 0 : -.36 * Math.sign(go.boxes[near[now]][1] - at);
            return [p[0], p[1] * .55 + y * .45, p[2], p[0] - far, y + aside, 1.1 + .75 * p[2]];
          }), go.rate * .75);
          return (t, turn = [0, 0]) => { const v = along(rows, t * go.rate); return eyed([v[3], v[4], v[5]], [v[0], v[1], v[2] * .9 + .04], focal, turn.map(a => a * .45)); };
        },
      };
    },
  },
});
const RING = .5;                                        // how near the middle of the goal the drone has to stand, in metres
/** where a camera can fly behind the drone, so that no obstacle comes too near it or in between. For each place: how far round from straight behind */
function behind(go, row, D, high) {
  const turns = Array.from({ length: 45 }, (_, i) => (i - 22) * .05), gap = (x, y, b) => Math.hypot(Math.max(0, Math.abs(x - b[0]) - b[3] / 2), Math.max(0, Math.abs(y - b[1]) - b[4] / 2));
  const cost = row.map(p => { const close = go.boxes.filter(b => gap(p[0], p[1], b) < D + .6); return turns.map(a => {
    let c = 1.2 * a * a; const dx = -Math.cos(a), dy = Math.sin(a);
    for (const b of close) {
      const g = gap(p[0] + dx * D, p[1] + dy * D, b); if (g < .6) c += 9 * (.6 - g) ** 2 * 10;
      let near = 9; for (let u = .3; u < D; u += .1) { const z = p[2] + (high - p[2]) * u / D; if (z < b[2] + b[5] / 2) near = Math.min(near, gap(p[0] + dx * u, p[1] + dy * u, b)); } if (near < .26) c += 60 * (.26 - near) + 1;
    }
    return c;
  }); });
  // the cheapest way through them all, where every turn costs too
  const from = []; let sum = cost[0];
  for (let k = 1; k < row.length; k++) { const back = []; sum = cost[k].map((c, i) => { let best = 1e9, at = i; for (let j = Math.max(0, i - 2); j <= Math.min(44, i + 2); j++) { const v = sum[j] + 6 * (i - j) ** 2 * .12; if (v < best) { best = v; at = j; } } back.push(at); return best + c; }); from.push(back); }
  let i = sum.indexOf(Math.min(...sum)); const way = [i]; for (let k = from.length - 1; k >= 0; k--) way.unshift(i = from[k][i]); return way.map(i => turns[i]);
}
Object.assign(jobs, {
  hinder: {
    files: ['hinder.bin', 'jamn.bin', 'drone-runt.bin'], shown: [0], still: -4.7,
    ready([go, even, drone], boxes) {
      const [goal] = go.marks, pick = luck(5);
      // the nearest first: the drone always flies the same way, so their order never changes
      const row = [...go.boxes.map(b => ({ at: b.slice(0, 3), size: b.slice(3), own: .27 + .12 * pick(), x: b[0] })), { at: [goal[0], goal[1], .002], size: [2 * RING, 2 * RING, .002], ring: true, mark: 1, x: goal[0] }].sort((a, b) => a.x - b.x).map((b, layer) => ({ ...b, layer })), all = boxes(row);
      const far = 2.05, high = 2.15, way = calm(Array.from({ length: go.count }, (_, k) => go.at(k / go.rate).p), go.rate * .35), round = behind(go, way, far, high);
      return {
        go, list: row,
        at(t) { const s = go.at(t); return { even, drone: { thing: drone, turn: s.turn, put: s.p }, boxes: all, front: row.filter(b => b.x < s.p[0]).length, spots: [[0, 1, Math.min(1, Math.max(0, (t - goal[3]) / (goal[4] - goal[3])))]], lamps: POSTS, gain: 2.8, edge: 7, lines: 0 }; },
        camera(W, H) {
          const focal = Math.min(1.12 * H, W / 2 / Math.tan(.54)), part = Math.min(1, focal / H), low = .28 * part ** 2, over = .4 * (1 - part);
          const rows = calm(way.map((p, k) => { const near = 1 - ease(.4, 3.5, Math.hypot(goal[0] - p[0], goal[1] - p[1])), a = round[k]; return [p[0], p[1], p[2] * .85 + over - low * near, p[0] - far * Math.cos(a), p[1] + far * Math.sin(a), high + .35 * near]; }), go.rate * .5);
          return (t, turn = [0, 0]) => { const v = along(rows, t * go.rate); return eyed(v.slice(3), v.slice(0, 3), focal, turn.map(a => a * .6)); };
        },
      };
    },
  },
});
const AXLES = 3.085, OUT = .775, TYRE = .388;           // between the car's axles, how far out its wheels are, and their radius: see pickup.py
Object.assign(jobs, {
  fordon: {
    files: ['fordon.bin', 'jamn.bin', 'drone-runt.bin', 'bil.bin', 'bilhjul.bin'], shown: [1, 15], still: 2.6, whole: true,
    ready([go, even, drone, car, wheel], boxes, street) {
      const road = street(go), feet = [0, AXLES].flatMap(x => [OUT, -OUT].map(y => [x, y, TYRE]));
      return {
        go,
        at(t) {
          // the front wheels steer as much as the car's way bends there, and each wheel rolls as far as it has gone
          const s = go.at(t), turn = course(s.course), front = course(s.course + Math.atan(AXLES * s.bend));
          return { even, road, field: [.0035, 4, 26, 120], lamps: ROAD, gain: 2.4, edge: 5, drone: { thing: drone, turn: s.turn, put: s.p }, car: { thing: car, turn, put: s.deck }, wheels: feet.map((o, i) => ({ thing: wheel, turn: both(i > 1 ? front : turn, rolled((s.far - o[1] * s.course) / TYRE + i * 1.7)), put: add(s.deck, moved(turn, o)) })) };
        },
        /** the camera flies behind the drone, above it, and looks along the road. It is slower than the drone: it evens out its way over a second or two, so that each time the drone leans, swings out or drops back it is seen to move. On a wide screen it keeps to the right, so that the drone and the car stand side by side */
        camera(W, H) {
          const tall = ease(1.5, .7, W / H), mix = (a, b) => a + (b - a) * tall, focal = mix(1.45, 1.2) * H, back = mix(3.8, 5), side = mix(-1.6, -.6), high = mix(1.47, 2.7), yaw = mix(.2, .06), down = mix(.265, .345);
          const all = Array.from({ length: go.count }, (_, k) => go.at(k / go.rate)), speed = all.at(-1).far / go.lasts, rows = calm(all.map((s, k) => [s.far + s.off[0] - k / go.rate * speed, s.aside + s.off[1], s.off[2]]), go.rate * mix(.95, .75));
          return (t, turn = [0, 0]) => {
            const [x, y, z] = along(rows, t * go.rate), s = x + t * speed, a = go.way(s + 16) + yaw, eye = add(go.on(s - back, y + side), [0, 0, z + high]);
            return eyed(eye, add(eye, [Math.cos(a) * Math.cos(down), Math.sin(a) * Math.cos(down), -Math.sin(down)], back), focal, turn.map(a => a * .5));
          };
        },
      };
    },
  },
});
const IN = .7, HOLD = .9, FADE = .8, REST = .35;       // seconds: dots come in, and at the end the last picture stands, its dots drop out, and all is dark

/** the page: one scene moves at a time, and a press opens it over the whole window */
export function show() {
  const tiles = [...document.querySelectorAll('[data-job]')], large = document.querySelector('dialog'), less = matchMedia('(prefers-reduced-motion: reduce)'), finger = matchMedia('(hover: none)');
  // when it can't be drawn, the still picture stays and is no longer a link
  const fail = e => { console.error(e); document.documentElement.classList.remove('js'); tiles.forEach(a => a.removeAttribute('href')); on = null; if (large.open) leave(); };
  let on = null, frame = 0, last = 0, came = false, paint; const ready = {}, turn = [0, 0], aim = [0, 0];
  try { paint = brush(); } catch (e) { return fail(e); }
  paint.canvas.addEventListener('webglcontextlost', () => fail(Error('the picture was lost')));
  const scene = name => ready[name] ||= Promise.all(jobs[name].files.map(paint.load)).then(files => jobs[name].ready(files, paint.boxes, paint.street));
  /** a place where a scene is drawn */
  function place(name, canvas, big) {
    const o = { name, canvas, big, t: 0, seen: big, ink: canvas.getContext('2d', { alpha: false }) };
    o.measure = () => {
      o.W = canvas.clientWidth; o.H = canvas.clientHeight; if (!o.W || !o.H || !o.job) return;
      o.dpr = Math.min(devicePixelRatio, 3, Math.sqrt(6e6 / o.W / o.H)); canvas.width = Math.round(o.W * o.dpr); canvas.height = Math.round(o.H * o.dpr); o.camera = o.job.camera(o.W, o.H);
      const b = canvas.getBoundingClientRect(); o.words = big ? [...large.querySelectorAll('[data-clear]')].map(w => { const c = w.getBoundingClientRect(); return [c.left - b.left - 10, c.top - b.top - 8, c.right - b.left + 10, c.bottom - b.top + 8]; }) : [];
      if (on !== o || still(o)) picture(o, resting(o), 0); wake();
    };
    new ResizeObserver(o.measure).observe(canvas);
    if (!big) new IntersectionObserver(([e]) => { o.seen = e.isIntersecting; wake(); }).observe(canvas);
    return o;
  }
  const still = o => less.matches && !o.big, from0 = (o, t) => t < 0 ? o.job.go.lasts + t : t, resting = o => from0(o, jobs[o.name].still);
  /** a tile shows the part that tells most. Large, a flight is shown from start to end */
  const part = o => { const { shown: [a, b = o.job.go.lasts], whole } = jobs[o.name]; return whole && o.big ? [0, o.job.go.lasts] : [Math.max(0, from0(o, a)), b]; };
  function picture(o, t, gone, spin = 1) {
    if (!o.camera) return;
    paint.draw({ ...o.job.at(t), cam: o.camera(t, o.big ? turn : undefined), psi: spin, gone, W: o.W, H: o.H, dpr: o.dpr, words: o.words, soft: o.big ? 0 : Math.min(60, o.H * .12) });
    o.ink.drawImage(paint.canvas, 0, 0); o.canvas.dataset.drawn = '';
  }
  async function move(o) {
    if (on === o) return; const before = on; on = o; last = performance.now();
    if (before?.job && !before.big) picture(before, resting(before), 0);
    if (!o) return;
    if (!o.job) { o.job = await scene(o.name); o.measure(); }
    wake();
  }
  const wake = () => { if (on?.camera && on.seen && !still(on) && !frame && !document.hidden) { last = performance.now(); frame = requestAnimationFrame(draw); } };
  function draw(now) {
    frame = 0; const o = on; if (!o?.camera || !o.seen || document.hidden) return;
    const dt = Math.min(.1, Math.max(0, now - last) / 1000), [from, end] = part(o); last = now; o.t += dt;
    if (o.t > end - from + HOLD + FADE + REST) o.t = 0;
    for (const i of [0, 1]) turn[i] += (aim[i] - turn[i]) * (1 - Math.exp(-dt * 4));
    const t = Math.min(end, from + o.t), after = o.t - (end - from) - HOLD;
    picture(o, t, after > 0 ? Math.min(1, after / FADE) : Math.max(0, 1 - o.t / IN), t * 12);
    frame = requestAnimationFrame(draw);
  }
  const places = tiles.map(a => place(a.dataset.job, a.querySelector('canvas'), false)), big = place('', large.querySelector('canvas'), true);
  // with a mouse, the one it points at; with a finger, the one nearest the middle of the screen
  let nearest = places[0];
  const choose = () => {
    if (large.open) return;
    if (finger.matches) nearest = places.reduce((a, b) => { const off = o => { const r = o.canvas.getBoundingClientRect(); return Math.abs(r.top + r.height / 2 - innerHeight / 2); }; return off(b) < off(a) ? b : a; });
    move(nearest).catch(fail);
  };
  tiles.forEach((a, i) => { for (const e of ['pointerenter', 'focus']) a.addEventListener(e, () => { if (!finger.matches || e === 'focus') { nearest = places[i]; choose(); } }); });
  addEventListener('scroll', choose, { passive: true }); document.addEventListener('visibilitychange', wake); less.addEventListener('change', () => { places.forEach(o => o.measure()); wake(); });
  // The address says which scene is open, so that it can be sent to someone and the way back closes it
  const opens = () => location.hash.length > 1 ? tiles.find(a => a.hash === location.hash) : undefined;
  function open() {
    const tile = opens(), name = tile?.dataset.job;
    if (!tile) { if (large.open) large.close(); choose(); return; }
    large.querySelector('h2').textContent = tile.querySelector('span').textContent; if (!large.open) large.showModal();
    Object.assign(big, { name, job: null, camera: null, t: 0 }); on = null; aim.fill(0); turn.fill(0); move(big).catch(fail);
  }
  function leave() { if (came) { came = false; history.back(); } else { history.replaceState(null, '', location.pathname + location.search); open(); } }
  large.querySelector('button').onclick = leave; large.addEventListener('cancel', e => { e.preventDefault(); leave(); }); large.addEventListener('close', () => { if (opens()) leave(); });
  addEventListener('hashchange', open); tiles.forEach(a => a.addEventListener('click', () => { came = true; }));
  // the view turns a little with the pointer
  const look = (x, y, far) => { if (!less.matches) { aim[0] = (.5 - x / innerWidth) * far; aim[1] = (y / innerHeight - .5) * far * .4; } };
  large.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') look(e.clientX, e.clientY, e.target === big.canvas ? .5 : 0); });
  large.addEventListener('touchmove', e => look(e.touches[0].clientX, e.touches[0].clientY, 1.1), { passive: true });
  open();
}
