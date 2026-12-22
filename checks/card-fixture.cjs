// SPDX-License-Identifier: AGPL-3.0-or-later
// In-memory card shared by Node and isolated browser tests. No real port access.
const mockCard = (Device, Transfer, DK) => {
  function info(port = 'dn2', minor = 17) {
    return {
      port,
      runtime: minor === 17 ? 0x1103 : 0x1400,
      fw_id: port === 'dn2' ? '7e5b8a733d4ab1fd' : '26c22f6652625ac2',
      svc_abi: minor === 17 ? 0xcf051f24 : 0x8da53af1,
      image_id: 'fixture',
      caps: 0x03fffff8,
      free_bytes: 1000000,
      max_chunk: 32768,
      card_state: 1,
      card_sectors: 20000,
      safe_mode: false,
      card_read_only: false,
      upload_open: false,
    };
  }
  async function file(h) {
    const bytes = new Uint8Array(256);
    const v = new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode('DKMF'));
    for (const [index, value] of [
      [4, 1],
      [8, bytes.length],
      [12, 160],
      [48, h.runtime],
      [52, h.version],
      [56, h.role],
      [60, h.abi],
    ])
      v.setUint32(index, value || 0);
    bytes.set(new TextEncoder().encode(h.name), 64);
    if (h.fw)
      bytes.set(
        Uint8Array.from(h.fw.match(/../g), (b) => parseInt(b, 16)),
        192,
      );
    bytes.set(await Device.sha(bytes), 16);
    return bytes;
  }
  async function rig(port = 'dn2', minor = 17) {
    const live = info(port, minor);
    const files = new Map(),
      writes = [],
      jobs = [];
    let modules = [];
    for (const dep of Transfer.providers(live)) {
      files.set(
        dep.path,
        await file(
          dep.kind === 'port'
            ? { role: 2, name: 'port', fw: live.fw_id }
            : { role: 1, name: 'core/services/fx', runtime: minor << 8, version: 0xa00, abi: live.svc_abi },
        ),
      );
    }
    files.set('modules/another.dkm', await file({ name: 'example/unrelated' }));
    files.set('selection', Uint8Array.of(3, 2, 1));
    const activate = async (name, where) => {
      jobs.push([name, where]);
      modules = [
        {
          name: 'tak/autodigieq',
          version: Device.header(files.get(where)).version,
          faults: 0,
          guard_off: false,
          effects: [{ running: 1 }],
        },
      ];
      return { result: 0 };
    };
    return {
      files,
      writes,
      jobs,
      live,
      info: async () => ({ ...live }),
      list: async (prefix) =>
        [...files]
          .filter(([path]) => path.startsWith(prefix))
          .map(([path, b]) => ({ path, hash: DK.fileHashHex(b), size: b.length })),
      header: async (p) => files.get(p).slice(0, 160),
      read: async (p, at, n) => ({
        size: files.get(p).length,
        bytes: files.get(p).slice(at, at + Math.min(227, n)),
      }),
      verify: async (p) => DK.fileHashHex(files.get(p)),
      put: async (p, b, onProgress) => {
        writes.push(p);
        onProgress?.(Math.floor(b.length / 2), b.length);
        files.set(p, b.slice());
        onProgress?.(b.length, b.length);
      },
      modules: async () => modules,
      loadAndWait: (p) => activate('load', p),
      reloadAndWait: (p) => activate('reload', p),
      unloadAndWait: async (where) => {
        jobs.push(['unload', where]);
        modules = [];
        return { result: 0, unloaded: true };
      },
    };
  }

  return { info, file, rig };
};
if (typeof module !== 'undefined') module.exports = mockCard;
