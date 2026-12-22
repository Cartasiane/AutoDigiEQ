# AutoDigiEQ 0.3.0 for Digikit

This personalized package contains the headphones listed in `bank.json` and a Flat reference. It runs on the master output of Digitone II 1.12 and Digitakt II 1.17 with Digikit and its FX service. Experimental. No firmware included.

## Install

1. Save your work, lower the volume and disable any other headphone correction. Keep a backup of your previous module.
2. Import the intact `.dkmod` in desktop Workbench under **Transfer → Modules → Import .dkm / .dkmod**. Choose **tak/autodigieq** under **Effects**, then install and load it. Alternatively, open the [picker](https://cartasiane.github.io/AutoDigiEQ/) in desktop Chrome or Edge to install your selection over USB.
3. Open **FUNC + FX → ADQ**. To load the module at startup, select its filename under **Settings → Digikit → Modules** and apply the selection.

## Play

| Control | What it does |
| --- | --- |
| E | Scroll the named presets. Follow the arrow. The first headphone is the initial choice. |
| C · BASS | Add 0 to +6 dB in 0.5 dB steps. The preamp compensates for the combined EQ and bass shelf. |
| D · AMT | Blend in the correction. Start at 127. |
| G · PRE | Adjust trim in tenths of a dB. Start at 0. Positive trim uses headroom. |
| LEVEL · MIX | Use 127 for the full effect or 0 for complete bypass. |

Flat skips the filters and bass boost. Trim and the soft limiter remain active. The limiter is always on inside the effect, including at zero AMT. The master also feeds speakers and recordings.

For longer names, highlight **AUTODIGIEQ** under **Settings → Digikit → Modules** and press **Right → Settings**. Select a name with the arrows and **Yes**. The star marks the default for new kits after a restart.

Keep one copy of `tak/autodigieq`. Version 0.3.0 changes the encoder assignments. Check the arrow, bass, trim, amount and mix on saved kits after an update or a change of preset order or set size.

[Source and builder](https://github.com/Cartasiane/AutoDigiEQ) · Independent module by tak for [digikit by Em D](https://github.com/ElekLabs/digikit).
