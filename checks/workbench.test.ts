// Exercise Workbench's actual package reader, Transfer list and compile-on-install path.
// Keep the imported library in memory. No MIDI or hardware connection is made.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test, vi } from 'vitest';
import { memoryBlobStore } from '@digi/workbench-core/blob-store.ts';
import { modulesTransferLibrary } from '@digi/workbench-core/library/modules-transfer-library.ts';
import { wasmModuleCompilerIfAvailable } from '@digi/workbench-core/library/wasm/wasm-compiler.ts';
import { DkNeeds } from '@digi/workbench-core/modules/dkneeds.ts';
import { headerInfo } from '@digi/workbench-core/modules/dktransfer.ts';
import { createFakeWorkers, type FakeWorker } from '@digi/workbench-core/workers-fake.ts';

test('Workbench imports a bank under Effects and compiles both instruments', async () => {
  const wasm = {
    bytes: async (name: string) => new Uint8Array(readFileSync(join(process.env.ADQ_WASM!, name))).buffer,
  };
  const headers = await DkNeeds.create(await wasm.bytes('patchkit.wasm'));
  const workerScope: { onmessage?: (e: { data: unknown }) => void } = {};
  let channel: FakeWorker | undefined;
  vi.stubGlobal('self', workerScope);
  vi.stubGlobal('postMessage', (data: unknown) => channel?.reply(data));
  await import('@digi/workbench-core/compile-worker.ts');
  const workers = createFakeWorkers({
    compile: (data, worker) => {
      channel = worker;
      workerScope.onmessage!({ data });
    },
  });
  const compiler = await wasmModuleCompilerIfAvailable({ workers, wasm });
  assert.ok(compiler, 'Missing toolchain');
  try {
    const folder = new Map<string, Uint8Array>();
    const devices = ['dn2', 'dt2'];
    const library = modulesTransferLibrary({
      base: async () => undefined,
      blobs: memoryBlobStore(),
      devices,
      imported: {
        id: 'imported',
        scan: async () => [...folder].map(([path, b]) => ({ path, size: b.length })),
        read: async (_, file) => folder.get(file)!,
        keep: async (file, data) => {
          folder.set(file, data);
          return file;
        },
        remove: async (file) => {
          folder.delete(file);
        },
      },
      load: async () => ({
        compiler: async () => compiler,
        headers,
        needsOf: (file) => headers.of(file),
        dkmod: { read: (b) => headers.dkmod(b) },
      }),
      versions: async () => ({ sdkVersion: 'local', runtimeVersion: 'local' }),
    });
    const name = basename(process.env.ADQ_FILE!),
      data = new Uint8Array(readFileSync(process.env.ADQ_FILE!));
    const messages = await library.addFiles!([{ name, data }]);
    assert.match(messages.join(' '), /Added .*tak\/autodigieq/);
    for (const device of devices) {
      const files = await library.scan(device);
      assert.equal(files.length, 1);
      const file = files[0]!;
      assert.equal(file.uncompiled?.id, 'tak/autodigieq');
      assert.equal(file.uncompiled?.group, 'Effects');
      const built = await library.read(device, file.path);
      assert.equal(headerInfo(headers, built)?.name, 'tak/autodigieq');
      assert.ok(headers.of(built));
      assert.deepEqual(await library.read(device, file.path), built);
      if (process.env.ADQ_BUILD_OUT)
        writeFileSync(join(process.env.ADQ_BUILD_OUT, basename(name, '.dkmod') + '-' + device + '.dkm'), built);
      const v = new DataView(built.buffer, built.byteOffset, built.byteLength).getUint32(48);
      console.log(device, 'runtime floor', [v >>> 16, (v >>> 8) & 255, v & 255].join('.'), 'bytes', built.length);
    }
    assert.equal((await library.scan('st')).length, 0);
    await library.removeFiles!([(await library.scan('dn2'))[0]!.path]);
    assert.equal((await library.scan('dn2')).length, 0);
  } finally {
    await compiler.close();
    vi.unstubAllGlobals();
  }
});
