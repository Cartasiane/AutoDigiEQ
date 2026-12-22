# AutoDigiEQ for Digikit

**[Choose your headphones and install over USB →](https://cartasiane.github.io/AutoDigiEQ/)**

AutoDigiEQ applies headphone correction to the stereo master output of a **Digitone II 1.12** or **Digitakt II 1.17** running [Digikit](https://github.com/ElekLabs/digikit). Take up to seven pairs with you, each with its own tuning. Turn **E** to move the arrow through their names and Flat. Turn **C** for more bass.

**0.3.0 is experimental.** The encoder layout has changed. Save your project, lower the volume and back up your module before replacing it. Check the selected name and levels on existing kits. Disable any other headphone EQ to avoid applying the correction twice.

The browser installer and the Neumann NDH 30 correction passed a quiet USB master test on a physical Digitone II running Digikit 0.17.3. Tests for Digitakt II and stock Digikit 0.20.3 were in software. [Results and limitations](VALIDATION.md).

## Install

1. Open the [picker](https://cartasiane.github.io/AutoDigiEQ/) in desktop Chrome or Edge. Search by brand and model. Check the measurement source, pads, impedance and noise cancellation mode if several results match.
2. Choose the published correction or try a target. Adjust the tone, then compare A/B with a local audio file if you like. For one pair you can go straight to **Install via USB**.
3. For several pairs, choose **+ Add to set** for each. Select a name to edit its tuning. Use the pencil to rename a preset or **Make first** to move it to the top. Flat is included automatically. The link button saves your set and its tuning in a URL.
4. Connect your instrument over USB, enable USB MIDI and close other transfer tools. Choose **Install via USB → Connect** and allow MIDI with SysEx. Check the instrument, Digikit version, selected profiles and proposed files.
5. Save the previous module if offered. Choose **Install** or **Replace AutoDigiEQ**. Keep USB connected through readback and verification. Stop playback and lower the volume, then choose **Load now** or **Reload now**. If you are running an older layout, choose **Unload old and load new**. This briefly removes the old correction and can change the output level.
6. Open **FUNC + FX → ADQ** and follow the arrow. To keep the effect after restarting, open **Settings → Digikit → Modules**, select the filename shown by the installer and apply the selection. Fresh installs show **AUTODIGIEQ**.

The installer needs Digikit already running. It leaves firmware, startup selections and kit data alone. The master effect also reaches speakers and recordings. Turn **LEVEL · MIX** to 0 for full bypass.

[Try one pair](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory) · [Try three pairs and Flat](https://cartasiane.github.io/AutoDigiEQ/#set/1/ndh30-oratory/hd650/dt770-80)

## On the instrument

The left half of ADQ shows three rows at a time. The right half holds the controls. Choose **FX screen** on the website to try the same list, arrow and bass readout. The screen preview shows the preamp change without sending anything to the instrument.

| Encoder | Initial setting | What it does |
| --- | --- | --- |
| E · Presets | First headphone | Scroll through names. The stock firmware briefly shows a number during turns. Follow the arrow to see the active preset. |
| C · BASS | 0.0 dB | Raise the low end with a 105 Hz shelf, up to +6 dB in 0.5 dB steps. The preamp adjusts for the selected pair and its tuning. |
| D · AMT | 127 | Blend the corrected signal with the dry signal before limiting. |
| G · PRE | 0 | Adjust trim by −6.4 to +6.3 dB in 0.1 dB steps. Positive trim consumes headroom. |
| LEVEL · MIX | 127 | Set to 0 for full bypass, including the limiter. |

**Flat** skips the correction filters and live bass boost. Trim still applies to the processed signal. The soft limiter is always on inside the effect, even at zero AMT. A, B and F hold the artwork and have no audio function.

For longer preset names, highlight **AUTODIGIEQ** under **Settings → Digikit → Modules** and press **Right → Settings**. Choose a name with the arrows and press **Yes**. The star marks the default for new kits after restart. That preference follows the same ordered set through tuning or name changes. Replacing or reordering headphones resets the new-kit default to the first pair. Check saved kits if the set changes.

## Compatibility and recovery

| Digikit runtime | Direct USB install |
| --- | --- |
| 0.17.1 through 0.17.x | Requires the matching port and FX service on the card. |
| 0.20.x | Offers to add missing port and FX service files from Digikit. Existing files are checked and left in place. |
| Other versions | Direct installation stops. Use a compatible SDK or Workbench compiler if available. |

If **Connect** cannot find a unique MIDI pair, leave one instrument of each model connected, check the browser's MIDI permission and USB MIDI mode, then reconnect. If loading is busy, wait for project startup and retry. If verification fails, keep AutoDigiEQ unloaded and reconnect to check the card.

To install from a file, choose **Download .dkmod** and keep the file intact. In desktop Digikit Workbench, open **Transfer → Modules → Import .dkm / .dkmod**, select `tak/autodigieq` under **Effects**, then install and load it. Use a compiler matching the instrument’s runtime. The [Digikit hosted library](https://github.com/ElekLabs/digikit/blob/9c33cc93492d88b2f04f631b97a154506078e78a/apps/web/src/transfer/web-library.ts#L181) can omit imported packages. The picker handles USB itself.

Only one copy of `tak/autodigieq` should be installed. A replacement can change the sound of saved kits. Keep the previous file and its matching runtime for rollback. A downloaded `.dkm` backup is a compiled module for the original instrument. You can reimport it through a compatible desktop Workbench.

## Tune before installing

- **Target curve** groups recommendations by measurement source, headphone type and test rig. Choose from the [11 published web targets](https://github.com/jaakkopasanen/AutoEq/blob/7ae0f56d53074872b028649617a22bbb4232feb7/webapp/data/targets.json) and [nine additional references](https://github.com/jaakkopasanen/AutoEq/tree/7ae0f56d53074872b028649617a22bbb4232feb7/targets), including Harman, JM-1, diffuse field and oratory1990 Optimum HiFi. Start with the recommended group. A different measurement rig can give misleading results.
- **View target** shows the chosen reference relative to 1 kHz. **View correction** shows the filters applied to the headphone signal before preamp trim. The dotted line is the original correction. The Flat measurement target still corrects the headphones.
- **Bass, mids and treble** provide ±6 dB in 0.5 dB steps at 105 Hz, 1 kHz and 8 kHz. **Correction** scales the underlying filter gains from 0 to 100%. The three tone controls remain independent.
- **Auto preamp** keeps the scaled source trim or reserves 1 dB above the estimated peak boost, whichever gives more attenuation. A unity response can stay at 0 dB. The live C boost gets a separate calculation at each step. Transients, extra trim and other effects can still overload the output.
- **A/B preview** uses a local audio file. Compare the original and corrected signal at a comfortable volume. The 48 kHz preview includes the filters and preamp. Hardware limiting, other effects and the headphones themselves affect what you hear.
- **Reset** returns to the published correction with the default controls. [Try an NDH 30 example](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory@optimum-hifi~0.5,0,0,100).

A new target uses a local ten-band approximation. The displayed fit error compares the fitted EQ with a smoothed, boost-limited correction before your tone controls. The fit can differ from the upstream optimizer’s result. If a source only publishes EQ filters, the picker estimates the change from the difference between target curves and labels the result. A network error pauses the selection until you retry or choose another curve.

## Privacy and licensing

The browser requests the catalog and selected [AutoEq results](https://github.com/jaakkopasanen/AutoEq/tree/7ae0f56d53074872b028649617a22bbb4232feb7/results) and target data directly from GitHub. It calculates filters, creates the package and communicates with Digikit locally. Audio files stay in the browser. No account or analytics service is required. GitHub can see which source files are requested.

The [AutoEq maintainer](https://github.com/jaakkopasanen/AutoEq/issues/790#issuecomment-2764644430) explains that AutoEq’s [MIT license](https://github.com/jaakkopasanen/AutoEq/blob/7ae0f56d53074872b028649617a22bbb4232feb7/LICENSE) covers its code. Measurement rights are separate. This project distributes the picker, links and module code. It does not host measurement data, target samples or personalized packages. Share a picker link and check the applicable rights before redistributing generated files.

[Build instructions and test evidence](VALIDATION.md) · [Report an issue](https://github.com/Cartasiane/AutoDigiEQ/issues/new/choose)

AutoDigiEQ by tak (Cartasiane) · [AGPL-3.0-or-later](LICENSE) · [Notices](NOTICE)

Built for [digikit by Em D](https://github.com/ElekLabs/digikit). Browser transfer tools are derived from Digikit and adapted for this installer. See [Digikit’s additional terms](NOTICE.digikit). Independent of Elektron, ElekLabs, AutoEq and headphone manufacturers. No firmware is included.
