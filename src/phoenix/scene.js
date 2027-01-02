// SPDX-License-Identifier: GPL-3.0-only
'use strict';
function scene(el, accent) {
  const [cv, lite] = el.querySelectorAll('canvas');
  let litePick,
    lightMode = false,
    changes,
    frame;
  const gl = cv.getContext('webgl2', {
    alpha: true,
    preserveDrawingBuffer: true,
    premultipliedAlpha: false,
    antialias: true,
  });
  function program(v, f) {
    const p = gl.createProgram();
    for (const [kind, text] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, '#version 300 es\n' + text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const vsrc = `
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec4 nData;
#define norm nData.xyz
flat out float isChanged;
layout(location=2) in vec4 col;
layout(location=3) in vec4 ident;
uniform mat4 cam;
uniform mat4 light;
uniform float cutoff;
out vec4 tint;
out vec3 normal;
out vec3 posW;
out vec3 sun;
flat out vec3 code;
void main(){
  isChanged=nData.w;posW=pos;normal=norm;tint=col;code=vec3(.5);
  sun=(light*vec4(pos+norm*.028,1.)).xyz*.5+.5;
  gl_Position=cam*vec4(pos,1);
}`;
  const fsrc = `
precision highp float;
precision highp sampler2DShadow;
in vec4 tint;in vec3 normal;in vec3 posW;in vec3 sun;
flat in vec3 code;
uniform sampler2DShadow shade;
uniform highp sampler3D field;
uniform int daylight; uniform float evening;uniform float river;uniform float drizzle;uniform float seconds;uniform bool quick;
uniform vec3 cellSize;
uniform vec3 eyeDir;
vec3 probe(vec3 p){
   return texture(field,((p+vec3(2.))*cellSize).xzy).rgb;
}
uniform vec3 sunDir;
uniform vec3 marker;
uniform bool pick;uniform bool marked;uniform vec3 accent;flat in float isChanged;
uniform float size;
out vec4 outputColor;
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
void main(){
 if(pick){ outputColor=vec4(code,1);return; }
 vec3 n=normalize(normal);
 float ndl=max(dot(n,sunDir),0.);
 float s=0.;
 if(ndl>.001){
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
   s+=texture(shade,vec3(sun.xy+vec2(float(x),float(y))/size,sun.z-.00028));}
 s/=9.;
 if(daylight!=0 && !marked && !quick){
   // Wider PCF disk, increasing with low incidence. Sample in light space.
   float spread=(1.-ndl)*1.35+1.85;
   vec2 u=vec2(1.,0.);
   s*=3.;
   for(int i=0;i<12;i++){
     u=mat2(-.73737,.67549,-.67549,-.73737)*u;
     s+=texture(shade,vec3(sun.xy+u*spread*sqrt((float(i)+1.)/12.)/size,sun.z-.00064));
   }
   s/=15.;
 }
 }
 vec3 p=posW-n*.004;
 float grain=hash(floor(p*16.))-.5;
 float tone=hash(floor(p))-.5;
 int kind=int(round(tint.a*255.));
 vec3 normAbs=abs(n);
 vec2 uv=normAbs.x>.7?p.zy:(normAbs.y>.75?p.xz:p.xy);
 vec2 qu=fract(uv);
 vec3 paint=tint.rgb;
 float detail=1.0+tone*.06+grain*.1;
 // The route flag is preserved on the finished pavements. Irregular seams,
 // mineral patches and rubbed edges break up large expanses of identical paving.
 if(isChanged>.5 && n.y>.68 && kind!=255 && kind!=21){
    float patchy=hash(vec3(floor(p.xz*.46),12.));
    vec2 seam=min(fract(posW.xz),1.-fract(posW.xz));
    float wear=smoothstep(.16,.81,.5+tone*.6+grain*.22+.6*(patchy-.5));
    detail*=.94+.12*tone+.09*grain;
    detail*=1.-(1.-smoothstep(.0,.048,min(seam.x,seam.y)))*.22;
    paint=mix(paint,paint*vec3(.81,.86,.73),.56*wear);
 }

 if(kind==11||kind==12||kind==13){
   vec3 axis=kind==11?vec3(1,0,0):kind==12?vec3(0,1,0):vec3(0,0,1);
   bool end=abs(dot(n,axis))>.7;
   vec2 st=(kind==12||(kind==13&&normAbs.y>.7))?uv:uv.yx;
   vec2 pixel=floor(st*vec2(16.,3.));
   detail+=.17*(hash(vec3(pixel,7.))-.5)+.10*(hash(vec3(pixel.x,13.,41.))-.5);
   if(end){
      float rim=max(abs(floor(qu.x*16.)-7.5),abs(floor(qu.y*16.)-7.5));
      detail*=rim>6.? .71 : .94+.15*mod(floor(rim/1.5),2.);
   }
   paint*=vec3(1.06,1.,.96);
 }else if(kind==14){
   vec2 plank=uv*vec2(1.,4.);
   detail+=.105*(hash(vec3(floor(plank),12.))-.5);
   if(fract(plank.y)<.105)detail*=.78;
   else if(fract(plank.y)<.205)detail*=1.045;
   detail+=.09*(hash(vec3(floor(plank*vec2(3.,4.)),9.))-.5);
 }else if(kind==15){
   paint=mix(paint,vec3(.26,.27,.29),.36);
   detail+=.11*(hash(vec3(floor(uv*5.),71.))-.5);
 }else if(kind==16||kind==25||kind==26){
   vec2 tile=uv*vec2(1.,2.);
   tile.x+=mod(floor(tile.y),2.)*.5;
   if(fract(tile.x)<.047||fract(tile.y)<.077)detail*=.76;
   else if(fract(tile.y)<.16)detail*=1.07;
   if(kind==25||kind==26){
     vec2 texel=floor(fract(uv)*16.);
     float seed=hash(vec3(floor(uv),73.));
     float py=texel.y;
     if(kind==25){
       float px=(seed>.5?texel.x:15.-texel.x);
       float seam=3.+floor(seed*5.)+floor(py*.32)+floor(1.35*sin(py*.98+seed));
       float split=seam+floor((py-7.)*.85)+1.;
       if((px==seam&&py>=2.&&py<=13.)||(py>7.&&py<12.&&px==split))detail*=.54;
       else if(px==seam+1.)detail*=1.08;
     }else{
       float speck=hash(vec3(floor(uv*16.),3.));
       float drift=hash(vec3(floor(uv*4.),92.));
       float damp=smoothstep(.49,.82,drift*.66+speck*.34+.08*cos(py*.73));
       paint=mix(paint,vec3(.32,.39,.23),.76*damp);
     }
   }
 }else if(kind==17){
   paint=vec3(.934,.913,.872);detail=1.+grain*.035+tone*.023;
 }else if(kind==21){
   float y=fract(p.y);
   if((y>.19&&y<.56)||(y>.44&&y<.72))paint=vec3(1.0,.78,.34);
   else paint=vec3(.29,.22,.18);
 }else if(kind==22){
   float leaf=hash(floor(p*11.));
   paint=leaf>.914?vec3(.81,.46,.72):mix(vec3(.25,.39,.105),vec3(.52,.64,.225),leaf);
 }else if(kind==23){
   vec2 bricks=uv*vec2(2.,4.);
   bricks.x+=mod(floor(bricks.y),2.)*.5;
   if(fract(bricks.x)<.08||fract(bricks.y)<.15)detail*=.64;
   paint*=vec3(1.15,1.,.94);
 }else if(kind==27){
  detail+=grain*.18+.115*(hash(floor(p*6.))-.5);
 }else if(kind==28){
  detail+=.095*grain;
 }else if(kind==30){
   float l=floor(posW.y+.01);
   float f=hash(vec3(floor((uv.x+sin(l))*1.15),l,0.));
   float layer=floor(p.y+.25*sin(uv.x*.15)+.2*step(.67,f));
   if(layer<.5)paint*=vec3(.51,.58,.64);
   else if(layer<2.1+.64*sin(uv.x*.15))paint*=vec3(.73,.76,.82);
   else if(layer<3.2+.66*sin(uv.x*.15))paint*=vec3(.91,.91,.88);
   else paint*=vec3(1.01,.99,.92);
   detail+=.061*(f-.45)+.14*(hash(floor(p*3.))-.5);
 }else if(kind==29){
  paint=normAbs.y>.65?vec3(.49,.655,.26):vec3(.51,.365,.211);
  detail+=.15*grain;
 }else if(kind==24){
   float cane=mix(qu.x,qu.y,mod(floor(qu.x*2.)+floor(qu.y*2.),2.));
   detail*=fract(cane*8.)<.22?.84:1.03;
 }else if(kind==19&&paint.g>.52){
   paint=vec3(.77,.805,.799);
 }
 float ambient=.68+.13*n.y+.042*n.x+.049*n.z;
 vec3 c=paint*detail*(vec3(.903,.967,1.062)*ambient+vec3(1.07,.975,.823)*(.53*ndl*s));
 c*=.85+.15*smoothstep(0.,2.,posW.y);
 if(kind==255)c=mix(c,vec3(1.,.76,.30),.71);
 if(kind==128)c=mix(c,vec3(.26,.62,.68),.34+.1*sin(posW.x*2.+posW.z*3.));
 if(kind==18&&paint.r>.73&&paint.g>.51)c=mix(c,vec3(1.,.85,.40),.6);
 if(max(max(abs(code.r-marker.r),abs(code.g-marker.g)),abs(code.b-marker.b))<.0005)c=vec3(.96,.24,.12);
 c=pow(max(c,vec3(0)),vec3(.93));
 if(daylight!=0 && !marked){
    float dusk=evening;
    // Block-normal hemisphere probes: contact shadows, local sky and warm bounce.
    vec3 tangent=normalize(cross(n,abs(n.y)<.98?vec3(0.,1.,0.):vec3(0.,0.,1.)));
    vec3 bitan=cross(n,tangent);
    vec3 tap=posW+n*.55;
    vec3 fieldP=probe(tap);
    vec3 around=probe(tap+tangent*.62)+probe(tap-tangent*.62)+probe(tap+bitan*.62)+probe(tap-bitan*.62);
    vec3 env=mix(fieldP,around*.25,.32);
    float ao=max(.47,1.-.45*fieldP.r-.102*around.r);
    float sky=.52+.48*env.g;
    float warm=env.b*env.b;
    float shadow=clamp((s-.02)*1.04,0.,1.);
    vec3 base=paint*detail;
    if(kind==15){
        vec2 tileUV=abs(n.x)>.1?posW.zx:posW.xz;
        float rib=abs(fract(tileUV.x*3.)-.5);
        base*=.89+.14*smoothstep(.15,.43,rib);
        base+=vec3(.023,.025,.031);
    }
    vec3 bounce=vec3(1.,.80,.54)*(.044-.033*n.y);
    vec3 amb=mix(vec3(.533,.619,.732),vec3(.18,.27,.48),float(dusk))*(.91+.22*n.y);
    vec3 indirect=(amb*sky+bounce)*(.55+.45*ao);
    vec3 direct=mix(vec3(.98,.85,.71),vec3(.41,.22,.15),dusk);
    vec3 radiance=indirect+direct*ndl*shadow*(.62+.38*ao);
    radiance+=vec3(1.,.55,.18)*warm*(mix(.41,1.15,dusk))*(.6+.4*ao);
    vec3 lit=base*radiance+vec3(1.,.43,.105)*warm*(mix(.062,.17,dusk));
    // Roof glaze and a weak sky sheen only on upward-facing surfaces.
    float spec=pow(max(0.,dot(n,normalize(eyeDir+sunDir))),28.);
    if(kind==15||kind==16||kind==128){
        lit+=direct*spec*ndl*shadow*.16;
        lit+=vec3(.095,.125,.16)*sky*max(n.y,0.)*pow(1.-max(dot(n,eyeDir),0.),2.);
    }

    if(kind==128){
        vec2 ripple=floor(posW.xz*vec2(1.4,6.5));
        float fleck=hash(vec3(ripple,3.));
        float deep=hash(vec3(floor(posW.xz*.33),51.));
        float wave=.036*sin(posW.z*1.52+posW.x*.56+sin(posW.x*1.85+seconds*.52)+seconds*.82)+.04*(deep-.5)+.08*(fleck-.5);
        vec3 pool=mix(vec3(.06,.32,.34),vec3(.16,.53,.52),sky*.4+shadow*.6)+wave;
        if(n.y>.7){
          vec3 path=reflect(-eyeDir,n);
          float contact=0.; float glow=0.;
          if(!quick){
            for(int j=1;j<=12;j++){
              vec3 refl=posW+path*(float(j)*1.18+.3*fleck);
              vec3 samp=probe(refl+vec3(0,.63,0.));
              contact=max(contact,samp.r*(1.-float(j)/14.));
              glow=max(glow,samp.b*(1.-float(j)/14.));
            }
          }
          pool*=1.-.39*contact;
          pool+=vec3(.37,.33,.19)*smoothstep(.90,1.,fleck)*(.62+.38*sin(fleck*251.+seconds*1.48+ripple.x))*(.27+.7*shadow)+vec3(1.,.56,.12)*glow*glow*(mix(.28,1.3,dusk));
          pool+=vec3(.04,.10,.09)*smoothstep(.15,.5,env.r);
        }else pool*=.75;
        lit=mix(lit,pool*(mix(.98,.52,dusk)),.88);
    }
    if(kind==19&&tint.g>.68&&tint.b>.62){
        lit=mix(lit,vec3(.70,.79,.82)*(.54+.42*sky),.36);
        lit=mix(lit,vec3(1.,.61,.24),smoothstep(.30+.2*tone,.96,dusk)*(.54+.33*env.b+.07*tone));
    }
    // Preserve dark metal lantern frames and a bright inner core.
    if(kind==21){
        float y=fract(posW.y);
        if(y>.19&&y<.72)lit=vec3(1.3,.82,.39)+vec3(.09,.11,.2)*hash(floor(p*11.));
        else lit+=vec3(.19,.091,.035);
    }else if(kind==255){
        lit=mix(lit,vec3(1.22,.80,.36),.94);
    }
    // Rounded shoulder on bright plaster; don't let sunlit walls blow out.
    lit=max(lit,vec3(0.));lit*=mix(vec3(1.),vec3(.98,.99,1.08),dusk);
    c=min(lit,vec3(.84))+.16*(1.-exp(-max(lit-.84,vec3(0.))*6.25));
    c=pow(c,vec3(.88));float y20=dot(c,vec3(.2126,.7152,.0722));c=clamp(mix(vec3(y20),c,1.085),.01,1.);
 }
 if(kind==254){
  float lampY=fract(posW.y);
  c=(lampY>.185&&lampY<.765)?vec3(.20,.91,1.0):vec3(.15,.20,.23);
 }
 if(marked){
   float gray=dot(c,vec3(.26,.58,.16));
   c=isChanged>.5?accent*(.73+gray*.56):mix(vec3(gray*.55+.06),c,.22); if(eyeDir.y>.998 && isChanged>.1 && isChanged<.5)c=mix(c,accent,.48);
 }
 if(river>.5){
    float mist=1.-smoothstep(-122.,103.,posW.x);
    if(kind==128 || (posW.x<-.001&&abs(posW.y-4.)<.001&&n.y>.9)){
      float ripple=.017*sin(seconds*1.2+posW.x*2.+sin(posW.z*.75+seconds));
      vec3 jade=vec3(.21,.54,.51)+ripple+grain*.064;
      if(posW.x<-.001)c=jade*(1.-.58*evening);
      else c=mix(c,jade*(1.-.58*evening),mix(.99,.39,smoothstep(0.,31.,posW.x)));
    }
    if(posW.x<0.&&posW.y>4.02)c*=vec3(.73,.84,.85);
    vec3 fog=mix(vec3(.81,.868,.87),vec3(.139,.24,.32),evening);
    c=mix(c,vec3(dot(c,vec3(.24,.63,.13))),.085+.16*drizzle);
    c*=mix(vec3(1.),vec3(.77,.85,.96),drizzle);
    c=mix(c,fog,clamp(mist*(.76+.14*drizzle)+.065*drizzle,0.,.95));
 }
 outputColor=vec4(c,1.);
}`;
  let building, indices, buf, shadow, depth, phong, dep, vao, triCount, lightView, lightDir;
  let yaw = 0,
    pitch = 0.47,
    panX = 0,
    panY = 0,
    scale = 1,
    queue = false,
    focus = -1,
    needsShadow = true,
    front = 0,
    bounds = [];
  const S = 2048;
  function setup() {
    if (!gl) throw Error('浏览器没有启用 WebGL 2，请用开启硬件加速的 Edge 或 Chrome 打开。');
    phong = program(vsrc, fsrc);
    dep = program(vsrc, 'precision highp float;void main(){}');
    depth = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depth);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
    for (const [p, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
      [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL],
    ])
      gl.texParameteri(gl.TEXTURE_2D, p, v);
    shadow = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('无法建立阴影缓冲区');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const desc = [
      [3, gl.FLOAT, false, 0],
      [4, gl.BYTE, true, 12],
      [4, gl.UNSIGNED_BYTE, true, 16],
    ];
    desc.forEach(([n, t, norm, o], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, t, norm, 20, o);
    });
  }
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const minus = (a, b) => a.map((v, i) => v - b[i]);
  const cube = [
    [0, 0, 0, 0, 0, 0, 1, 0, 1, 0],
    [0, 1, 0, 0, 1, 1, 0, 1, 0, 1],
    [0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
    [0, 0, 1, 0, 0, 1, 1, 1, 1, 0],
    [0, 0, 0, 0, 0, 1, 0, 1, 0, 0],
    [0, 0, 0, 1, 1, 0, 1, 0, 1, 1],
  ];
  function packFaces(r) {
    const [name, pr, mats, models] = r,
      light = /lantern|torch|glowstone|shroomlight|end_rod|_light$/.test(name);
    const faces = [];
    for (const [gid, colors] of models) {
      for (const [slot, ax, ay, az, bx, by, bz, cx, cy, cz] of r.quads ||
        (gid < 0 ? cube : geo[gid])) {
        const a = [ax, ay, az],
          b = [bx, by, bz],
          c = [cx, cy, cz];
        const normal = cross(minus(b, a), minus(c, a)),
          length = Math.hypot(...normal);
        if (length < 0.000001) continue;
        const vert = [a, b, c, b.map((v, i) => v + c[i] - a[i])];
        const normal32 = normal.reduce(
          (v, t, i) => v | ((Math.round((t * 127) / length) & 255) << (8 * i)),
          0,
        );
        let color = parseInt(colors[slot] || '887a60', 16);
        if (/:(dark|light)_brick$/.test(name)) {
          const factor = name.endsWith(':dark_brick') ? 0.91 : 1.06;
          color = [16, 8, 0].reduce(
            (a, s) => a | (Math.min(255, Math.round(((color >> s) & 255) * factor)) << s),
            0,
          );
        }
        const flag = /:(?:flowering_)?(?:[a-z_]*leaves)$/.test(name)
          ? 27
          : name.endsWith('_wool')
            ? 28
            : name === 'minecraft:grass_block'
              ? 29
              : name === 'view:earth'
                ? 30
                : name === 'minecraft:wall_torch' && color === 0x835535
                  ? 16
                  : name.endsWith(':center_light')
                    ? color === 0xf19347
                      ? 255
                      : 16
                    : name.endsWith(':soul_lantern')
                      ? 254
                      : name.endsWith(':lantern')
                        ? 21
                        : name.includes('wall_compat') &&
                            Object.values(mats).some((m) => m.includes('azalea'))
                          ? 22
                          : /dark_brick|roan_bricks/.test(name)
                            ? 23
                            : name.endsWith(':bamboo_mosaic')
                              ? 24
                              : light
                                ? 255
                                : /water|fluid/.test(name)
                                  ? 128
                                  : name.endsWith('_log')
                                    ? ({ x: 11, y: 12, z: 13 }[pr.axis] ?? 12)
                                    : name.endsWith('_planks') ||
                                        (name.match(/^minecraft:.*(stairs|fence|slab)$/) &&
                                          /spruce|jungle|oak/.test(name))
                                      ? 14
                                      : name.includes('shingle') &&
                                          Math.max(
                                            (color >> 16) & 255,
                                            (color >> 8) & 255,
                                            color & 255,
                                          ) < 120
                                        ? 15
                                        : name === 'minecraft:cracked_stone_bricks'
                                          ? 25
                                          : name === 'minecraft:mossy_stone_bricks'
                                            ? 26
                                            : name.match(/stone_brick|deepslate_tile/)
                                              ? 16
                                              : name.endsWith('white_concrete')
                                                ? 17
                                                : name.includes('light')
                                                  ? 18
                                                  : name.includes('paperwall') &&
                                                      Object.values(mats).some((m) =>
                                                        m.includes('glass'),
                                                      )
                                                    ? 19
                                                    : 0;
        const rgba = ((color >> 16) & 255) | (color & 65280) | ((color & 255) << 16) | (flag << 24);
        let plane = 0;
        for (let a = 0; a < 3; ++a) {
          const x = vert[0][a];
          if (
            (x === 0 || x === 1) &&
            vert.every((v) => v[a] === x) &&
            normal[a] * (2 * x - 1) > 0.00001
          )
            plane = 1 << (2 * a + x);
        }
        faces.push([vert, normal32, rgba, plane]);
      }
    }
    return faces;
  }
  const groundRecipes = [
    ['structurize:blocksolidsubstitution', {}, {}, [[-1, ['97856b']]], 'terrain'],
    ['structurize:blockfluidsubstitution', {}, {}, [[-1, ['488697']]], 'terrain'],
  ];
  function recipe(id) {
    return id < 0 ? groundRecipes[-1 - id] : recipes[id];
  }

  let lastSun = -1,
    gridMap = null,
    rebuildField = true,
    fieldCut = -1,
    fieldScale = [1, 1, 1];
  function setLightAngle() {
    lastSun = Number(state.sun) || 0;
    const a =
      lastSun === 1
        ? [front - window.art.arc, window.art.light]
        : lastSun === 2
          ? [front - 1.13, 0.315]
          : [front - 0.72, 1.03];
    [lightView, lightDir] = camera(a[0], a[1], 1, true);
    needsShadow = true;
  }
  function bakeVolume(cut) {
    const [w, h, d] = building.d,
      W = w + 4,
      H = h + 4,
      D = d + 4,
      sl = W * D,
      N = sl * H;
    // Index x + z*W + y*W*D. Border cells supply open sky at all four plot boundaries.
    const vox = new Uint8Array(N * 4);
    const queue = [];
    for (const [id, keys, birth, death] of building.groups) {
      const [name, props, materials] = recipe(id);
      const lamp = /lantern|torch|glowstone|shroomlight|end_rod|_light$/.test(name);
      const opacity = lamp
        ? 0.03
        : /vine|sapling|flower|grass$|bamboo|potted|post|fence|panel|sign|chain/.test(name)
          ? 0.11
          : /glass|leaves|paperwall|shingle|slab|stairs|wall_compat/.test(name)
            ? 0.46
            : 1;
      for (let j = 0; j < keys.length; ++j) {
        const k = keys[j];
        if (birth && (state.step < birth[j] || state.step >= death[j])) continue;
        const y = Math.floor(k / (w * d));
        if (y >= cut) continue;
        const i = (k % w) + 2 + ((Math.floor(k / w) % d) + 2) * W + (y + 2) * sl;
        vox[4 * i] = Math.round(opacity * 255);
        if (lamp) {
          vox[4 * i + 2] = 255;
          queue.push(i);
        }
      }
    }
    // Flood propagation follows open doors and turns corners, losing light through partitions.
    for (let j = 0; j < queue.length; j++) {
      const i = queue[j],
        v = vox[i * 4 + 2] - 35;
      if (v <= 0) continue;
      const x = i % W,
        z = Math.floor(i / W) % D;
      for (const step of [1, -1, W, -W, sl, -sl]) {
        const a = i + step;
        if (
          a < 0 ||
          a >= N ||
          (step === 1 && x === W - 1) ||
          (step === -1 && x === 0) ||
          (step === W && z === D - 1) ||
          (step === -W && z === 0)
        )
          continue;
        const n = v - Math.round(vox[a * 4] * 0.64);
        if (n > vox[4 * a + 2]) {
          vox[4 * a + 2] = n;
          queue.push(a);
        }
      }
    }
    for (let j = 0; j < sl; j++) {
      let sky = 255;
      for (let i = j + sl * (H - 1); i >= 0; i -= sl) {
        vox[4 * i + 1] = sky;
        sky = Math.round(sky * (1 - vox[4 * i] / 255));
      }
    }
    // Let open sides admit skylight under projecting roof tiles.
    for (let round = 0; round < 4; round++) {
      const tmp = new Uint8Array(N);
      for (let i = sl; i < N - sl; i++) {
        const x = i % W,
          z = Math.floor(i / W) % D;
        if (x === 0 || x === W - 1 || z === 0 || z === D - 1) continue;
        const j = 4 * i + 1;
        const r = Math.max(
          vox[j + 4],
          vox[j - 4],
          vox[j + W * 4],
          vox[j - W * 4],
          vox[j + sl * 4],
          vox[j - sl * 4],
        );
        tmp[i] = Math.max(0, r - 39 - vox[4 * i] * 0.6);
      }
      for (let i = 0; i < N; i++) if (tmp[i] > vox[4 * i + 1]) vox[4 * i + 1] = tmp[i];
    }
    if (!gridMap) gridMap = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, gridMap);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, W, D, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, vox);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, key, gl.CLAMP_TO_EDGE);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_3D, key, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
    fieldScale = [1 / W, 1 / H, 1 / D];
    fieldCut = cut;
    rebuildField = false;
  }

  let screenCopy,
    glowTex,
    glowFB,
    glowPass,
    combinePass,
    savedW = 0,
    savedH = 0;
  function bloom(w, h, mode) {
    const a = Math.ceil(w / 4),
      b = Math.ceil(h / 4);
    if (!screenCopy) {
      const vs = `precision highp float;out vec2 uv;
    void main(){uv=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(uv*2.-1.,0.,1.);}`;
      const common = `precision highp float;in vec2 uv;uniform sampler2D pic;out vec4 outC;`;
      glowPass = program(
        vs,
        common +
          `
    void main(){
      vec2 unit=1./vec2(textureSize(pic,0));
      float strength=0.;
      for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
         vec3 c=texture(pic,uv+vec2(x,y)*unit*1.31).rgb;
         strength+=smoothstep(.82,.98,c.r)*smoothstep(.21,.45,c.r-c.b)*smoothstep(.42,.67,c.g);
      }
      outC=vec4(strength/9.,0.,0.,1.);
    }`,
      );
      combinePass = program(
        vs,
        common +
          `
    uniform sampler2D halo;uniform float falloff;uniform float boost;
    void main(){
       vec4 src=texture(pic,uv);
       if(src.a==0.){outC=vec4(0.);return;}
       float sum=0.;
       for(int i=0;i<4;i++){
          float L=max(0.,falloff+float(i));
          vec2 d=exp2(L)*.53/vec2(textureSize(halo,0));
          float bl=textureLod(halo,uv,L).r*2.;
          bl+=textureLod(halo,uv+d,L).r+textureLod(halo,uv-d,L).r;
          bl+=textureLod(halo,uv+d*vec2(1,-1),L).r+textureLod(halo,uv+d*vec2(-1,1),L).r;
          sum+=bl*(1.+float(i)*.20)/6.;
       }
       vec3 c=src.rgb+(1.-src.rgb)*vec3(1.,.57,.18)*(1.-exp(-boost*sum));
       outC=vec4(c,src.a);
    }`,
      );
      screenCopy = gl.createTexture();
      glowTex = gl.createTexture();
      glowFB = gl.createFramebuffer();
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, screenCopy);
    if (w !== savedW || h !== savedH) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, glowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, a, b, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, glowFB);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glowTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE2);
      savedW = w;
      savedH = h;
    }
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, glowFB);
    gl.viewport(0, 0, a, b);
    gl.useProgram(glowPass);
    gl.uniform1i(gl.getUniformLocation(glowPass, 'pic'), 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, glowTex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(combinePass);
    gl.uniform1i(gl.getUniformLocation(combinePass, 'pic'), 2);
    gl.uniform1i(gl.getUniformLocation(combinePass, 'halo'), 3);
    gl.uniform1f(gl.getUniformLocation(combinePass, 'boost'), state.night * 0.95);
    gl.uniform1f(
      gl.getUniformLocation(combinePass, 'falloff'),
      Math.max(-1, Math.min(3, Math.log2(h / (32 * frame.radius)))),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
  }

  let ebo, lowVao, lowSize, plainCount, range, variable, visible, oldStep;
  function updateRange() {
    if (state.step === oldStep) return;
    oldStep = state.step;
    let off = 0;
    for (let i = 0; i < range.length; i += 4) {
      if (oldStep < range[i + 2] || oldStep >= range[i + 3]) continue;
      for (let k = range[i]; k < range[i + 1]; k += 4) {
        variable[off++] = k;
        variable[off++] = k + 1;
        variable[off++] = k + 2;
        variable[off++] = k + 2;
        variable[off++] = k + 1;
        variable[off++] = k + 3;
      }
    }
    visible = plainCount + off;
    if (off) gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, plainCount * 4, variable, 0, off);
  }

  function buildMesh() {
    const [w, h, d] = building.d,
      area = w * d,
      vol = h * area,
      opaque = new Uint8Array(vol),
      hide = new Uint8Array(vol);
    const groups = [],
      routeBelow = new Uint8Array(area);
    let num = 0;
    for (const [id, ks, birth, death] of building.groups) {
      const r = recipe(id);
      const faces = r.mesh || (r.mesh = packFaces(r));
      if (!faces.length) continue;
      if (r[6]) for (const k of ks) routeBelow[k % area] = 1;
      if (!birth && r[5]) for (const k of ks) opaque[k] = 1;
      groups.push([faces, ks, r[6], birth, death]);
    }
    for (const [, ks] of groups)
      for (const k of ks) {
        const x = k % w,
          y = Math.floor(k / area),
          z = Math.floor(k / w) % d;
        hide[k] =
          (x > 0 && opaque[k - 1]) |
          ((x + 1 < w && opaque[k + 1]) << 1) |
          ((y > 0 && opaque[k - area]) << 2) |
          ((y + 1 < h && opaque[k + area]) << 3) |
          ((z > 0 && opaque[k - w]) << 4) |
          ((z + 1 < d && opaque[k + w]) << 5);
      }
    for (const [faces, ks] of groups) {
      const table = new Int32Array(64).fill(-1);
      for (const k of ks) {
        const bits = hide[k];
        if (table[bits] < 0) {
          let cnt = 0;
          for (let j = 0; j < faces.length; j++) if (!(bits & faces[j][3])) cnt++;
          table[bits] = cnt;
        }
        num += table[bits];
      }
    }
    const data = new ArrayBuffer(num * 4 * 20),
      f = new Float32Array(data),
      ints = new Uint32Array(data);
    let offset = 0;
    bounds = [0, 0, 0, w, h, d];
    range = [];
    oldStep = -1;
    plainCount = null;
    for (const [faces, ks, road, birth, death] of groups)
      for (let q = 0; q < ks.length; q++) {
        const k = ks[q],
          begin = offset / 5;
        if (birth && plainCount === null) plainCount = (begin / 4) * 6;
        const bits = hide[k],
          x = k % w,
          y = Math.floor(k / area),
          z = Math.floor(k / w) % d;
        for (let j = 0; j < faces.length; j++) {
          const face = faces[j];
          if (face[3] & bits) continue;
          const pts = face[0],
            n = face[1] | (road ? 0x7f000000 : routeBelow[k % area] ? 0x30000000 : 0),
            rgb = face[2];
          for (let idx = 0; idx < 4; idx++) {
            const q = pts[idx];
            f[offset] = x + q[0];
            f[offset + 1] = y + q[1];
            f[offset + 2] = z + q[2];
            ints[offset + 3] = n;
            ints[offset + 4] = rgb;
            offset += 5;
          }
        }
        if (birth) range.push(begin, offset / 5, birth[q], death[q]);
      }
    triCount = num * 6;
    variable = new Uint32Array(triCount - plainCount);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength + 1200000, gl.DYNAMIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, f);
    num += 15000;
    if (!ebo) ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    if (true) {
      lowSize = Math.ceil(num / 10000) * 10000;
      const ix = new Uint32Array(lowSize * 6);
      for (let i = 0, k = 0; i < lowSize * 4; i += 4) {
        ix[k++] = i;
        ix[k++] = i + 1;
        ix[k++] = i + 2;
        ix[k++] = i + 2;
        ix[k++] = i + 1;
        ix[k++] = i + 3;
      }
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
    }
    window.meshCount = num;
    rebuildField = true;
    setLightAngle();
    needsShadow = true;
  }

  function camera(yaw, pitch, ratio, forLight = false) {
    const sy = Math.sin(yaw),
      cy = Math.cos(yaw),
      sp = Math.sin(pitch),
      cp = Math.cos(pitch);
    const look = [cp * sy, sp, cp * cy],
      right = [cy, 0, -sy],
      up = cross(look, right);
    const center = forLight
      ? [0, 1, 2].map((i) => (bounds[i + 3] + bounds[i]) * 0.5)
      : frame.center;
    const spread = [0, 1, 2].map((i) => (bounds[i + 3] - bounds[i]) * 0.5 + 0.25);
    const extent = (v) => v.reduce((acc, x, i) => acc + Math.abs(x) * spread[i], 0);
    const radius = forLight ? Math.max(extent(right), extent(up)) * 1.06 : frame.radius;
    const vec = (v, t) => v.map((x) => x / t);
    const a = vec(right, radius * ratio),
      b = vec(up, radius),
      c = vec(look, -(2.1 * Math.hypot(...spread) + 6));
    if (state.river && !forLight) {
      const distance = state.distance,
        near = 1.5,
        far = distance + 690;
      const C = (far + near) / (far - near),
        D = (-2 * near * far) / (far - near),
        h = dot(look, center) + distance;
      return [
        new Float32Array([
          a[0] * distance,
          b[0] * distance,
          -look[0] * C,
          -look[0],
          a[1] * distance,
          b[1] * distance,
          -look[1] * C,
          -look[1],
          a[2] * distance,
          b[2] * distance,
          -look[2] * C,
          -look[2],
          -dot(a, center) * distance,
          -dot(b, center) * distance,
          h * C + D,
          h,
        ]),
        look,
      ];
    }
    return [
      new Float32Array([
        a[0],
        b[0],
        c[0],
        0,
        a[1],
        b[1],
        c[1],
        0,
        a[2],
        b[2],
        c[2],
        0,
        -dot(a, center) + (forLight ? 0 : panX),
        -dot(b, center) + (forLight ? 0 : panY),
        -dot(c, center),
        1,
      ]),
      look,
    ];
  }
  let cast = 0,
    previous = -1;
  function render(picking = false) {
    const extra = packFaces(actors(building, state.t)),
      stream = new ArrayBuffer(extra.length * 80),
      fp = new Float32Array(stream),
      ip = new Uint32Array(stream);
    let i = 0;
    for (const [vertices, normal, color] of extra)
      for (const v of vertices) {
        fp.set(v, i);
        ip[i + 3] = normal;
        ip[i + 4] = color;
        i += 5;
      }
    gl.bindVertexArray(vao);
    updateRange();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, (triCount / 6) * 80, fp);
    if (previous !== state.step || state.t - cast > 1 || state.t < cast) {
      needsShadow = true;
      cast = state.t;
      previous = state.step;
    }

    if (!building) return;
    const mode = Number(state.sun) || 0;
    if (mode !== lastSun) setLightAngle();
    if (mode && (rebuildField || fieldCut !== +$('cut').value)) bakeVolume(+$('cut').value);
    const dpr = Math.min(1.45, settings.quality / cv.clientWidth, 2100 / cv.clientHeight);
    const width = Math.max(1, Math.round(cv.clientWidth * dpr)),
      height = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== width || cv.height !== height) {
      cv.width = width;
      cv.height = height;
    }
    function pass(prog, cam) {
      gl.useProgram(prog);
      const loc = (k) => gl.getUniformLocation(prog, k);
      gl.uniformMatrix4fv(loc('cam'), false, cam);
      gl.uniform1f(loc('cutoff'), +$('cut').value);
      if (prog === phong) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_3D, gridMap);
        gl.uniform1i(loc('field'), 1);
        gl.uniform1i(loc('daylight'), mode);
        gl.uniform1f(loc('seconds'), state.t);
        gl.uniform1f(loc('evening'), state.night);
        gl.uniform1f(loc('river'), state.river ? state.backdrop : 0);
        gl.uniform1f(loc('drizzle'), settings.light === 'rain' ? 1 : 0);
        gl.uniform1i(loc('quick'), state.busy ? 1 : 0);
        gl.uniform3fv(loc('cellSize'), fieldScale);
        gl.uniform3f(
          loc('eyeDir'),
          Math.sin(yaw) * Math.cos(pitch),
          Math.sin(pitch),
          Math.cos(yaw) * Math.cos(pitch),
        );
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, depth);
        gl.uniformMatrix4fv(loc('light'), false, lightView);
        gl.uniform3fv(loc('sunDir'), lightDir);
        gl.uniform1i(loc('marked'), state.mark ? 1 : 0);
        gl.uniform3fv(loc('accent'), accent);
        gl.uniform1f(loc('size'), S);
        gl.uniform1i(loc('pick'), picking ? 1 : 0);
        const k = focus + 1;
        gl.uniform3f(
          loc('marker'),
          (k & 255) / 255,
          ((k >> 8) & 255) / 255,
          ((k >> 16) & 255) / 255,
        );
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, visible, gl.UNSIGNED_INT, 0);
      gl.drawElements(gl.TRIANGLES, extra.length * 6, gl.UNSIGNED_INT, triCount * 4);
    }
    if (needsShadow) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
      gl.viewport(0, 0, S, S);
      pass(dep, lightView);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      needsShadow = false;
    }
    gl.viewport(0, 0, width, height);
    pass(phong, camera(yaw, pitch, width / height)[0]);
    if (state.night > 0.03 && settings.quality >= 1600) bloom(width, height, mode);
  }

  setup();
  cv.onwebglcontextlost = (e) => {
    e.preventDefault();
    fallback();
  };
  return {
    load(b, mask) {
      changes = mask;
      building = b;
      front = family.yaw;
      buildMesh();
    },
    draw(view) {
      if (!el.clientWidth) return;
      frame = view;
      yaw = state.yaw;
      pitch = state.pitch;
      panX = state.dx;
      panY = state.dy;
      if (state.cut !== +$('cut').value) needsShadow = true;
      render();
    },
    light(a) {
      front = a;
      setLightAngle();
    },
    validate() {
      if (gl.getError() || lightMode) throw Error('GL invalid');
    },
    shot() {
      return lightMode ? lite : cv;
    },
    refresh() {
      rebuildField = needsShadow = true;
    },
  };
}

