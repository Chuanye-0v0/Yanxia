// SPDX-License-Identifier: GPL-3.0-only
// GL vertices carry a packed cell ID for picking and a byte marking changed cells.
function scene(el, accent, { state, recipes, geo, cutoff, schedule }) {
  const [cv, lite] = el.querySelectorAll('canvas');
  let litePick,
    lightMode = false,
    glReady = false,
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
  isChanged=nData.w;posW=pos;normal=norm;tint=col;code=ident.rgb;
  sun=(light*vec4(pos+norm*.028,1.)).xyz*.5+.5;
  gl_Position=ident.w*255.>=cutoff-.45 ? vec4(0,0,3,1) : cam*vec4(pos,1);
}`;
  const fsrc = `
precision highp float;
precision highp sampler2DShadow;
in vec4 tint;in vec3 normal;in vec3 posW;in vec3 sun;
flat in vec3 code;
uniform sampler2DShadow shade;
uniform highp sampler3D field;
uniform int daylight;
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
 if(daylight!=0 && !marked){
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
 c=pow(max(c,vec3(0)),vec3(.93));
 if(daylight!=0 && !marked){
    bool dusk=daylight==2;
    // Block-normal hemisphere probes: contact shadows, local sky and warm bounce.
    vec3 tangent=normalize(cross(n,abs(n.y)<.98?vec3(0.,1.,0.):vec3(0.,0.,1.)));
    vec3 bitan=cross(n,tangent);
    vec3 tap=posW+n*.55;
    vec3 fieldP=probe(tap);
    vec3 around=probe(tap+tangent*.62)+probe(tap-tangent*.62)+probe(tap+bitan*.62)+probe(tap-bitan*.62);
    vec3 env=mix(fieldP,around*.25,.32);
    float ao=max(.42,1.-.53*fieldP.r-.123*around.r);
    float sky=.37+.63*env.g;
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
    vec3 amb=mix(vec3(.41,.50,.69),vec3(.31,.40,.62),float(dusk))*(.91+.22*n.y);
    vec3 indirect=(amb*sky+bounce)*(.43+.57*ao);
    vec3 direct=dusk?vec3(.69,.39,.22):vec3(1.16,.91,.60);
    vec3 radiance=indirect+direct*ndl*shadow*(.69+.31*ao);
    radiance+=vec3(1.,.55,.18)*warm*(dusk?1.15:.30)*(.6+.4*ao);
    vec3 lit=base*radiance+vec3(1.,.43,.105)*warm*(dusk?.17:.043);
    // Roof glaze and a weak sky sheen only on upward-facing surfaces.
    float spec=pow(max(0.,dot(n,normalize(eyeDir+sunDir))),22.);
    if(kind==15||kind==16||kind==128){
        lit+=direct*spec*ndl*shadow*.16;
        lit+=vec3(.095,.125,.16)*sky*max(n.y,0.)*pow(1.-max(dot(n,eyeDir),0.),2.);
    }
    if(kind==128)lit=mix(lit,vec3(.15,.59,.63)*(.34+.56*sky),.62);
    if(kind==19&&tint.g>.68&&tint.b>.62){
        lit=mix(lit,vec3(.70,.79,.82)*(.54+.42*sky),.36);
        if(dusk)lit=mix(lit,vec3(1.,.65,.31),.49+.33*env.b+.045*tone);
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
    lit=max(lit,vec3(0.));
    c=min(lit,vec3(.84))+.16*(1.-exp(-max(lit-.84,vec3(0.))*6.25));
    c=pow(c,vec3(.89));
 }
 if(kind==254){
  float lampY=fract(posW.y);
  c=(lampY>.185&&lampY<.765)?vec3(.20,.91,1.0):vec3(.15,.20,.23);
 }
 if(max(max(abs(code.r-marker.r),abs(code.g-marker.g)),abs(code.b-marker.b))<.0005)c=vec3(.96,.24,.12);
 if(marked){
   float gray=dot(c,vec3(.26,.58,.16));
   c=isChanged>.5?accent*(.66+gray*.54):mix(vec3(gray*.73+.18),c,.13);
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
  const S = window.innerWidth < 720 ? 1024 : 1536;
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
      [4, gl.UNSIGNED_BYTE, true, 20],
    ];
    desc.forEach(([n, t, norm, o], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, t, norm, 24, o);
    });
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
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
      for (const [slot, ax, ay, az, bx, by, bz, cx, cy, cz, tri] of r.quads ||
        (gid < 0 ? cube : geo[gid])) {
        const a = [ax, ay, az],
          b = [bx, by, bz],
          c = [cx, cy, cz];
        const normal = cross(minus(b, a), minus(c, a)),
          length = Math.hypot(...normal);
        if (length < 0.000001) continue;
        const vert = [a, b, c, tri ? c : b.map((v, i) => v + c[i] - a[i])];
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
        const flag =
          name === 'minecraft:wall_torch' && color === 0x835535
            ? 16
            : name.startsWith('domum_ornamentum:') && name.endsWith('_light')
              ? slot === 0
                ? 255
                : 16
              : name.endsWith(':soul_lantern')
                ? 254
                : name.endsWith(':lantern')
                  ? 21
                  : name.includes('wall_compat') && Object.values(mats).some((m) => m.includes('azalea'))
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
                                    Math.max((color >> 16) & 255, (color >> 8) & 255, color & 255) < 120
                                  ? 15
                                  : name === 'minecraft:cracked_stone_bricks'
                                    ? 25
                                    : name === 'minecraft:mossy_stone_bricks'
                                      ? 26
                                      : name.match(/stone_brick|deepslate_tile/)
                                        ? 16
                                        : name.endsWith('white_concrete')
                                          ? 17
                                          : name.endsWith('_light')
                                            ? 18
                                            : name.includes('paperwall') &&
                                                Object.values(mats).some((m) => m.includes('glass'))
                                              ? 19
                                              : 0;
        const rgba = ((color >> 16) & 255) | (color & 65280) | ((color & 255) << 16) | (flag << 24);
        faces.push([vert, normal32, rgba]);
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
  let pickTarget = null;
  function setLightAngle() {
    lastSun = Number(state.sun) || 0;
    const a =
      lastSun === 1 ? [front - 0.86, 0.73] : lastSun === 2 ? [front - 1.13, 0.315] : [front - 0.72, 1.03];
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
    for (const [id, keys] of building.groups) {
      const [name, props, materials] = recipe(id);
      const lamp = /lantern|torch|glowstone|shroomlight|end_rod|_light$/.test(name);
      const opacity = lamp
        ? 0.03
        : /vine|sapling|flower|grass$|bamboo|potted|post|fence|panel|sign|chain/.test(name)
          ? 0.11
          : /glass|leaves|paperwall|shingle|slab|stairs|wall_compat/.test(name)
            ? 0.46
            : 1;
      for (const k of keys) {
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
    gl.uniform1f(gl.getUniformLocation(combinePass, 'boost'), mode === 2 ? 1.12 : 0.47);
    gl.uniform1f(
      gl.getUniformLocation(combinePass, 'falloff'),
      Math.max(-1, Math.min(3, Math.log2(h / (32 * frame.radius)))),
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
  }

  // One upload per upgrade. The animation draws a sliding window of this
  // buffer and updates only the transient scaffold and actors at the end.
  let offsets, propsCount, uploadedProps;
  const extraBytes = 2 * 1024 * 1024;
  const order = [0, 1, 2, 2, 1, 3];
  function updateActors() {
    if (uploadedProps === building.props) return;
    const faces = packFaces(building.props);
    const data = new ArrayBuffer(faces.length * 6 * 24),
      f = new Float32Array(data),
      ints = new Uint32Array(data);
    let i = 0;
    for (const [pts, n, rgb] of faces)
      for (const j of order) {
        f.set(pts[j], i);
        ints[i + 3] = n;
        ints[i + 4] = rgb;
        i += 6;
      }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, triCount * 24, f);
    propsCount = i / 6;
    uploadedProps = building.props;
    needsShadow = true;
  }
  function buildMesh() {
    if (lightMode) {
      const [w, h, d] = building.d;
      indices = new Int32Array(w * h * d).fill(-3);
      for (const [id, ks] of building.groups) for (const k of ks) indices[k] = id;
      return;
    }
    const [w, h, d] = building.d;
    indices = new Int32Array(w * h * d).fill(-3);
    const groups = [];
    let num = 0;
    for (const [id, ks] of building.groups) {
      for (const k of ks) indices[k] = id;
      const r = recipe(id);
      const faces = r.mesh || (r.mesh = packFaces(r));
      if (!faces.length && !building.site) continue;
      groups.push([faces, ks]);
      num += faces.length * ks.length;
    }
    if (
      num > 340000 ||
      h > 255 ||
      Math.max(w, h, d) + 4 > gl.getParameter(gl.MAX_3D_TEXTURE_SIZE) ||
      w * d * h > 1700000
    ) {
      useLite();
      return;
    }
    const data = new ArrayBuffer(num * 6 * 24),
      f = new Float32Array(data),
      ints = new Uint32Array(data);
    let offset = 0;
    let cell = 0;
    offsets = building.site ? new Uint32Array(building.site.c.ordered.length + 1) : null;
    uploadedProps = null;
    bounds = [1e5, 1e5, 1e5, -1e5, -1e5, -1e5];
    for (const [faces, ks] of groups)
      for (const k of ks) {
        const x = k % w,
          y = Math.floor(k / (w * d)),
          z = Math.floor(k / w) % d;
        if (offsets) offsets[cell++] = offset / 6;
        const code = (k + 1) | (y << 24);
        bounds[0] = Math.min(bounds[0], x);
        bounds[1] = Math.min(bounds[1], y);
        bounds[2] = Math.min(bounds[2], z);
        bounds[3] = Math.max(bounds[3], x + 1);
        bounds[4] = Math.max(bounds[4], y + 1);
        bounds[5] = Math.max(bounds[5], z + 1);
        for (const [pts, n, rgb] of faces) {
          for (let idx = 0; idx < 6; idx++) {
            const q = pts[order[idx]];
            f[offset] = x + q[0];
            f[offset + 1] = y + q[1];
            f[offset + 2] = z + q[2];
            ints[offset + 3] = n | (changes?.[k] ? 0x7f000000 : 0);
            ints[offset + 4] = rgb;
            ints[offset + 5] = code;
            offset += 6;
          }
        }
      }
    if (!num) bounds = [0, 0, 0, w, h, d];
    triCount = offset / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    if (offsets) {
      offsets[cell] = triCount;
      bounds = [-5, -1, -1, w + 5, h + 4, d + 6];
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength + extraBytes, gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, f);
    } else gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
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
    const center = forLight ? [0, 1, 2].map((i) => (bounds[i + 3] + bounds[i]) * 0.5) : frame.center;
    const spread = [0, 1, 2].map((i) => (bounds[i + 3] - bounds[i]) * 0.5 + 0.25);
    const extent = (v) => v.reduce((acc, x, i) => acc + Math.abs(x) * spread[i], 0);
    const radius = forLight ? Math.max(extent(right), extent(up)) * 1.06 : frame.radius;
    const vec = (v, t) => v.map((x) => x / t);
    const a = vec(right, radius * ratio),
      b = vec(up, radius),
      c = vec(look, -(2.1 * Math.hypot(...spread) + 6));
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
  // The visible canvas can use MSAA. Picking needs one exact, unblended ID per pixel.
  function bindPickTarget(w, h) {
    if (!pickTarget)
      pickTarget = {
        fb: gl.createFramebuffer(),
        color: gl.createRenderbuffer(),
        depth: gl.createRenderbuffer(),
      };
    const t = pickTarget;
    if (!t.fb || !t.color || !t.depth) return false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
    if (t.w !== w || t.h !== h) {
      for (const [buffer, format, attachment] of [
        [t.color, gl.RGBA8, gl.COLOR_ATTACHMENT0],
        [t.depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ]) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
      }
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
      t.w = w;
      t.h = h;
    }
    return true;
  }
  function render(picking = false) {
    if (!building) return;
    if (lightMode) {
      const target = lite,
        ratio = Math.min(1.35, 1100 / Math.max(1, target.clientWidth));
      target.width = Math.max(1, Math.round(target.clientWidth * ratio));
      target.height = Math.max(1, Math.round(target.clientHeight * ratio));
      litePick = window.drawLite(
        target,
        building.site ? { ...building, groups: siteGroups(building.site) } : building,
        recipes,
        {
          yaw,
          pitch,
          scale,
          panX,
          panY,
          cut: cutoff(),
          ground: true,
          focus,
          frame,
          mark: state.mark ? changes : null,
          accent,
        },
      );
      return;
    }
    if (building.site) updateActors();
    const mode = building.site ? 0 : Number(state.sun) || 0;
    if (mode !== lastSun) setLightAngle();
    if (mode && (rebuildField || fieldCut !== cutoff())) bakeVolume(cutoff());
    const dpr = Math.min(
      building.site ? 1.22 : 1.7,
      Math.max(devicePixelRatio, 1.32),
      2300 / Math.max(cv.clientWidth, cv.clientHeight, 1),
    );
    const width = picking ? cv.width : Math.max(1, Math.round(cv.clientWidth * dpr)),
      height = picking ? cv.height : Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== width || cv.height !== height) {
      cv.width = width;
      cv.height = height;
    }
    function pass(prog, cam) {
      gl.useProgram(prog);
      const loc = (k) => gl.getUniformLocation(prog, k);
      gl.uniformMatrix4fv(loc('cam'), false, cam);
      gl.uniform1f(loc('cutoff'), cutoff());
      if (prog === phong) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_3D, gridMap);
        gl.uniform1i(loc('field'), 1);
        gl.uniform1i(loc('daylight'), mode);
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
        const k = building.site ? 0xffffff : focus + 1;
        gl.uniform3f(loc('marker'), (k & 255) / 255, ((k >> 8) & 255) / 255, ((k >> 16) & 255) / 255);
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (building.site) {
        const { first, last } = building.site;
        gl.drawArrays(gl.TRIANGLES, offsets[first], offsets[last] - offsets[first]);
        gl.drawArrays(gl.TRIANGLES, triCount, propsCount);
      } else gl.drawArrays(gl.TRIANGLES, 0, triCount);
    }
    if (needsShadow) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
      gl.viewport(0, 0, S, S);
      pass(dep, lightView);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      needsShadow = false;
    }
    if (picking && !bindPickTarget(width, height)) return false;
    gl.viewport(0, 0, width, height);
    pass(phong, camera(yaw, pitch, width / height)[0]);
    if (mode && !picking && !state.mark) bloom(width, height, mode);
    return true;
  }

  function useLite() {
    cv.hidden = true;
    lite.hidden = false;
    lightMode = true;
    if (building) buildMesh();
  }
  function setupGL() {
    try {
      setup();
      glReady = true;
    } catch {
      glReady = false;
      useLite();
    }
  }
  function loadModel() {
    litePick = null;
    lightMode = !glReady;
    cv.hidden = lightMode;
    lite.hidden = !lightMode;
    if (building) buildMesh();
  }
  setupGL();
  cv.onwebglcontextlost = (e) => {
    e.preventDefault();
    glReady = false;
    useLite();
    schedule();
  };
  cv.onwebglcontextrestored = () => {
    pickTarget = gridMap = screenCopy = glowTex = glowFB = glowPass = combinePass = null;
    savedW = savedH = 0;
    setupGL();
    loadModel();
    schedule();
  };
  return {
    load(b, mask) {
      changes = mask;
      building = b;
      front = b.yaw ?? 0.53;
      frame = null;
      loadModel();
    },
    draw(view) {
      if (!el.clientWidth) return;
      frame = view;
      focus = Number.isInteger(state.focus) ? state.focus : -1;
      yaw = state.yaw;
      pitch = state.pitch;
      panX = state.dx;
      panY = state.dy;
      if (state.cut !== cutoff()) needsShadow = true;
      render();
    },
    pick(u, v) {
      if (!building || !frame || !(u >= 0 && u < 1 && v >= 0 && v < 1)) return -1;
      if (lightMode) return litePick?.pick(u * lite.width, v * lite.height) ?? -1;
      const dither = gl.isEnabled(gl.DITHER),
        blend = gl.isEnabled(gl.BLEND);
      const fb = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      try {
        gl.disable(gl.DITHER);
        gl.disable(gl.BLEND);
        if (!render(true)) return -1;
        const px = new Uint8Array(4);
        gl.readPixels(
          Math.floor(u * cv.width),
          cv.height - 1 - Math.floor(v * cv.height),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          px,
        );
        const id = px[0] + (px[1] << 8) + (px[2] << 16) - 1;
        return id >= 0 && id < indices.length && indices[id] !== -3 ? id : -1;
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        if (dither) gl.enable(gl.DITHER);
        if (blend) gl.enable(gl.BLEND);
      }
    },
    software() {
      return lightMode;
    },
    shot() {
      return lightMode ? lite : cv;
    },
    refresh() {
      needsShadow = true;
    },
  };
}
function fit(b, points, yaw, pitch, ratio, padFactor) {
  const [w, h, d] = b.d,
    sy = Math.sin(yaw),
    cy = Math.cos(yaw),
    sp = Math.sin(pitch),
    cp = Math.cos(pitch);
  let L = Infinity,
    R = -Infinity,
    B = Infinity,
    T = -Infinity,
    D0 = Infinity,
    D1 = -Infinity;
  for (const idx of points) {
    const x = (idx % w) + 0.5,
      y = Math.floor(idx / (w * d)) + 0.5,
      z = (Math.floor(idx / w) % d) + 0.5;
    const u = x * cy - z * sy,
      v = y * cp - x * sy * sp - z * cy * sp,
      q = x * sy * cp + y * sp + z * cy * cp;
    D0 = Math.min(D0, q);
    D1 = Math.max(D1, q);
    L = Math.min(L, u);
    R = Math.max(R, u);
    B = Math.min(B, v);
    T = Math.max(T, v);
  }
  if (!isFinite(L)) return { center: [w / 2, h / 2, d / 2], radius: Math.max(...b.d) };
  const u = (L + R) * 0.5,
    v = (T + B) * 0.5,
    a = (D0 + D1) * 0.5,
    pad = (Math.abs(sy) + Math.abs(cy)) * 0.5;
  return {
    center: [cy * u - sy * sp * v + sy * cp * a, cp * v + sp * a, -sy * u - cy * sp * v + cy * cp * a],
    radius:
      Math.max((0.5 * (R - L) + pad) / ratio, 0.5 * (T - B) + pad * Math.abs(sp) + cp * 0.5) * padFactor,
  };
}
