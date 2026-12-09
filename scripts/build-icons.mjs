#!/usr/bin/env node
/**
 * @file scripts/build-icons.mjs
 * @version 1.2.0
 * Generates Web (public/favicon.svg), Google Play 512x512 icon (public/playstore-icon-512.png),
 * Android (mipmap-*), iOS (AppIcon), and Tauri Desktop (src-tauri/icons/*) icons from asrob-logo.svg.
 * Preserves the SVG's original background color by default, or substitutes a custom background
 * color when --bg=<color> is passed (e.g., --bg=#ffffff).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const __version__ = '1.2.0';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CANDIDATE_LOGO_PATHS = [
  path.join(ROOT_DIR, 'src', 'assets', 'asrob-logo.svg'),
  path.join(ROOT_DIR, 'asrob-logo.svg'),
  path.join(ROOT_DIR, 'public', 'asrob-logo.svg'),
];

const MIPMAP_TARGETS = [
  { folder: 'mipmap-mdpi', legacySize: 48, adaptiveSize: 108 },
  { folder: 'mipmap-hdpi', legacySize: 72, adaptiveSize: 162 },
  { folder: 'mipmap-xhdpi', legacySize: 96, adaptiveSize: 216 },
  { folder: 'mipmap-xxhdpi', legacySize: 144, adaptiveSize: 324 },
  { folder: 'mipmap-xxxhdpi', legacySize: 192, adaptiveSize: 432 },
];

// Centered defaults (null anchor = automatic viewBox center)
const DEFAULT_ANCHOR_X = null;
const DEFAULT_ANCHOR_Y = null;
const DEFAULT_ZOOM_MULTIPLIER = 1.0;
const DEFAULT_EXTRA_DX = 0.0;
const DEFAULT_EXTRA_DY = 0.0;

function findSourceSvg() {
  const argPath = process.argv.slice(2).find((a) => !a.startsWith('-'));
  if (argPath) {
    const resolved = path.resolve(ROOT_DIR, argPath);
    if (fs.existsSync(resolved)) return resolved;
  }
  for (const p of CANDIDATE_LOGO_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(
    `Could not find 'asrob-logo.svg'. Place it in src/assets/asrob-logo.svg or repo root.`
  );
}

function parseSvgDimensions(rawSvg) {
  const viewBoxMatch = rawSvg.match(
    /viewBox=["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i
  );
  const widthMatch = rawSvg.match(/\bwidth=["']([\d.]+)/i);
  const heightMatch = rawSvg.match(/\bheight=["']([\d.]+)/i);

  return {
    vbX: viewBoxMatch ? parseFloat(viewBoxMatch[1]) : 0,
    vbY: viewBoxMatch ? parseFloat(viewBoxMatch[2]) : 0,
    vbW: viewBoxMatch
      ? parseFloat(viewBoxMatch[3])
      : widthMatch
        ? parseFloat(widthMatch[1])
        : 300,
    vbH: viewBoxMatch
      ? parseFloat(viewBoxMatch[4])
      : heightMatch
        ? parseFloat(heightMatch[1])
        : 300,
  };
}

function extractFillFromRectAttrs(attrs) {
  const styleMatch = attrs.match(/\bstyle=["']([^"']*)["']/i);
  if (styleMatch) {
    const styleFillMatch = styleMatch[1].match(/(?:^|;)\s*fill\s*:\s*([^;]+)/i);
    if (styleFillMatch && styleFillMatch[1].trim().toLowerCase() !== 'none') {
      return styleFillMatch[1].trim();
    }
  }
  const fillMatch = attrs.match(/\bfill=["']\s*([^"']+)\s*["']/i);
  if (fillMatch && fillMatch[1].trim().toLowerCase() !== 'none') {
    return fillMatch[1].trim();
  }
  return null;
}

function extractAndStripFullCanvasRect(svgInner, vbW, vbH) {
  let detectedBgColor = null;

  const isFullCanvas = (attrs) => {
    const wMatch = attrs.match(/\bwidth=["']\s*([\d.]+)(%?)\s*["']/i);
    const hMatch = attrs.match(/\bheight=["']\s*([\d.]+)(%?)\s*["']/i);
    if (!wMatch || !hMatch) return false;

    const wVal = parseFloat(wMatch[1]);
    const hVal = parseFloat(hMatch[1]);
    const isFullW = wMatch[2] === '%' ? wVal >= 95 : wVal >= vbW * 0.95;
    const isFullH = hMatch[2] === '%' ? hVal >= 95 : hVal >= vbH * 0.95;
    return isFullW && isFullH;
  };

  const handleRect = (match, attrs) => {
    if (!isFullCanvas(attrs)) return match;
    if (!detectedBgColor) {
      detectedBgColor = extractFillFromRectAttrs(attrs);
    }
    return '';
  };

  const cleanedInner = svgInner
    .replace(/<rect\b([^>]*?)\/>/gi, handleRect)
    .replace(/<rect\b([^>]*?)>\s*<\/rect>/gi, handleRect);

  return { cleanedInner, detectedBgColor };
}

function buildPaddedSvg(
  rawSvg,
  {
    scaleRatio = 0.86,
    circleClip = false,
    transparentBg = false,
    backgroundColor,
    anchorX = DEFAULT_ANCHOR_X,
    anchorY = DEFAULT_ANCHOR_Y,
    extraDx = DEFAULT_EXTRA_DX,
    extraDy = DEFAULT_EXTRA_DY,
  } = {}
) {
  const { vbX, vbY, vbW, vbH } = parseSvgDimensions(rawSvg);

  const rawInner = rawSvg
    .replace(/<\?xml[^>]*\?>/gi, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/^[\s\S]*?<svg[^>]*>/i, '')
    .replace(/<\/svg>[\s\S]*$/i, '')
    .replace(/<sodipodi:[^>]*\/>/gi, '')
    .replace(/<sodipodi:[\s\S]*?<\/sodipodi:[^>]+>/gi, '')
    .replace(/<inkscape:[^>]*\/>/gi, '')
    .replace(/<inkscape:[\s\S]*?<\/inkscape:[^>]+>/gi, '')
    .replace(/<metadata[\s\S]*?<\/metadata>/gi, '')
    .replace(/\s+(?:sodipodi|inkscape):[a-zA-Z0-9_-]+="[^"]*"/gi, '');

  const { cleanedInner } = extractAndStripFullCanvasRect(rawInner, vbW, vbH);

  const resolvedAnchorX = anchorX ?? vbX + vbW / 2;
  const resolvedAnchorY = anchorY ?? vbY + vbH / 2;

  const offsetX = vbW / 2 - resolvedAnchorX * scaleRatio + extraDx;
  const offsetY = vbH / 2 - resolvedAnchorY * scaleRatio + extraDy;

  const clipDef = circleClip
    ? `<defs><clipPath id="roundClip"><circle cx="${vbW / 2}" cy="${vbH / 2}" r="${Math.min(vbW, vbH) / 2}" /></clipPath></defs>`
    : '';
  const clipAttr = circleClip ? ' clip-path="url(#roundClip)"' : '';
  const bgRect = transparentBg
    ? ''
    : `<rect x="0" y="0" width="${vbW}" height="${vbH}" fill="${backgroundColor}" />`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${vbW} ${vbH}" width="${vbW}" height="${vbH}">
  ${clipDef}
  <g${clipAttr}>
    ${bgRect}
    <g transform="translate(${offsetX.toFixed(3)}, ${offsetY.toFixed(3)}) scale(${scaleRatio.toFixed(4)})">
      ${cleanedInner}
    </g>
  </g>
</svg>`;
}

function hasCommand(cmd) {
  const res = spawnSync(cmd, ['--version'], { stdio: 'ignore' });
  return !res.error && res.status === 0;
}

async function renderSvgToPng(svgString, outPngPath, sizePx) {
  fs.mkdirSync(path.dirname(outPngPath), { recursive: true });
  // Write temp SVG inside ROOT_DIR so Snap-confined tools share the same filesystem view
  const tmpSvg = path.join(ROOT_DIR, `.tmp-asrob-icon-${process.pid}.svg`);
  fs.writeFileSync(tmpSvg, svgString, 'utf8');

  try {
    if (hasCommand('rsvg-convert')) {
      const res = spawnSync(
        'rsvg-convert',
        ['-w', String(sizePx), '-h', String(sizePx), tmpSvg, '-o', outPngPath],
        { stdio: 'inherit' }
      );
      if (res.status === 0) return;
    }
    if (hasCommand('inkscape')) {
      const res = spawnSync(
        'inkscape',
        [
          tmpSvg,
          `--export-width=${sizePx}`,
          `--export-height=${sizePx}`,
          `--export-filename=${outPngPath}`,
        ],
        { stdio: 'ignore' }
      );
      if (res.status === 0) return;
    }
    for (const magickCmd of ['magick', 'convert']) {
      if (hasCommand(magickCmd)) {
        const res = spawnSync(
          magickCmd,
          ['-background', 'none', '-resize', `${sizePx}x${sizePx}`, tmpSvg, outPngPath],
          { stdio: 'inherit' }
        );
        if (res.status === 0) return;
      }
    }
    throw new Error(
      `No SVG->PNG rasterizer succeeded. Ensure librsvg2-bin (rsvg-convert) is installed.`
    );
  } finally {
    if (fs.existsSync(tmpSvg)) {
      fs.unlinkSync(tmpSvg);
    }
  }
}

async function main() {
  const srcSvgPath = findSourceSvg();
  const rawSvg = fs.readFileSync(srcSvgPath, 'utf8');

  if (process.argv.includes('--bg')) {
    throw new Error(`Flag '--bg' requires a color value, e.g. --bg=#ffffff`);
  }

  const zoomArg = process.argv.find((a) => a.startsWith('--zoom='));
  const dxArg = process.argv.find((a) => a.startsWith('--dx='));
  const dyArg = process.argv.find((a) => a.startsWith('--dy='));
  const bgArg = process.argv.find((a) => a.startsWith('--bg='));

  const { vbW, vbH } = parseSvgDimensions(rawSvg);
  const { detectedBgColor } = extractAndStripFullCanvasRect(rawSvg, vbW, vbH);

  let backgroundColor;
  let bgModeLabel;

  if (bgArg) {
    backgroundColor = bgArg.slice('--bg='.length).trim();
    if (!backgroundColor) {
      throw new Error(`Flag '--bg=' cannot be empty, e.g. --bg=#ffffff`);
    }
    bgModeLabel = 'substituted (--bg)';
  } else {
    if (!detectedBgColor) {
      throw new Error(
        `No full-canvas background <rect> fill color was found in ${srcSvgPath}. Pass --bg=<color> (e.g. --bg=#ffffff) to specify one.`
      );
    }
    backgroundColor = detectedBgColor;
    bgModeLabel = 'original SVG background';
  }

  const zoomMult = zoomArg ? parseFloat(zoomArg.slice(7)) : DEFAULT_ZOOM_MULTIPLIER;
  const extraDx = dxArg ? parseFloat(dxArg.slice(5)) : DEFAULT_EXTRA_DX;
  const extraDy = dyArg ? parseFloat(dyArg.slice(5)) : DEFAULT_EXTRA_DY;

  console.log(
    `🎨 Using source logo: ${srcSvgPath}\n` +
      `   Background:        ${backgroundColor} (${bgModeLabel})\n` +
      `   Offset & zoom:     dx=${extraDx}px, dy=${extraDy}px, zoom=${zoomMult}x (centered)\n` +
      `   Scales:            Web=${(1.0 * zoomMult).toFixed(3)}, LegacySquare=${(0.92 * zoomMult).toFixed(3)}, AdaptiveForeground=${(0.68 * zoomMult).toFixed(3)}`
  );

  // 1. Web favicon.svg
  const webFaviconSvg = buildPaddedSvg(rawSvg, {
    scaleRatio: 1.0 * zoomMult,
    circleClip: false,
    backgroundColor,
    extraDx,
    extraDy,
  });
  const publicFaviconPath = path.join(ROOT_DIR, 'public', 'favicon.svg');
  fs.mkdirSync(path.dirname(publicFaviconPath), { recursive: true });
  fs.writeFileSync(publicFaviconPath, webFaviconSvg, 'utf8');
  console.log(`✅ Updated centered web favicon: public/favicon.svg`);

  // 1b. Google Play Store 512x512 icon
  const playStoreSvg = buildPaddedSvg(rawSvg, {
    scaleRatio: 0.92 * zoomMult,
    circleClip: false,
    backgroundColor,
    extraDx,
    extraDy,
  });
  const playStoreIconPath = path.join(ROOT_DIR, 'public', 'playstore-icon-512.png');
  await renderSvgToPng(playStoreSvg, playStoreIconPath, 512);
  console.log(`✅ Generated Google Play Store 512x512 icon: public/playstore-icon-512.png`);

  // 2. Android icons (mipmap-*)
  const legacySquareSvg = playStoreSvg;
  const legacyRoundSvg = buildPaddedSvg(rawSvg, {
    scaleRatio: 0.88 * zoomMult,
    circleClip: true,
    backgroundColor,
    extraDx,
    extraDy,
  });
  const adaptiveForegroundSvg = buildPaddedSvg(rawSvg, {
    scaleRatio: 0.68 * zoomMult,
    circleClip: false,
    transparentBg: true,
    extraDx,
    extraDy,
  });

  const androidResDir = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res');
  if (fs.existsSync(androidResDir)) {
    const bgXmlPath = path.join(androidResDir, 'values', 'ic_launcher_background.xml');
    fs.mkdirSync(path.dirname(bgXmlPath), { recursive: true });
    fs.writeFileSync(
      bgXmlPath,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${backgroundColor}</color>\n</resources>\n`,
      'utf8'
    );

    const anyDpiDir = path.join(androidResDir, 'mipmap-anydpi-v26');
    fs.mkdirSync(anyDpiDir, { recursive: true });
    const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
    fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
    fs.writeFileSync(path.join(anyDpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');

    for (const target of MIPMAP_TARGETS) {
      const mipmapDir = path.join(androidResDir, target.folder);
      fs.mkdirSync(mipmapDir, { recursive: true });

      await renderSvgToPng(
        legacySquareSvg,
        path.join(mipmapDir, 'ic_launcher.png'),
        target.legacySize
      );
      await renderSvgToPng(
        legacyRoundSvg,
        path.join(mipmapDir, 'ic_launcher_round.png'),
        target.legacySize
      );
      await renderSvgToPng(
        adaptiveForegroundSvg,
        path.join(mipmapDir, 'ic_launcher_foreground.png'),
        target.adaptiveSize
      );
      console.log(
        `✅ Generated ${target.folder} (legacy: ${target.legacySize}px, adaptive foreground: ${target.adaptiveSize}px)`
      );
    }
  }

  // 3. Capacitor iOS AppIcon (if ios/ exists)
  const iosAppIconPath = path.join(
    ROOT_DIR,
    'ios',
    'App',
    'App',
    'Assets.xcassets',
    'AppIcon.appiconset',
    'AppIcon-512@2x.png'
  );
  if (fs.existsSync(path.dirname(iosAppIconPath))) {
    await renderSvgToPng(legacySquareSvg, iosAppIconPath, 1024);
    console.log(`✅ Generated iOS 1024x1024 AppIcon`);
  }

  // 4. Tauri Desktop icons (if src-tauri/ exists)
  const tauriDir = path.join(ROOT_DIR, 'src-tauri');
  if (fs.existsSync(tauriDir)) {
    const masterPngName = `.tmp-asrob-master-1024-${process.pid}.png`;
    const masterPng = path.join(ROOT_DIR, masterPngName);
    await renderSvgToPng(legacySquareSvg, masterPng, 1024);

    try {
      const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
      const res = spawnSync(npxCmd, ['tauri', 'icon', masterPngName], {
        cwd: ROOT_DIR,
        stdio: 'inherit',
      });
      if (res.status !== 0) {
        throw new Error(`'npx tauri icon' exited with status ${res.status}`);
      }
      // Remove Tauri Mobile icon folders since Capacitor manages android/ and ios/
      fs.rmSync(path.join(tauriDir, 'icons', 'android'), { recursive: true, force: true });
      fs.rmSync(path.join(tauriDir, 'icons', 'ios'), { recursive: true, force: true });
      console.log(`✅ Generated Tauri desktop icons (.ico, .icns, .png) in src-tauri/icons/`);
    } finally {
      if (fs.existsSync(masterPng)) {
        fs.unlinkSync(masterPng);
      }
    }
  }

  console.log(`🎉 All Android, Web, Play Store & Desktop icons generated!`);
}

main().catch((err) => {
  console.error('❌ Icon build failed:', err.message || err);
  process.exit(1);
});
