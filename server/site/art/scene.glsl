// The drawings as 3D shapes (signed distances). woodcut.py turns light and shadow into carved lines.
precision highp float;
uniform vec2 size; uniform int pass; uniform int scene; uniform vec3 cam; uniform vec3 aim; uniform float zoom;

float H; // carving coordinate of the nearest part: lines are cut where it crosses regular steps
vec2 R;  // nearest distance, part number
void U(float d, float id, float h) { if (d < R.x) { R = vec2(d, id); H = h; } }

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float cyl(vec3 p, float r, float h, float e) { vec2 d = vec2(length(p.xz) - r + e, abs(p.y) - h + e); return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - e; }
float cone(vec3 p, vec3 a, vec3 b, float ra, float rb, out float t) { vec3 pa = p - a, ba = b - a; t = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.); return length(pa - ba * t) - mix(ra, rb, t); }
float torus(vec3 p, float r, float w) { return length(vec2(length(p.xy) - r, p.z)) - w; }

void head(vec3 p, float yaw, float pitch, float shut) {
  p -= vec3(0, 1.98, .06); p.xz *= rot(yaw); p.yz *= rot(pitch);
  vec3 m = vec3(abs(p.x), p.yz);
  float skull = box(p - vec3(0, .06, 0), vec3(.47, .41, .43), .13);
  skull = max(skull, -box(p - vec3(0, .07, .5), vec3(.37, .15, .17), .05));
  skull = max(skull, -box(vec3(p.x, abs(abs(p.y - .08) - .12) - .06, p.z + .43), vec3(.27, .022, .05), .01));
  U(skull, 1., p.y + p.x * .25);
  U(box(p - vec3(0, .07, .33), vec3(.36, .15, .03), .02), 3., p.y);
  vec3 e = m - vec3(.165, .07, .38); e.yz = vec2(e.z, e.y);
  if (shut > .5) U(box(m - vec3(.165, .05, .37), vec3(.09, .014, .02), .008), 4., p.y);
  else { U(cyl(e, .082, .04, .012), 4., p.y); }
  U(box(p - vec3(0, .2, .43), vec3(.41, .085, .12), .035), 2., p.x + p.y);
  U(box(p - vec3(0, .48, -.02), vec3(.09, .05, .38), .03), 2., p.z);
  float jaw = box(p - vec3(0, -.41, .07), vec3(.35, .13, .36), .07);
  jaw = max(jaw, -box(vec3(mod(p.x + .05, .1) - .05, p.y + .41, p.z - .44), vec3(.018, .07, .06), .01) );
  U(jaw, 5., p.x);
  vec3 c = m - vec3(.5, .02, -.02); c.xy = vec2(c.y, c.x);
  U(cyl(c, .19, .07, .03), 6., p.y + p.z); U(cyl(c - vec3(0, .07, 0), .09, .04, .02), 2., p.y);
}

void arm(vec3 p, float s, vec3 elbow, vec3 wrist, vec3 tip) {
  vec3 sh = vec3(s * 1.02, 1.1, 0.); float t;
  float d = length((p - sh) * vec3(1, 1, 1.05)) - .35; U(d, 10., p.y + p.z * .4);
  vec3 k = p - sh - vec3(s * .3, .02, .06); k.xy = vec2(k.y, k.x); U(cyl(k, .16, .07, .03), 2., p.y);
  d = cone(p, sh, elbow, .21, .17, t); U(d, 11., t * length(elbow - sh));
  U(length(p - elbow) - .215, 12., p.y);
  d = cone(p, elbow, wrist, .2, .15, t); U(d, 13., t * length(wrist - elbow));
  d = cone(p, mix(elbow, wrist, .8), mix(elbow, wrist, .97), .2, .185, t); U(d - .01, 14., t * .2);
  d = cone(p, wrist, tip, .13, .12, t); U(d, 15., p.y);
}

void book(vec3 p) { // held open, covers toward us
  p -= vec3(0, .74, 1.2); p.yz *= rot(.16);
  float s = sign(p.x); p.x = abs(p.x); vec3 q = p; q.xz *= rot(-.3);
  float cover = box(q - vec3(.36, 0, 0), vec3(.36, .5, .022), .012);
  float fr = max(abs(q.x - .37) - .27, abs(q.y) - .41); 
  vec2 mark = abs(q.xy - vec2(.37, .02)); float gem = abs(mark.x + mark.y * .8 - .15);
  bool gilt = abs(fr) < .012 || gem < .013 || mark.x + mark.y * .8 < .05 || (mark.x < .17 && abs(mark.y - .3) < .009);
  U(cover, gilt ? 4. : 20., q.y + q.x * .3);
  U(box(q - vec3(.35, .0, -.06), vec3(.335, .47, .045), .01), 21., q.z * 3.);
  U(cyl(p - vec3(0, 0, -.02), .05, .5, .01), 20., p.y);
}

