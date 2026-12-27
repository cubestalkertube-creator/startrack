import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const root = path.resolve(process.env.WEB_DIR || fileURLToPath(new URL('../../web', import.meta.url)));
const types = { '.txt':'text/plain; charset=utf-8', '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.woff2':'font/woff2', '.mp3':'audio/mpeg', '.json':'application/json', '.webmanifest':'application/manifest+json' };
const compressBr = promisify(brotliCompress);
const encoders = {
  br: data => compressBr(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
  gzip: promisify(gzip),
};
const assetCache = new Map();

function acceptedEncoding(header = '') {
  const weights = new Map();
  for (const value of header.toLowerCase().split(',')) {
    const [name, q] = value.trim().split(/\s*;\s*q\s*=\s*/);
    const weight = q === undefined ? 1 : Number(q);
    weights.set(name, weight > 0 && weight <= 1 ? weight : 0);
  }
  const weight = key => weights.get(key) ?? weights.get('*') ?? 0;
  const best = weight('br') >= weight('gzip') ? 'br' : 'gzip';
  return weight(best) && weight(best) >= (weights.get('identity') ?? 0) ? best : null;
}

// Compress public build assets only. Share concurrent requests and bound the
// cache, including old hashed filenames retained during rolling upgrades.
function encodedAsset(file, stat, encoding) {
  const key = [file, stat.mtimeMs, stat.size, encoding].join('|');
  if (assetCache.has(key)) return assetCache.get(key);
  if (assetCache.size >= 16) assetCache.delete(assetCache.keys().next().value);
  const result = fs.promises.readFile(file).then(encoders[encoding]).catch(() => {
    assetCache.delete(key);
    return null;
  });
  assetCache.set(key, result);
  return result;
}

export async function serveWeb(req,res,url) {
  if (!['GET','HEAD'].includes(req.method) || url.pathname.startsWith('/api/') || url.pathname === '/ws') return false;
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { return false; }
  if (pathname.includes('\0') || pathname.includes('\\')) return false;
  const file = path.resolve(root, '.' + (pathname === '/' || pathname === '/app' || pathname === '/app/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) return false;
  let stat;
  try { stat = fs.statSync(file); } catch { return false; }
  if (!stat.isFile()) return false;
  const ext = path.extname(file);
  const assets = pathname.startsWith('/assets/');
  const compress = assets && (ext === '.js' || ext === '.css') && stat.size >= 1024 && stat.size <= 2 * 1024 * 1024;
  const encoding = compress && acceptedEncoding(req.headers['accept-encoding']);
  const bytes = encoding ? await encodedAsset(file, stat, encoding) : null;
  if (res.destroyed) return true;
  res.writeHead(200, {
    'Content-Type': types[ext] || 'application/octet-stream',
    'Content-Length': bytes ? bytes.length : stat.size,
    ...(compress ? { Vary: 'Accept-Encoding' } : {}),
    ...(bytes ? { 'Content-Encoding': encoding } : {}),
    'Cache-Control': assets && ext !== '.txt' ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self)',
  });
  if (req.method === 'HEAD') res.end();
  else if (bytes) res.end(bytes);
  else fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  return true;
}
