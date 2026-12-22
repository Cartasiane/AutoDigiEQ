// SPDX-License-Identifier: AGPL-3.0-or-later
// Fill only the fixed data sections emitted by tools/engines.cjs. No compiler,
// firmware, external module or untrusted code is loaded from a headphone result.
const Device = ((engines, pack) => {
  'use strict';
  const sha = async (bytes) => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const equal = (a, b) => a.length === b.length && a.every((v, i) => b[i] === v);
  const requireValid = (ok) => {
    if (!ok) throw Error('AutoDigiEQ data failed validation. Refresh this page and try again.');
  };
  function header(bytes) {
    if (bytes.length < 160 || hex(bytes.subarray(0, 4)) !== '444b4d46') return;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    if (v.getUint32(4) !== 1 || v.getUint32(12) !== 160) return;
    const end = bytes.indexOf(0, 64);
    if (end < 65 || end >= 96) return;
    return {
      size: v.getUint32(8),
      runtime: v.getUint32(48),
      version: v.getUint32(52),
      role: v.getUint32(56),
      abi: v.getUint32(60),
      name: new TextDecoder().decode(bytes.subarray(64, end)),
    };
  }
  async function valid(bytes) {
    const h = header(bytes);
    if (!h || h.size !== bytes.length) return false;
    const copy = new Uint8Array(bytes);
    copy.fill(0, 16, 48);
    return equal(await sha(copy), bytes.subarray(16, 48));
  }
  async function build(key, profile) {
    const engine = engines[key];
    requireValid(engine?.bytes);
    const bytes = Uint8Array.from(atob(engine.bytes), (c) => c.charCodeAt(0));
    requireValid(hex(await sha(bytes)) === engine.sha256);
    const h = header(bytes);
    requireValid(
      h?.role === 0 &&
        h.name === 'tak/autodigieq' &&
        h.size === bytes.length &&
        h.runtime >>> 8 === Number(key.split('-')[1]),
    );
    const fields = pack.regions(profile);
    const occupied = [];
    for (const [name, width] of [
      ['filters', 264],
      ['pixels', 100],
      ['row', 24],
    ]) {
      const field = fields[name],
        start = engine.offsets[name],
        end = start + width;
      requireValid(
        field.length === width &&
          Number.isInteger(start) &&
          start >= 160 &&
          end <= bytes.length &&
          !occupied.some(([a, b]) => start < b && end > a) &&
          !bytes.subarray(start, end).some(Boolean),
      );
      bytes.set(field, start);
      occupied.push([start, end]);
    }
    // DKMF stores the SDK's SHA-256 of the complete file with this field zeroed.
    bytes.set(await sha(bytes), 16);
    requireValid(await valid(bytes));
    return bytes;
  }
  return { hex, sha, header, equal, valid, build };
})(...(typeof module === 'undefined' ? [engines, Pack] : [require('./engines.js'), require('./pack.js')]));
if (typeof module !== 'undefined') module.exports = Device;