function mountain(c, w, h, dusk, id = 'jiang') {
  const warm = id === 'yao' || id === 'meng' || id === 'pasture';
  let seed = 9853,
    r = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
  c.save();
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, dusk ? '#132338' : '#fcfbf3');
  g.addColorStop(0.58, dusk ? '#1f384d' : warm ? '#faf5e9' : '#f6f6ed');
  g.addColorStop(1, dusk ? '#608077' : warm ? '#ebdebe' : '#d7e7db');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  const q = Math.min(w, h),
    sunX = w * 0.895,
    sunY = h * 0.146,
    rad = 0.042 * q;
  let g2 = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, rad * 6);
  g2.addColorStop(0, dusk ? '#effcf824' : '#f5b76a24');
  g2.addColorStop(1, dusk ? '#f2fff300' : '#fbd69900');
  c.fillStyle = g2;
  c.fillRect(0, 0, w, h);
  if (dusk) {
    for (let i = 0; i < 162; i++) {
      const xx = r() * w,
        yy = r() * h * 0.76;
      c.globalAlpha = (0.15 + 0.65 * r()) * (1 - yy / h);
      c.fillStyle = '#fff8dd';
      const sz = r() * 1.5 + 0.55;
      c.fillRect(xx, yy, sz, sz);
    }
  }
  c.globalAlpha = dusk ? 0.74 : 0.43;
  c.fillStyle = dusk ? '#ffefc2' : '#e8915d';
  c.beginPath();
  c.arc(sunX, sunY, rad, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = 1;
  if (!dusk) {
    c.strokeStyle = '#607669aa';
    for (const [x, y, s] of [
      [-0.045, -0.016, 0.009],
      [-0.082, 0.007, 0.006],
      [-0.109, -0.017, 0.007],
      [-0.077, -0.033, 0.005],
    ]) {
      const a = sunX + x * w,
        b = sunY + y * q,
        size = s * w;
      c.lineWidth = size * 0.125;
      c.beginPath();
      c.moveTo(a - size, b - size * 0.33);
      c.quadraticCurveTo(a - size * 0.55, b - size * 0.38, a, b + size * 0.13);
      c.quadraticCurveTo(a + size * 0.32, b - size * 0.55, a + size * 0.73, b - size * 0.55);
      c.stroke();
    }
  }
  for (let i = 0; i < 4; i++) {
    let vals = Array.from(
      { length: 12 },
      (_, j) =>
        0.73 +
        i * 0.061 -
        (0.12 * Math.abs(j - 5.5)) / 5.5 -
        0.103 * r() +
        0.035 * Math.sin(4 * i + 4 * j),
    );
    for (let k = 0; k < 7; k++) {
      const l = [];
      for (let j = 0; j < vals.length - 1; j++)
        l.push(vals[j], (vals[j] + vals[j + 1]) * 0.5 + (r() - 0.5) * 0.08 * Math.pow(0.66, k));
      vals = [...l, vals.at(-1)];
    }
    const fog = c.createLinearGradient(0, h * (0.49 + i * 0.06), 0, h);
    fog.addColorStop(
      0,
      dusk ? 'rgba(8,31,51,.56)' : warm ? 'rgba(163,122,72,.14)' : 'rgba(65,117,108,.14)',
    );
    fog.addColorStop(
      1,
      dusk ? 'rgba(11,34,50,.33)' : warm ? 'rgba(160,131,84,.07)' : 'rgba(60,107,92,.055)',
    );
    c.fillStyle = fog;
    c.beginPath();
    c.moveTo(0, h);
    vals.forEach((y, j) => c.lineTo((w * j) / (vals.length - 1), y * h));
    c.lineTo(w, h);
    c.closePath();
    c.fill();
  }
  c.restore();
}

