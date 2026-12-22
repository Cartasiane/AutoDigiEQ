# AutoEQ 0.2.0 validation

Experimental. These checks cover the software, the DSP simulations and a Digitone II emulator. They do not certify hardware performance, subjective tuning or the accuracy of upstream measurements.

## Prerelease results

| Check | Observed result |
| --- | --- |
| Offline builder | 9 checks passed, including 7,290 filter combinations, invalid input, ZIP contents, CRCs, manifest hashes and deterministic regeneration |
| Chromium and WebKit | All eight quick choices and one additional model generated identical files across engines. Keyboard selection, history links, missing data, retry, offline Flat and layouts from 320 to 1360 px checked. The download action fits at 1280 × 720. |
| Catalog | All 8,850 measurement entries in the pinned index were accounted for. Menu and glyph labels checked in both bank layouts for all 8,843 additional entries. Built a sample of 20 extra profiles. Profile contents were sampled. |
| Studio math | Seven downloaded profiles matched an independent Python conversion at all 357 float32 words, including the preamps. |
| Native tools | Imported the starter, all eight quick choices and the HD 800 S individual bank with Patchkit. All ten passed Clang AddressSanitizer and UndefinedBehaviorSanitizer menu checks, including all 32,513 raw encoder positions, all saved bytes, failed writes and missing services. Both instruments packed successfully. |
| Desktop Workbench library | All ten packages appeared under Effects and compiled for both devices. Exercised the real library, package reader and WebAssembly compiler with an in-memory imported folder and worker transport. The published compiler produced packages with runtime floor 0.20.0. No instrument transfer was made. |
| DSP | 19 checks per bank passed for three representative banks, 57 total. Includes both instruments’ 128 integer control positions, fractional transitions, non-finite input, overload, 1,024 automation blocks per target per bank, gain ramps and recovery. |
| Response | Across 20 frequencies per slot on Digitone II simulation, the largest measured deviation from the imported float32 cascade was under 0.008 dB across the three banks. The idle right channel stayed silent during left-channel excitation. This measures implementation accuracy. |
| Digitone II 1.12 emulator | Starter, HD 650 studio bank and HD 800 S individual bank passed full ColdFire and SHARC runs. Confirmed startup preset, all eight selections, settings write, unchanged live kit value and a restart with the saved default. |

The hosted Digikit Transfer page did not list the imported source package in an isolated browser on the test date. Use desktop Workbench. The project has no firmware, port or FX service downloads.

## Reproduce the checks

The website is static. Serve `docs/` over HTTPS or localhost. It uses Web Crypto to build packages. Node 22.2+ is needed for the offline suite. Node 24 was used for the prerelease.

```sh
node tools/build.cjs --check
node --test checks/offline.test.cjs
(cd docs/downloads && shasum -a 256 -c SHA256SUMS)
```

Run `node tools/build.cjs` after changing the module, notices or starter tones. It regenerates the menu, coefficient table, website template and starter source package offline. Rebuild the device packages separately with the SDK when needed.

For live profile checks, run `node checks/catalog.cjs`. To run the UI checks, make Playwright and its browsers available to Node. The prerelease used Playwright 1.62.1.

```sh
node checks/browser.cjs
PUBLIC_URL=https://cartasiane.github.io/autoeq-digikit/ node checks/browser.cjs
```

Set `SCREENSHOTS` to an output directory outside the repository to keep local screenshots and test downloads. `CHROMIUM` and `WEBKIT` can override the executable paths. Leave generated headphone files out of commits, deployment folders and release assets.

### Native and DSP tests

Use a built checkout of [Digikit 0.17.3](https://github.com/ElekLabs/digikit/tree/108eab88a6ebadfbbe83468d265c1e5674af74b8) for the native release binaries. Follow [Digikit development setup](https://github.com/ElekLabs/digikit/blob/108eab88a6ebadfbbe83468d265c1e5674af74b8/docs/DEVELOPMENT.md) to prepare Patchkit, the simulator, mise and the pnpm workspace. Set `SDK` to the absolute checkout path. The host harness also needs Clang.

```sh
export SDK=/absolute/path/to/digikit
out="$(mktemp -d)"
checks/import.sh "$out" docs/downloads/autoeq-starter.dkmod
cmp "$out/autoeq-starter-dn2.dkm" docs/downloads/autoeq-starter-dn2.dkm
cmp "$out/autoeq-starter-dt2.dkm" docs/downloads/autoeq-starter-dt2.dkm
checks/audio.sh docs/downloads/autoeq-starter.dkmod
```

For other banks, pass one or more `.dkmod` paths to the same scripts. `checks/import.sh` takes the output directory first. The compiled files inherit the selected SDK's runtime requirements. For a fresh starter release, build into `docs/downloads` and refresh `SHA256SUMS` from that folder using `shasum -a 256 autoeq-starter*.dkm* > SHA256SUMS`.

### Workbench and panel tests

For `checks/workbench.sh`, set `AEQ_WASM` to a local directory containing `patchkit.wasm` and the Workbench `gcc-wasm/` files. These include the five compiler tools, inputs.bin and toolchain.json. The prerelease used the SDK checkout above with the [public Digikit toolchain](https://eleklabs.github.io/digikit/gcc-wasm/toolchain.json) available at test time. The published assets may change.

```sh
AEQ_WASM=/absolute/path/to/compiler-assets checks/workbench.sh docs/downloads/autoeq-starter.dkmod
```

The emulator run needs the SDK's configured Digitone II 1.12 daemon and a directory containing matching `dn2-1.12.dkport` and `fx.dks` files. Supply your own firmware through the SDK. The harness uses a temporary emulator card.

```sh
AEQ_DKM="$out/autoeq-starter-dn2.dkm" AEQ_DEFAULT=2 \
  AEQ_SERVICES=/absolute/path/to/services AEQ_ARTIFACTS="$out/panel" checks/panel.sh
```

## Before marking stable

- [ ] Verify install, load, restart and rollback on physical Digitone II and Digitakt II with matching Workbench and runtime builds.
- [ ] On each instrument, compare the picker, full-screen list and live display. Confirm all eight selections, an existing kit and a new kit after restart.
- [ ] At low monitor level, check bypass, Flat, amount, trim, limiter and rapid switches on a sustained signal. Listen for clicks, silence, clipping and stereo imbalance.
- [ ] Run long sessions with other FX enabled. Record any faults or dropouts with the relevant device, OS, Digikit version and preset link.
- [ ] Complete a full Digitakt II panel run. Its DSP and package tests are covered above.

[Send a test report](https://github.com/Cartasiane/autoeq-digikit/issues/new/choose) without attaching firmware or personal banks.
