import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Sun, Sparkles, Download, RotateCcw, FolderArchive, Eye, Sliders, Upload, Plus, Trash2
} from 'lucide-react';
import {
  ImageUpload, ErrorBanner, StudioPrimaryButton, StudioResolutionPicker, StudioThinkingPicker, getThinkingConfig
} from '../Shared';
import FerroLoader from '../FerroLoader';
import { generateImage } from '../../lib/gemini';
import { detectAspectRatio, downloadLayersZip, imageToDataUrl } from '../../lib/imageUtils';
import { usePersistedImage, usePersistedLargeState, usePersistedState } from '../../lib/usePersistedState';

// ─── Universal Scene-Agnostic 6-Layer PBR AOV Extraction Prompt ──────────
const UNIVERSAL_PBR_PROMPT = `Do NOT combine these into a grid, collage, or contact sheet. Output 6 separate, full-canvas, pixel-aligned PNG image outputs (one individual full-resolution image per pass) matching the exact 3D geometry, subjects, perspective, textures, and pixel coordinates of the attached image for 3D camera projection and physically-based relighting:
- Layer 0 (Albedo / Base Color): Flat unlit diffuse color pass with completely even neutral illumination, zero directional shadows, and zero specular highlights, preserving the exact true surface colors and textures of every object and material.
- Layer 1 (Z-Depth Map): Smooth 16-bit grayscale depth map where the surfaces closest to the camera are bright white, fading continuously and accurately with distance to dark black at the farthest background.
- Layer 2 (Normal Map): Camera-space RGB Normal map in standard purple-cyan-green tangent/camera normal encoding (neutral flat facing camera = #8080FF) capturing both macro 3D form and fine micro surface relief and texture.
- Layer 3 (Roughness Map): Grayscale PBR roughness map where glossy, wet, glass, liquid, polished metal, or shiny painted surfaces are dark/black and matte diffuse surfaces (dry skin, fabric, brick, concrete, foliage, paper) are light gray to white.
- Layer 4 (Ambient Occlusion): Grayscale AO pass showing soft contact and crevice shadows in folds, corners, under overhangs, and tight geometric cavities on a neutral bright diffuse base.
- Layer 5 (Subsurface / Translucency Mask): Grayscale mask isolating translucent or light-scattering materials (skin, ears, leaves, wax, frosted glass, thin fabric, or glowing emissive surfaces) in white while opaque matte surfaces and dark background are black.`;

const PASS_META = [
  { key: 'albedo', label: 'Albedo', idx: 0 },
  { key: 'depth', label: 'Depth', idx: 1 },
  { key: 'normal', label: 'Normal', idx: 2 },
  { key: 'roughness', label: 'Roughness', idx: 3 },
  { key: 'ao', label: 'AO', idx: 4 },
  { key: 'sss', label: 'SSS', idx: 5 },
];