void sheet(vec3 p, vec3 o, float a) { p -= o; p.xy *= rot(a); p.xz *= rot(.25); p.z += p.y * p.y * .12;
  float ln = 1.; if (p.y < .3 && p.y > -.42 && abs(p.x) < .27) ln = abs(mod(p.y, .12) - .06);
  float head = max(abs(p.x + .08) - .19, abs(p.y - .4) - .035);
  U(box(p, vec3(.36, .52, .012), .008), (ln < .012 || head < 0.) ? 3. : 22., p.y); }

void leg(vec3 p, vec3 hip, vec3 knee, vec3 ankle) {
  p.x = abs(p.x); float t;
  float d = cone(p, hip, knee, .23, .19, t); U(d, 11., t * length(knee - hip));
  U(length(p - knee) - .23, 12., p.y + p.z);
  d = cone(p, knee, ankle, .19, .16, t); U(d, 13., t * length(ankle - knee));
  vec3 b = p - ankle - vec3(.02, -.2, .16);
  U(box(b, vec3(.25, .17, .42), .1), 5., b.z + b.y * .5); U(box(b + vec3(0, .15, 0), vec3(.28, .045, .45), .03), 3., b.z);
}

void books(vec3 p);
void robot(vec3 p) {
  float yaw = -.42, pitch = -.27, shut = 0.;
  if (scene == 1) { yaw = 2.75; pitch = -.05; }
  if (scene == 2) { yaw = .5; pitch = .02; }
  head(p, yaw, pitch, shut);
  U(cyl(p - vec3(0, 1.45, 0), .2 + .02 * sin(p.y * 55.), .16, .01), 7., p.y);
  vec3 q = p - vec3(0, .78, 0); q.x /= mix(.74, 1.04, smoothstep(-.7, .6, q.y));
  float chest = box(q, vec3(.86, .62, .43 + .05 * q.y), .16) * .8;
  chest = max(chest, -(abs(abs(q.x) - .5) - .014 + step(q.z, 0.) + step(.03, .43 - q.z) * 0.) );
  U(chest, 8., p.y * .9 + p.x * p.x * .28);
  U(torus((p - vec3(0, 1.36, .02)).xzy, .3, .075), 9., atan(p.x, p.z) * .4);
  U(cyl(p - vec3(0, .02, 0), .52 + .02 * sin(p.y * 42.), .3, .02), 7., p.y);
  if (scene == 0) {
    leg(p, vec3(.3, -.1, .1), vec3(.56, -.06, 1.), vec3(.5, -.95, 1.06)); books(p + vec3(0, .97, -.05));
    arm(p, 1., vec3(1.3, .32, .3), vec3(.98, .52, .98), vec3(.82, .62, 1.12));
    arm(p, -1., vec3(-1.3, .32, .3), vec3(-.98, .52, .98), vec3(-.82, .62, 1.12));
    book(p); vec3 m = vec3(abs(p.x), p.yz); float t;
    for (int i = 0; i < 4; i++) { float y = .43 + float(i) * .115; U(cone(m, vec3(.78, y, 1.14), vec3(.5, y + .035, 1.26), .055, .046, t), 15., m.x); }
  } else leg(p, vec3(.3, -.2, 0), vec3(.4, -.92, .1), vec3(.42, -1.5, 0));
  if (scene == 1) {
    arm(p, 1., vec3(1.32, .3, .1), vec3(1.2, -.3, .3), vec3(1.18, -.5, .34));
    arm(p, -1., vec3(-1.32, .3, .1), vec3(-1.2, -.3, .3), vec3(-1.18, -.5, .34));
  } else if (scene == 2) {
    arm(p, 1., vec3(1.36, .36, .25), vec3(1.5, .78, .95), vec3(1.5, .92, 1.08));
    arm(p, -1., vec3(-1.32, .3, .1), vec3(-1.2, -.3, .3), vec3(-1.18, -.5, .34));
    sheet(p, vec3(1.5, 1.38, 1.18), -.12); float t;
    for (int i = 0; i < 3; i++) { float x = 1.4 + float(i) * .11; U(cone(p, vec3(x, .86, 1.16), vec3(x + .01, 1.05, 1.27), .052, .044, t), 15., p.y); }
  }
}

