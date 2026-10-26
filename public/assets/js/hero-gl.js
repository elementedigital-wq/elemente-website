/* Elemente — HeroGL
   Transición WebGL entre diapositivas: barrido orgánico con ruido, desplazamiento,
   aberración cromática en el borde, Ken Burns y paralaje con el puntero.
   WebGL 1, sin dependencias. Si no hay WebGL devuelve null y el slider usa CSS. */
(function () {
  'use strict';

  var VERT = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  var FRAG = [
    'precision highp float;',
    'uniform sampler2D t0,t1;uniform vec2 res,s0,s1,mouse;uniform float prog,time,dir;',
    'varying vec2 v;',
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);',
    ' return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}',
    'float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}',
    'vec2 cover(vec2 uv,vec2 img,float z,vec2 off){',
    ' float rs=res.x/res.y,ri=img.x/img.y;vec2 sc=rs>ri?vec2(1.,ri/rs):vec2(rs/ri,1.);',
    ' return (uv-.5)*sc/z+.5+off;}',
    'void main(){',
    ' vec2 uv=v;',
    ' float nz=fbm(uv*vec2(3.,2.2)+vec2(time*.04,0.));',
    ' float w=dir>0.?uv.x:1.-uv.x;',
    ' float d=w*.62+nz*.38;',
    ' float sw=.18;float t=prog*(1.+2.*sw)-sw;',
    ' float m=smoothstep(d-sw,d+sw,t);',
    ' float band=m*(1.-m)*4.;',
    ' float kb=1.04+.025*sin(time*.11);',
    ' vec2 par=mouse*.012;',
    ' vec2 disp=vec2(dir*band*.14*(nz-.2),band*.03*(nz-.5));',
    ' vec2 a=cover(uv,s0,kb+prog*.06,par-disp);',
    ' vec2 b=cover(uv,s1,kb+(1.-prog)*.14,par+disp*1.4);',
    ' float ca=band*.012;',
    ' vec3 c0=vec3(texture2D(t0,a+vec2(ca,0.)).r,texture2D(t0,a).g,texture2D(t0,a-vec2(ca,0.)).b);',
    ' vec3 c1=vec3(texture2D(t1,b+vec2(ca,0.)).r,texture2D(t1,b).g,texture2D(t1,b-vec2(ca,0.)).b);',
    ' vec3 col=mix(c0,c1,m);',
    ' col+=vec3(0.,.9,.89)*band*.22*smoothstep(.35,.9,nz);',
    ' float vg=smoothstep(1.25,.35,length((uv-.5)*vec2(1.2,1.)));',
    ' col*=mix(.72,1.,vg);',
    ' gl_FragColor=vec4(col,1.);',
    '}'
  ].join('\n');

  function HeroGL(canvas, sources, onProgress) {
    var gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var prog;
    try {
      prog = gl.createProgram();
      gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    } catch (e) {
      return null;
    }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    var U = {};
    ['t0', 't1', 'res', 's0', 's1', 'mouse', 'prog', 'time', 'dir'].forEach(function (k) { U[k] = gl.getUniformLocation(prog, k); });
    gl.uniform1i(U.t0, 0);
    gl.uniform1i(U.t1, 1);

    var textures = [], sizes = [], loaded = 0, current = 0, target = 0;
    var state = { prog: 0, dir: 1 };
    var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    var running = false, visible = true, raf = 0, start = performance.now(), isReady = false;

    function makeTex(img) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    }

    var ready = Promise.all(sources.map(function (src, i) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.decoding = 'async';
        img.onload = function () {
          textures[i] = makeTex(img);
          sizes[i] = [img.naturalWidth, img.naturalHeight];
          loaded++;
          if (onProgress) onProgress(loaded / sources.length);
          resolve(true);
        };
        img.onerror = function () { loaded++; if (onProgress) onProgress(loaded / sources.length); resolve(false); };
        img.src = src;
      });
    })).then(function (ok) {
      if (!ok[0]) throw new Error('hero texture');
      // Una textura fallida reutiliza la primera para no romper la secuencia.
      for (var i = 0; i < sources.length; i++) if (!textures[i]) { textures[i] = textures[0]; sizes[i] = sizes[0]; }
      isReady = true;
      resize();
      play();
      return api;
    });

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      var w = canvas.clientWidth, h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.res, canvas.width, canvas.height);
    }

    function draw(now) {
      raf = 0;
      if (!running || !visible || !isReady || !sizes[current] || !sizes[target]) return;
      mouse.x += (mouse.tx - mouse.x) * 0.06;
      mouse.y += (mouse.ty - mouse.y) * 0.06;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, textures[current]);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, textures[target]);
      gl.uniform2f(U.s0, sizes[current][0], sizes[current][1]);
      gl.uniform2f(U.s1, sizes[target][0], sizes[target][1]);
      gl.uniform1f(U.prog, state.prog);
      gl.uniform1f(U.dir, state.dir);
      gl.uniform1f(U.time, (now - start) / 1000);
      gl.uniform2f(U.mouse, mouse.x, mouse.y);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      raf = requestAnimationFrame(draw);
    }
    function play() { running = true; if (!raf) raf = requestAnimationFrame(draw); }
    function pause() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

    var tween = null;
    var api = {
      ready: ready,
      resize: resize,
      setVisible: function (on) { visible = on; if (on && isReady) play(); },
      setMouse: function (x, y) { mouse.tx = x; mouse.ty = y; },
      /* Cambia a la diapositiva i; usa GSAP si está disponible. */
      goTo: function (i, dir, duration) {
        if (tween) { tween.kill(); current = target; state.prog = 0; }
        if (i === current) return;
        target = i;
        state.dir = dir >= 0 ? 1 : -1;
        state.prog = 0;
        var done = function () { current = target; state.prog = 0; tween = null; };
        if (window.gsap) {
          tween = window.gsap.to(state, { prog: 1, duration: duration || 1.6, ease: 'power2.inOut', onComplete: done });
        } else { done(); }
      },
      destroy: function () { pause(); }
    };
    return api;
  }

  window.HeroGL = HeroGL;
})();