const LIGHT_PRESETS = [
  {
    name: 'Original',
    keyLight: { x: 0.28, y: 0.26, z: 0.55, color: '#fff4e6', intensity: 0.0, radius: 1.4 },
    fillLight: { enabled: false, x: 0.82, y: 0.68, z: 0.45, color: '#8ab8ff', intensity: 0.0, radius: 1.8 },
    ambient: 1.0, aoStrength: 0.0, shadowStrength: 0.0, sssStrength: 0.0, specBoost: 0.0, exposure: 1.0, depthFalloff: 0.78, originalBlend: 1.0, filmicContrast: 0.0,
  },
  {
    name: 'Studio Key',
    keyLight: { x: 0.28, y: 0.26, z: 0.55, color: '#fff4e6', intensity: 2.2, radius: 1.4 },
    fillLight: { enabled: true, x: 0.82, y: 0.68, z: 0.45, color: '#8ab8ff', intensity: 0.75, radius: 1.8 },
    ambient: 0.28, aoStrength: 0.55, shadowStrength: 0.0, sssStrength: 0.35, specBoost: 0.0, exposure: 1.0, depthFalloff: 0.78, originalBlend: 0.25, filmicContrast: 0.3,
  },
  {
    name: 'Golden Hour',
    keyLight: { x: 0.14, y: 0.34, z: 0.38, color: '#ff9a3c', intensity: 2.7, radius: 1.5 },
    fillLight: { enabled: true, x: 0.86, y: 0.22, z: 0.65, color: '#4d7cff', intensity: 0.65, radius: 2.0 },
    ambient: 0.2, aoStrength: 0.65, shadowStrength: 0.0, sssStrength: 0.55, specBoost: 0.15, exposure: 1.02, depthFalloff: 0.65, originalBlend: 0.15, filmicContrast: 0.45,
  },
  {
    name: 'Cyber Neon',
    keyLight: { x: 0.18, y: 0.42, z: 0.42, color: '#00e5ff', intensity: 2.6, radius: 1.35 },
    fillLight: { enabled: true, x: 0.84, y: 0.36, z: 0.42, color: '#ff2a85', intensity: 2.3, radius: 1.35 },
    ambient: 0.1, aoStrength: 0.75, shadowStrength: 0.0, sssStrength: 0.45, specBoost: 0.35, exposure: 1.05, depthFalloff: 0.85, originalBlend: 0.0, filmicContrast: 0.65,
  },
  {
    name: 'Noir Rim',
    keyLight: { x: 0.86, y: 0.22, z: 0.24, color: '#eef4ff', intensity: 3.1, radius: 1.15 },
    fillLight: { enabled: false, x: 0.2, y: 0.7, z: 0.5, color: '#3b4a6b', intensity: 0.25, radius: 1.6 },
    ambient: 0.08, aoStrength: 0.8, shadowStrength: 0.0, sssStrength: 0.25, specBoost: 0.2, exposure: 1.02, depthFalloff: 0.85, originalBlend: 0.0, filmicContrast: 0.75,
  },
  {
    name: 'Candlelight',
    keyLight: { x: 0.46, y: 0.78, z: 0.32, color: '#ff7b29', intensity: 2.8, radius: 1.05 },
    fillLight: { enabled: true, x: 0.5, y: 0.15, z: 0.6, color: '#2b3c66', intensity: 0.35, radius: 2.0 },
    ambient: 0.12, aoStrength: 0.75, shadowStrength: 0.0, sssStrength: 0.65, specBoost: 0.1, exposure: 1.0, depthFalloff: 0.85, originalBlend: 0.1, filmicContrast: 0.55,
  },
];

