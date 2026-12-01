/**
 * File-type policy for uploads. The declared mimetype and extension are never trusted on their own:
 * - executables and scripts are refused by extension AND by content (MZ / ELF / Mach-O / shebang);
 * - for well-known formats the leading "magic bytes" must match the extension;
 * - the stored Content-Type comes from this table, not from the browser.
 */

// Executables, installers and scripts that run on double-click.
const BLOCKED_EXTENSIONS = new Set([
  'exe', 'msi', 'msp', 'msc', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'dll', 'sys', 'drv', 'ocx',
  'ps1', 'psm1', 'psd1', 'vbs', 'vbe', 'js', 'jse', 'mjs', 'cjs', 'wsf', 'wsh', 'hta', 'lnk', 'reg',
  'jar', 'class', 'sh', 'bash', 'zsh', 'csh', 'ksh', 'fish', 'command', 'app', 'apk', 'ipa', 'deb',
  'rpm', 'pkg', 'run', 'bin', 'elf', 'out', 'gadget', 'inf', 'scf', 'url', 'xbap', 'appx', 'msix',
]);

const MIME_BY_EXTENSION = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',
  htm: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  heic: 'image/heic',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  psd: 'image/vnd.adobe.photoshop',
  ai: 'application/postscript',
  eps: 'application/postscript',
  fig: 'application/octet-stream',
  sketch: 'application/octet-stream',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  gz: 'application/gzip',
  tgz: 'application/gzip',
  tar: 'application/x-tar',
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
  mov: 'video/quicktime',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  flac: 'audio/flac',
};

const hex = (s) => Buffer.from(s.replace(/\s+/g, ''), 'hex');
const startsWith = (buf, sig, offset = 0) => buf.length >= offset + sig.length && buf.subarray(offset, offset + sig.length).equals(sig);
const ascii = (buf, start, end) => buf.subarray(start, end).toString('latin1');

const ZIP = [hex('504B0304'), hex('504B0506'), hex('504B0708')];
const OLE = hex('D0CF11E0A1B11AE1'); // legacy Office (doc/xls/ppt)
const isZip = (b) => ZIP.some((sig) => startsWith(b, sig));
const isIsoMedia = (b) => ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(ascii(b, 4, 8));

/** Content checks for formats with reliable signatures. Formats not listed here aren't sniffed. */
const SIGNATURES = {
  pdf: (b) => startsWith(b, Buffer.from('%PDF')),
  png: (b) => startsWith(b, hex('89504E470D0A1A0A')),
  jpg: (b) => startsWith(b, hex('FFD8FF')),
  jpeg: (b) => startsWith(b, hex('FFD8FF')),
  gif: (b) => startsWith(b, Buffer.from('GIF8')),
  webp: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP',
  bmp: (b) => startsWith(b, Buffer.from('BM')),
  zip: isZip,
  docx: isZip,
  xlsx: isZip,
  pptx: isZip,
  odt: isZip,
  ods: isZip,
  odp: isZip,
  doc: (b) => startsWith(b, OLE),
  xls: (b) => startsWith(b, OLE),
  ppt: (b) => startsWith(b, OLE),
  rar: (b) => startsWith(b, Buffer.from('Rar!')),
  '7z': (b) => startsWith(b, hex('377ABCAF271C')),
  gz: (b) => startsWith(b, hex('1F8B')),
  tgz: (b) => startsWith(b, hex('1F8B')),
  mp4: isIsoMedia,
  m4v: isIsoMedia,
  m4a: isIsoMedia,
  mov: isIsoMedia,
  webm: (b) => startsWith(b, hex('1A45DFA3')),
  mkv: (b) => startsWith(b, hex('1A45DFA3')),
  mp3: (b) => startsWith(b, Buffer.from('ID3')) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  wav: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE',
  ogg: (b) => startsWith(b, Buffer.from('OggS')),
  flac: (b) => startsWith(b, Buffer.from('fLaC')),
  svg: (b) => /<svg[\s>]/i.test(b.subarray(0, 4096).toString('utf8')),
};

const TEXT_EXTENSIONS = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'xml', 'svg', 'html', 'htm', 'rtf']);

/** Native executables / scripts by content, whatever the file is called. */
function looksExecutable(buf) {
  if (startsWith(buf, Buffer.from('MZ'))) return true; // Windows PE
  if (startsWith(buf, hex('7F454C46'))) return true; // ELF
  if (['FEEDFACE', 'FEEDFACF', 'CEFAEDFE', 'CFFAEDFE'].some((s) => startsWith(buf, hex(s)))) return true; // Mach-O
  if (startsWith(buf, Buffer.from('#!'))) return true; // shell / script shebang
  return false;
}

function extensionOf(name = '') {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(name.trim());
  return match ? match[1].toLowerCase() : '';
}

/**
 * Checks one uploaded file. Returns { ok: true, extension, mimeType } or { ok: false, reason }.
 */
function inspectFile(originalName, buffer) {
  const extension = extensionOf(originalName);
  if (!buffer?.length) return { ok: false, reason: `“${originalName}” is empty` };
  if (BLOCKED_EXTENSIONS.has(extension)) {
    return { ok: false, reason: `“${originalName}” can’t be uploaded: .${extension} files can run code on a computer` };
  }
  if (looksExecutable(buffer)) {
    return { ok: false, reason: `“${originalName}” looks like a program or script, which isn’t allowed` };
  }
  const sniff = SIGNATURES[extension];
  if (sniff && !sniff(buffer)) {
    return { ok: false, reason: `“${originalName}” isn’t a valid .${extension} file (its contents don’t match the extension)` };
  }
  if (TEXT_EXTENSIONS.has(extension) && buffer.subarray(0, 8192).includes(0)) {
    return { ok: false, reason: `“${originalName}” isn’t a valid text file` };
  }
  return { ok: true, extension, mimeType: MIME_BY_EXTENSION[extension] || 'application/octet-stream' };
}

/** Types the browser can show inline safely when served with a sandbox CSP (preview dialog). */
const INLINE_PREVIEW_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/bmp',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
  'text/plain',
  'text/csv',
  'text/markdown',
]);

/** multer hands over UTF-8 file names decoded as latin1; turn "rÃ©sumÃ©.pdf" back into "résumé.pdf". */
function decodeOriginalName(name = '') {
  if (/[^\u0000-ÿ]/.test(name)) return name; // already proper Unicode
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded;
}

module.exports = {
  inspectFile,
  extensionOf,
  decodeOriginalName,
  INLINE_PREVIEW_MIME,
  BLOCKED_EXTENSIONS,
  MIME_BY_EXTENSION,
};
