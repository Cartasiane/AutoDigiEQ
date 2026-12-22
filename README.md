# AutoDigiEQ for Digikit

**[Choose your headphones and install over USB →](https://cartasiane.github.io/AutoDigiEQ/)**

AutoDigiEQ applies stereo headphone correction to the master output of a **Digitone II 1.12** or **Digitakt II 1.17** running [Digikit](https://github.com/ElekLabs/digikit). Search by model, try a target curve and adjust the sound before installing. You can do it all in a desktop browser.

**0.2.2 is experimental.** This release renames the Digikit mod from AutoEQ to AutoDigiEQ. Existing installations keep the same module ID and the same AEQ tab. You can use an earlier preset link by replacing its base address with [the new picker address](https://cartasiane.github.io/AutoDigiEQ/) and keeping everything from the `#` onward.

We tested the rename in software, including checks against stock Digikit 0.20.3. The preceding 0.2.1 build passed physical installation and master audio tests on a Digitone II running Digikit 0.17.3. [See results and limitations](VALIDATION.md).

## Install

1. Open the [headphone picker](https://cartasiane.github.io/AutoDigiEQ/) in desktop Chrome or Edge. Search the 8,850 profiles and choose the right model, pads, impedance and noise cancellation mode. Check the measurement source if several entries match.
2. Keep **Published AutoEq correction** for the original filter settings or choose a target. Adjust the tone and correction strength if you like. The link button copies your model, measurement, target and controls.
3. Save your project and lower the volume. Connect the instrument over USB, enable USB MIDI and close other transfer tools. Choose **Install via USB → Connect**. Allow MIDI with SysEx when prompted.
4. Check the instrument, Digikit version and proposed files. If AutoDigiEQ is already installed, save the offered backup. Choose **Install** or **Replace AutoDigiEQ**. Keep USB connected until the installer has read the file back and verified it.
5. Choose **Load now** or **Reload now** to activate the effect. Open **FUNC + FX**, move down to **AEQ** and look for the model name above **PROF**. Turn encoder **A** right for your headphones. To keep AutoDigiEQ after restarting, open **Settings → Digikit → Modules**, select the filename shown by the installer and apply the selection. New installs show **TAK-AUTOEQ**.

The installer needs Digikit already running. It leaves firmware, startup selections and kit data alone. The effect reaches speakers and recordings taken from the master output. For a dry comparison, turn **MIX** to 0.

### Compatibility and recovery

| Digikit runtime | Direct USB install |
| --- | --- |
| 0.17.1 through 0.17.x | Requires the matching port and FX service on the card. |
| 0.20.x | Offers to add missing port and FX service files from Digikit. Existing files are checked and left in place. |
| Other versions | Direct installation stops. Use a compatible SDK or Workbench compiler if available. |

If **Connect** cannot find a unique MIDI pair, leave one instrument of each model connected, check the browser's MIDI permission and USB MIDI mode, then reconnect. If loading is busy, wait for project startup and retry. If verification fails, keep AutoDigiEQ unloaded and reconnect to check the card.

**File option** — Choose **Download .dkmod** and keep the file intact. In desktop Digikit Workbench, open **Transfer → Modules → Import .dkm / .dkmod**, select `tak/autoeq` under **Effects**, then install and load it. Use a compiler matching the instrument’s runtime. The [Digikit hosted library](https://github.com/ElekLabs/digikit/blob/9c33cc93492d88b2f04f631b97a154506078e78a/apps/web/src/transfer/web-library.ts#L181) can omit imported packages. The picker handles USB itself.

Only one copy of `tak/autoeq` should be installed. A replacement can change the sound of saved kits. Keep the previous file and its matching runtime for rollback. A downloaded `.dkm` backup is a compiled module for the original instrument. You can reimport it through a compatible desktop Workbench.

## Tune before installing

- **Target curve** groups recommendations by measurement source, headphone type and test rig. Choose from the [11 AutoEq web targets](https://github.com/jaakkopasanen/AutoEq/blob/7ae0f56d53074872b028649617a22bbb4232feb7/webapp/data/targets.json) and [nine additional references](https://github.com/jaakkopasanen/AutoEq/tree/7ae0f56d53074872b028649617a22bbb4232feb7/targets), including Harman, JM-1, diffuse field and oratory1990 Optimum HiFi. Start with the recommended group. A different measurement rig can give misleading results.
- **View target** shows the chosen reference relative to 1 kHz. **View correction** shows the filters applied to the headphone signal before preamp trim. The dotted line is the original correction. The Flat measurement target still corrects the headphones.
- **Bass, mids and treble** provide ±6 dB in 0.5 dB steps at 105 Hz, 1 kHz and 8 kHz. **Correction** scales the underlying filter gains from 0 to 100%. The three tone controls remain independent.
- **Auto preamp** keeps the scaled source trim or reserves 1 dB above the estimated peak boost, whichever gives more attenuation. A unity response can stay at 0 dB. Transients and other effects can still overload the output.
- **A/B preview** uses a local audio file. Compare the original and corrected signal at a comfortable volume. The 48 kHz preview includes the filters and preamp. Hardware limiting, other effects and the headphones themselves affect what you hear.
- **Reset** returns to the published correction with the default controls. [Try an NDH 30 example](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory@optimum-hifi~0.5,0,0,100).

A new target uses a local ten-band approximation. The displayed fit error compares the fitted EQ with a smoothed, boost-limited correction before your tone controls. The algorithm can differ from AutoEq’s optimizer. If a source only publishes EQ filters, the picker estimates the change from the difference between target curves and labels the result. A network error pauses the selection until you retry or choose another curve.

## On the instrument

Each installation contains **your chosen headset and Flat**. The small AEQ display abbreviates names. For the full-screen list, open **Settings → Digikit → Modules**, highlight **TAK-AUTOEQ** (or your existing filename) and press **Right → Settings**. Select a name with the arrows and press **Yes**. The star marks the default for new kits after restart. Existing kits retain their own control values. Recheck **PROF** when updating from an older multi-preset version.

| Control | Initial setting | Action |
| --- | --- | --- |
| A · PROF | Your model | Turn right for your correction or left for Flat. Flat keeps trim and limiting active. |
| B · PRE | 0 | Add trim in tenths of a dB on top of the built-in preamp. |
| C · AMT | 127 | Blend the corrected and dry signals. |
| D · LIM | 127 | Enable soft limiting at 64 and above. |
| MIX | 127 | Set to 0 for full bypass. |

## Privacy and licensing

The browser requests the catalog and selected [AutoEq results](https://github.com/jaakkopasanen/AutoEq/tree/7ae0f56d53074872b028649617a22bbb4232feb7/results) and target data directly from GitHub. It calculates filters, creates the package and communicates with Digikit locally. Audio files stay in the browser. No account or analytics service is required. GitHub can see which source files are requested.

The [AutoEq maintainer](https://github.com/jaakkopasanen/AutoEq/issues/790#issuecomment-2764644430) explains that AutoEq’s [MIT license](https://github.com/jaakkopasanen/AutoEq/blob/7ae0f56d53074872b028649617a22bbb4232feb7/LICENSE) covers its code. Measurement rights are separate. This project distributes the picker, links and module code. It does not host measurement data, target samples or personalized packages. Share a picker link and check the applicable rights before redistributing generated files.

[Build instructions and test evidence](VALIDATION.md) · [Report an issue](https://github.com/Cartasiane/AutoDigiEQ/issues/new/choose)

AutoDigiEQ by tak (Cartasiane) · [AGPL-3.0-or-later](LICENSE) · [Notices](NOTICE)

Built for [digikit by Em D](https://github.com/ElekLabs/digikit). Browser transfer tools are derived from Digikit and adapted for this installer. See [Digikit’s additional terms](NOTICE.digikit). Independent of Elektron, ElekLabs, AutoEq and headphone manufacturers. No firmware is included.