// ─── WebGL2 Shaders (Cook-Torrance GGX + Depth-Raymarched Soft Shadows + SSS) ─
const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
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
}`;

function hexToRgb01(hex) {
  const clean = (hex || '#ffffff').replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  if (Number.isNaN(num)) return [1, 1, 1];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('Shader compile error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function loadImgElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ─── WebGL2 Interactive Relighting Viewport ──────────────────────────────
function RelightCanvas({
  maps,
  sourceImage,
  keyLight, setKeyLight,
  fillLight, setFillLight,
  params,
  exportRef,
}) {
  const canvasRef = useRef(null);
  const glStateRef = useRef(null);
  const draggingRef = useRef(null); // 'key' | 'fill' | null
  const [dims, setDims] = useState({ w: 1280, h: 720 });

  // Initialize WebGL2 context & upload the 6 PBR textures whenever `maps` changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !maps?.albedo?.base64) return;
    let cancelled = false;

    const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: true });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const textures = [];
    const fallbackColors = {
      albedo: [180, 180, 180, 255],
      depth: [128, 128, 128, 255],
      normal: [128, 128, 255, 255],
      roughness: [160, 160, 160, 255],
      ao: [255, 255, 255, 255],
      sss: [0, 0, 0, 255],
    };

    const createTex = (unit, uniformName, fallbackRGBA) => {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(fallbackRGBA));
      gl.uniform1i(gl.getUniformLocation(prog, uniformName), unit);
      textures.push(tex);
      return tex;
    };

    const texMap = {
      albedo: createTex(0, 'u_albedo', fallbackColors.albedo),
      depth: createTex(1, 'u_depth', fallbackColors.depth),
      normal: createTex(2, 'u_normal', fallbackColors.normal),
      roughness: createTex(3, 'u_roughness', fallbackColors.roughness),
      ao: createTex(4, 'u_ao', fallbackColors.ao),
      sss: createTex(5, 'u_sss', fallbackColors.sss),
      original: createTex(6, 'u_original', fallbackColors.albedo),
    };

    glStateRef.current = { gl, prog, textures };

    // Load all available map images + original source photo asynchronously into GPU textures
    (async () => {
      const origLayer = sourceImage?.base64 ? sourceImage : maps.albedo;
      for (const m of PASS_META) {
        const layer = maps[m.key];
        if (!layer?.base64) continue;
        try {
          const img = await loadImgElement(imageToDataUrl(layer.base64, layer.mimeType || 'image/png'));
          if (cancelled) return;
          if (m.key === 'albedo') {
            const w = img.naturalWidth || 1280;
            const h = img.naturalHeight || 720;
            canvas.width = w;
            canvas.height = h;
            setDims({ w, h });
          }
          gl.activeTexture(gl.TEXTURE0 + m.idx);
          gl.bindTexture(gl.TEXTURE_2D, texMap[m.key]);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        } catch (err) {
          console.warn(`Failed loading ${m.key} texture:`, err);
        }
      }
      if (origLayer?.base64) {
        try {
          const origImg = await loadImgElement(imageToDataUrl(origLayer.base64, origLayer.mimeType || 'image/png'));
          if (!cancelled) {
            gl.activeTexture(gl.TEXTURE6);
            gl.bindTexture(gl.TEXTURE_2D, texMap.original);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, origImg);
          }
        } catch (err) {
          console.warn('Failed loading original texture:', err);
        }
      }
      if (!cancelled) {
        glStateRef.current?.draw?.();
      }
    })();

    return () => {
      cancelled = true;
      textures.forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      glStateRef.current = null;
    };
  }, [maps, sourceImage]);

  // Draw frame whenever light positions or material uniforms change
  const drawFrame = useCallback(() => {
    const st = glStateRef.current;
    const canvas = canvasRef.current;
    if (!st || !canvas) return;
    const { gl, prog } = st;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);

    const aspect = canvas.width / Math.max(1, canvas.height);
    gl.uniform2f(gl.getUniformLocation(prog, 'u_aspect'), aspect, 1.0);

    const kRGB = hexToRgb01(keyLight.color);
    gl.uniform3f(gl.getUniformLocation(prog, 'u_keyPos'), keyLight.x, keyLight.y, keyLight.z);
    gl.uniform3f(gl.getUniformLocation(prog, 'u_keyColor'), kRGB[0], kRGB[1], kRGB[2]);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_keyIntensity'), keyLight.intensity);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_keyRadius'), keyLight.radius);

    const fRGB = hexToRgb01(fillLight.color);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_fillEnabled'), fillLight.enabled ? 1.0 : 0.0);
    gl.uniform3f(gl.getUniformLocation(prog, 'u_fillPos'), fillLight.x, fillLight.y, fillLight.z);
    gl.uniform3f(gl.getUniformLocation(prog, 'u_fillColor'), fRGB[0], fRGB[1], fRGB[2]);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_fillIntensity'), fillLight.intensity);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_fillRadius'), fillLight.radius);

    gl.uniform1f(gl.getUniformLocation(prog, 'u_ambient'), params.ambient);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_aoStrength'), params.aoStrength);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_shadowStrength'), params.shadowStrength);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_sssStrength'), params.sssStrength);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_specBoost'), params.specBoost);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_exposure'), params.exposure);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_depthScale'), 0.35);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_depthFalloff'), params.depthFalloff ?? 0.78);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_originalBlend'), params.originalBlend ?? 0.25);
    gl.uniform1f(gl.getUniformLocation(prog, 'u_filmicContrast'), params.filmicContrast ?? 0.3);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }, [keyLight, fillLight, params]);

  useEffect(() => {
    if (glStateRef.current) glStateRef.current.draw = drawFrame;
    drawFrame();
  }, [drawFrame, dims]);

  useEffect(() => {
    if (!exportRef) return;
    exportRef.current = () => {
      drawFrame();
      const canvas = canvasRef.current;
      if (!canvas) return null;
      return canvas.toDataURL('image/png');
    };
  }, [drawFrame, exportRef]);

  // Interactive pointer drag to orbit Key / Fill light directly on the canvas
  const updateLightFromEvent = (e, target) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = Math.max(-0.15, Math.min(1.15, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(-0.15, Math.min(1.15, (e.clientY - rect.top) / rect.height));
    if (target === 'fill') {
      setFillLight((prev) => ({ ...prev, x: nx, y: ny }));
    } else {
      setKeyLight((prev) => ({ ...prev, x: nx, y: ny }));
    }
  };

  const onPointerDown = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const dKey = Math.hypot(nx - keyLight.x, ny - keyLight.y);
    const dFill = fillLight.enabled ? Math.hypot(nx - fillLight.x, ny - fillLight.y) : Infinity;
    const target = dFill < dKey && dFill < 0.14 ? 'fill' : 'key';
    draggingRef.current = target;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateLightFromEvent(e, target);
  };

  const onPointerMove = (e) => {
    if (!draggingRef.current) return;
    updateLightFromEvent(e, draggingRef.current);
  };

  const onPointerUp = () => {
    draggingRef.current = null;
  };

  return (
    <div
      className="relative w-full rounded-[20px] overflow-hidden select-none cursor-crosshair"
      style={{ border: '1px solid var(--edge-strong)', background: '#09090b' }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-auto block max-h-[72vh] object-contain mx-auto"
      />

      {/* Interactive Key Light Handle */}
      <div
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
        style={{
          left: `${Math.max(2, Math.min(98, keyLight.x * 100))}%`,
          top: `${Math.max(2, Math.min(98, keyLight.y * 100))}%`,
        }}
      >
        <div
          className="w-7 h-7 rounded-full flex items-center justify-center shadow-lg transition-transform"
          style={{
            background: keyLight.color,
            border: '2px solid rgba(255,255,255,0.9)',
            boxShadow: `0 0 22px ${keyLight.color}`,
          }}
        >
          <span className="text-[9px] font-mono font-bold text-black">K</span>
        </div>
      </div>

      {/* Interactive Fill/Rim Light Handle */}
      {fillLight.enabled && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
          style={{
            left: `${Math.max(2, Math.min(98, fillLight.x * 100))}%`,
            top: `${Math.max(2, Math.min(98, fillLight.y * 100))}%`,
          }}
        >
          <div
            className="w-6 h-6 rounded-full flex items-center justify-center shadow-lg"
            style={{
              background: fillLight.color,
              border: '2px solid rgba(255,255,255,0.85)',
              boxShadow: `0 0 18px ${fillLight.color}`,
            }}
          >
            <span className="text-[9px] font-mono font-bold text-black">F</span>
          </div>
        </div>
      )}

      {/* Subtle Bottom Hint */}
      <div
        className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded-full text-[10px] font-mono backdrop-blur-md"
        style={{ background: 'rgba(10,10,14,0.65)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.8)' }}
      >
        Drag anywhere to move Key (K) / Fill (F) light
      </div>
    </div>
  );
}

// ─── Compact Slider Helper ───────────────────────────────────────────────
function ParamSlider({ label, value, min, max, step = 0.01, onChange, display }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span style={{ color: 'var(--fg-muted)' }}>{label}</span>
        <span className="font-mono tabular-nums text-[10.5px]" style={{ color: 'var(--fg)' }}>
          {display ?? Number(value).toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full accent-white cursor-pointer h-1.5"
      />
    </div>
  );
}

// ─── Relight 3D Studio Tab ───────────────────────────────────────────────
export default function RelightSubTab({ apiKey, onHistoryAdd }) {
  const [sourceImage, setSourceImage] = usePersistedImage('relight_source');
  const [maps, setMaps] = usePersistedLargeState('relight_maps', null);
  const [resolutionRaw, setResolution] = usePersistedState('relight_res', '2K');
  const resolution = resolutionRaw === '8K' ? '4K' : resolutionRaw;
  const [thinkingLevel, setThinkingLevel] = usePersistedState('relight_thinking', 'high');

  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState('');
  const [viewMode, setViewMode] = useState('relit'); // 'relit' | 'original' | 'albedo' | 'depth' | 'normal' | 'roughness' | 'ao' | 'sss'

  const defaultPreset = LIGHT_PRESETS[1]; // Studio Key
  const [keyLight, setKeyLight] = useState(defaultPreset.keyLight);
  const [fillLight, setFillLight] = useState(defaultPreset.fillLight);
  const [params, setParams] = useState({
    ambient: defaultPreset.ambient,
    aoStrength: defaultPreset.aoStrength,
    shadowStrength: defaultPreset.shadowStrength,
    sssStrength: defaultPreset.sssStrength,
    specBoost: defaultPreset.specBoost,
    exposure: defaultPreset.exposure,
    depthFalloff: defaultPreset.depthFalloff,
    originalBlend: defaultPreset.originalBlend,
    filmicContrast: defaultPreset.filmicContrast,
  });

  const exportCanvasRef = useRef(null);
  const zipInputRef = useRef(null);

  const applyPreset = (p) => {
    setKeyLight({ ...p.keyLight });
    setFillLight({ ...p.fillLight });
    setParams({
      ambient: p.ambient,
      aoStrength: p.aoStrength,
      shadowStrength: p.shadowStrength,
      sssStrength: p.sssStrength,
      specBoost: p.specBoost,
      exposure: p.exposure,
      depthFalloff: p.depthFalloff ?? 0.78,
      originalBlend: p.originalBlend ?? 0.25,
      filmicContrast: p.filmicContrast ?? 0.3,
    });
  };

  // Extract 6 pixel-aligned PBR passes via Nano Banana 3 (v1beta/interactions Layers mode)
  const handleExtractMaps = async () => {
    if (!sourceImage?.base64 || !apiKey) return;
    setExtracting(true);
    setError('');
    try {
      const aspectRatio = sourceImage.width && sourceImage.height
        ? detectAspectRatio(sourceImage.width, sourceImage.height)
        : '16:9';

      const res = await generateImage(apiKey, {
        modelId: 'gemini-nano-banana-3',
        prompt: UNIVERSAL_PBR_PROMPT,
        generalRefs: [{ base64: sourceImage.base64, mimeType: sourceImage.mimeType || 'image/png' }],
        aspectRatio,
        resolution,
        outputMode: 'layers',
        advancedConfig: getThinkingConfig('banana3', thinkingLevel),
      });

      const layers = Array.isArray(res.layers) && res.layers.length > 0
        ? res.layers
        : res.image?.base64 ? [res.image] : [];

      if (layers.length < 2) {
        throw new Error('Nano Banana 3 returned only 1 image instead of 6 PBR maps. Try Thinking Level: High and retry.');
      }

      const extracted = {};
      PASS_META.forEach((m, i) => {
        if (layers[i]?.base64) {
          extracted[m.key] = {
            base64: layers[i].base64,
            mimeType: layers[i].mimeType || 'image/png',
            label: m.label,
          };
        }
      });

      setMaps(extracted);
      setViewMode('relit');
    } catch (e) {
      setError(e?.message || 'Failed to extract PBR maps');
    } finally {
      setExtracting(false);
    }
  };

  // Import an existing 6-map ZIP directly (instant zero-cost relighting!)
  const handleImportZip = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(file);
      const imgFiles = Object.values(zip.files)
        .filter((f) => !f.dir && /\.(png|jpe?g|webp)$/i.test(f.name))
        .sort((a, b) => a.name.localeCompare(b.name));

      if (imgFiles.length === 0) throw new Error('No PNG/JPG maps found inside ZIP');

      const imported = {};
      for (let i = 0; i < Math.min(imgFiles.length, PASS_META.length); i++) {
        const b64 = await imgFiles[i].async('base64');
        const ext = imgFiles[i].name.split('.').pop().toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
        imported[PASS_META[i].key] = { base64: b64, mimeType: mime, label: PASS_META[i].label };
      }
      setMaps(imported);
      setViewMode('relit');
    } catch (err) {
      setError(err?.message || 'Failed to import ZIP maps');
    } finally {
      e.target.value = '';
    }
  };

  const handleDownloadRelit = () => {
    const dataUrl = exportCanvasRef.current?.();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `relit_${Date.now()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    const b64 = dataUrl.split(',')[1];
    if (b64) {
      onHistoryAdd?.({
        subTab: 'relight',
        model: 'Nano Banana 3 · Relight 3D',
        prompt: '3D PBR Relight',
        result: { image: { base64: b64, mimeType: 'image/png' }, text: '' },
      });
    }
  };

  const handleDownloadAllMaps = async () => {
    if (!maps) return;
    const list = PASS_META
      .map((m) => maps[m.key] ? { ...maps[m.key], label: m.label } : null)
      .filter(Boolean);
    await downloadLayersZip(list, `pbr_maps_${Date.now()}`);
  };

  const hasMaps = Boolean(maps?.albedo?.base64);

  return (
    <div className="studio-split">
      {/* ── Left Controls Rail ───────────────────────────────────────── */}
      <div className="studio-controls space-y-4">
        <ErrorBanner error={error} onDismiss={() => setError('')} />

        {/* Step 1: Source Image & PBR Extraction */}
        <div className="studio-card p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
              1 · Source & PBR Maps
            </span>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip"
              className="hidden"
              onChange={handleImportZip}
            />
            <button
              type="button"
              onClick={() => zipInputRef.current?.click()}
              className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm !h-7 !px-2.5 text-[10.5px] whitespace-nowrap"
              title="Import an existing 6-map ZIP from Generate → Layers"
            >
              <Upload size={11} />
              <span>Import ZIP</span>
            </button>
          </div>

          <ImageUpload
            image={sourceImage}
            onImageChange={setSourceImage}
            onClear={() => setSourceImage(null)}
            label="Drop any image to extract 6 PBR relighting maps"
          />

          <StudioThinkingPicker
            modelKey="banana3"
            value={thinkingLevel}
            onChange={setThinkingLevel}
          />

          <div>
            <span className="block text-[10.5px] uppercase font-semibold mb-1.5 tracking-wider" style={{ color: 'var(--fg-faint)', fontFamily: 'var(--font-mono)' }}>
              Map Resolution (NB3)
            </span>
            <StudioResolutionPicker
              value={resolution}
              onChange={setResolution}
            />
          </div>

          <StudioPrimaryButton
            onClick={handleExtractMaps}
            disabled={!sourceImage?.base64 || !apiKey || extracting}
            loading={extracting}
            label={hasMaps ? 'Re-Extract 6 PBR Maps' : 'Extract 6 PBR Maps'}
          />
        </div>

        {/* Step 2: Live 3D Lighting Rig */}
        {hasMaps && (
          <div className="studio-card p-4 space-y-4 animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                2 · 3D Lighting Rig
              </span>
              <button
                type="button"
                onClick={() => applyPreset(LIGHT_PRESETS[0])}
                className="ff-btn ff-btn-standalone ff-btn-secondary !w-7 !h-7 !p-0 rounded-full flex items-center justify-center"
                title="Reset lights"
              >
                <RotateCcw size={12} />
              </button>
            </div>

            {/* One-Click Lighting Presets */}
            <div className="flex flex-wrap gap-1.5">
              {LIGHT_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm !h-7 !px-2.5 text-[10.5px]"
                >
                  {p.name}
                </button>
              ))}
            </div>

            {/* Key Light */}
            <div className="p-3 rounded-xl space-y-2.5" style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg)' }}>
                  Key Light (K)
                </span>
                <input
                  type="color"
                  value={keyLight.color}
                  onChange={(e) => setKeyLight((prev) => ({ ...prev, color: e.target.value }))}
                  className="w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent"
                  title="Key light color"
                />
              </div>
              <ParamSlider label="Intensity" value={keyLight.intensity} min={0} max={5} step={0.05} onChange={(v) => setKeyLight((p) => ({ ...p, intensity: v }))} />
              <ParamSlider label="Height (Z)" value={keyLight.z} min={0.08} max={1.2} step={0.02} onChange={(v) => setKeyLight((p) => ({ ...p, z: v }))} />
              <ParamSlider label="Spread / Radius" value={keyLight.radius} min={0.4} max={2.5} step={0.05} onChange={(v) => setKeyLight((p) => ({ ...p, radius: v }))} />
            </div>

            {/* Fill / Rim Light */}
            <div className="p-3 rounded-xl space-y-2.5" style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fillLight.enabled}
                    onChange={(e) => setFillLight((p) => ({ ...p, enabled: e.target.checked }))}
                    className="accent-white"
                  />
                  <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg)' }}>
                    Fill / Rim Light (F)
                  </span>
                </label>
                {fillLight.enabled && (
                  <input
                    type="color"
                    value={fillLight.color}
                    onChange={(e) => setFillLight((prev) => ({ ...prev, color: e.target.value }))}
                    className="w-6 h-6 rounded-full cursor-pointer border-0 bg-transparent"
                    title="Fill light color"
                  />
                )}
              </div>
              {fillLight.enabled && (
                <>
                  <ParamSlider label="Intensity" value={fillLight.intensity} min={0} max={4} step={0.05} onChange={(v) => setFillLight((p) => ({ ...p, intensity: v }))} />
                  <ParamSlider label="Height (Z)" value={fillLight.z} min={0.08} max={1.2} step={0.02} onChange={(v) => setFillLight((p) => ({ ...p, z: v }))} />
                </>
              )}
            </div>

            {/* Material & Shadow Tuning */}
            <div className="p-3 rounded-xl space-y-2.5" style={{ background: 'var(--ground)', border: '1px solid var(--edge)' }}>
              <span className="block text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg)' }}>
                Surface & Shadows
              </span>
              <ParamSlider label="Original Light" value={params.originalBlend ?? 0.25} min={0} max={1} step={0.02} onChange={(v) => setParams((p) => ({ ...p, originalBlend: v }))} />
              <ParamSlider label="Ambient Fill" value={params.ambient} min={0} max={1.2} step={0.01} onChange={(v) => setParams((p) => ({ ...p, ambient: v }))} />
              <ParamSlider label="Filmic Contrast" value={params.filmicContrast ?? 0.3} min={0} max={1} step={0.02} onChange={(v) => setParams((p) => ({ ...p, filmicContrast: v }))} />
              <ParamSlider label="Depth Falloff (BG)" value={params.depthFalloff ?? 0.78} min={0} max={1} step={0.02} onChange={(v) => setParams((p) => ({ ...p, depthFalloff: v }))} />
              <ParamSlider label="3D Cast Shadows" value={params.shadowStrength} min={0} max={1} step={0.02} onChange={(v) => setParams((p) => ({ ...p, shadowStrength: v }))} />
              <ParamSlider label="AO Crevices" value={params.aoStrength} min={0} max={1} step={0.02} onChange={(v) => setParams((p) => ({ ...p, aoStrength: v }))} />
              <ParamSlider label="Specular Gloss" value={params.specBoost} min={0} max={2.5} step={0.05} onChange={(v) => setParams((p) => ({ ...p, specBoost: v }))} />
              <ParamSlider label="Subsurface Glow" value={params.sssStrength} min={0} max={1.5} step={0.02} onChange={(v) => setParams((p) => ({ ...p, sssStrength: v }))} />
              <ParamSlider label="Exposure" value={params.exposure} min={0.4} max={2.0} step={0.02} onChange={(v) => setParams((p) => ({ ...p, exposure: v }))} />
            </div>
          </div>
        )}
      </div>

      {/* ── Right Live Relighting Viewport ───────────────────────────── */}
      <div className="studio-preview flex-1 flex flex-col min-h-0">
        {extracting ? (
          <div className="w-full max-w-2xl mx-auto my-auto">
            <FerroLoader
              aspectRatio="16/9"
              label="Extracting PBR"
              className="rounded-2xl"
            />
          </div>
        ) : hasMaps ? (
          <div className="w-full flex flex-col gap-3.5 animate-fade-in">
            {/* Top Bar: Pass Switcher + Export Buttons */}
            <div
              className="flex flex-wrap items-center justify-between gap-2 pb-3"
              style={{ borderBottom: '1px solid var(--edge)' }}
            >
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { key: 'relit', label: 'Relit 3D' },
                  ...(sourceImage?.base64 ? [{ key: 'original', label: 'Original' }] : []),
                  ...PASS_META.filter((m) => maps[m.key]?.base64).map((m) => ({ key: m.key, label: m.label })),
                ].map((tab) => {
                  const active = viewMode === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setViewMode(tab.key)}
                      className={`ff-btn ff-btn-standalone ff-btn-sm !h-7 !px-2.5 text-[11px] whitespace-nowrap ${active ? 'ff-btn-primary' : 'ff-btn-secondary'}`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadAllMaps}
                  className="ff-btn ff-btn-standalone ff-btn-secondary ff-btn-sm whitespace-nowrap"
                  title="Download all 6 PBR maps as ZIP"
                >
                  <FolderArchive size={13} />
                  <span>6 Maps ZIP</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadRelit}
                  className="ff-btn ff-btn-standalone ff-btn-primary ff-btn-sm whitespace-nowrap"
                >
                  <Download size={13} />
                  <span>Export PNG</span>
                </button>
              </div>
            </div>

            {/* Active Viewport */}
            {viewMode === 'relit' ? (
              <RelightCanvas
                maps={maps}
                sourceImage={sourceImage}
                keyLight={keyLight}
                setKeyLight={setKeyLight}
                fillLight={fillLight}
                setFillLight={setFillLight}
                params={params}
                exportRef={exportCanvasRef}
              />
            ) : (
              <div
                className="relative w-full rounded-[20px] overflow-hidden"
                style={{ border: '1px solid var(--edge-strong)', background: '#09090b' }}
              >
                <img
                  src={
                    viewMode === 'original' && sourceImage?.base64
                      ? imageToDataUrl(sourceImage.base64, sourceImage.mimeType)
                      : imageToDataUrl(maps[viewMode]?.base64, maps[viewMode]?.mimeType)
                  }
                  alt={viewMode}
                  className="w-full h-auto block max-h-[72vh] object-contain mx-auto"
                />
              </div>
            )}

            {/* Mini 6-Map Filmstrip */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {PASS_META.map((m) => {
                const layer = maps[m.key];
                if (!layer?.base64) return null;
                const active = viewMode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setViewMode(active ? 'relit' : m.key)}
                    className="group relative rounded-xl overflow-hidden text-left transition-all cursor-pointer"
                    style={{
                      border: active ? '1.5px solid var(--fg)' : '1px solid var(--edge)',
                      background: 'var(--ground)',
                    }}
                  >
                    <img
                      src={imageToDataUrl(layer.base64, layer.mimeType)}
                      alt={m.label}
                      className="w-full aspect-video object-cover block"
                    />
                    <div
                      className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider truncate"
                      style={{ color: active ? 'var(--fg)' : 'var(--fg-muted)' }}
                    >
                      {m.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="empty-state flex-1 select-none">
            <h3 className="text-xl font-bold mb-2 tracking-tight" style={{ fontFamily: 'var(--font-display)', color: 'var(--fg)' }}>
              Relight 3D
            </h3>
            <p className="text-[13px] max-w-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              Upload an image on the left to extract 6 PBR maps, or import a ZIP, then drag live 3D lights directly on the canvas.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
