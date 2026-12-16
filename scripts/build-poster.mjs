#!/usr/bin/env node
/**
 * @file scripts/build-poster.mjs
 * @version 1.4.0
 * Generates a print-ready A4 promotional poster (SVG, 300 DPI PNG, and vector PDF)
 * on the #1b4d96 app background:
 *   1. Large ASROB robot mascot floating directly on the blue background
 *   2. Two equal-width, horizontally tight white rounded cards ("Horarios de reuniones" & "Timbre")
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const __version__ = '1.4.0';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// A4 at 300 DPI
const POSTER_WIDTH = 2480;
const POSTER_HEIGHT = 3508;

// App palette & typography (matches src/pages/TimbrePage.css)
const BG_COLOR = '#1b4d96';
const CARD_BG_COLOR = '#ffffff';
const CARD_SHADOW_COLOR = '#091d3e';
const CARD_BORDER_COLOR = '#dbeafe';
const HEADING_COLOR = '#d96b38';
const BODY_COLOR = '#111111';
const QR_BORDER_COLOR = '#cbd5e1';
const FONT_FAMILY = "Georgia, 'Liberation Serif', 'DejaVu Serif', serif";

const CANDIDATE_LOGO_PATHS = [
  path.join(ROOT_DIR, 'src', 'assets', 'asrob-logo.svg'),
  path.join(ROOT_DIR, 'asrob-logo.svg'),
  path.join(ROOT_DIR, 'public', 'asrob-logo.svg'),
];

const CANDIDATE_WEB_QR_PATHS = [
  path.join(ROOT_DIR, 'src', 'assets', 'qr-web.svg'),
  path.join(ROOT_DIR, 'src', 'assets', 'web-qr.svg'),
  path.join(ROOT_DIR, 'qr-web.svg'),
  path.join(ROOT_DIR, 'web-qr.svg'),
];

const CANDIDATE_APK_QR_PATHS = [
  path.join(ROOT_DIR, 'src', 'assets', 'qr-apk.svg'),
  path.join(ROOT_DIR, 'src', 'assets', 'apk-qr.svg'),
  path.join(ROOT_DIR, 'qr-apk.svg'),
  path.join(ROOT_DIR, 'apk-qr.svg'),
];

function getFlagValue(flagName) {
  const prefix = `--${flagName}=`;
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length).trim() : null;
}

function resolveAssetPath(flagName, candidates, label) {
  const explicit = getFlagValue(flagName);
  if (explicit) {
    const resolved = path.resolve(ROOT_DIR, explicit);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Could not find ${label} at '${resolved}'.`);
    }
    return resolved;
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Could not find ${label}. Pass --${flagName}=<path> or place it at ${path.relative(ROOT_DIR, candidates[0])}.`
  );
}

function parseSvgDimensions(rawSvg) {
  const svgTagMatch = rawSvg.match(/<svg\b([^>]*)>/i);
  const svgAttrs = svgTagMatch ? svgTagMatch[1] : '';

  const viewBoxMatch = svgAttrs.match(
    /viewBox=["']\s*([-\d.]+)\s+([-\d.]+)\s+([\d.]+)\s+([\d.]+)\s*["']/i
  );
  const widthMatch = svgAttrs.match(/\bwidth=["']\s*([\d.]+)/i);
  const heightMatch = svgAttrs.match(/\bheight=["']\s*([\d.]+)/i);

  const rawW = widthMatch ? parseFloat(widthMatch[1]) : null;
  const rawH = heightMatch ? parseFloat(heightMatch[1]) : null;

  return {
    vbX: viewBoxMatch ? parseFloat(viewBoxMatch[1]) : 0,
    vbY: viewBoxMatch ? parseFloat(viewBoxMatch[2]) : 0,
    vbW: viewBoxMatch ? parseFloat(viewBoxMatch[3]) : rawW ?? 300,
    vbH: viewBoxMatch ? parseFloat(viewBoxMatch[4]) : rawH ?? 300,
    rawW,
    rawH,
  };
}

function stripFullCanvasBackground(svgInner, { vbW, vbH, rawW, rawH }) {
  const matchesCanvasSpan = (val, unit, targetVb, targetRaw) => {
    if (unit === '%') return val >= 95;
    if (val >= targetVb * 0.92) return true;
    if (targetRaw && val >= targetRaw * 0.92) return true;
    return false;
  };

  const isFullCanvasRect = (attrs) => {
    const wMatch = attrs.match(/\bwidth=["']\s*([\d.]+)(%|px|mm|cm|in|pt)?\s*["']/i);
    const hMatch = attrs.match(/\bheight=["']\s*([\d.]+)(%|px|mm|cm|in|pt)?\s*["']/i);
    if (!wMatch || !hMatch) return false;

    return (
      matchesCanvasSpan(parseFloat(wMatch[1]), wMatch[2] || '', vbW, rawW) &&
      matchesCanvasSpan(parseFloat(hMatch[1]), hMatch[2] || '', vbH, rawH)
    );
  };

  let cleaned = svgInner
    .replace(/<rect\b([^>]*?)\/>/gi, (m, attrs) => (isFullCanvasRect(attrs) ? '' : m))
    .replace(/<rect\b([^>]*?)>\s*<\/rect>/gi, (m, attrs) =>
      isFullCanvasRect(attrs) ? '' : m
    );

  cleaned = cleaned.replace(/<path\b([^>]*?)\/?>/gi, (m, attrs) => {
    const dMatch = attrs.match(/\bd=["']([^"']+)["']/i);
    if (!dMatch) return m;
    const d = dMatch[1].trim();
    if (/[csqat]/i.test(d)) return m;
    if (!/^M\s*0(?:[.,]0+)?[\s,]+0(?:[.,]0+)?\b/i.test(d)) return m;

    const nums = d.match(/[\d.]+/g)?.map(Number) || [];
    const hasFullW = nums.some(
      (n) => n >= vbW * 0.92 || (rawW !== null && n >= rawW * 0.92)
    );
    const hasFullH = nums.some(
      (n) => n >= vbH * 0.92 || (rawH !== null && n >= rawH * 0.92)
    );
    return hasFullW && hasFullH ? '' : m;
  });

  return cleaned;
}

function prepareLogoDataUri(logoPath) {
  const rawSvg = fs.readFileSync(logoPath, 'utf8');
  const dims = parseSvgDimensions(rawSvg);

  let inner = rawSvg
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

  // Strip the square background rect so the mascot sits directly on the poster's blue background
  inner = stripFullCanvasBackground(inner, dims);

  const cleanSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${dims.vbX} ${dims.vbY} ${dims.vbW} ${dims.vbH}" width="${dims.vbW}" height="${dims.vbH}">
  ${inner}
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(cleanSvg, 'utf8').toString('base64')}`;
}

function prepareQrDataUri(qrPath) {
  const ext = path.extname(qrPath).toLowerCase();
  if (ext === '.png') {
    const b64 = fs.readFileSync(qrPath).toString('base64');
    return `data:image/png;base64,${b64}`;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    const b64 = fs.readFileSync(qrPath).toString('base64');
    return `data:image/jpeg;base64,${b64}`;
  }

  let rawSvg = fs.readFileSync(qrPath, 'utf8');
  const { vbX, vbY, vbW, vbH } = parseSvgDimensions(rawSvg);

  rawSvg = rawSvg.replace(/<svg\b([^>]*)>/i, (match, attrs) => {
    let updatedAttrs = attrs;
    if (!/\bxmlns=/i.test(updatedAttrs)) {
      updatedAttrs += ' xmlns="http://www.w3.org/2000/svg"';
    }
    if (!/\bviewBox=/i.test(updatedAttrs)) {
      updatedAttrs += ` viewBox="${vbX} ${vbY} ${vbW} ${vbH}"`;
    }
    return `<svg${updatedAttrs}>`;
  });

  return `data:image/svg+xml;base64,${Buffer.from(rawSvg, 'utf8').toString('base64')}`;
}

function renderCardRect(x, y, width, height, radius) {
  return `
  <rect x="${x}" y="${y + 18}" width="${width}" height="${height}"
        rx="${radius}" ry="${radius}" fill="${CARD_SHADOW_COLOR}" fill-opacity="0.35" />
  <rect x="${x}" y="${y}" width="${width}" height="${height}"
        rx="${radius}" ry="${radius}" fill="${CARD_BG_COLOR}"
        stroke="${CARD_BORDER_COLOR}" stroke-width="4" />`;
}

function buildPosterSvg({
  logoDataUri,
  webQrDataUri,
  apkQrDataUri,
  logoScale = 1.0,
  cardWidth = 1440,
}) {
  const centerX = POSTER_WIDTH / 2;
  const cardX = Math.round((POSTER_WIDTH - cardWidth) / 2);
  const cardRadius = 48;

  // Top robot mascot directly on the continued #1b4d96 background
  const logoSize = Math.round(540 * logoScale);
  const logoX = Math.round(centerX - logoSize / 2);
  const logoY = 105;

  // Two horizontally tight, identical-width white rounded cards
  const qrCardHeight = 1310;
  const card1Y = logoY + logoSize + 55; // 700
  const cardGap = 68;
  const card2Y = card1Y + qrCardHeight + cardGap; // 2078

  const qrBoxSize = 880;
  const qrBoxX = Math.round(centerX - qrBoxSize / 2);
  const qrQuietZone = 44;
  const qrInnerSize = qrBoxSize - qrQuietZone * 2; // 792 px
  const qrInnerX = qrBoxX + qrQuietZone;

  const card1QrBoxY = card1Y + 325;
  const card2QrBoxY = card2Y + 325;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
     viewBox="0 0 ${POSTER_WIDTH} ${POSTER_HEIGHT}"
     width="${POSTER_WIDTH}" height="${POSTER_HEIGHT}">

  <!-- Fondo azul continuo igual que la app -->
  <rect x="0" y="0" width="${POSTER_WIDTH}" height="${POSTER_HEIGHT}" fill="${BG_COLOR}" />

  <!-- Logo ASROB grande directamente sobre el fondo azul -->
  <image href="${logoDataUri}" x="${logoX}" y="${logoY}" width="${logoSize}" height="${logoSize}"
         preserveAspectRatio="xMidYMid meet" />

  <!-- Tarjeta 1: Horarios de reuniones -->
  ${renderCardRect(cardX, card1Y, cardWidth, qrCardHeight, cardRadius)}
  <text x="${centerX}" y="${card1Y + 145}"
        font-family="${FONT_FAMILY}" font-size="90" font-weight="bold"
        fill="${HEADING_COLOR}" text-anchor="middle">Horarios de reuniones</text>
  <text x="${centerX}" y="${card1Y + 242}"
        font-family="${FONT_FAMILY}" font-size="52" font-weight="bold"
        fill="${BODY_COLOR}" text-anchor="middle">Busca nuestros horarios en nuestra página web</text>

  <rect x="${qrBoxX}" y="${card1QrBoxY}" width="${qrBoxSize}" height="${qrBoxSize}" rx="32" ry="32"
        fill="#ffffff" stroke="${QR_BORDER_COLOR}" stroke-width="5" />
  <image href="${webQrDataUri}" x="${qrInnerX}" y="${card1QrBoxY + qrQuietZone}"
         width="${qrInnerSize}" height="${qrInnerSize}" preserveAspectRatio="xMidYMid meet" />

  <!-- Tarjeta 2: Timbre -->
  ${renderCardRect(cardX, card2Y, cardWidth, qrCardHeight, cardRadius)}
  <text x="${centerX}" y="${card2Y + 145}"
        font-family="${FONT_FAMILY}" font-size="90" font-weight="bold"
        fill="${HEADING_COLOR}" text-anchor="middle">Timbre</text>
  <text x="${centerX}" y="${card2Y + 242}"
        font-family="${FONT_FAMILY}" font-size="52" font-weight="bold"
        fill="${BODY_COLOR}" text-anchor="middle">Descarga nuestra app bluetooth (Android)</text>

  <rect x="${qrBoxX}" y="${card2QrBoxY}" width="${qrBoxSize}" height="${qrBoxSize}" rx="32" ry="32"
        fill="#ffffff" stroke="${QR_BORDER_COLOR}" stroke-width="5" />
  <image href="${apkQrDataUri}" x="${qrInnerX}" y="${card2QrBoxY + qrQuietZone}"
         width="${qrInnerSize}" height="${qrInnerSize}" preserveAspectRatio="xMidYMid meet" />
</svg>
`;
}

function hasCommand(cmd) {
  const res = spawnSync(cmd, ['--version'], { stdio: 'ignore' });
  return !res.error && res.status === 0;
}

function exportRasterAndPdf(svgPath, pngPath, pdfPath) {
  if (hasCommand('rsvg-convert')) {
    const pngRes = spawnSync(
      'rsvg-convert',
      ['-w', String(POSTER_WIDTH), '-h', String(POSTER_HEIGHT), svgPath, '-o', pngPath],
      { stdio: 'inherit' }
    );
    if (pngRes.status !== 0) {
      throw new Error(`rsvg-convert failed generating PNG (exit ${pngRes.status}).`);
    }

    const pdfRes = spawnSync(
      'rsvg-convert',
      ['-f', 'pdf', svgPath, '-o', pdfPath],
      { stdio: 'inherit' }
    );
    return pdfRes.status === 0;
  }

  if (hasCommand('inkscape')) {
    const pngRes = spawnSync(
      'inkscape',
      [
        svgPath,
        `--export-width=${POSTER_WIDTH}`,
        `--export-height=${POSTER_HEIGHT}`,
        `--export-filename=${pngPath}`,
      ],
      { stdio: 'ignore' }
    );
    if (pngRes.status !== 0) {
      throw new Error(`inkscape failed generating PNG (exit ${pngRes.status}).`);
    }

    const pdfRes = spawnSync(
      'inkscape',
      [svgPath, `--export-filename=${pdfPath}`],
      { stdio: 'ignore' }
    );
    return pdfRes.status === 0;
  }

  for (const magickCmd of ['magick', 'convert']) {
    if (hasCommand(magickCmd)) {
      const res = spawnSync(
        magickCmd,
        ['-density', '300', svgPath, '-resize', `${POSTER_WIDTH}x${POSTER_HEIGHT}`, pngPath],
        { stdio: 'inherit' }
      );
      if (res.status === 0) return false;
    }
  }

  throw new Error(
    `No SVG renderer found. Install librsvg2-bin (rsvg-convert) or inkscape.`
  );
}

function main() {
  const logoPath = resolveAssetPath('logo', CANDIDATE_LOGO_PATHS, 'ASROB logo SVG');
  const webQrPath = resolveAssetPath('web-qr', CANDIDATE_WEB_QR_PATHS, 'Web QR file');
  const apkQrPath = resolveAssetPath('apk-qr', CANDIDATE_APK_QR_PATHS, 'APK QR file');

  const logoScaleArg = getFlagValue('logo-scale');
  const logoScale = logoScaleArg ? parseFloat(logoScaleArg) : 1.0;

  const cardWidthArg = getFlagValue('card-width');
  const cardWidth = cardWidthArg ? parseInt(cardWidthArg, 10) : 1440;

  const outDirArg = getFlagValue('out-dir');
  const outDir = outDirArg
    ? path.resolve(ROOT_DIR, outDirArg)
    : path.join(ROOT_DIR, 'poster');

  fs.mkdirSync(outDir, { recursive: true });

  const outSvgPath = path.join(outDir, 'asrob-timbre-poster.svg');
  const outPngPath = path.join(outDir, 'asrob-timbre-poster.png');
  const outPdfPath = path.join(outDir, 'asrob-timbre-poster.pdf');

  console.log(
    `🖼️  Building ASROB Timbre promotional poster (A4 300 DPI: ${POSTER_WIDTH}x${POSTER_HEIGHT}px)\n` +
      `   Logo:       ${path.relative(ROOT_DIR, logoPath)} (scale: ${logoScale}x)\n` +
      `   Card width: ${cardWidth}px\n` +
      `   Web QR:     ${path.relative(ROOT_DIR, webQrPath)}\n` +
      `   APK QR:     ${path.relative(ROOT_DIR, apkQrPath)}`
  );

  const posterSvg = buildPosterSvg({
    logoDataUri: prepareLogoDataUri(logoPath),
    webQrDataUri: prepareQrDataUri(webQrPath),
    apkQrDataUri: prepareQrDataUri(apkQrPath),
    logoScale,
    cardWidth,
  });

  fs.writeFileSync(outSvgPath, posterSvg, 'utf8');
  console.log(`✅ Generated vector SVG:  ${path.relative(ROOT_DIR, outSvgPath)}`);

  const pdfCreated = exportRasterAndPdf(outSvgPath, outPngPath, outPdfPath);
  console.log(`✅ Generated 300 DPI PNG: ${path.relative(ROOT_DIR, outPngPath)}`);
  if (pdfCreated) {
    console.log(`✅ Generated print PDF:   ${path.relative(ROOT_DIR, outPdfPath)}`);
  }
}

try {
  main();
} catch (err) {
  console.error('❌ Poster build failed:', err.message || err);
  process.exit(1);
}
