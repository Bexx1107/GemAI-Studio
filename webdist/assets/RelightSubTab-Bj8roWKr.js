const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/vendor-jszip-pLvUkIGo.js","assets/rolldown-runtime-C_36Fl_j.js"])))=>i.map(i=>d[i]);
import{r as e}from"./rolldown-runtime-C_36Fl_j.js";import{V as t,Y as n,b as r,ht as i,o as a}from"./vendor-icons-CBdXolrz.js";import{Q as o,X as s,_ as c,a as l,c as u,et as d,h as f,m as p,nt as m,y as h}from"./Shared-DZCtOYZw.js";import{d as g,f as _,h as v,m as y,o as b}from"./index-D6QnfK2I.js";import{t as x}from"./vendor-react-DTHfj5tz.js";var S=i(),C=x(),ee=`Do NOT combine these into a grid, collage, or contact sheet. Output 6 separate, full-canvas, pixel-aligned PNG image outputs (one individual full-resolution image per pass) matching the exact 3D geometry, subjects, perspective, textures, and pixel coordinates of the attached image for 3D camera projection and physically-based relighting:
- Layer 0 (Albedo / Base Color): Flat unlit diffuse color pass with completely even neutral illumination, zero directional shadows, and zero specular highlights, preserving the exact true surface colors and textures of every object and material.
- Layer 1 (Z-Depth Map): Smooth 16-bit grayscale depth map where the surfaces closest to the camera are bright white, fading continuously and accurately with distance to dark black at the farthest background.
- Layer 2 (Normal Map): Camera-space RGB Normal map in standard purple-cyan-green tangent/camera normal encoding (neutral flat facing camera = #8080FF) capturing both macro 3D form and fine micro surface relief and texture.
- Layer 3 (Roughness Map): Grayscale PBR roughness map where glossy, wet, glass, liquid, polished metal, or shiny painted surfaces are dark/black and matte diffuse surfaces (dry skin, fabric, brick, concrete, foliage, paper) are light gray to white.
- Layer 4 (Ambient Occlusion): Grayscale AO pass showing soft contact and crevice shadows in folds, corners, under overhangs, and tight geometric cavities on a neutral bright diffuse base.
- Layer 5 (Subsurface / Translucency Mask): Grayscale mask isolating translucent or light-scattering materials (skin, ears, leaves, wax, frosted glass, thin fabric, or glowing emissive surfaces) in white while opaque matte surfaces and dark background are black.`,w=[{key:`albedo`,label:`Albedo`,idx:0},{key:`depth`,label:`Depth`,idx:1},{key:`normal`,label:`Normal`,idx:2},{key:`roughness`,label:`Roughness`,idx:3},{key:`ao`,label:`AO`,idx:4},{key:`sss`,label:`SSS`,idx:5}],T=[{name:`Original`,keyLight:{x:.28,y:.26,z:.55,color:`#fff4e6`,intensity:0,radius:1.4},fillLight:{enabled:!1,x:.82,y:.68,z:.45,color:`#8ab8ff`,intensity:0,radius:1.8},ambient:1,aoStrength:0,shadowStrength:0,sssStrength:0,specBoost:0,exposure:1,depthFalloff:.78,originalBlend:1,filmicContrast:0},{name:`Studio Key`,keyLight:{x:.28,y:.26,z:.55,color:`#fff4e6`,intensity:2.2,radius:1.4},fillLight:{enabled:!0,x:.82,y:.68,z:.45,color:`#8ab8ff`,intensity:.75,radius:1.8},ambient:.28,aoStrength:.55,shadowStrength:0,sssStrength:.35,specBoost:0,exposure:1,depthFalloff:.78,originalBlend:.25,filmicContrast:.3},{name:`Golden Hour`,keyLight:{x:.14,y:.34,z:.38,color:`#ff9a3c`,intensity:2.7,radius:1.5},fillLight:{enabled:!0,x:.86,y:.22,z:.65,color:`#4d7cff`,intensity:.65,radius:2},ambient:.2,aoStrength:.65,shadowStrength:0,sssStrength:.55,specBoost:.15,exposure:1.02,depthFalloff:.65,originalBlend:.15,filmicContrast:.45},{name:`Cyber Neon`,keyLight:{x:.18,y:.42,z:.42,color:`#00e5ff`,intensity:2.6,radius:1.35},fillLight:{enabled:!0,x:.84,y:.36,z:.42,color:`#ff2a85`,intensity:2.3,radius:1.35},ambient:.1,aoStrength:.75,shadowStrength:0,sssStrength:.45,specBoost:.35,exposure:1.05,depthFalloff:.85,originalBlend:0,filmicContrast:.65},{name:`Noir Rim`,keyLight:{x:.86,y:.22,z:.24,color:`#eef4ff`,intensity:3.1,radius:1.15},fillLight:{enabled:!1,x:.2,y:.7,z:.5,color:`#3b4a6b`,intensity:.25,radius:1.6},ambient:.08,aoStrength:.8,shadowStrength:0,sssStrength:.25,specBoost:.2,exposure:1.02,depthFalloff:.85,originalBlend:0,filmicContrast:.75},{name:`Candlelight`,keyLight:{x:.46,y:.78,z:.32,color:`#ff7b29`,intensity:2.8,radius:1.05},fillLight:{enabled:!0,x:.5,y:.15,z:.6,color:`#2b3c66`,intensity:.35,radius:2},ambient:.12,aoStrength:.75,shadowStrength:0,sssStrength:.65,specBoost:.1,exposure:1,depthFalloff:.85,originalBlend:.1,filmicContrast:.55}],E=`#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`,D=`#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_albedo;
uniform sampler2D u_depth;
uniform sampler2D u_normal;
uniform sampler2D u_roughness;
uniform sampler2D u_ao;
uniform sampler2D u_sss;
uniform sampler2D u_original;

uniform vec2 u_aspect;        // (aspectRatio, 1.0)
uniform vec3 u_keyPos;        // (x, y, z)
uniform vec3 u_keyColor;
uniform float u_keyIntensity;
uniform float u_keyRadius;

uniform float u_fillEnabled;
uniform vec3 u_fillPos;
uniform vec3 u_fillColor;
uniform float u_fillIntensity;
uniform float u_fillRadius;

uniform float u_ambient;
uniform float u_aoStrength;
uniform float u_shadowStrength;
uniform float u_sssStrength;
uniform float u_specBoost;
uniform float u_exposure;
uniform float u_depthScale;
uniform float u_depthFalloff;
uniform float u_originalBlend;
uniform float u_filmicContrast;

const float PI = 3.14159265359;

float D_GGX(float NdotH, float r) {
  float a = max(r * r, 0.04);
  float a2 = a * a;
  float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d + 1e-5);
}

float G_SchlickGGX(float NdotV, float r) {
  float k = ((r + 1.0) * (r + 1.0)) / 8.0;
  return NdotV / (NdotV * (1.0 - k) + k + 1e-5);
}

float computeSoftShadow(vec2 uv, float depth0, vec3 lightPos) {
  // Never cast shadows onto far-infinity sky / background pixels (depth near 0)
  float receiverMask = smoothstep(0.05, 0.16, depth0);
  if (u_shadowStrength <= 0.01 || receiverMask <= 0.01) return 1.0;
  vec3 startP = vec3(uv, depth0 * u_depthScale);
  vec3 dir = lightPos - startP;
  float dist = length(dir);
  vec3 stepVec = (dir / max(dist, 0.001)) * 0.014;
  float occ = 0.0;
  vec3 p = startP;
  for (int i = 1; i <= 14; i++) {
    p += stepVec;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.2) break;
    float sampleD = texture(u_depth, p.xy).r * u_depthScale;
    float delta = sampleD - p.z;
    // Only cast self-shadow onto nearby geometry (tight thickness bound prevents foreground-to-sky ghosts)
    if (delta > 0.008 && delta < 0.11) {
      occ = max(occ, smoothstep(0.008, 0.045, delta) * (1.0 - float(i) / 16.0));
    }
  }
  return 1.0 - occ * u_shadowStrength * receiverMask;
}

vec3 evalLight(
  vec3 P, vec3 N, vec3 V, vec3 albedo, float rough, float sssMask,
  vec3 lightPos, vec3 lightCol, float intensity, float radius, float shadow
) {
  vec3 Lvec = vec3((lightPos.xy - P.xy) * u_aspect, lightPos.z - P.z);
  float dist = length(Lvec);
  vec3 L = Lvec / max(dist, 0.0001);
  float atten = 1.0 / (1.0 + (dist * dist) / max(radius * radius * 0.35, 0.05));

  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  vec3 H = normalize(V + L);
  float NdotH = max(dot(N, H), 0.0);
  float HdotV = max(dot(H, V), 0.0);

  // Fresnel (dielectric F0 = 0.04, slightly higher on glossy paint/eyes)
  vec3 F0 = vec3(0.045);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - HdotV, 5.0);

  float D = D_GGX(NdotH, rough);
  float G = G_SchlickGGX(NdotV, rough) * G_SchlickGGX(NdotL, rough);
  vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001) * u_specBoost;
  vec3 kD = (1.0 - F);
  vec3 diffuse = kD * albedo / PI;

  // Subsurface scattering wrap lighting (warm translucent bleed on skin/ears/leaves)
  float wrapNdotL = max((dot(N, L) + 0.45) / 1.45, 0.0);
  float backLight = pow(max(dot(V, -L + N * 0.35), 0.0), 2.5);
  vec3 sssTint = vec3(1.0, 0.42, 0.28);
  vec3 sss = albedo * sssTint * (wrapNdotL * 0.35 + backLight * 0.55) * sssMask * u_sssStrength;

  vec3 radiance = lightCol * intensity * atten;
  return ((diffuse + spec) * NdotL * shadow + sss * mix(0.45, 1.0, shadow)) * radiance;
}

void main() {
  vec3 albedoSRGB = texture(u_albedo, v_uv).rgb;
  vec3 origSRGB = texture(u_original, v_uv).rgb;
  vec3 baseSRGB = mix(albedoSRGB, origSRGB, u_originalBlend);
  vec3 albedo = pow(baseSRGB, vec3(2.2));
  float depth = texture(u_depth, v_uv).r;
  vec3 rawN = texture(u_normal, v_uv).rgb * 2.0 - 1.0;
  // Flip Y to match screen-space top-down UV coordinates
  vec3 N = normalize(vec3(rawN.x, -rawN.y, max(rawN.z, 0.05)));
  float rough = clamp(texture(u_roughness, v_uv).r, 0.08, 0.98);
  float ao = mix(1.0, texture(u_ao, v_uv).r, u_aoStrength);
  float sssMask = texture(u_sss, v_uv).r;

  vec3 P = vec3(v_uv, depth * u_depthScale);
  vec3 V = normalize(vec3((vec2(0.5) - v_uv) * u_aspect * 0.45, 1.0));

  // Depth-aware foreground light isolation: local lights hit the foreground subject at 100%
  // while naturally falling off before reaching distant background buildings & sky
  float fgLightMask = mix(1.0, smoothstep(0.12, 0.55, depth), u_depthFalloff);
  float bgKeepMask = (1.0 - smoothstep(0.06, 0.42, depth)) * u_depthFalloff;

  float keyShadow = computeSoftShadow(v_uv, depth, u_keyPos);
  vec3 Lo = evalLight(P, N, V, albedo, rough, sssMask, u_keyPos, u_keyColor, u_keyIntensity, u_keyRadius, keyShadow);

  if (u_fillEnabled > 0.5) {
    Lo += evalLight(P, N, V, albedo, rough, sssMask, u_fillPos, u_fillColor, u_fillIntensity, u_fillRadius, 1.0);
  }

  vec3 ambientCol = albedo * u_ambient * ao;
  vec3 relitColor = (ambientCol + Lo * fgLightMask * mix(0.35, 1.0, ao)) * u_exposure;
  // Preserve natural ambient exposure on far background/sky so it doesn't turn neon or pitch-black
  vec3 naturalBg = albedo * mix(0.55, 1.0, clamp(u_ambient, 0.0, 1.0)) * u_exposure;
  vec3 linearColor = mix(relitColor, naturalBg, bgKeepMask * 0.85);

  // Neutral highlight-only soft-clip (1:1 exact match to original when filmicContrast = 0 and lights = 0)
  vec3 neutralColor = linearColor / (1.0 + max(linearColor - 0.85, vec3(0.0)) * 0.45);
  // ACES Filmic cinema S-curve
  vec3 acesColor = (linearColor * (2.51 * linearColor + 0.03)) / (linearColor * (2.43 * linearColor + 0.59) + 0.14);
  vec3 mapped = mix(neutralColor, acesColor, u_filmicContrast);
  vec3 color = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));

  outColor = vec4(color, 1.0);
}`;function O(e){let t=(e||`#ffffff`).replace(`#`,``),n=parseInt(t.length===3?t.split(``).map(e=>e+e).join(``):t,16);return Number.isNaN(n)?[1,1,1]:[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]}function k(e,t,n){let r=e.createShader(t);return e.shaderSource(r,n),e.compileShader(r),e.getShaderParameter(r,e.COMPILE_STATUS)?r:(console.error(`Shader compile error:`,e.getShaderInfoLog(r)),e.deleteShader(r),null)}function A(e){return new Promise((t,n)=>{let r=new Image;r.crossOrigin=`anonymous`,r.onload=()=>t(r),r.onerror=n,r.src=e})}function j({maps:e,sourceImage:t,keyLight:n,setKeyLight:r,fillLight:i,setFillLight:a,params:o,exportRef:s}){let c=(0,S.useRef)(null),l=(0,S.useRef)(null),u=(0,S.useRef)(null),[f,p]=(0,S.useState)({w:1280,h:720});(0,S.useEffect)(()=>{let n=c.current;if(!n||!e?.albedo?.base64)return;let r=!1,i=n.getContext(`webgl2`,{preserveDrawingBuffer:!0,antialias:!0});if(!i)return;let a=k(i,i.VERTEX_SHADER,E),o=k(i,i.FRAGMENT_SHADER,D);if(!a||!o)return;let s=i.createProgram();i.attachShader(s,a),i.attachShader(s,o),i.linkProgram(s),i.useProgram(s);let u=i.createBuffer();i.bindBuffer(i.ARRAY_BUFFER,u),i.bufferData(i.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),i.STATIC_DRAW);let f=i.getAttribLocation(s,`a_pos`);i.enableVertexAttribArray(f),i.vertexAttribPointer(f,2,i.FLOAT,!1,0,0);let m=[],h={albedo:[180,180,180,255],depth:[128,128,128,255],normal:[128,128,255,255],roughness:[160,160,160,255],ao:[255,255,255,255],sss:[0,0,0,255]},g=(e,t,n)=>{let r=i.createTexture();return i.activeTexture(i.TEXTURE0+e),i.bindTexture(i.TEXTURE_2D,r),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_S,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_T,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.LINEAR),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MAG_FILTER,i.LINEAR),i.texImage2D(i.TEXTURE_2D,0,i.RGBA,1,1,0,i.RGBA,i.UNSIGNED_BYTE,new Uint8Array(n)),i.uniform1i(i.getUniformLocation(s,t),e),m.push(r),r},_={albedo:g(0,`u_albedo`,h.albedo),depth:g(1,`u_depth`,h.depth),normal:g(2,`u_normal`,h.normal),roughness:g(3,`u_roughness`,h.roughness),ao:g(4,`u_ao`,h.ao),sss:g(5,`u_sss`,h.sss),original:g(6,`u_original`,h.albedo)};return l.current={gl:i,prog:s,textures:m},(async()=>{let a=t?.base64?t:e.albedo;for(let t of w){let a=e[t.key];if(a?.base64)try{let e=await A(d(a.base64,a.mimeType||`image/png`));if(r)return;if(t.key===`albedo`){let t=e.naturalWidth||1280,r=e.naturalHeight||720;n.width=t,n.height=r,p({w:t,h:r})}i.activeTexture(i.TEXTURE0+t.idx),i.bindTexture(i.TEXTURE_2D,_[t.key]),i.texImage2D(i.TEXTURE_2D,0,i.RGBA,i.RGBA,i.UNSIGNED_BYTE,e)}catch(e){console.warn(`Failed loading ${t.key} texture:`,e)}}if(a?.base64)try{let e=await A(d(a.base64,a.mimeType||`image/png`));r||(i.activeTexture(i.TEXTURE6),i.bindTexture(i.TEXTURE_2D,_.original),i.texImage2D(i.TEXTURE_2D,0,i.RGBA,i.RGBA,i.UNSIGNED_BYTE,e))}catch(e){console.warn(`Failed loading original texture:`,e)}r||l.current?.draw?.()})(),()=>{r=!0,m.forEach(e=>i.deleteTexture(e)),i.deleteBuffer(u),i.deleteProgram(s),i.deleteShader(a),i.deleteShader(o),l.current=null}},[e,t]);let m=(0,S.useCallback)(()=>{let e=l.current,t=c.current;if(!e||!t)return;let{gl:r,prog:a}=e;r.viewport(0,0,t.width,t.height),r.useProgram(a);let s=t.width/Math.max(1,t.height);r.uniform2f(r.getUniformLocation(a,`u_aspect`),s,1);let u=O(n.color);r.uniform3f(r.getUniformLocation(a,`u_keyPos`),n.x,n.y,n.z),r.uniform3f(r.getUniformLocation(a,`u_keyColor`),u[0],u[1],u[2]),r.uniform1f(r.getUniformLocation(a,`u_keyIntensity`),n.intensity),r.uniform1f(r.getUniformLocation(a,`u_keyRadius`),n.radius);let d=O(i.color);r.uniform1f(r.getUniformLocation(a,`u_fillEnabled`),+!!i.enabled),r.uniform3f(r.getUniformLocation(a,`u_fillPos`),i.x,i.y,i.z),r.uniform3f(r.getUniformLocation(a,`u_fillColor`),d[0],d[1],d[2]),r.uniform1f(r.getUniformLocation(a,`u_fillIntensity`),i.intensity),r.uniform1f(r.getUniformLocation(a,`u_fillRadius`),i.radius),r.uniform1f(r.getUniformLocation(a,`u_ambient`),o.ambient),r.uniform1f(r.getUniformLocation(a,`u_aoStrength`),o.aoStrength),r.uniform1f(r.getUniformLocation(a,`u_shadowStrength`),o.shadowStrength),r.uniform1f(r.getUniformLocation(a,`u_sssStrength`),o.sssStrength),r.uniform1f(r.getUniformLocation(a,`u_specBoost`),o.specBoost),r.uniform1f(r.getUniformLocation(a,`u_exposure`),o.exposure),r.uniform1f(r.getUniformLocation(a,`u_depthScale`),.35),r.uniform1f(r.getUniformLocation(a,`u_depthFalloff`),o.depthFalloff??.78),r.uniform1f(r.getUniformLocation(a,`u_originalBlend`),o.originalBlend??.25),r.uniform1f(r.getUniformLocation(a,`u_filmicContrast`),o.filmicContrast??.3),r.drawArrays(r.TRIANGLES,0,6)},[n,i,o]);(0,S.useEffect)(()=>{l.current&&(l.current.draw=m),m()},[m,f]),(0,S.useEffect)(()=>{s&&(s.current=()=>{m();let e=c.current;return e?e.toDataURL(`image/png`):null})},[m,s]);let h=(e,t)=>{let n=c.current;if(!n)return;let i=n.getBoundingClientRect(),o=Math.max(-.15,Math.min(1.15,(e.clientX-i.left)/i.width)),s=Math.max(-.15,Math.min(1.15,(e.clientY-i.top)/i.height));t===`fill`?a(e=>({...e,x:o,y:s})):r(e=>({...e,x:o,y:s}))},g=e=>{let t=c.current;if(!t)return;let r=t.getBoundingClientRect(),a=(e.clientX-r.left)/r.width,o=(e.clientY-r.top)/r.height,s=Math.hypot(a-n.x,o-n.y),l=i.enabled?Math.hypot(a-i.x,o-i.y):1/0,d=l<s&&l<.14?`fill`:`key`;u.current=d,e.currentTarget.setPointerCapture?.(e.pointerId),h(e,d)},_=e=>{u.current&&h(e,u.current)},v=()=>{u.current=null};return(0,C.jsxs)(`div`,{className:`relative w-full rounded-[20px] overflow-hidden select-none cursor-crosshair`,style:{border:`1px solid var(--edge-strong)`,background:`#09090b`},onPointerDown:g,onPointerMove:_,onPointerUp:v,onPointerCancel:v,children:[(0,C.jsx)(`canvas`,{ref:c,className:`w-full h-auto block max-h-[72vh] object-contain mx-auto`}),(0,C.jsx)(`div`,{className:`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center`,style:{left:`${Math.max(2,Math.min(98,n.x*100))}%`,top:`${Math.max(2,Math.min(98,n.y*100))}%`},children:(0,C.jsx)(`div`,{className:`w-7 h-7 rounded-full flex items-center justify-center shadow-lg transition-transform`,style:{background:n.color,border:`2px solid rgba(255,255,255,0.9)`,boxShadow:`0 0 22px ${n.color}`},children:(0,C.jsx)(`span`,{className:`text-[9px] font-mono font-bold text-black`,children:`K`})})}),i.enabled&&(0,C.jsx)(`div`,{className:`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center`,style:{left:`${Math.max(2,Math.min(98,i.x*100))}%`,top:`${Math.max(2,Math.min(98,i.y*100))}%`},children:(0,C.jsx)(`div`,{className:`w-6 h-6 rounded-full flex items-center justify-center shadow-lg`,style:{background:i.color,border:`2px solid rgba(255,255,255,0.85)`,boxShadow:`0 0 18px ${i.color}`},children:(0,C.jsx)(`span`,{className:`text-[9px] font-mono font-bold text-black`,children:`F`})})}),(0,C.jsx)(`div`,{className:`pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-mono backdrop-blur-md`,style:{background:`rgba(10,10,14,0.65)`,border:`1px solid rgba(255,255,255,0.12)`,color:`rgba(255,255,255,0.8)`},children:`Drag anywhere to move Key (K) / Fill (F) light`})]})}function M({label:e,value:t,min:n,max:r,step:i=.01,onChange:a,display:o}){return(0,C.jsxs)(`div`,{className:`space-y-1`,children:[(0,C.jsxs)(`div`,{className:`flex items-center justify-between text-[11px]`,children:[(0,C.jsx)(`span`,{style:{color:`var(--fg-muted)`},children:e}),(0,C.jsx)(`span`,{className:`font-mono tabular-nums text-[10.5px]`,style:{color:`var(--fg)`},children:o??Number(t).toFixed(2)})]}),(0,C.jsx)(`input`,{type:`range`,min:n,max:r,step:i,value:t,onChange:e=>a(parseFloat(e.target.value)),className:`w-full accent-white cursor-pointer h-1.5`})]})}function N({apiKey:i,onHistoryAdd:x}){let[E,D]=_(`relight_source`),[O,k]=y(`relight_maps`,null),[A,N]=v(`relight_res`,`2K`),P=A===`8K`?`4K`:A,[F,I]=v(`relight_thinking`,`high`),[L,R]=(0,S.useState)(!1),[z,B]=(0,S.useState)(``),[V,H]=(0,S.useState)(`relit`),U=T[1],[W,G]=(0,S.useState)(U.keyLight),[K,q]=(0,S.useState)(U.fillLight),[J,Y]=(0,S.useState)({ambient:U.ambient,aoStrength:U.aoStrength,shadowStrength:U.shadowStrength,sssStrength:U.sssStrength,specBoost:U.specBoost,exposure:U.exposure,depthFalloff:U.depthFalloff,originalBlend:U.originalBlend,filmicContrast:U.filmicContrast}),X=(0,S.useRef)(null),Z=(0,S.useRef)(null),Q=e=>{G({...e.keyLight}),q({...e.fillLight}),Y({ambient:e.ambient,aoStrength:e.aoStrength,shadowStrength:e.shadowStrength,sssStrength:e.sssStrength,specBoost:e.specBoost,exposure:e.exposure,depthFalloff:e.depthFalloff??.78,originalBlend:e.originalBlend??.25,filmicContrast:e.filmicContrast??.3})},te=async()=>{if(E?.base64&&i){R(!0),B(``);try{let e=E.width&&E.height?s(E.width,E.height):`16:9`,t=await b(i,{modelId:`gemini-nano-banana-3`,prompt:ee,generalRefs:[{base64:E.base64,mimeType:E.mimeType||`image/png`}],aspectRatio:e,resolution:P,outputMode:`layers`,advancedConfig:h(`banana3`,F)}),n=Array.isArray(t.layers)&&t.layers.length>0?t.layers:t.image?.base64?[t.image]:[];if(n.length<2)throw Error(`Nano Banana 3 returned only 1 image instead of 6 PBR maps. Try Thinking Level: High and retry.`);let r={};w.forEach((e,t)=>{n[t]?.base64&&(r[e.key]={base64:n[t].base64,mimeType:n[t].mimeType||`image/png`,label:e.label})}),k(r),H(`relit`)}catch(e){B(e?.message||`Failed to extract PBR maps`)}finally{R(!1)}}},ne=async t=>{let n=t.target.files?.[0];if(n){B(``);try{let{default:t}=await m(async()=>{let{default:t}=await import(`./vendor-jszip-pLvUkIGo.js`).then(t=>e(t.default,1));return{default:t}},__vite__mapDeps([0,1])),r=await t.loadAsync(n),i=Object.values(r.files).filter(e=>!e.dir&&/\.(png|jpe?g|webp)$/i.test(e.name)).sort((e,t)=>e.name.localeCompare(t.name));if(i.length===0)throw Error(`No PNG/JPG maps found inside ZIP`);let a={};for(let e=0;e<Math.min(i.length,w.length);e++){let t=await i[e].async(`base64`),n=i[e].name.split(`.`).pop().toLowerCase(),r=n===`jpg`||n===`jpeg`?`image/jpeg`:n===`webp`?`image/webp`:`image/png`;a[w[e].key]={base64:t,mimeType:r,label:w[e].label}}k(a),H(`relit`)}catch(e){B(e?.message||`Failed to import ZIP maps`)}finally{t.target.value=``}}},re=()=>{let e=X.current?.();if(!e)return;let t=document.createElement(`a`);t.href=e,t.download=`relit_${Date.now()}.png`,document.body.appendChild(t),t.click(),document.body.removeChild(t);let n=e.split(`,`)[1];n&&x?.({subTab:`relight`,model:`Nano Banana 3 · Relight 3D`,prompt:`3D PBR Relight`,result:{image:{base64:n,mimeType:`image/png`},text:``}})},ie=async()=>{if(!O)return;let e=w.map(e=>O[e.key]?{...O[e.key],label:e.label}:null).filter(Boolean);await o(e,`pbr_maps_${Date.now()}`)},$=!!O?.albedo?.base64;return(0,C.jsxs)(`div`,{className:`studio-split`,children:[(0,C.jsxs)(`div`,{className:`studio-controls space-y-4`,children:[(0,C.jsx)(l,{error:z,onDismiss:()=>B(``)}),(0,C.jsxs)(`div`,{className:`studio-card p-4 space-y-3.5`,children:[(0,C.jsxs)(`div`,{className:`flex items-center justify-between gap-2`,children:[(0,C.jsx)(`span`,{className:`text-xs font-bold uppercase tracking-wider`,style:{color:`var(--fg-muted)`},children:`1 · Source & PBR Maps`}),(0,C.jsx)(`input`,{ref:Z,type:`file`,accept:`.zip`,className:`hidden`,onChange:ne}),(0,C.jsxs)(`button`,{type:`button`,onClick:()=>Z.current?.click(),className:`ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm !h-7 !px-2.5 text-[10.5px] whitespace-nowrap`,title:`Import an existing 6-map ZIP from Generate → Layers`,children:[(0,C.jsx)(a,{size:11}),(0,C.jsx)(`span`,{children:`Import ZIP`})]})]}),(0,C.jsx)(u,{image:E,onImageChange:D,onClear:()=>D(null),label:`Drop any image to extract 6 PBR relighting maps`}),(0,C.jsx)(c,{modelKey:`banana3`,value:F,onChange:I}),(0,C.jsxs)(`div`,{children:[(0,C.jsx)(`span`,{className:`block text-[10.5px] uppercase font-semibold mb-1.5 tracking-wider`,style:{color:`var(--fg-faint)`,fontFamily:`var(--font-mono)`},children:`Map Resolution (NB3)`}),(0,C.jsx)(f,{value:P,onChange:N})]}),(0,C.jsx)(p,{onClick:te,disabled:!E?.base64||!i||L,loading:L,label:$?`Re-Extract 6 PBR Maps`:`Extract 6 PBR Maps`})]}),$&&(0,C.jsxs)(`div`,{className:`studio-card p-4 space-y-4 animate-fade-in`,children:[(0,C.jsxs)(`div`,{className:`flex items-center justify-between`,children:[(0,C.jsx)(`span`,{className:`text-xs font-bold uppercase tracking-wider`,style:{color:`var(--fg-muted)`},children:`2 · 3D Lighting Rig`}),(0,C.jsx)(`button`,{type:`button`,onClick:()=>Q(T[0]),className:`ff-btn ff-btn-standalone ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center`,title:`Reset lights`,children:(0,C.jsx)(r,{size:12})})]}),(0,C.jsx)(`div`,{className:`flex flex-wrap gap-1.5`,children:T.map(e=>(0,C.jsx)(`button`,{type:`button`,onClick:()=>Q(e),className:`ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm !h-7 !px-2.5 text-[10.5px]`,children:e.name},e.name))}),(0,C.jsxs)(`div`,{className:`p-3 rounded-xl space-y-2.5`,style:{background:`var(--ground)`,border:`1px solid var(--edge)`},children:[(0,C.jsxs)(`div`,{className:`flex items-center justify-between`,children:[(0,C.jsx)(`span`,{className:`text-[11px] font-semibold uppercase tracking-wider`,style:{color:`var(--fg)`},children:`Key Light (K)`}),(0,C.jsx)(`input`,{type:`color`,value:W.color,onChange:e=>G(t=>({...t,color:e.target.value})),className:`w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent`,title:`Key light color`})]}),(0,C.jsx)(M,{label:`Intensity`,value:W.intensity,min:0,max:5,step:.05,onChange:e=>G(t=>({...t,intensity:e}))}),(0,C.jsx)(M,{label:`Height (Z)`,value:W.z,min:.08,max:1.2,step:.02,onChange:e=>G(t=>({...t,z:e}))}),(0,C.jsx)(M,{label:`Spread / Radius`,value:W.radius,min:.4,max:2.5,step:.05,onChange:e=>G(t=>({...t,radius:e}))})]}),(0,C.jsxs)(`div`,{className:`p-3 rounded-xl space-y-2.5`,style:{background:`var(--ground)`,border:`1px solid var(--edge)`},children:[(0,C.jsxs)(`div`,{className:`flex items-center justify-between`,children:[(0,C.jsxs)(`label`,{className:`flex items-center gap-2 cursor-pointer`,children:[(0,C.jsx)(`input`,{type:`checkbox`,checked:K.enabled,onChange:e=>q(t=>({...t,enabled:e.target.checked})),className:`accent-white`}),(0,C.jsx)(`span`,{className:`text-[11px] font-semibold uppercase tracking-wider`,style:{color:`var(--fg)`},children:`Fill / Rim Light (F)`})]}),K.enabled&&(0,C.jsx)(`input`,{type:`color`,value:K.color,onChange:e=>q(t=>({...t,color:e.target.value})),className:`w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent`,title:`Fill light color`})]}),K.enabled&&(0,C.jsxs)(C.Fragment,{children:[(0,C.jsx)(M,{label:`Intensity`,value:K.intensity,min:0,max:4,step:.05,onChange:e=>q(t=>({...t,intensity:e}))}),(0,C.jsx)(M,{label:`Height (Z)`,value:K.z,min:.08,max:1.2,step:.02,onChange:e=>q(t=>({...t,z:e}))})]})]}),(0,C.jsxs)(`div`,{className:`p-3 rounded-xl space-y-2.5`,style:{background:`var(--ground)`,border:`1px solid var(--edge)`},children:[(0,C.jsx)(`span`,{className:`block text-[11px] font-semibold uppercase tracking-wider`,style:{color:`var(--fg)`},children:`Surface & Shadows`}),(0,C.jsx)(M,{label:`Original Light`,value:J.originalBlend??.25,min:0,max:1,step:.02,onChange:e=>Y(t=>({...t,originalBlend:e}))}),(0,C.jsx)(M,{label:`Ambient Fill`,value:J.ambient,min:0,max:1.2,step:.01,onChange:e=>Y(t=>({...t,ambient:e}))}),(0,C.jsx)(M,{label:`Filmic Contrast`,value:J.filmicContrast??.3,min:0,max:1,step:.02,onChange:e=>Y(t=>({...t,filmicContrast:e}))}),(0,C.jsx)(M,{label:`Depth Falloff (BG)`,value:J.depthFalloff??.78,min:0,max:1,step:.02,onChange:e=>Y(t=>({...t,depthFalloff:e}))}),(0,C.jsx)(M,{label:`3D Cast Shadows`,value:J.shadowStrength,min:0,max:1,step:.02,onChange:e=>Y(t=>({...t,shadowStrength:e}))}),(0,C.jsx)(M,{label:`AO Crevices`,value:J.aoStrength,min:0,max:1,step:.02,onChange:e=>Y(t=>({...t,aoStrength:e}))}),(0,C.jsx)(M,{label:`Specular Gloss`,value:J.specBoost,min:0,max:2.5,step:.05,onChange:e=>Y(t=>({...t,specBoost:e}))}),(0,C.jsx)(M,{label:`Subsurface Glow`,value:J.sssStrength,min:0,max:1.5,step:.02,onChange:e=>Y(t=>({...t,sssStrength:e}))}),(0,C.jsx)(M,{label:`Exposure`,value:J.exposure,min:.4,max:2,step:.02,onChange:e=>Y(t=>({...t,exposure:e}))})]})]})]}),(0,C.jsx)(`div`,{className:`studio-preview flex-1 flex flex-col min-h-0`,children:L?(0,C.jsx)(`div`,{className:`w-full max-w-2xl mx-auto my-auto`,children:(0,C.jsx)(g,{aspectRatio:`16/9`,label:`Extracting PBR`,className:`rounded-2xl`})}):$?(0,C.jsxs)(`div`,{className:`w-full flex flex-col gap-3.5 animate-fade-in`,children:[(0,C.jsxs)(`div`,{className:`flex flex-wrap items-center justify-between gap-2 pb-3`,style:{borderBottom:`1px solid var(--edge)`},children:[(0,C.jsx)(`div`,{className:`flex flex-wrap items-center gap-1`,children:[{key:`relit`,label:`Relit 3D`},...E?.base64?[{key:`original`,label:`Original`}]:[],...w.filter(e=>O[e.key]?.base64).map(e=>({key:e.key,label:e.label}))].map(e=>{let t=V===e.key;return(0,C.jsx)(`button`,{type:`button`,onClick:()=>H(e.key),className:`ff-btn ff-btn-standalone ff-btn-sm !h-7 !px-2.5 text-[11px] whitespace-nowrap ${t?`ff-btn-primary`:`ff-btn-secondary`}`,children:e.label},e.key)})}),(0,C.jsxs)(`div`,{className:`flex items-center gap-2 shrink-0`,children:[(0,C.jsxs)(`button`,{type:`button`,onClick:ie,className:`ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm whitespace-nowrap`,title:`Download all 6 PBR maps as ZIP`,children:[(0,C.jsx)(t,{size:13}),(0,C.jsx)(`span`,{children:`6 Maps ZIP`})]}),(0,C.jsxs)(`button`,{type:`button`,onClick:re,className:`ff-btn ff-btn-standalone ff-btn-primary ff-btn-sm whitespace-nowrap`,children:[(0,C.jsx)(n,{size:13}),(0,C.jsx)(`span`,{children:`Export PNG`})]})]})]}),V===`relit`?(0,C.jsx)(j,{maps:O,sourceImage:E,keyLight:W,setKeyLight:G,fillLight:K,setFillLight:q,params:J,exportRef:X}):(0,C.jsx)(`div`,{className:`relative w-full rounded-[20px] overflow-hidden`,style:{border:`1px solid var(--edge-strong)`,background:`#09090b`},children:(0,C.jsx)(`img`,{src:V===`original`&&E?.base64?d(E.base64,E.mimeType):d(O[V]?.base64,O[V]?.mimeType),alt:V,className:`w-full h-auto block max-h-[72vh] object-contain mx-auto`})}),(0,C.jsx)(`div`,{className:`grid grid-cols-3 sm:grid-cols-6 gap-2`,children:w.map(e=>{let t=O[e.key];if(!t?.base64)return null;let n=V===e.key;return(0,C.jsxs)(`button`,{type:`button`,onClick:()=>H(n?`relit`:e.key),className:`group relative rounded-xl overflow-hidden text-left transition-all cursor-pointer`,style:{border:n?`1.5px solid var(--fg)`:`1px solid var(--edge)`,background:`var(--ground)`},children:[(0,C.jsx)(`img`,{src:d(t.base64,t.mimeType),alt:e.label,className:`w-full aspect-video object-cover block`}),(0,C.jsx)(`div`,{className:`px-2 py-1 text-[10px] font-mono uppercase tracking-wider truncate`,style:{color:n?`var(--fg)`:`var(--fg-muted)`},children:e.label})]},e.key)})})]}):(0,C.jsxs)(`div`,{className:`empty-state flex-1 select-none`,children:[(0,C.jsx)(`h3`,{className:`text-xl font-bold mb-2 tracking-tight`,style:{fontFamily:`var(--font-display)`,color:`var(--fg)`},children:`Relight 3D`}),(0,C.jsx)(`p`,{className:`text-[13px] max-w-xs leading-relaxed`,style:{color:`var(--fg-muted)`},children:`Upload an image on the left to extract 6 PBR maps, or import a ZIP, then drag live 3D lights directly on the canvas.`})]})})]})}export{N as default};