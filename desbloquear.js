'use strict';
/* PDF Local — quitar la contraseña de un PDF.
   Implementa el descifrado del "Standard security handler" de PDF (ISO 32000):
   RC4 de 40 y 128 bits, AES-128 y AES-256 (revisiones 2 a 6). Todo ocurre en el navegador:
   MD5 y RC4 están escritos aquí; SHA-2 y AES usan la Web Crypto del propio navegador.
   pdf-lib lee la estructura del archivo y vuelve a guardarlo ya sin cifrar. */

const PdfUnlock = (() => {
  const { PDFName, PDFDict, PDFArray, PDFRawStream, PDFString, PDFHexString, PDFRef, PDFNumber,
    PDFParser, PDFObjectStreamParser, PDFDocument } = PDFLib;
  const subtle = globalThis.crypto && globalThis.crypto.subtle;

  class UnlockError extends Error {
    constructor(code, message) { super(message); this.code = code; this.name = 'UnlockError'; }
  }

  /* ---------- bytes ---------- */
  const EMPTY = new Uint8Array(0);
  function concat(...parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Uint8Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const xorKey = (k, i) => k.map(b => b ^ i);
  const toHex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  const PAD = new Uint8Array([0x28, 0xBF, 0x4E, 0x5E, 0x4E, 0x75, 0x8A, 0x41, 0x64, 0x00, 0x4E, 0x56, 0xFF, 0xFA, 0x01, 0x08,
    0x2E, 0x2E, 0x00, 0xB6, 0xD0, 0x68, 0x3E, 0x80, 0x2F, 0x0C, 0xA9, 0xFE, 0x64, 0x53, 0x69, 0x7A]);
  const pad32 = pw => concat(pw.subarray(0, 32), PAD).subarray(0, 32);

  /* ---------- MD5 ---------- */
  const MD5_S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const MD5_K = Array.from({ length: 64 }, (_, i) => (Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  function md5(data) {
    const n = data.length;
    const total = (((n + 8) >> 6) + 1) << 6;
    const buf = new Uint8Array(total);
    buf.set(data);
    buf[n] = 0x80;
    const bits = n * 8;
    for (let i = 0; i < 4; i++) buf[total - 8 + i] = (bits >>> (8 * i)) & 255;
    buf[total - 4] = Math.floor(n / 2 ** 29) & 255;
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    const M = new Uint32Array(16);
    for (let off = 0; off < total; off += 64) {
      for (let j = 0; j < 16; j++) {
        const p = off + j * 4;
        M[j] = buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16) | (buf[p + 3] << 24);
      }
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) & 15; }
        else { F = C ^ (B | ~D); g = (7 * i) & 15; }
        const t = D;
        D = C;
        C = B;
        const x = (A + F + MD5_K[i] + M[g]) | 0;
        B = (B + ((x << MD5_S[i]) | (x >>> (32 - MD5_S[i])))) | 0;
        A = t;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    const out = new Uint8Array(16);
    [a0, b0, c0, d0].forEach((v, i) => { for (let j = 0; j < 4; j++) out[i * 4 + j] = (v >>> (8 * j)) & 255; });
    return out;
  }

  /* ---------- RC4 ---------- */
  function rc4(key, data) {
    const S = new Uint8Array(256);
    for (let i = 0; i < 256; i++) S[i] = i;
    for (let i = 0, j = 0; i < 256; i++) {
      j = (j + S[i] + key[i % key.length]) & 255;
      const t = S[i]; S[i] = S[j]; S[j] = t;
    }
    const out = new Uint8Array(data.length);
    for (let k = 0, i = 0, j = 0; k < data.length; k++) {
      i = (i + 1) & 255;
      j = (j + S[i]) & 255;
      const t = S[i]; S[i] = S[j]; S[j] = t;
      out[k] = data[k] ^ S[(S[i] + S[j]) & 255];
    }
    return out;
  }

  /* ---------- AES y SHA (Web Crypto) ---------- */
  const sha = async (alg, data) => new Uint8Array(await subtle.digest(alg, data));
  const aesKey = (raw, use) => subtle.importKey('raw', raw, 'AES-CBC', false, [use]);
  /** AES-CBC sin relleno (los datos ya miden un múltiplo de 16) */
  async function aesEncryptNoPad(raw, iv, data) {
    const out = new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv }, await aesKey(raw, 'encrypt'), data));
    return out.subarray(0, data.length);
  }
  /** AES-CBC descifrado sin validar relleno. Web Crypto exige relleno PKCS#7 correcto, así que se añade
      un bloque final fabricado que siempre descifra a un relleno válido y se descarta. */
  async function aesDecryptRaw(raw, iv, data) {
    data = data.subarray(0, data.length - (data.length % 16));
    if (!data.length) return EMPTY;
    const last = data.subarray(data.length - 16);
    const extra = (await aesEncryptNoPad(raw, last, new Uint8Array(16).fill(16)));
    return new Uint8Array(await subtle.decrypt({ name: 'AES-CBC', iv }, await aesKey(raw, 'decrypt'), concat(data, extra)));
  }
  function stripPad(b) {
    const n = b[b.length - 1];
    if (!n || n > 16 || n > b.length) return b;
    for (let i = b.length - n; i < b.length; i++) if (b[i] !== n) return b;
    return b.subarray(0, b.length - n);
  }

  /* ---------- claves (algoritmos 2, 3, 6, 7 y 2.A/2.B) ---------- */
  function passwordLatin1(pw) {
    return Uint8Array.from(pw, ch => { const c = ch.charCodeAt(0); return c < 256 ? c : 63; });
  }
  function passwordUtf8(pw) {
    return new TextEncoder().encode(pw.normalize('NFKC')).subarray(0, 127);
  }

  function legacyKey(pw, E) {
    const parts = [pad32(pw), E.O.subarray(0, 32), new Uint8Array(new Int32Array([E.P]).buffer), E.id0];
    if (E.R >= 4 && !E.encryptMetadata) parts.push(new Uint8Array([255, 255, 255, 255]));
    let h = md5(concat(...parts));
    const n = E.R === 2 ? 5 : E.keyLen;
    if (E.R >= 3) for (let i = 0; i < 50; i++) h = md5(h.subarray(0, n));
    return h.subarray(0, n);
  }
  function legacyUserOk(key, E) {
    if (E.R === 2) return eq(rc4(key, PAD), E.U.subarray(0, 32));
    let x = rc4(key, md5(concat(PAD, E.id0)));
    for (let i = 1; i <= 19; i++) x = rc4(xorKey(key, i), x);
    return eq(x.subarray(0, 16), E.U.subarray(0, 16));
  }
  /** Con la contraseña de propietario se recupera la de usuario (algoritmo 7) */
  function legacyUserFromOwner(pw, E) {
    let h = md5(pad32(pw));
    const n = E.R === 2 ? 5 : E.keyLen;
    if (E.R >= 3) for (let i = 0; i < 50; i++) h = md5(h);
    const k = h.subarray(0, n);
    let x = E.O.subarray(0, 32);
    if (E.R === 2) x = rc4(k, x);
    else for (let i = 19; i >= 0; i--) x = rc4(xorKey(k, i), x);
    return x;
  }

  async function hash2B(pw, salt, udata, R) {
    let K = await sha('SHA-256', concat(pw, salt, udata));
    if (R === 5) return K;
    let E = EMPTY;
    for (let i = 0; i < 64 || E[E.length - 1] > i - 32; i++) {
      const unit = concat(pw, K, udata);
      const K1 = new Uint8Array(unit.length * 64);
      for (let j = 0; j < 64; j++) K1.set(unit, j * unit.length);
      E = await aesEncryptNoPad(K.subarray(0, 16), K.subarray(16, 32), K1);
      let s = 0;
      for (let j = 0; j < 16; j++) s += E[j];
      K = await sha(['SHA-256', 'SHA-384', 'SHA-512'][s % 3], E);
    }
    return K.subarray(0, 32);
  }

  /** Devuelve la clave del archivo, o null si la contraseña no sirve */
  async function fileKey(password, E) {
    if (E.R >= 5) {
      const pw = passwordUtf8(password);
      const U = E.U, O = E.O, iv = new Uint8Array(16);
      const u48 = U.subarray(0, 48);
      if (eq(await hash2B(pw, U.subarray(32, 40), EMPTY, E.R), U.subarray(0, 32))) {
        return aesDecryptRaw(await hash2B(pw, U.subarray(40, 48), EMPTY, E.R), iv, E.UE.subarray(0, 32));
      }
      if (eq(await hash2B(pw, O.subarray(32, 40), u48, E.R), O.subarray(0, 32))) {
        return aesDecryptRaw(await hash2B(pw, O.subarray(40, 48), u48, E.R), iv, E.OE.subarray(0, 32));
      }
      return null;
    }
    const pw = passwordLatin1(password);
    let key = legacyKey(pw, E);
    if (legacyUserOk(key, E)) return key;
    key = legacyKey(legacyUserFromOwner(pw, E), E);
    return legacyUserOk(key, E) ? key : null;
  }

  /* ---------- diccionario /Encrypt ---------- */
  const bytesOf = v => (v instanceof PDFString || v instanceof PDFHexString) ? v.asBytes() : EMPTY;
  const num = v => v instanceof PDFNumber ? v.asNumber() : undefined;
  const nameOf = v => v instanceof PDFName ? v.decodeText() : undefined;

  function readEncrypt(ctx) {
    const enc = ctx.lookup(ctx.trailerInfo.Encrypt);
    if (!(enc instanceof PDFDict)) return null;
    const get = k => enc.lookup(PDFName.of(k));
    const filter = nameOf(get('Filter'));
    if (filter !== 'Standard') {
      throw new UnlockError('unsupported', filter === 'Adobe.PubSec'
        ? 'Este PDF está protegido con un certificado digital, no con contraseña. No se puede abrir aquí.'
        : `Este PDF usa un tipo de protección que no está soportado (${filter || 'desconocido'}).`);
    }
    const V = num(get('V')) || 0, R = num(get('R')) || 2;
    if (R > 6) throw new UnlockError('unsupported', `Versión de cifrado no soportada (R=${R}).`);
    let keyBits = num(get('Length')) || 40;
    let stm = 'rc4', str = 'rc4';
    if (V >= 4) {
      const cf = get('CF');
      const method = name => {
        if (!name || name === 'Identity') return 'none';
        const f = cf instanceof PDFDict ? cf.lookup(PDFName.of(name)) : null;
        const cfm = f instanceof PDFDict ? nameOf(f.lookup(PDFName.of('CFM'))) : undefined;
        if (f instanceof PDFDict) {
          const l = num(f.lookup(PDFName.of('Length')));
          if (l) keyBits = l <= 32 ? l * 8 : l;
        }
        return cfm === 'AESV2' || cfm === 'AESV3' ? 'aes' : cfm === 'None' ? 'none' : 'rc4';
      };
      stm = method(nameOf(get('StmF')));
      str = method(nameOf(get('StrF')));
    }
    const em = get('EncryptMetadata');
    const idArr = ctx.lookup(ctx.trailerInfo.ID);
    const id0 = idArr instanceof PDFArray && idArr.size() ? bytesOf(idArr.lookup(0)) : EMPTY;
    return {
      V, R, stm, str, id0,
      keyLen: R >= 5 ? 32 : Math.min(16, Math.max(5, Math.round(keyBits / 8))),
      O: bytesOf(get('O')), U: bytesOf(get('U')), OE: bytesOf(get('OE')), UE: bytesOf(get('UE')),
      P: num(get('P')) | 0,
      encryptMetadata: !(em && String(em) === 'false'),
      ref: ctx.trailerInfo.Encrypt instanceof PDFRef ? ctx.trailerInfo.Encrypt : null,
    };
  }

  /* ---------- descifrado de objetos ---------- */
  function makeDecryptor(key, E) {
    const SALT = new Uint8Array([0x73, 0x41, 0x6C, 0x54]);
    const objKey = (ref, aes) => {
      if (E.R >= 5) return key;
      const n = ref.objectNumber, g = ref.generationNumber;
      const k = concat(key, new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255]), aes ? SALT : EMPTY);
      return md5(k).subarray(0, Math.min(key.length + 5, 16));
    };
    return async (data, ref, method) => {
      if (method === 'none') return data;
      if (method === 'rc4') return rc4(objKey(ref, false), data);
      if (data.length <= 16) return EMPTY;
      return stripPad(await aesDecryptRaw(objKey(ref, true), data.subarray(0, 16), data.subarray(16)));
    };
  }

  async function decryptValue(v, ref, dec, E) {
    if (v instanceof PDFString || v instanceof PDFHexString) {
      return PDFHexString.of(toHex(await dec(v.asBytes(), ref, E.str)));
    }
    if (v instanceof PDFDict) {
      for (const [k, val] of v.entries()) {
        const nv = await decryptValue(val, ref, dec, E);
        if (nv !== val) v.set(k, nv);
      }
      return v;
    }
    if (v instanceof PDFArray) {
      for (let i = 0; i < v.size(); i++) {
        const val = v.get(i);
        const nv = await decryptValue(val, ref, dec, E);
        if (nv !== val) v.set(i, nv);
      }
      return v;
    }
    return v;
  }

  /** Quita un filtro /Crypt (raro) y dice si el flujo debe dejarse tal cual */
  function dropCryptFilter(dict) {
    const F = PDFName.of('Filter'), DP = PDFName.of('DecodeParms');
    const f = dict.get(F);
    if (f === PDFName.of('Crypt')) { dict.delete(F); dict.delete(DP); return true; }
    if (f instanceof PDFArray) {
      const i = f.asArray().indexOf(PDFName.of('Crypt'));
      if (i >= 0) {
        f.remove(i);
        const dp = dict.get(DP);
        if (dp instanceof PDFArray && dp.size() > i) dp.remove(i);
        return true;
      }
    }
    return false;
  }

  async function decryptObject(ref, obj, dec, E) {
    if (obj instanceof PDFRawStream) {
      const type = obj.dict.get(PDFName.of('Type'));
      if (type === PDFName.of('XRef')) return obj;
      await decryptValue(obj.dict, ref, dec, E);
      const identity = dropCryptFilter(obj.dict);
      const skip = identity || (type === PDFName.of('Metadata') && !E.encryptMetadata);
      return skip ? obj : PDFRawStream.of(obj.dict, await dec(obj.contents, ref, E.stm));
    }
    return decryptValue(obj, ref, dec, E);
  }

  /* ---------- lectura del archivo ---------- */
  /** Lee el PDF sin abrir todavía los flujos de objetos (/ObjStm), que vienen cifrados */
  async function parse(bytes) {
    const objStreams = [];
    const orig = PDFObjectStreamParser.forStream;
    const parser = PDFParser.forBytesWithOptions(bytes, Infinity, false, false);
    let lastRef = null;
    const header = parser.parseIndirectObjectHeader;
    parser.parseIndirectObjectHeader = function () { lastRef = header.call(this); return lastRef; };
    PDFObjectStreamParser.forStream = stream => ({ parseIntoContext: async () => { objStreams.push({ ref: lastRef, stream }); } });
    try {
      const ctx = await parser.parseDocument();
      return { ctx, objStreams };
    } finally {
      PDFObjectStreamParser.forStream = orig;
    }
  }

  function describe(E) {
    if (E.R >= 5) return 'AES de 256 bits';
    if (E.stm === 'aes') return 'AES de 128 bits';
    return `RC4 de ${E.keyLen * 8} bits`;
  }

  /**
   * Quita la protección. Devuelve { status, bytes?, cipher? }:
   *  - status 'plain': el PDF no estaba protegido
   *  - status 'ok': bytes = PDF sin cifrar; usedEmpty = true si no hacía falta contraseña para abrirlo
   * Lanza UnlockError con code 'password' si la contraseña no es correcta.
   */
  async function unlock(input, password = '') {
    if (!subtle) throw new UnlockError('crypto', 'El navegador no permite el descifrado (Web Crypto no disponible). Abre la app en Chrome o Edge.');
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const { ctx, objStreams } = await parse(bytes);
    const E = readEncrypt(ctx);
    if (!E) return { status: 'plain' };

    let key = null, usedEmpty = false;
    if (password) key = await fileKey(password, E);
    if (!key) { key = await fileKey('', E); usedEmpty = !!key; }
    if (!key) throw new UnlockError('password', password ? 'La contraseña no es correcta.' : 'Este PDF necesita contraseña para abrirse.');

    const dec = makeDecryptor(key, E);
    if (E.ref) ctx.delete(E.ref);
    delete ctx.trailerInfo.Encrypt;

    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      const nv = await decryptObject(ref, obj, dec, E);
      if (nv !== obj) ctx.assign(ref, nv);
    }

    /* Flujos de objetos: se descifran y se leen. Los objetos sueltos (más recientes, de ediciones
       posteriores) tienen prioridad sobre los empaquetados. */
    const loose = new Map(ctx.indirectObjects);
    for (const { ref, stream } of objStreams) {
      const plain = PDFRawStream.of(stream.dict, await dec(stream.contents, ref, E.stm));
      await PDFObjectStreamParser.forStream(plain, false).parseIntoContext();
    }
    for (const [ref, obj] of loose) ctx.assign(ref, obj);

    const doc = new PDFDocument(ctx, false, false);
    if (!(ctx.lookup(ctx.trailerInfo.Root) instanceof PDFDict)) throw new Error('No se pudo reconstruir el PDF después de descifrarlo.');
    return { status: 'ok', bytes: await doc.save({ useObjectStreams: true }), usedEmpty, cipher: describe(E) };
  }

  /** Revisa el archivo sin descifrarlo: 'plain' | 'restricted' (abre sin contraseña) | 'locked' */
  async function inspect(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const { ctx } = await parse(bytes);
    const E = readEncrypt(ctx);
    if (!E) return { status: 'plain' };
    const openable = !!(await fileKey('', E));
    return { status: openable ? 'restricted' : 'locked', cipher: describe(E) };
  }

  return { unlock, inspect, UnlockError, _test: { md5, rc4 } };
})();