void padlock(vec3 p) {
  p.xz *= rot(.45);
  U(box(p - vec3(0, -.35, 0), vec3(.78, .62, .3), .14), 8., p.y + p.x * .3);
  U(box(p - vec3(0, -.35, .29), vec3(.6, .45, .035), .05), 10., p.x + p.y * .5);
  vec3 s = p - vec3(0, .45, 0); float d = s.y > 0. ? torus(s, .5, .12) : length(vec2(abs(s.x) - .5, s.z)) - .12; d = max(d, -s.y - .5);
  U(d, 11., s.y > 0. ? atan(s.x, s.y) * .5 : s.y);
  vec3 k = p - vec3(0, -.27, .33); U(min(length(k.xy) - .1, max(abs(k.x) - .045 + k.y * .12, abs(k.y + .17) - .17)) + step(.03, abs(k.z)), 3., p.y);
  U(cyl((p - vec3(0, -.32, .32)).xzy, .24, .035, .02), 2., p.y);
  for (int i = 0; i < 4; i++) { vec2 c = vec2(i < 2 ? .5 : -.5, (i == 0 || i == 2) ? -.02 : -.68); U(length(p - vec3(c, .32)) - .05, 2., p.y); }
}

void books(vec3 p) { // a pile
  vec3 q; float y = -.95;
  for (int i = 0; i < 5; i++) {
    float f = float(i), h = i == 1 || i == 3 ? .13 : .18, w = 1.05 - .07 * f + (i == 2 ? .14 : 0.);
    y += h; q = p - vec3(.06 * sin(f * 2.3), y, 0); q.xz *= rot(.3 + .28 * sin(f * 1.9 + .5)); y += h;
    float cover = max(box(q, vec3(w, h, .7), .03), -box(q - vec3(0, 0, .12), vec3(w + .1, h - .035, .7), .01));
    cover = min(cover, box(q - vec3(0, 0, .66), vec3(w, h, .035), .03));
    bool band = abs(abs(q.x) - w * .62) < .035;
    U(cover, band ? 4. : (i == 1 || i == 4 ? 10. : 20.), q.x + q.y);
    U(box(q - vec3(0, 0, -.02), vec3(w - .05, h - .03, .64), .01), 21., q.y * 2.);
  }
}

float map(vec3 p) { R = vec2(1e3, 0); H = 0.; if (scene < 3) robot(p); else if (scene == 3) padlock(p); else books(p); return R.x; }
vec3 normal(vec3 p) { // a loop, so the compiler sees the whole scene only once
  vec3 n = vec3(0);
  for (int i = 0; i < 4; i++) { vec3 e = i == 0 ? vec3(1, -1, -1) : i == 1 ? vec3(-1, -1, 1) : i == 2 ? vec3(-1, 1, -1) : vec3(1); n += e * map(p + e * .0012); }
  return normalize(n);
}

float albedo(float id) {
  if (id == 3.) return .0; if (id == 4.) return 3.; if (id == 20.) return .17; if (id == 15.) return 1.7; if (id == 21.) return 1.25; if (id == 22.) return 1.6;
  if (id == 7. || id == 12.) return .5; if (id == 6. || id == 9. || id == 14.) return .62; return 1.; }

vec4 pack(float v) { v = clamp(v, 0., .99999) * 255.; return vec4(floor(v) / 255., fract(v), 0, 1); }

void main() {
  vec2 uv = (gl_FragCoord.xy - .5 * size) / size.y;
  vec3 f = normalize(aim - cam), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f), d = normalize(f * zoom + uv.x * r + uv.y * u);
  float t = 2.; bool hit = false;
  for (int i = 0; i < 220; i++) { float s = map(cam + d * t); if (s < .0008) { hit = true; break; } t += s * .8; if (t > 14.) break; }
  if (!hit) { gl_FragColor = vec4(0, 0, 0, 1); return; }
  vec3 p = cam + d * t; map(p); float id = R.y, h = H;
  if (pass == 1) { gl_FragColor = pack(h / 8. + .5); return; }
  if (pass == 2) { gl_FragColor = pack(t / 14.); return; }
  vec3 n = normal(p);
  if (pass == 3) { gl_FragColor = vec4(n * .5 + .5, 1); return; }
  vec3 L = normalize(vec3(-.62, .62, .62)); float sh = 1., a = .03;
  for (int i = 0; i < 50; i++) { float s = map(p + n * .01 + L * a); sh = min(sh, 9. * s / a); a += clamp(s, .015, .2); if (sh < .01 || a > 4.) break; }
  float ao = 0.; for (int i = 1; i < 5; i++) { float g = .06 * float(i); ao += (g - map(p + n * g)) / g * .25; }
  float lit = max(dot(n, L), 0.) * clamp(sh, 0., 1.), back = pow(max(dot(n, normalize(vec3(.9, .1, -.25))), 0.), 1.5) * .55;
  float spec = pow(max(dot(n, normalize(L - d)), 0.), 22.) * clamp(sh, 0., 1.);
  float tone = (lit * .95 + back + (id == 15. ? .16 : .05)) * clamp(1. - ao * .8, 0., 1.) * albedo(id) + spec * .5;
  gl_FragColor = vec4(clamp(id == 4. ? 1. : tone * .8, 0., 1.), id / 32., 1, 1);
}
