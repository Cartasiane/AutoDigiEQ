# AutoDigiEQ 0.3.0 validation

**Experimental.** We verified the USB installer and the default Neumann NDH 30 correction on a physical Digitone II. We tested scrolling, extra bass, other profiles and louder signals in software. The [picker](https://cartasiane.github.io/AutoDigiEQ/) builds the selected set locally.

## Physical Digitone II

**Setup** · Digitone II OS 1.12, Digikit 0.17.3, existing port and FX service, a saved scratch project and USB OUT set to MAIN. A desktop Chromium session used Web MIDI with SysEx to install [this seven-headphone set and Flat](https://cartasiane.github.io/AutoDigiEQ/#set/1/ndh30-oratory/hd650/dt770-80/ndh30-ar/hd600/dt1990-pro/mdr-7506!SONY). The 12,272-byte file read back from the card matched the independent SDK build. The master FX row ran without a reported fault.

**Audio** · The Neumann NDH 30 used the published oratory1990 correction, −7.1 dB preamp, no additional bass or trim and full amount and mix. The instrument generated 14 quiet notes at MIDI velocity 9 in each of three passes, before loading, with the effect active and after removal. The strongest frequencies ranged from 33 Hz to 8.37 kHz. Stereo USB MAIN was captured at 48 kHz with no dropouts. Peaks were −50.60 dBFS dry and −52.72 dBFS corrected.

We applied the preamp and 13 sections from the compiled module to the first dry recording using a 65,536-point FFT in float64. We compared the expected and measured change in level for each note on both channels. The dry repeat column compares the first and last passes with no AutoDigiEQ loaded.

| Measurement | Largest absolute error | Largest dry repeat difference |
| --- | ---: | ---: |
| Whole note, 900 ms including attack and release | 0.1543 dB | 0.1260 dB |
| Sustained portion, 120–350 ms after onset | 0.000995 dB | 0.000078 dB |

The whole-note comparison varied with note duration. We added a second comparison using a Hann-weighted window after each recording crossed 5% of its peak. Both channels carried identical samples. These are level measurements of one patch on a digital return. They leave stereo separation, analog output, high-level performance and headphone acoustics unverified on hardware.

**Restoration** · The previous EQ was backed up and left untouched. A separate test script paused after unloading the temporary module because it read a status field incorrectly. After fixing that lookup, we checked the temporary file against its expected bytes, removed it and verified the original files and running effects before and after the last dry pass. No upload remained open. The test left firmware, kit data and startup selections unchanged.

## Software checks

| Area | Coverage and result |
| --- | --- |
| Offline and local files | 42 checks passed with the optional fresh-card fixtures. Covered invalid input, stable filters, set size and order, names, links, package layout, headroom, MIDI and transfer failures. |
| Catalog and targets | 8,850 unique entries with encodable names and recommended targets. All 540 combinations of 27 profiles and 20 targets built. Three profiles used the target-difference estimate. Worst fit error was 0.963 dB RMS against the smoothed and limited correction. This metric describes the target fit. |
| Browser | Chromium and WebKit covered empty startup, keyboard search, mobile widths down to 320 CSS pixels, one to seven pairs, adding and removing, renaming, reordering, per-pair tuning, preset links, unavailable sources, USB review, backup, disconnect, retry and load. The local WAV preview sent no network requests. Offline A/B gain at 100 Hz, 1 kHz and 8 kHz matched the prediction within 0.000001 dB. The undriven channel stayed silent. |
| Accessibility | Automated axe-core scans reported zero violations in 14 states across the four themes, set builder, name editor, guide, installer and mobile layouts. Manual screen-reader checks remain open. |
| Compilers | 13 source packages matched across the two browsers, including a three-pair set and two seven-pair sets. All 52 corresponding device builds per browser matched Digikit’s native or WebAssembly compiler output byte for byte across both instrument models and runtime families. |
| Stock Digikit | The published [0.20.3](https://github.com/ElekLabs/digikit/blob/9c33cc93492d88b2f04f631b97a154506078e78a/sdk/decl/version.toml#L14) header and dependency checks accepted all 26 builds for 0.20. Fresh installs and repeat reviews on in-memory cards with official port and FX service files passed for both models. Physical testing on 0.20 remains open. |
| Transfers | SDK Web MIDI sessions installed, read back and loaded the full set on disposable Digitone II emulator cards in link and SHARC modes. The SHARC emulator also upgraded a running 0.2.2 module, verified the backup and loaded 0.3.0 using a separate unload and load. A one-pair to seven-pair update within 0.3.0 passed a normal reload in link mode. In-memory tests covered active replacements, duplicate modules, changed devices or files, runtime mismatches, incompatible dependencies, interrupted writes, corrupt reads and load failures. |
| DSP | 123 cases passed across five packages. Tested thresholds for E and C, both boost directions, 32-sample ramps, overloads, soft limiting, non-finite inputs, channel isolation and 1,024 stress blocks per device per package. Worst observed total was 5,107 instructions against a budget of 5,500. Across 20 simultaneous test tones at zero and +6 dB boost, the largest magnitude error on the Digitone II rig was below 0.0043 dB. |
| Headroom | The browser now refines narrow peaks in the direction of the larger sample. The packed shelf gains were independently checked at each of the 13 settings, including DC, Nyquist and the filter centers, for six synthetic tunings. Positive boost maintained the 1 dB design margin within numeric tolerance. This is a frequency-response estimate at neutral trim. |
| Display | The Digitone II emulator showed all eight slots, the bass readout and the new-kit menu. All 19 captured list regions matched the compiled pixels, including each turn and settled frame, startup, maximum bass and restart. The saved default survived restart. The C harness checked the SDK glyph mapping at every 8.8 encoder position. |

### Master output in the Digitone II emulator

Using the same seven-headphone module as the physical test, the emulator recorded the master with the first and last headphones, live bass at zero and +6 dB, Flat, zero amount, full bypass and the effect restored. The comparison applied the compiled preamp and filters and an independent implementation of the bass shelf to the bypass recording in float64. Each comparison covered at least 28,224 aligned stereo frames. The table shows the larger relative RMS waveform error across the two channels.

| State | Relative RMS error |
| --- | ---: |
| NDH 30 · published correction | 0.02617% |
| NDH 30 · +6 dB live bass | 0.03658% |
| MDR-7506 · +6 dB live bass | 0.01533% |
| MDR-7506 · no live boost | 0.00891% |
| MDR-7506 · after bypass | 0.00953% |
| Flat with C at maximum vs bypass | 0.000012% |
| Zero amount vs bypass | 0% |

A second emulator run used [Optimum HiFi with +0.5 dB bass in the picker](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory@optimum-hifi~0.5,0,0,100), a −5.4 dB preamp and six other headphones. The relative RMS error on the first preset was 0.02041% at zero live boost and 0.03249% at +6 dB. Both runs passed the bypass, Flat, last-preset and restoration checks.

The FX page uses the module ID `tak/autodigieq`, the new effect ID `autodigieq_set` and settings key `preset-set`. Fresh browser installs use `modules/fx/autodigieq.dkm`. Changing the order, size or identity of the set invalidates the stored new-kit preference. Saved kits use their own control values. Check them before listening.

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
checks/audio.sh "$out/web/chromium-ndh30-oratory.dkmod" "$out/web/chromium-set.dkmod" \
  "$out/web/chromium-full.dkmod" "$out/web/chromium-reference-set.dkmod"
```

`prepare` creates two synthetic test inputs. The compiler comparison checks the menu with address and undefined behavior sanitizers. To intentionally rebuild [engines.js](docs/engines.js), use `node tools/engines.cjs generate "$out"` after compiling both synthetic inputs. The generator verifies that both originals can be reconstructed by filling only the coefficient and shelf gain tables, preset metadata and glyph pixels, and file checksum. The distributed templates have those fields cleared. Any other binary differences fail the build.

To reproduce the browser MIDI bundle and source map, make esbuild 0.28.2 available to Node and run `node tools/vendor.cjs /path/to/clean/digikit` from this repository. Use a clean [checkout of the pinned session and Web MIDI sources](https://github.com/ElekLabs/digikit/tree/9c33cc93492d88b2f04f631b97a154506078e78a). The build checks the revision and upstream notice. See [NOTICE](NOTICE) and [NOTICE.digikit](NOTICE.digikit).

### Emulator

Configure the Digitone II 1.12 daemon in the SDK with your own firmware. Set `ADQ_SERVICES` to a directory containing compatible `dn2-1.12.dkport` and `fx.dks`. Each run uses a temporary card. For a replacement test, set `ADQ_PREVIOUS` to an older AutoDigiEQ .dkm compiled for the same instrument and runtime. The transfer test starts it on the card, checks the backup and verifies the new running version.

```sh
export ADQ_SERVICES=/absolute/path/to/services
export ADQ_DKM="$out/17/chromium-reference-set-dn2.dkm"
ADQ_CHECK=panel ADQ_ARTIFACTS="$out/panel" checks/panel.sh
ADQ_CHECK=master ADQ_ARTIFACTS="$out/master" checks/panel.sh
ADQ_DKM="$out/17/probe0-dn2.dkm" ADQ_PROFILE="$out/probe0.json" \
  ADQ_CHECK=transfer ADQ_ARTIFACTS="$out/transfer" checks/panel.sh
```

## Before a stable release

- [ ] Verify installation, activation, saved kits, reboot and rollback on physical Digitakt II and on stock 0.20 hardware.
- [ ] Exercise the full preset list, alternate targets and bass control on physical panels, including reordering and replacing a set.
- [ ] Check independent stereo material, analog outputs, high levels, limiting and bypass transitions under controlled monitoring.
- [ ] Run longer sessions alongside other effects and check for clicks, dropouts, clipping and faults.
- [ ] Check keyboard and screen-reader flows manually with several sets and common MIDI permission prompts.

[Send a report](https://github.com/Cartasiane/AutoDigiEQ/issues/new/choose) with device, OS, Digikit version and a picker link. Keep firmware, personalized packages and private files out of the report.
