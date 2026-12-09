/* Card-ACK — Gerador QR Code ISO/IEC 18004 (versoes 1..12, EC L/M, UTF-8 Byte)
 * + Montadores oficiais: PIX BR Code (EMV + CRC16-CCITT), Wi-Fi, WhatsApp, Links e vCard 3.0.
 * Zero dependencias externas; compativel com Chrome 69 (Tizen 5.5) e navegadores modernos.
 */
(function (root) {
  'use strict';

  // -------------------------------------------------------------------------
  // Galois Field GF(256) com polinomio primitivo 0x11D
  // -------------------------------------------------------------------------
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(ecLen) {
    var poly = [1];
    for (var i = 0; i < ecLen; i++) {
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecLen) {
    var gen = rsGeneratorPoly(ecLen);
    var rem = new Array(ecLen);
    for (var i = 0; i < ecLen; i++) rem[i] = 0;
    for (var d = 0; d < data.length; d++) {
      var factor = data[d] ^ rem.shift();
      rem.push(0);
      if (factor !== 0) {
        for (var j = 0; j < ecLen; j++) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  // Tabela ISO/IEC 18004 — EC Level M (bom equilibrio densidade x leitura em tela pequena)
  // [version]: [totalDataCodewords, ecPerBlock, [[numBlocks, dataCodewordsPerBlock], ...]]
  var VER_M = {
    1:  [16,  10, [[1, 16]]],
    2:  [28,  16, [[1, 28]]],
    3:  [44,  26, [[1, 44]]],
    4:  [64,  18, [[2, 32]]],
    5:  [86,  24, [[2, 43]]],
    6:  [108, 16, [[4, 27]]],
    7:  [124, 18, [[4, 31]]],
    8:  [154, 22, [[2, 38], [2, 39]]],
    9:  [182, 22, [[3, 36], [2, 37]]],
    10: [216, 26, [[4, 43], [1, 44]]],
    11: [254, 30, [[1, 50], [4, 51]]],
    12: [290, 22, [[6, 36], [2, 37]]]
  };

  var ALIGN_POS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50],
    11: [6, 30, 54],
    12: [6, 32, 58]
  };

  function toUtf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + (((c & 0x3FF) << 10) | (c2 & 0x3FF));
        out.push(
          0xF0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3F),
          0x80 | ((cp >> 6) & 0x3F),
          0x80 | (cp & 0x3F)
        );
      } else {
        out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      }
    }
    return out;
  }

  function encodeDataBits(bytes, ver) {
    var totalDC = VER_M[ver][0];
    var totalBits = totalDC * 8;
    var countBits = ver <= 9 ? 8 : 16;
    var bits = [];

    function pushBits(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    }

    pushBits(4, 4); // Byte mode indicator (0100)
    pushBits(bytes.length, countBits);
    for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

    // Terminator (ate 4 zeros)
    var term = Math.min(4, totalBits - bits.length);
    for (var t = 0; t < term; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    // Pad codewords 0xEC / 0x11
    var padIdx = 0;
    while (bits.length < totalBits) {
      pushBits((padIdx % 2 === 0) ? 0xEC : 0x11, 8);
      padIdx++;
    }

    var dc = [];
    for (var b = 0; b < bits.length; b += 8) {
      var byteVal = 0;
      for (var k = 0; k < 8; k++) byteVal = (byteVal << 1) | bits[b + k];
      dc.push(byteVal);
    }
    return dc;
  }

  function buildFinalCodewords(dataCodewords, ver) {
    var ecPerBlock = VER_M[ver][1];
    var groups = VER_M[ver][2];
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    var maxDataLen = 0;

    for (var g = 0; g < groups.length; g++) {
      var nBlocks = groups[g][0];
      var dLen = groups[g][1];
      if (dLen > maxDataLen) maxDataLen = dLen;
      for (var b = 0; b < nBlocks; b++) {
        var blk = dataCodewords.slice(offset, offset + dLen);
        offset += dLen;
        dataBlocks.push(blk);
        ecBlocks.push(rsRemainder(blk, ecPerBlock));
      }
    }

    var out = [];
    for (var i = 0; i < maxDataLen; i++) {
      for (var bi = 0; bi < dataBlocks.length; bi++) {
        if (i < dataBlocks[bi].length) out.push(dataBlocks[bi][i]);
      }
    }
    for (var e = 0; e < ecPerBlock; e++) {
      for (var bj = 0; bj < ecBlocks.length; bj++) {
        out.push(ecBlocks[bj][e]);
      }
    }
    return out;
  }

  function formatBits(mask) {
    // EC Level M = 00 -> data = (0 << 3) | mask
    var data = mask & 7;
    var rem = data;
    for (var i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(ver) {
    var rem = ver;
    for (var i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
    }
    return (ver << 12) | rem;
  }

  function generateMatrix(text) {
    var bytes = toUtf8Bytes(String(text || ''));
    var ver = 0;
    for (var v = 1; v <= 12; v++) {
      var maxBytes = VER_M[v][0] - (v <= 9 ? 2 : 3);
      if (bytes.length <= maxBytes) { ver = v; break; }
    }
    if (!ver) throw new Error('Conteudo muito longo para QR Code (max ~285 bytes).');

    var size = ver * 4 + 17;
    var dc = encodeDataBits(bytes, ver);
    var codewords = buildFinalCodewords(dc, ver);

    var modules = [];
    var isFunc = [];
    for (var r = 0; r < size; r++) {
      modules.push(new Array(size));
      isFunc.push(new Array(size));
      for (var c = 0; c < size; c++) {
        modules[r][c] = 0;
        isFunc[r][c] = false;
      }
    }

    function setFunc(row, col, dark) {
      if (row < 0 || row >= size || col < 0 || col >= size) return;
      modules[row][col] = dark ? 1 : 0;
      isFunc[row][col] = true;
    }

    function drawFinder(top, left) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc2 = -1; dc2 <= 7; dc2++) {
          var rr = top + dr, cc = left + dc2;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          var dist = Math.max(Math.abs(dr - 3), Math.abs(dc2 - 3));
          setFunc(rr, cc, dist !== 2 && dist !== 4);
        }
      }
    }

    function drawAlign(cy, cx) {
      for (var dr = -2; dr <= 2; dr++) {
        for (var dc2 = -2; dc2 <= 2; dc2++) {
          setFunc(cy + dr, cx + dc2, Math.max(Math.abs(dr), Math.abs(dc2)) !== 1);
        }
      }
    }

    // Padroes de funcao
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    var ap = ALIGN_POS[ver];
    for (var ai = 0; ai < ap.length; ai++) {
      for (var aj = 0; aj < ap.length; aj++) {
        if ((ai === 0 && aj === 0) ||
            (ai === 0 && aj === ap.length - 1) ||
            (ai === ap.length - 1 && aj === 0)) continue;
        drawAlign(ap[ai], ap[aj]);
      }
    }

    for (var i = 0; i < size; i++) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }

    // Reserva areas de format info (e dark module)
    for (var f = 0; f <= 8; f++) {
      if (f !== 6) { setFunc(8, f, false); setFunc(f, 8, false); }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      setFunc(8, size - 1 - f2, false);
      setFunc(size - 1 - f2, 8, false);
    }
    setFunc(size - 8, 8, true); // Dark module obrigatorio

    // Version info para versoes >= 7
    if (ver >= 7) {
      var vb = versionBits(ver);
      for (var vi = 0; vi < 18; vi++) {
        var bit = ((vb >> vi) & 1) !== 0;
        var a = size - 11 + (vi % 3);
        var b2 = Math.floor(vi / 3);
        setFunc(b2, a, bit);
        setFunc(a, b2, bit);
      }
    }

    // Coloca bits dos codewords em zigue-zague
    var bitIdx = 0;
    var totalBitCount = codewords.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var col = right - j;
          var upward = ((right + 1) & 2) === 0;
          var row = upward ? (size - 1 - vert) : vert;
          if (!isFunc[row][col]) {
            var bitVal = 0;
            if (bitIdx < totalBitCount) {
              bitVal = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
            }
            modules[row][col] = bitVal;
            bitIdx++;
          }
        }
      }
    }

    function applyMask(mat, mask) {
      var out = [];
      for (var r2 = 0; r2 < size; r2++) {
        out.push(mat[r2].slice());
        for (var c2 = 0; c2 < size; c2++) {
          if (isFunc[r2][c2]) continue;
          var inv = false;
          if (mask === 0) inv = ((r2 + c2) % 2 === 0);
          else if (mask === 1) inv = (r2 % 2 === 0);
          else if (mask === 2) inv = (c2 % 3 === 0);
          else if (mask === 3) inv = ((r2 + c2) % 3 === 0);
          else if (mask === 4) inv = ((Math.floor(r2 / 2) + Math.floor(c2 / 3)) % 2 === 0);
          else if (mask === 5) inv = (((r2 * c2) % 2) + ((r2 * c2) % 3) === 0);
          else if (mask === 6) inv = ((((r2 * c2) % 2) + ((r2 * c2) % 3)) % 2 === 0);
          else if (mask === 7) inv = ((((r2 + c2) % 2) + ((r2 * c2) % 3)) % 2 === 0);
          if (inv) out[r2][c2] ^= 1;
        }
      }
      // Escreve format info para esta mascara
      var fb = formatBits(mask);
      for (var fi = 0; fi <= 5; fi++) out[8][fi] = (fb >> (14 - fi)) & 1;
      out[8][7] = (fb >> 8) & 1;
      out[8][8] = (fb >> 7) & 1;
      out[7][8] = (fb >> 6) & 1;
      for (var fj = 9; fj < 15; fj++) out[14 - fj][8] = (fb >> (14 - fj)) & 1;
      for (var fk = 0; fk < 8; fk++) out[8][size - 1 - fk] = (fb >> fk) & 1;
      for (var fl = 8; fl < 15; fl++) out[size - 15 + fl][8] = (fb >> fl) & 1;
      out[size - 8][8] = 1;
      return out;
    }

    function penalty(mat) {
      var score = 0, darkCount = 0;
      for (var r2 = 0; r2 < size; r2++) {
        var runCol = 1, runRow = 1;
        for (var c2 = 0; c2 < size; c2++) {
          if (mat[r2][c2]) darkCount++;
          if (c2 > 0) {
            if (mat[r2][c2] === mat[r2][c2 - 1]) runRow++;
            else { if (runRow >= 5) score += 3 + (runRow - 5); runRow = 1; }
            if (mat[c2][r2] === mat[c2 - 1][r2]) runCol++;
            else { if (runCol >= 5) score += 3 + (runCol - 5); runCol = 1; }
          }
          if (r2 > 0 && c2 > 0) {
            var v0 = mat[r2][c2];
            if (v0 === mat[r2 - 1][c2] && v0 === mat[r2][c2 - 1] && v0 === mat[r2 - 1][c2 - 1]) score += 3;
          }
          // Rule 3: finder-like pattern 1:1:3:1:1 with 4 light modules on either side (+40)
          if (c2 <= size - 11) {
            if (
              (mat[r2][c2] && !mat[r2][c2 + 1] && mat[r2][c2 + 2] && mat[r2][c2 + 3] && mat[r2][c2 + 4] && !mat[r2][c2 + 5] && mat[r2][c2 + 6] && !mat[r2][c2 + 7] && !mat[r2][c2 + 8] && !mat[r2][c2 + 9] && !mat[r2][c2 + 10]) ||
              (!mat[r2][c2] && !mat[r2][c2 + 1] && !mat[r2][c2 + 2] && !mat[r2][c2 + 3] && mat[r2][c2 + 4] && !mat[r2][c2 + 5] && mat[r2][c2 + 6] && mat[r2][c2 + 7] && mat[r2][c2 + 8] && !mat[r2][c2 + 9] && mat[r2][c2 + 10])
            ) score += 40;
            if (
              (mat[c2][r2] && !mat[c2 + 1][r2] && mat[c2 + 2][r2] && mat[c2 + 3][r2] && mat[c2 + 4][r2] && !mat[c2 + 5][r2] && mat[c2 + 6][r2] && !mat[c2 + 7][r2] && !mat[c2 + 8][r2] && !mat[c2 + 9][r2] && !mat[c2 + 10][r2]) ||
              (!mat[c2][r2] && !mat[c2 + 1][r2] && !mat[c2 + 2][r2] && !mat[c2 + 3][r2] && mat[c2 + 4][r2] && !mat[c2 + 5][r2] && mat[c2 + 6][r2] && mat[c2 + 7][r2] && mat[c2 + 8][r2] && !mat[c2 + 9][r2] && mat[c2 + 10][r2])
            ) score += 40;
          }
        }
        if (runRow >= 5) score += 3 + (runRow - 5);
        if (runCol >= 5) score += 3 + (runCol - 5);
      }
      var pct = Math.abs(Math.floor((darkCount * 100) / (size * size)) - 50);
      score += Math.floor(pct / 5) * 10;
      return score;
    }

    var bestMat = null;
    var bestScore = 1e9;
    for (var m = 0; m < 8; m++) {
      var cand = applyMask(modules, m);
      var sc = penalty(cand);
      if (sc < bestScore) { bestScore = sc; bestMat = cand; }
    }
    return bestMat;
  }

  function renderToCanvas(canvas, text, pxSize) {
    var mat = generateMatrix(text);
    var n = mat.length;
    var quiet = 2;
    var total = n + quiet * 2;
    var target = pxSize || 202;
    // Gera buffer nitido em escala inteira (>= target) e exibe exatamente no tamanho alvo
    var scale = Math.max(3, Math.ceil(target / total));
    var actual = total * scale;
    canvas.width = actual;
    canvas.height = actual;
    canvas.style.width = target + 'px';
    canvas.style.height = target + 'px';
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, actual, actual);
    ctx.fillStyle = '#000000';
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (mat[r][c]) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
    return mat;
  }

  // -------------------------------------------------------------------------
  // Montadores de Payloads: PIX (BR Code EMV + CRC16), Wi-Fi, WhatsApp, Social, vCard
  // -------------------------------------------------------------------------
  function stripAccents(s) {
    var map = {
      'á':'a','à':'a','ã':'a','â':'a','ä':'a','é':'e','è':'e','ê':'e','ë':'e',
      'í':'i','ì':'i','î':'i','ï':'i','ó':'o','ò':'o','õ':'o','ô':'o','ö':'o',
      'ú':'u','ù':'u','û':'u','ü':'u','ç':'c','ñ':'n',
      'Á':'A','À':'A','Ã':'A','Â':'A','Ä':'A','É':'E','È':'E','Ê':'E','Ë':'E',
      'Í':'I','Ì':'I','Î':'I','Ï':'I','Ó':'O','Ò':'O','Õ':'O','Ô':'O','Ö':'O',
      'Ú':'U','Ù':'U','Û':'U','Ü':'U','Ç':'C','Ñ':'N'
    };
    return String(s || '').replace(/[^\x00-\x7F]/g, function (ch) { return map[ch] || ''; });
  }

  function emvField(id, val) {
    var v = String(val);
    var len = v.length < 10 ? ('0' + v.length) : String(v.length);
    return id + len + v;
  }

  function crc16Ccitt(str) {
    var crc = 0xFFFF;
    for (var i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) << 8);
      for (var b = 0; b < 8; b++) {
        if (crc & 0x8000) crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
        else crc = (crc << 1) & 0xFFFF;
      }
    }
    var hex = crc.toString(16).toUpperCase();
    while (hex.length < 4) hex = '0' + hex;
    return hex;
  }

  function buildPixPayload(cfg) {
    var key = String(cfg.key || '').trim();
    if (!key) return '';
    var name = stripAccents(cfg.name || 'RECEBEDOR').trim().slice(0, 25) || 'RECEBEDOR';
    var city = stripAccents(cfg.city || 'SAO PAULO').trim().slice(0, 15) || 'SAO PAULO';
    var txid = stripAccents(cfg.txid || '***').replace(/[^A-Za-z0-9*]/g, '').slice(0, 25) || '***';
    var amt = String(cfg.amount || '').replace(',', '.').trim();
    var amtNum = amt ? parseFloat(amt) : 0;

    var merchantAcc = emvField('00', 'br.gov.bcb.pix') + emvField('01', key);
    var payload = ''
      + emvField('00', '01')
      + emvField('26', merchantAcc)
      + emvField('52', '0000')
      + emvField('53', '986');
    if (amtNum > 0 && !isNaN(amtNum)) {
      payload += emvField('54', amtNum.toFixed(2));
    }
    payload += emvField('58', 'BR')
      + emvField('59', name)
      + emvField('60', city)
      + emvField('62', emvField('05', txid))
      + '6304';

    return payload + crc16Ccitt(payload);
  }

  function escWifi(s) {
    return String(s || '').replace(/([\\;,:"])/g, '\\$1');
  }

  function buildWifiPayload(cfg) {
    var ssid = String(cfg.ssid || '').trim();
    if (!ssid) return '';
    var enc = cfg.security || 'WPA';
    var pass = String(cfg.password || '');
    return 'WIFI:T:' + enc + ';S:' + escWifi(ssid) + ';P:' + escWifi(pass) + ';;';
  }

  function buildWhatsappPayload(cfg) {
    var phone = String(cfg.phone || '').replace(/\D/g, '');
    if (!phone) return '';
    if (phone.length <= 11 && phone.indexOf('55') !== 0) phone = '55' + phone;
    var url = 'https://wa.me/' + phone;
    var msg = String(cfg.message || '').trim();
    if (msg) url += '?text=' + encodeURIComponent(msg);
    return url;
  }

  function buildLinkPayload(cfg) {
    var u = String(cfg.url || '').trim();
    if (!u) return '';
    if (u.charAt(0) === '@') return 'https://instagram.com/' + u.slice(1);
    if (!/^(https?:\/\/|mailto:|tel:)/i.test(u)) u = 'https://' + u;
    return u;
  }

  function buildVcardPayload(cfg) {
    var name = String(cfg.name || '').trim();
    var phone = String(cfg.phone || '').trim();
    var email = String(cfg.email || '').trim();
    var org = String(cfg.org || '').trim();
    var title = String(cfg.title || '').trim();
    var url = String(cfg.url || '').trim();
    if (!name && !phone) return '';
    var lines = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + name];
    if (org) lines.push('ORG:' + org);
    if (title) lines.push('TITLE:' + title);
    if (phone) lines.push('TEL;TYPE=CELL:' + phone);
    if (email) lines.push('EMAIL:' + email);
    if (url) lines.push('URL:' + url);
    lines.push('END:VCARD');
    return lines.join('\n');
  }

  function buildCardPayload(card) {
    if (!card) return '';
    var d = card.data || {};
    if (card.type === 'pix') return buildPixPayload(d);
    if (card.type === 'wifi') return buildWifiPayload(d);
    if (card.type === 'whatsapp') return buildWhatsappPayload(d);
    if (card.type === 'vcard') return buildVcardPayload(d);
    return buildLinkPayload(d);
  }

  root.CardQR = {
    generateMatrix: generateMatrix,
    renderToCanvas: renderToCanvas,
    crc16Ccitt: crc16Ccitt,
    buildPixPayload: buildPixPayload,
    buildWifiPayload: buildWifiPayload,
    buildWhatsappPayload: buildWhatsappPayload,
    buildLinkPayload: buildLinkPayload,
    buildVcardPayload: buildVcardPayload,
    buildCardPayload: buildCardPayload
  };
})(typeof window !== 'undefined' ? window : global);