function fit(yaw, pitch) {
  const m = town(),
    [w, h, d] = m.d,
    a = Math.sin(yaw),
    b = Math.cos(yaw),
    e = Math.sin(pitch),
    f = Math.cos(pitch);
  const hi = [-1e4, -1e4, -1e4],
    lo = [1e4, 1e4, 1e4];
  for (let z = 0; z < d; z++)
    for (let x = 0; x < w; x++) {
      const H = bb[z * w + x];
      if (!H) continue;
      const U = (x + 0.5) * b - (z + 0.5) * a,
        T = (x + 0.5) * a + (z + 0.5) * b,
        V = -T * e;
      lo[0] = Math.min(lo[0], U);
      hi[0] = Math.max(hi[0], U);
      lo[1] = Math.min(lo[1], V);
      hi[1] = Math.max(hi[1], V + H * f);
      lo[2] = Math.min(lo[2], T * f);
      hi[2] = Math.max(hi[2], T * f + H * e);
    }
  const [u, v, t] = lo.map((n, i) => (n + hi[i]) / 2);
  const ratio = stage.clientWidth / stage.clientHeight;
  return {
    center: [b * u - a * e * v + a * f * t, f * v + e * t, -a * u - b * e * v + b * f * t],
    radius:
      Math.max((hi[0] - lo[0] + 2) / ratio, hi[1] - lo[1] + 2) * (ratio < 0.82 ? 0.535 : 0.543),
  };
}
