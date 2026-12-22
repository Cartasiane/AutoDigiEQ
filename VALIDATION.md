# AutoDigiEQ 0.2.2 validation

**Experimental.** This page records what was tested for the [headphone picker](https://cartasiane.github.io/AutoDigiEQ/) and the `tak/autodigieq` master effect. Results are specific to the versions, patches, test signals and profiles below.

## Package and device names

AutoDigiEQ 0.2.2 uses a new module ID (`tak/autodigieq`), effect ID (`autodigieq`) and settings key (`headset-default`). Fresh browser installations write `modules/fx/autodigieq.dkm`. The Digitone II emulator showed **AUTODIGIEQ** in the Modules list and the settings header, **AutoDigiEQ** on the effect page and **ADQ** on its three-character tab. The selected default survived a restart.

Eight simulated tuning changes covered two instrument models, two runtime families and two card paths. Each updated an active AutoDigiEQ module in place, offered a backup, preserved startup selections and passed readback. Earlier prototypes with other IDs remain separate.

Both browser engines produced the same 40 modules as the SDK compilers. The filter tables, preset labels and display pixels matched the corresponding 0.2.1 results in all 40 cases. The [stock Digikit 0.20.3](https://github.com/ElekLabs/digikit/blob/9c33cc93492d88b2f04f631b97a154506078e78a/sdk/decl/version.toml#L14) header and dependency checks accepted all 20 builds for that runtime family. Fresh in-memory installations with the published port and FX service files passed on both models.

## Physical Digitone II · earlier prototype

The physical measurements below are from a 0.2.1 prototype. Testing of AutoDigiEQ 0.2.2 has been software-only.

Digitone II OS 1.12 with Digikit 0.17.3, an existing FX service and an existing port file. The browser connected with Web MIDI and SysEx, read the existing module, offered a matching backup, replaced it in place, verified the card contents, loaded the new module and checked the running FX row. After testing, the prior module bytes and active module list were restored and verified. The installer did not write firmware, boot selections or kits.

For the audio comparison the instrument generated quiet MIDI notes on a scratch project. The recording input was the stereo USB MAIN return at 48 kHz. No computer audio output or microphone was used. Each test compared a baseline recording, a recording with the correction loaded and a repeat baseline after unloading it. An independent calculation applied the compiled cascade and preamp to the baseline spectrum. The error below is the largest absolute difference between measured and predicted **overall RMS level change per note**, across both channels.

| Neumann NDH 30 · oratory1990 | Notes | Fundamental range | Largest level error | Largest repeat baseline change |
| --- | ---: | ---: | ---: | ---: |
| Published correction | 8 | 65.6 Hz–1.76 kHz | <0.025 dB | <0.024 dB |
| Bass +3 dB, mids −1 dB, treble +2 dB, correction 85% | 14 | 32.6 Hz–12.54 kHz | <0.034 dB | <0.034 dB |

No capture overflows or module faults were reported. The two channels carried the same test signal. These level checks do not establish continuous frequency response, stereo separation, acoustic performance of the headphones, analog output quality or behavior at high levels. The alternate target optimizer was added after the hardware runs and was checked separately in software.

## Software checks

| Area | Coverage and results |
| --- | --- |
| Offline | 30 tests plus a fresh-card test using local copies of the four Digikit system files. Checked invalid inputs, filter stability and headroom, labels, links, fitting, deterministic packages, transfers and readback. |
| Catalog and curves | All 8,850 catalog entries had unique IDs and paths, encodable panel names and a recommended target. Built all 540 combinations of 27 profiles and 20 curves. Three profiles used the labeled target-difference estimate. Maximum RMS fit error was 0.963 dB against the smoothed, limited correction. This is a fit metric, separate from DSP implementation accuracy. |
| Chromium and WebKit | Checked initial empty selection, search, keyboard navigation, layouts down to 320 CSS pixels, target and tuning links, reset, provider outages, a simulated card replacement, backup, disconnect, load retry, repeated verification, MIDI errors, downloads and a local WAV. The A/B player sent no network requests. Offline rendering at 100 Hz, 1 kHz and 8 kHz matched the predicted gain within 0.000001 dB. The undriven channel stayed silent. |
| Accessibility | Automated axe-core scans of 12 desktop and mobile states, including all four themes, the guide, target selection and installer, reported no violations in the rules checked. Manual screen-reader testing remains useful. |
| Compilers | Ten source packages matched byte for byte across browsers. All 40 device builds from each browser matched independent native or WebAssembly builds across both instruments and both runtime families. Normal, customized, extreme and alternate-target tunings were also exercised in the DSP harness. |
| USB sessions | Verified the SDK Web MIDI session on a disposable Digitone II emulator card with both link and SHARC modes. The tests cover review, install, file readback, a repeated review and a running FX row. In-memory card tests also cover duplicate modules, changed devices or files, wrong runtimes, incompatible dependencies, interrupted transfers, corrupt reads, load failures and active module changes. |
| SHARC | Four packages passed 13 cases each. Checked selection at all 128 encoder positions and around the transition, 1,024 stress blocks per device, overloads, invalid values, limiting, amount ramps and channel isolation. Peak measured total cost was 4,735 instructions within the declared 5,500. At 20 test tones on the Digitone II rig the largest deviation from the imported float32 cascade was below 0.0036 dB. |
| Full Digitone II emulator | Verified the name display, encoder A, the default list and persistence after reboot. All three master audio comparisons below passed with no reported module faults. |

### AutoDigiEQ 0.2.2 master output in the Digitone II emulator

Each link opens the exact Neumann NDH 30 (oratory1990) tuning tested. We recorded the master with the headset selected, Flat selected, MIX bypassed and the correction restored. We applied the compiled preamp and filters in float64 to the bypass signal to predict the corrected waveform. Each comparison used at least 28,224 stereo frames after aligning the note start. The table shows the larger relative RMS error across both channels and both corrected recordings.

| Tuning | Automatic preamp | Relative waveform error |
| --- | ---: | ---: |
| [Published correction](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory) | −7.1 dB | 0.02614% |
| [Bass +3 dB, mids −1 dB, treble +2 dB, correction 85%](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory~3,-1,2,85) | −7.6 dB | 0.03373% |
| [Optimum HiFi, bass +0.5 dB](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory@optimum-hifi~0.5,0,0,100) | −5.4 dB | 0.02050% |

Flat differed from MIX bypass by less than 0.00002% RMS on this quiet signal. These checks measure the digital signal path in software. They cannot establish how a physical headphone output sounds or how it behaves at high levels.

### What a target means

The default reads the published parametric settings. For an alternate target, the browser uses the pinned [AutoEq target definitions](https://github.com/jaakkopasanen/AutoEq/blob/7ae0f56d53074872b028649617a22bbb4232feb7/webapp/data/targets.json), including the prescribed bass shelves, or one of the [additional reference CSVs](https://github.com/jaakkopasanen/AutoEq/tree/7ae0f56d53074872b028649617a22bbb4232feb7/targets). Recommendations use the measurement source, form and rig. Other rig combinations carry a warning.

[The local fitter](docs/targets.js) samples logarithmic frequencies, centers the target minus measurement over 100 Hz–10 kHz, smooths the treble more heavily, limits boosts and slopes, and averages the region above 10 kHz. It optimizes ten filters with damped least squares and checks float32 stability and peak response. It rejects fits above 2.5 dB RMS or requiring 10 dB or more peak boost. If the measurement CSV returns HTTP 404, the browser can shift the published EQ by the difference between the requested and recommended targets. Other errors stop the fit. The approximation and personal tuning can produce different results from the AutoEq website.

## Reproduce

The website is static and requires HTTPS or localhost for Web Crypto and Web MIDI. Node 24 was used for these checks. No physical MIDI ports are used by the test scripts.

```sh
node tools/build.cjs --check
node --test checks/*.test.cjs
node checks/catalog.cjs
```

The catalog test needs network access. For the optional fresh-card test, set `ADQ_PROVIDERS` to a local directory with `dn2/` and `dt2/` subdirectories each containing the matching port and FX service files from Digikit 0.20. The test checks the hashes pinned in [transfer.js](docs/transfer.js).

Install Playwright with Chromium and WebKit in your development environment. Set `CHROMIUM` and `WEBKIT` only if using alternate executable paths. Browser audio is routed to a disconnected node during the UI test. Signal checks use an offline context.

```sh
out="$(mktemp -d)"
mkdir "$out/web" "$out/20"
SCREENSHOTS="$out/web" node checks/browser.cjs
PUBLIC_URL=https://cartasiane.github.io/AutoDigiEQ/ node checks/browser.cjs
```

Keep test downloads and private data outside this repository. Run `node tools/build.cjs` to refresh the source template after changes to the module or notices.

### Compiler and browser equivalence

Use a built [Digikit 0.17.3 checkout](https://github.com/ElekLabs/digikit/tree/108eab88a6ebadfbbe83468d265c1e5674af74b8) with the [SDK development prerequisites](https://github.com/ElekLabs/digikit/blob/108eab88a6ebadfbbe83468d265c1e5674af74b8/docs/DEVELOPMENT.md), Clang, Patchkit, mise and the pnpm workspace. The Workbench test uses this checkout’s library with [Digikit’s public WebAssembly compiler](https://eleklabs.github.io/digikit/gcc-wasm/toolchain.json) for 0.20. Set `ADQ_WASM` to a directory with `patchkit.wasm` and `gcc-wasm/`. [The recorded checksums](checks/wasm.sha256) identify the compiler inputs used here. Published assets can change.

```sh
export SDK=/absolute/path/to/digikit
export ADQ_WASM=/absolute/path/to/compiler-assets
checksums="$PWD/checks/wasm.sha256"
(cd "$ADQ_WASM" && shasum -a 256 -c "$checksums")
node tools/engines.cjs prepare "$out"
set -- "$out"/probe*.dkmod "$out"/web/chromium-*.dkmod
checks/import.sh "$out/17" "$@"
ADQ_BUILD_OUT="$out/20" checks/workbench.sh "$@"
node tools/engines.cjs check "$out"
node checks/compare-browser.cjs "$out/web" "$out"
checks/audio.sh "$out/web/chromium-ndh30-oratory.dkmod" "$out/web/chromium-tuned.dkmod" "$out/web/chromium-target.dkmod"
```

`prepare` creates two synthetic test inputs. The compiler comparison checks the menu with address and undefined behavior sanitizers. To intentionally rebuild [engines.js](docs/engines.js), use `node tools/engines.cjs generate "$out"` after compiling both synthetic inputs. The generator verifies that both originals can be reconstructed by filling only the coefficient table, glyph pixels, menu name and file checksum. The distributed templates have those fields cleared. Any other binary differences fail the build.

To reproduce the browser MIDI bundle and source map, make esbuild 0.28.2 available to Node and run `node tools/vendor.cjs /path/to/clean/digikit` from this repository. Use a clean [checkout of the pinned session and Web MIDI sources](https://github.com/ElekLabs/digikit/tree/9c33cc93492d88b2f04f631b97a154506078e78a). The build checks the revision and upstream notice. See [NOTICE](NOTICE) and [NOTICE.digikit](NOTICE.digikit).

### Emulator

Configure the Digitone II 1.12 daemon in the SDK with your own firmware. Set `ADQ_SERVICES` to a directory containing compatible `dn2-1.12.dkport` and `fx.dks`. Each run uses a temporary card.

```sh
export ADQ_SERVICES=/absolute/path/to/services
export ADQ_DKM="$out/17/chromium-ndh30-oratory-dn2.dkm"
ADQ_CHECK=panel ADQ_ARTIFACTS="$out/panel" checks/panel.sh
ADQ_CHECK=master ADQ_ARTIFACTS="$out/master" checks/panel.sh
ADQ_DKM="$out/17/probe0-dn2.dkm" ADQ_PROFILE="$out/probe0.json" \
  ADQ_CHECK=transfer ADQ_ARTIFACTS="$out/transfer" checks/panel.sh
```

## Before a stable release

- [ ] Test USB installation, activation, reboot and rollback with this release on physical Digitone II and Digitakt II units, including the 0.20 runtime.
- [ ] Check physical panel behavior with new and saved kits, including a change of headset.
- [ ] Exercise alternate targets, independent stereo signals, analog outputs, bypass transitions, high levels and limiter behavior under controlled monitoring conditions.
- [ ] Run longer sessions with other master effects and check for clicks, dropouts, clipping and faults.

[Send a report](https://github.com/Cartasiane/AutoDigiEQ/issues/new/choose) with your device, OS, Digikit version and picker link. Keep firmware and personal files private.
