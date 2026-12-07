import {
  FILTER_PRESETS,
  HSL_CHANNELS,
  LIQUIFY_GRID_SIZE
} from '../constants/presets';
import {
  ColorParams,
  EditorState,
  FilterState
} from '../types/editor';

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 a_position;
out vec2 v_uv;

void main() {
  // Map clip-space (-1..1) to top-left UV (0..1)
  v_uv = vec2((a_position.x + 1.0) * 0.5, (1.0 - a_position.y) * 0.5);
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_image;
uniform sampler2D u_warpTex;
uniform sampler2D u_faceMask;

uniform vec2 u_texelSize;
uniform vec2 u_warpGridSize;
uniform int u_compareOriginal;
uniform int u_hasFaceMask;

// Transform uniforms
uniform vec4 u_crop; // x, y, w, h
uniform int u_rotate90; // 0, 90, 180, 270
uniform float u_fineAngle; // radians
uniform vec2 u_flip; // 1.0 or -1.0
uniform vec2 u_perspective; // -0.35 .. 0.35
uniform float u_aspect; // output width / height

// Color & Tone uniforms
uniform float u_exposure;
uniform float u_brightness;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_whites;
uniform float u_blacks;
uniform float u_temperature;
uniform float u_tint;
uniform float u_saturation;
uniform float u_vibrance;
uniform float u_clarity;
uniform float u_sharpen;
uniform float u_vignette;
uniform float u_grain;
uniform float u_fade;

// Curve Lift / Gamma / Gain from Filter Preset
uniform vec3 u_curveLift;
uniform vec3 u_curveGamma;
uniform vec3 u_curveGain;

// 8-channel HSL: x=hueShift(-0.08..0.08), y=satShift(-1..1), z=lumShift(-0.5..0.5)
uniform vec3 u_hsl[8];

// Beauty uniforms
uniform float u_smooth;
uniform float u_whiten;
uniform float u_ruddy;
uniform float u_brightenEyes;
uniform float u_whitenTeeth;
uniform float u_darkCircles;
uniform float u_contour;

// Phase 3 AI Enhance & Old Photo Restoration uniforms
uniform float u_aiDenoise;
uniform float u_aiHdDetail;
uniform float u_aiDehaze;
uniform float u_aiDeyellow;
uniform float u_aiHdrLift;
uniform float u_aiColorize;
uniform float u_aiFaceHd;

// Decode 16-bit displacement packed into RGBA8 [-0.25 .. +0.25]
vec2 decodeWarpTexel(ivec2 coord) {
  ivec2 clamped = clamp(coord, ivec2(0), ivec2(u_warpGridSize) - ivec2(1));
  vec4 enc = texelFetch(u_warpTex, clamped, 0);
  float ux = (enc.r * 255.0 * 256.0 + enc.g * 255.0) / 65535.0;
  float uy = (enc.b * 255.0 * 256.0 + enc.a * 255.0) / 65535.0;
  return (vec2(ux, uy) - 0.5) * 0.5;
}

vec2 sampleWarpBilinear(vec2 uv) {
  vec2 g = uv * (u_warpGridSize - 1.0);
  ivec2 i0 = ivec2(floor(g));
  vec2 f = fract(g);
  vec2 w00 = decodeWarpTexel(i0);
  vec2 w10 = decodeWarpTexel(i0 + ivec2(1, 0));
  vec2 w01 = decodeWarpTexel(i0 + ivec2(0, 1));
  vec2 w11 = decodeWarpTexel(i0 + ivec2(1, 1));
  return mix(mix(w00, w10, f.x), mix(w01, w11, f.x), f.y);
}

vec2 transformUV(vec2 outUV) {
  // 1. Apply crop in post-rotate90 normalized coordinates
  vec2 p = u_crop.xy + outUV * u_crop.zw;

  // 2. Center around (0.5, 0.5) with aspect correction for perspective & fine rotation
  vec2 c = p - 0.5;
  c.x *= u_aspect;

  // Perspective tilt approximation (homography)
  float denom = 1.0 + c.x * u_perspective.x * 0.85 + c.y * u_perspective.y * 0.85;
  c /= max(0.25, denom);

  // Fine angle rotation with auto-scale to avoid black corners
  if (abs(u_fineAngle) > 0.0005) {
    float s = sin(-u_fineAngle);
    float cs = cos(-u_fineAngle);
    float zoom = 1.0 / (abs(cs) + abs(s) * max(u_aspect, 1.0 / max(0.2, u_aspect)) * 0.32);
    c *= zoom;
    c = vec2(c.x * cs - c.y * s, c.x * s + c.y * cs);
  }

  c.x /= u_aspect;
  p = c + 0.5;

  // Flip
  if (u_flip.x < 0.0) p.x = 1.0 - p.x;
  if (u_flip.y < 0.0) p.y = 1.0 - p.y;

  // Inverse rotate90 back to original image texture space
  if (u_rotate90 == 90) {
    p = vec2(p.y, 1.0 - p.x);
  } else if (u_rotate90 == 180) {
    p = vec2(1.0 - p.x, 1.0 - p.y);
  } else if (u_rotate90 == 270) {
    p = vec2(1.0 - p.y, p.x);
  }

  return p;
}

float luminance(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 rgb2hsl(vec3 c) {
  float maxC = max(max(c.r, c.g), c.b);
  float minC = min(min(c.r, c.g), c.b);
  float l = (maxC + minC) * 0.5;
  float d = maxC - minC;
  if (d < 1e-5) {
    return vec3(0.0, 0.0, l);
  }
  float s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
  float h = 0.0;
  if (maxC == c.r) {
    h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  } else if (maxC == c.g) {
    h = (c.b - c.r) / d + 2.0;
  } else {
    h = (c.r - c.g) / d + 4.0;
  }
  return vec3(h / 6.0, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = fract(hsl.x);
  float s = clamp(hsl.y, 0.0, 1.0);
  float l = clamp(hsl.z, 0.0, 1.0);
  if (s < 1e-5) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

// Estimate natural human skin probability in RGB/YCbCr for whole-body even whitening & smoothing
float detectSkinLikelihood(vec3 rgb) {
  float y  =  0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
  float cb = -0.1687 * rgb.r - 0.3313 * rgb.g + 0.5 * rgb.b + 0.5;
  float cr =  0.5 * rgb.r - 0.4187 * rgb.g - 0.0813 * rgb.b + 0.5;
  float cbWeight = 1.0 - smoothstep(0.05, 0.16, abs(cb - 0.43));
  float crWeight = 1.0 - smoothstep(0.05, 0.16, abs(cr - 0.60));
  float lumaGate = smoothstep(0.08, 0.22, y) * (1.0 - smoothstep(0.88, 0.98, y));
  return clamp(cbWeight * crWeight * lumaGate, 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 baseUV = transformUV(v_uv);

  if (baseUV.x < 0.0 || baseUV.x > 1.0 || baseUV.y < 0.0 || baseUV.y > 1.0) {
    outColor = vec4(0.05, 0.05, 0.07, 1.0);
    return;
  }

  if (u_compareOriginal == 1) {
    // Compare original shows unedited base crop orientation so user sees exact pixel change
    vec2 origUV = u_crop.xy + v_uv * u_crop.zw;
    if (u_rotate90 == 90) origUV = vec2(origUV.y, 1.0 - origUV.x);
    else if (u_rotate90 == 180) origUV = vec2(1.0 - origUV.x, 1.0 - origUV.y);
    else if (u_rotate90 == 270) origUV = vec2(1.0 - origUV.y, origUV.x);
    outColor = texture(u_image, clamp(origUV, 0.0, 1.0));
    return;
  }

  // Apply Liquify + Auto Facial Reshaping UV displacement
  vec2 warpDelta = sampleWarpBilinear(baseUV);
  vec2 uv = clamp(baseUV + warpDelta, 0.001, 0.999);

  vec4 srcSample = texture(u_image, uv);
  vec3 col = srcSample.rgb;

  // Read face feature mask: R=face skin, G=eyes, B=inner mouth, A=under-eye dark circle zone
  vec4 maskVal = u_hasFaceMask == 1 ? texture(u_faceMask, uv) : vec4(0.0);
  float skinProb = detectSkinLikelihood(col);
  // Combine whole-body skin tone detection with face landmark exclusion of eyes & mouth
  float featureExclude = clamp(maskVal.g * 0.95 + maskVal.b * 0.9, 0.0, 1.0);
  float skinMask = clamp(max(skinProb * 0.85, maskVal.r) * (1.0 - featureExclude), 0.0, 1.0);

  // Neighbor sampling for Bilateral Smoothing, Clarity, Sharpening, AI Denoise, Dehaze & HD Detail
  bool needSpatial = (
    u_smooth > 0.005 ||
    abs(u_clarity) > 0.005 ||
    u_sharpen > 0.005 ||
    u_brightenEyes > 0.005 ||
    u_contour > 0.005 ||
    u_aiDenoise > 0.005 ||
    u_aiHdDetail > 0.005 ||
    u_aiDehaze > 0.005 ||
    u_aiFaceHd > 0.005
  );
  vec3 bilateralBlur = col;
  vec3 localMean = col;
  float patchDarkChannel = min(col.r, min(col.g, col.b));

  if (needSpatial) {
    float radiusScale = mix(1.4, 4.2, max(u_smooth, u_aiDenoise * 0.75));
    vec2 step1 = u_texelSize * radiusScale;
    vec2 step2 = u_texelSize * (radiusScale * 2.1);

    vec3 sumBilateral = col * 1.6;
    float wSum = 1.6;
    vec3 sumMean = col;

    vec2 offsets[8] = vec2[8](
      vec2( 1.0,  0.0), vec2(-1.0,  0.0),
      vec2( 0.0,  1.0), vec2( 0.0, -1.0),
      vec2( 0.707,  0.707), vec2(-0.707,  0.707),
      vec2( 0.707, -0.707), vec2(-0.707, -0.707)
    );

    float sigmaColor = mix(0.045, 0.16, max(u_smooth, u_aiDenoise * 0.85));
    float invTwoSigmaSq = 1.0 / (2.0 * sigmaColor * sigmaColor);

    for (int i = 0; i < 8; i++) {
      vec3 s1 = texture(u_image, clamp(uv + offsets[i] * step1, 0.001, 0.999)).rgb;
      patchDarkChannel = min(patchDarkChannel, min(s1.r, min(s1.g, s1.b)));
      vec3 d1 = s1 - col;
      float w1 = exp(-dot(d1, d1) * invTwoSigmaSq);
      sumBilateral += s1 * w1;
      wSum += w1;

      vec3 s2 = texture(u_image, clamp(uv + offsets[i] * step2, 0.001, 0.999)).rgb;
      patchDarkChannel = min(patchDarkChannel, min(s2.r, min(s2.g, s2.b)));
      vec3 d2 = s2 - col;
      float w2 = exp(-dot(d2, d2) * invTwoSigmaSq) * 0.65;
      sumBilateral += s2 * w2;
      wSum += w2;

      sumMean += s1 * 0.5 + s2 * 0.5;
    }

    bilateralBlur = sumBilateral / wSum;
    localMean = sumMean / 9.0;
  }

  // 0.1 AI Edge-Preserving Denoise & JPEG Artifact Removal (智能降噪去伪影)
  if (u_aiDenoise > 0.001) {
    col = mix(col, bilateralBlur, u_aiDenoise * 0.72);
  }

  // 0.2 AI Dark-Channel Prior Optical Dehaze (暗通道去雾通透)
  if (u_aiDehaze > 0.001) {
    vec3 airlight = vec3(0.92, 0.93, 0.95);
    float transmission = clamp(1.0 - u_aiDehaze * 0.78 * patchDarkChannel, 0.24, 1.0);
    col = clamp((col - airlight * (1.0 - transmission)) / transmission, 0.0, 1.0);
  }

  // 0.3 Old Photo De-Yellowing & Faded Contrast Auto-Restoration (去泛黄褪色修复)
  if (u_aiDeyellow > 0.001) {
    // Neutralize sepia/yellow paper cast and restore crisp black point
    vec3 neutral = col;
    neutral.b = min(1.0, neutral.b * (1.0 + 0.24 * u_aiDeyellow) + 0.02 * u_aiDeyellow);
    neutral.r = max(0.0, neutral.r * (1.0 - 0.07 * u_aiDeyellow));
    neutral = clamp((neutral - 0.045 * u_aiDeyellow) / (1.0 - 0.075 * u_aiDeyellow), 0.0, 1.0);
    col = mix(col, neutral, u_aiDeyellow);
  }

  // 0.4 AI Night / Backlight HDR Shadow Recovery (暗部动态提亮)
  if (u_aiHdrLift > 0.001) {
    float curY = luminance(col);
    float liftCurve = pow(clamp(1.0 - curY, 0.0, 1.0), 1.65);
    vec3 hdrCol = col + col * liftCurve * u_aiHdrLift * 1.15 + vec3(0.04) * liftCurve * u_aiHdrLift;
    col = clamp(hdrCol, 0.0, 1.0);
  }

  // 0.5 AI Semantic B&W Old Photo Colorization (黑白老照片智能上色)
  if (u_aiColorize > 0.001) {
    float gray = luminance(col);
    // Ambient natural nostalgic palette: cool azure upper sky -> warm earth/skin midtones
    vec3 skyTint = vec3(gray * 0.88, gray * 0.96, min(1.0, gray * 1.14 + 0.03));
    vec3 warmAmbient = vec3(min(1.0, gray * 1.09 + 0.025), gray * 0.99, gray * 0.86);
    float skyZone = (1.0 - smoothstep(0.0, 0.48, v_uv.y)) * smoothstep(0.42, 0.85, gray) * (1.0 - maskVal.r);
    vec3 colorized = mix(warmAmbient, skyTint, skyZone * 0.72);

    // Semantic Portrait Skin & Lip natural coloration using 478-pt face mask
    vec3 warmSkin = vec3(
      min(1.0, gray * 1.14 + 0.045),
      min(1.0, gray * 0.98 + 0.015),
      gray * 0.86
    );
    colorized = mix(colorized, warmSkin, clamp(maskVal.r * 0.92, 0.0, 1.0));

    vec3 rosyLips = vec3(
      min(1.0, gray * 1.24 + 0.06),
      gray * 0.82,
      gray * 0.86
    );
    colorized = mix(colorized, rosyLips, clamp(maskVal.b * 0.75, 0.0, 1.0));

    col = mix(col, clamp(colorized, 0.0, 1.0), u_aiColorize);
  }

  // 0.6 AI Halo-Free HD Micro-Detail & Face-Guided Facial Feature Restoration
  if (u_aiHdDetail > 0.001 || u_aiFaceHd > 0.001) {
    vec3 hiFreq = srcSample.rgb - localMean;
    // Soft halo clamp prevents ugly white overshoot fringes around dark hair
    vec3 clampedHi = clamp(hiFreq, vec3(-0.14), vec3(0.14));
    float faceFeatureZone = clamp(maskVal.g * 1.25 + maskVal.b * 0.9 + maskVal.r * 0.35, 0.0, 1.25);
    float boostGain = u_aiHdDetail * 1.55 + u_aiFaceHd * 1.85 * max(0.32, faceFeatureZone);
    col = clamp(col + clampedHi * boostGain, 0.0, 1.0);
  }

  // 1. Beauty: Edge-preserving skin smoothing (智能磨皮)
  if (u_smooth > 0.001) {
    float smoothStrength = u_smooth * 0.88 * skinMask;
    // Retain slight micro-pore texture via high-pass blend so skin doesn't look plastic
    col = mix(col, bilateralBlur, smoothStrength);
  }

  // 2. Beauty: Dark circles removal (淡化黑眼圈)
  if (u_darkCircles > 0.001 && maskVal.a > 0.01) {
    float dcWeight = u_darkCircles * maskVal.a;
    float luma = luminance(col);
    vec3 lifted = mix(col, max(col, bilateralBlur * 1.12 + vec3(0.035, 0.028, 0.024)), 0.75);
    col = mix(col, lifted, dcWeight * (1.0 - smoothstep(0.45, 0.85, luma)));
  }

  // 3. Beauty: Cold-white skin brightening & Rosy complexion (冷白皮美白 & 红润)
  if (u_whiten > 0.001 || u_ruddy > 0.001) {
    float sw = skinMask;
    if (u_whiten > 0.001) {
      // Soft logarithmic highlight-safe curve + subtle cool-pink undertone reducing yellow cast
      vec3 whitened = 1.0 - pow(max(vec3(0.0), 1.0 - col), vec3(1.0 + u_whiten * 0.48));
      whitened.b = min(1.0, whitened.b + u_whiten * 0.028);
      whitened.r = min(1.0, whitened.r + u_whiten * 0.012);
      col = mix(col, whitened, sw * 0.92);
    }
    if (u_ruddy > 0.001) {
      vec3 rosy = col + vec3(0.055, -0.012, 0.018) * u_ruddy;
      col = mix(col, clamp(rosy, 0.0, 1.0), sw * 0.85);
    }
  }

  // 4. Beauty: Brighten Eyes (亮眼有神)
  if (u_brightenEyes > 0.001 && maskVal.g > 0.01) {
    vec3 eyeDetail = col - localMean;
    float luma = luminance(col);
    // Boost iris contrast + crisp catchlight + clean sclera
    vec3 sharpenedEye = col + eyeDetail * (1.4 * u_brightenEyes);
    sharpenedEye += vec3(0.045) * u_brightenEyes * smoothstep(0.35, 0.85, luma);
    col = mix(col, clamp(sharpenedEye, 0.0, 1.0), maskVal.g);
  }

  // 5. Beauty: Teeth Whitening (美牙亮白)
  if (u_whitenTeeth > 0.001 && maskVal.b > 0.01) {
    vec3 hslT = rgb2hsl(col);
    // Gate out red/pink lips and dark oral cavity: target bright, low-redness teeth pixels
    float notRedLip = smoothstep(0.03, 0.11, hslT.x) * (1.0 - smoothstep(0.86, 0.96, hslT.x));
    float lowSatGate = 1.0 - smoothstep(0.22, 0.52, hslT.y);
    float brightGate = smoothstep(0.28, 0.52, hslT.z);
    float teethMask = maskVal.b * max(notRedLip, lowSatGate) * brightGate;
    hslT.y *= (1.0 - 0.68 * u_whitenTeeth);
    hslT.z = min(1.0, hslT.z + 0.16 * u_whitenTeeth);
    col = mix(col, hsl2rgb(hslT), clamp(teethMask, 0.0, 1.0));
  }

  // 6. Beauty: Facial Contour (立体五官)
  if (u_contour > 0.001) {
    float midMask = 4.0 * luminance(col) * (1.0 - luminance(col));
    vec3 localContrast = (col - localMean) * (0.65 * u_contour * midMask);
    col = clamp(col + localContrast, 0.0, 1.0);
  }

  // 7. Exposure & White Balance (Temperature + Tint)
  if (abs(u_exposure) > 0.001) {
    col *= pow(2.0, u_exposure * 1.35);
  }
  if (abs(u_temperature) > 0.001 || abs(u_tint) > 0.001) {
    col.r += u_temperature * 0.11 + u_tint * 0.045;
    col.g -= u_tint * 0.065;
    col.b -= u_temperature * 0.11 - u_tint * 0.045;
  }
  col = max(col, vec3(0.0));

  // 8. Brightness, Shadows, Highlights, Whites, Blacks
  float luma = luminance(col);
  if (abs(u_shadows) > 0.001) {
    float shadowMask = pow(clamp(1.0 - luma, 0.0, 1.0), 1.8);
    col += shadowMask * u_shadows * 0.34;
  }
  if (abs(u_highlights) > 0.001) {
    float hiMask = pow(clamp(luma, 0.0, 1.0), 1.8);
    col += hiMask * u_highlights * 0.34;
  }
  if (abs(u_whites) > 0.001) {
    float whiteMask = smoothstep(0.55, 1.0, luma);
    col += whiteMask * u_whites * 0.25;
  }
  if (abs(u_blacks) > 0.001) {
    float blackMask = 1.0 - smoothstep(0.0, 0.42, luma);
    col += blackMask * u_blacks * 0.22;
  }
  if (abs(u_brightness) > 0.001) {
    col += u_brightness * 0.24;
  }
  col = clamp(col, 0.0, 1.0);

  // 9. Contrast & Matte Fade
  if (abs(u_contrast) > 0.001) {
    float cFactor = 1.0 + u_contrast * 0.85;
    col = clamp((col - 0.5) * cFactor + 0.5, 0.0, 1.0);
  }
  if (u_fade > 0.001) {
    float lift = u_fade * 0.14;
    col = col * (1.0 - lift * 0.55) + vec3(lift);
  }

  // 10. Preset RGB Curve Lift / Gamma / Gain
  col = clamp(col * u_curveGain + u_curveLift * (1.0 - col), 0.0, 1.0);
  col = pow(max(col, vec3(0.0001)), u_curveGamma);

  // 11. 8-Channel Parametric HSL
  vec3 hsl = rgb2hsl(col);
  if (hsl.y > 0.02) {
    float centers[8] = float[8](
      0.0,          // Red (0 deg)
      30.0 / 360.0, // Orange
      60.0 / 360.0, // Yellow
      120.0 / 360.0,// Green
      180.0 / 360.0,// Aqua
      228.0 / 360.0,// Blue
      275.0 / 360.0,// Purple
      322.0 / 360.0 // Magenta
    );
    float widths[8] = float[8](0.085, 0.068, 0.075, 0.11, 0.09, 0.095, 0.085, 0.09);

    float dH = 0.0;
    float dS = 0.0;
    float dL = 0.0;

    for (int i = 0; i < 8; i++) {
      float dist = abs(hsl.x - centers[i]);
      dist = min(dist, 1.0 - dist);
      float w = max(0.0, 1.0 - dist / widths[i]);
      w = w * w * (3.0 - 2.0 * w);
      dH += u_hsl[i].x * w;
      dS += u_hsl[i].y * w;
      dL += u_hsl[i].z * w;
    }

    hsl.x = fract(hsl.x + dH);
    hsl.y = clamp(hsl.y * (1.0 + dS), 0.0, 1.0);
    hsl.z = clamp(hsl.z + dL * hsl.y * (1.0 - abs(hsl.z * 2.0 - 1.0) * 0.65), 0.0, 1.0);
    col = hsl2rgb(hsl);
  }

  // 12. Clarity & Sharpen
  if (abs(u_clarity) > 0.005 || u_sharpen > 0.005) {
    vec3 detail = srcSample.rgb - localMean;
    float midWeight = 4.0 * luma * (1.0 - luma);
    col += detail * (u_clarity * 0.95 * midWeight + u_sharpen * 1.25);
    col = clamp(col, 0.0, 1.0);
  }

  // 13. Vibrance & Global Saturation
  float postLuma = luminance(col);
  if (abs(u_vibrance) > 0.001) {
    float maxCh = max(max(col.r, col.g), col.b);
    float minCh = min(min(col.r, col.g), col.b);
    float curSat = maxCh - minCh;
    // Protect skin tones slightly from over-saturation when boosting vibrance
    float vibProtect = 1.0 - skinMask * 0.45 * max(0.0, u_vibrance);
    float vibAmt = u_vibrance * (1.0 - curSat) * vibProtect;
    col = mix(vec3(postLuma), col, 1.0 + vibAmt);
  }
  if (abs(u_saturation) > 0.001) {
    col = mix(vec3(postLuma), col, 1.0 + u_saturation);
  }
  col = clamp(col, 0.0, 1.0);

  // 14. Optical Vignette
  if (abs(u_vignette) > 0.001) {
    vec2 dv = v_uv - 0.5;
    float r2 = dot(dv, dv) * 2.15;
    float vig = smoothstep(0.18, 1.15, r2);
    if (u_vignette < 0.0) {
      col *= (1.0 + u_vignette * 0.85 * vig);
    } else {
      col = mix(col, vec3(1.0), u_vignette * 0.65 * vig);
    }
  }

  // 15. Organic Film Grain
  if (u_grain > 0.001) {
    float n = hash12(v_uv * vec2(1280.0, 1280.0 / max(0.25, u_aspect))) - 0.5;
    float grainMask = 1.0 - 0.5 * pow(abs(postLuma * 2.0 - 1.0), 2.0);
    col = clamp(col + vec3(n * u_grain * 0.18 * grainMask), 0.0, 1.0);
  }

  outColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL2 Shader compile error: ${info}`);
  }
  return shader;
}

export interface MergedRenderUniforms {
  color: ColorParams;
  curveLift: [number, number, number];
  curveGamma: [number, number, number];
  curveGain: [number, number, number];
}

export function mergeColorAndFilter(color: ColorParams, filter: FilterState): MergedRenderUniforms {
  const preset = FILTER_PRESETS.find((f) => f.id === filter.filterId);
  const w = !preset || preset.id === 'none' ? 0 : filter.intensity / 100;
  const adj = preset?.adjustments ?? {};

  const mergedHsl = { ...color.hsl };
  for (const ch of HSL_CHANNELS) {
    const k = ch.key;
    const pHsl = adj.hsl?.[k];
    mergedHsl[k] = {
      hue: color.hsl[k].hue + (pHsl?.hue ?? 0) * w,
      saturation: color.hsl[k].saturation + (pHsl?.saturation ?? 0) * w,
      luminance: color.hsl[k].luminance + (pHsl?.luminance ?? 0) * w
    };
  }

  const lift = adj.rgbCurveLift ?? [0, 0, 0];
  const gamma = adj.rgbCurveGamma ?? [1, 1, 1];
  const gain = adj.rgbCurveGain ?? [1, 1, 1];

  return {
    color: {
      exposure: color.exposure + (adj.exposure ?? 0) * w,
      brightness: color.brightness + (adj.brightness ?? 0) * w,
      contrast: color.contrast + (adj.contrast ?? 0) * w,
      highlights: color.highlights + (adj.highlights ?? 0) * w,
      shadows: color.shadows + (adj.shadows ?? 0) * w,
      whites: color.whites + (adj.whites ?? 0) * w,
      blacks: color.blacks + (adj.blacks ?? 0) * w,
      temperature: color.temperature + (adj.temperature ?? 0) * w,
      tint: color.tint + (adj.tint ?? 0) * w,
      saturation: color.saturation + (adj.saturation ?? 0) * w,
      vibrance: color.vibrance + (adj.vibrance ?? 0) * w,
      clarity: color.clarity + (adj.clarity ?? 0) * w,
      sharpen: color.sharpen + (adj.sharpen ?? 0) * w,
      vignette: color.vignette + (adj.vignette ?? 0) * w,
      grain: color.grain + (adj.grain ?? 0) * w,
      fade: color.fade + (adj.fade ?? 0) * w,
      hsl: mergedHsl
    },
    curveLift: [lift[0] * w, lift[1] * w, lift[2] * w],
    curveGamma: [
      1 + (gamma[0] - 1) * w,
      1 + (gamma[1] - 1) * w,
      1 + (gamma[2] - 1) * w
    ],
    curveGain: [
      1 + (gain[0] - 1) * w,
      1 + (gain[1] - 1) * w,
      1 + (gain[2] - 1) * w
    ]
  };
}

export class WebGLPhotoEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private imageTex: WebGLTexture;
  private warpTex: WebGLTexture;
  private faceMaskTex: WebGLTexture;
  private warpBytes: Uint8Array;
  private imgWidth = 1;
  private imgHeight = 1;
  private hasFaceMask = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      antialias: false
    });
    if (!gl) {
      throw new Error('当前浏览器环境不支持 WebGL2');
    }
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);

    const program = gl.createProgram();
    if (!program) throw new Error('Failed to create WebGL2 program');
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`WebGL2 program link error: ${gl.getProgramInfoLog(program)}`);
    }
    this.program = program;

    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Failed to create VAO');
    this.vao = vao;
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.imageTex = this.createTexture(gl.LINEAR);
    this.warpTex = this.createTexture(gl.NEAREST);
    this.faceMaskTex = this.createTexture(gl.LINEAR);

    this.warpBytes = new Uint8Array(LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE * 4);
    this.uploadWarpField(new Float32Array(LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE * 2));
  }

  private createTexture(filter: number): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create WebGL texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    return tex;
  }

  public uploadSourceImage(source: HTMLImageElement | HTMLCanvasElement): void {
    const gl = this.gl;
    this.imgWidth =
      source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
    this.imgHeight =
      source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  public uploadFaceMask(maskCanvas: HTMLCanvasElement | null): void {
    const gl = this.gl;
    if (!maskCanvas) {
      this.hasFaceMask = false;
      return;
    }
    this.hasFaceMask = true;
    gl.bindTexture(gl.TEXTURE_2D, this.faceMaskTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, maskCanvas);
  }

  /**
   * Encodes float UV displacements [-0.25 .. +0.25] into 16-bit RGBA8 texture.
   */
  public uploadWarpField(combinedGrid: Float32Array): void {
    const gl = this.gl;
    const count = LIQUIFY_GRID_SIZE * LIQUIFY_GRID_SIZE;
    const bytes = this.warpBytes;

    for (let i = 0; i < count; i++) {
      const dx = Math.max(-0.25, Math.min(0.25, combinedGrid[i * 2]));
      const dy = Math.max(-0.25, Math.min(0.25, combinedGrid[i * 2 + 1]));

      const ux = Math.round((dx / 0.5 + 0.5) * 65535);
      const uy = Math.round((dy / 0.5 + 0.5) * 65535);

      const bIdx = i * 4;
      bytes[bIdx] = (ux >> 8) & 0xff;
      bytes[bIdx + 1] = ux & 0xff;
      bytes[bIdx + 2] = (uy >> 8) & 0xff;
      bytes[bIdx + 3] = uy & 0xff;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.warpTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      LIQUIFY_GRID_SIZE,
      LIQUIFY_GRID_SIZE,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      bytes
    );
  }

  public getOutputDimensions(
    state: EditorState,
    maxLongSide?: number,
    ignoreCrop = false
  ): { width: number; height: number } {
    const rot = ((state.transform.rotate90 % 360) + 360) % 360;
    const baseW = rot === 90 || rot === 270 ? this.imgHeight : this.imgWidth;
    const baseH = rot === 90 || rot === 270 ? this.imgWidth : this.imgHeight;

    const crop = ignoreCrop ? { x: 0, y: 0, w: 1, h: 1 } : state.transform.crop;
    let outW = Math.max(16, Math.round(baseW * crop.w));
    let outH = Math.max(16, Math.round(baseH * crop.h));

    if (maxLongSide && Math.max(outW, outH) > maxLongSide) {
      const scale = maxLongSide / Math.max(outW, outH);
      outW = Math.max(16, Math.round(outW * scale));
      outH = Math.max(16, Math.round(outH * scale));
    }

    return { width: outW, height: outH };
  }

  public render(
    state: EditorState,
    options: {
      compareOriginal?: boolean;
      maxLongSide?: number;
      ignoreCrop?: boolean;
    } = {}
  ): HTMLCanvasElement {
    const gl = this.gl;
    const { width, height } = this.getOutputDimensions(
      state,
      options.maxLongSide,
      options.ignoreCrop
    );

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imageTex);
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_image'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.warpTex);
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_warpTex'), 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.faceMaskTex);
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_faceMask'), 2);

    gl.uniform2f(
      gl.getUniformLocation(this.program, 'u_texelSize'),
      1 / Math.max(1, this.imgWidth),
      1 / Math.max(1, this.imgHeight)
    );
    gl.uniform2f(
      gl.getUniformLocation(this.program, 'u_warpGridSize'),
      LIQUIFY_GRID_SIZE,
      LIQUIFY_GRID_SIZE
    );
    gl.uniform1i(
      gl.getUniformLocation(this.program, 'u_compareOriginal'),
      options.compareOriginal ? 1 : 0
    );
    gl.uniform1i(
      gl.getUniformLocation(this.program, 'u_hasFaceMask'),
      this.hasFaceMask ? 1 : 0
    );

    const crop = options.ignoreCrop
      ? { x: 0, y: 0, w: 1, h: 1 }
      : state.transform.crop;
    const rot = ((state.transform.rotate90 % 360) + 360) % 360;

    gl.uniform4f(
      gl.getUniformLocation(this.program, 'u_crop'),
      crop.x,
      crop.y,
      crop.w,
      crop.h
    );
    gl.uniform1i(gl.getUniformLocation(this.program, 'u_rotate90'), rot);
    gl.uniform1f(
      gl.getUniformLocation(this.program, 'u_fineAngle'),
      (state.transform.fineAngle * Math.PI) / 180
    );
    gl.uniform2f(
      gl.getUniformLocation(this.program, 'u_flip'),
      state.transform.flipX ? -1 : 1,
      state.transform.flipY ? -1 : 1
    );
    gl.uniform2f(
      gl.getUniformLocation(this.program, 'u_perspective'),
      state.transform.perspectiveX / 100,
      state.transform.perspectiveY / 100
    );
    gl.uniform1f(
      gl.getUniformLocation(this.program, 'u_aspect'),
      width / Math.max(1, height)
    );

    const merged = mergeColorAndFilter(state.color, state.filter);
    const c = merged.color;

    gl.uniform1f(gl.getUniformLocation(this.program, 'u_exposure'), c.exposure / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_brightness'), c.brightness / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_contrast'), c.contrast / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_highlights'), c.highlights / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_shadows'), c.shadows / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_whites'), c.whites / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_blacks'), c.blacks / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_temperature'), c.temperature / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_tint'), c.tint / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_saturation'), c.saturation / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_vibrance'), c.vibrance / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_clarity'), c.clarity / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_sharpen'), c.sharpen / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_vignette'), c.vignette / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_grain'), c.grain / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_fade'), c.fade / 100);

    gl.uniform3fv(gl.getUniformLocation(this.program, 'u_curveLift'), merged.curveLift);
    gl.uniform3fv(gl.getUniformLocation(this.program, 'u_curveGamma'), merged.curveGamma);
    gl.uniform3fv(gl.getUniformLocation(this.program, 'u_curveGain'), merged.curveGain);

    for (let i = 0; i < HSL_CHANNELS.length; i++) {
      const ch = c.hsl[HSL_CHANNELS[i].key];
      gl.uniform3f(
        gl.getUniformLocation(this.program, `u_hsl[${i}]`),
        (ch.hue / 100) * 0.08,
        ch.saturation / 100,
        (ch.luminance / 100) * 0.45
      );
    }

    const b = state.beauty;
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_smooth'), b.smooth / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_whiten'), b.whiten / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_ruddy'), b.ruddy / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_brightenEyes'), b.brightenEyes / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_whitenTeeth'), b.whitenTeeth / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_darkCircles'), b.darkCircles / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_contour'), b.contour / 100);

    const ai = state.aiEnhance;
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aiDenoise'), ai.denoise / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aiHdDetail'), ai.hdDetail / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aiDehaze'), ai.dehaze / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aiDeyellow'), ai.deyellow / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aiHdrLift'), ai.hdrLift / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aiColorize'), ai.colorize / 100);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_aiFaceHd'), ai.faceHd / 100);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return this.canvas;
  }

  public dispose(): void {
    const gl = this.gl;
    gl.deleteTexture(this.imageTex);
    gl.deleteTexture(this.warpTex);
    gl.deleteTexture(this.faceMaskTex);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
