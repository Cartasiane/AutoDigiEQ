# AutoEQ for Digikit

**[Choose your headphones and download your mod →](https://cartasiane.github.io/autoeq-digikit/)**

Stereo headphone EQ for **Digitone II 1.12** and **Digitakt II 1.17** running Digikit with the FX service. Pick a model by name, see the correction and get a single `.dkmod` for desktop Digikit Workbench.

**0.2.0 is experimental.** Tested in emulation. Physical instrument checks are still open. No firmware is included.

## Install

1. [Open the picker](https://cartasiane.github.io/autoeq-digikit/), search by brand or model and choose the right variant. Check pads, impedance, ANC mode and measurement source where shown. Choose **Download .dkmod** and leave the file intact.
2. In [Digikit Workbench](https://github.com/ElekLabs/digikit#readme) on your computer, open **Transfer → Modules → Import .dkm / .dkmod**. Select your file. Use a desktop build with a module compiler matching your runtime. The hosted Transfer page can accept a source package without showing it in its library.
3. Connect by USB and select your instrument. Tick **autoeq** under **Effects**, choose **Install**, then **Load**. Enable **load at boot** if you want it back after a restart.
4. Lower the monitor level. Open **FUNC + FX** and move down to **AEQ**. The name above **PROF** should match the picker. Turn **A** if a saved kit or a previous default takes priority.

To try the controls without downloading headphone data, use the [starter mod](https://cartasiane.github.io/autoeq-digikit/downloads/autoeq-starter.dkmod). It opens on Flat and includes seven original tones. The [prerelease](https://github.com/Cartasiane/autoeq-digikit/releases/tag/v0.2.0) also has separate compiled starter files for Digikit 0.17.3. Use the source package for other compatible Workbench versions.

## Change a preset

**For the current kit**, turn encoder **A** on AEQ. Read the short name above PROF. The standard encoder overlay can briefly show a number while you turn.

**For new kits**, go to **Settings → Digikit → Modules**, highlight AutoEQ and press **Right → Settings**. Scroll the full-screen list with the arrows. Press **Yes** to star a name and restart. This changes the initial preset without rewriting your saved kits.

| Control | Starting point | What it does |
| --- | --- | --- |
| A · PROF | Your model | Select one of eight named presets |
| B · PRE | 0 | Add trim in tenths of a dB on top of the preset preamp |
| C · AMT | 127 | Blend the corrected and dry signals |
| D · LIM | 127 | Enable the soft limiter at 64 and above |
| MIX | 127 | Set to 0 for full bypass |

This is a **master effect**. It also affects speakers and recordings taken from the master output. Flat skips the EQ bands and keeps trim and limiting active. Use MIX at 0 to compare against the dry output.

## Which models are included?

The quick list offers seven studio measurements plus Flat. Search expands to the pinned AutoEq catalog when the quick list has no matches. Use **Search the full AutoEq catalog** at any time to see alternate measurements. The same model can have several sources.

- A catalog selection takes the place of the second Neumann NDH 30 measurement. The other studio choices stay in the bank.
- Uncheck **Include other studio headphones** for just your chosen correction alongside Flat and original tones. Review **What's in my download?** before installing.
- Each bank uses the module ID `tak/autoeq`. Keep one copy. Kits and the saved default refer to positions, so a different bank can change their sound. Keep the previous file for rollback. If Workbench reports a duplicate, remove the old **library entry** before importing its replacement.

## Where the data comes from

The [AutoEq maintainer clarified](https://github.com/jaakkopasanen/AutoEq/issues/790#issuecomment-2764644430) that its [MIT license](https://github.com/jaakkopasanen/AutoEq/blob/master/LICENSE) covers the code. The measurement data has separate rights. This repository and its release files contain only original starter tones, software and links to upstream profiles.

Your browser requests the selected preview, the catalog when needed and the remaining chosen profiles directly from [AutoEq results](https://github.com/jaakkopasanen/AutoEq/tree/7ae0f56d53074872b028649617a22bbb4232feb7/results). It computes the 48 kHz filters locally and writes a source package with display names and a `bank.json` source list. No account, upload or analytics service is required. To share a model, copy its picker link. Check the source rights before redistributing a personalized file.

## Development and license

[Build instructions, test evidence and hardware checklist](VALIDATION.md) · [Report a problem](https://github.com/Cartasiane/autoeq-digikit/issues/new/choose)

AutoEQ by tak (Cartasiane) · [GNU AGPL-3.0-or-later](LICENSE) · [Notices](NOTICE)

Built for [digikit by Em D](https://github.com/ElekLabs/digikit). The compiled starter modules use the [Digikit SDK](https://github.com/ElekLabs/digikit/tree/108eab88a6ebadfbbe83468d265c1e5674af74b8) under its [additional terms](NOTICE.digikit). Independent of Elektron, ElekLabs, the AutoEq project and headphone manufacturers.
