# AutoEQ for Digikit

Install one copy of tak/autoeq on a Digitone II 1.12 or Digitakt II 1.17 running Digikit with its FX service. Experimental. Tested on a Digitone II emulator with runtime 0.17.3. Both targets compile in Workbench. No firmware included.

1. Use desktop Digikit Workbench with the module compiler for your runtime. In Transfer → Modules, choose Import .dkm / .dkmod and select the unopened .dkmod. Connect by USB, select your instrument, tick autoeq under Effects, choose Install and Load. Enable load at boot to keep it active. The web Transfer page may hide imported packages.
2. Lower the volume. Use FUNC + FX and move down to AEQ. Turn A (PROF) to choose a model or tone by its display name. The stock encoder number can be ignored. Start with PRE 0, AMT 127, LIM 127 and MIX 127. The profile preamp is automatic.
3. For full names and a new default, highlight AutoEQ in Settings → Digikit → Modules, press RIGHT and open Settings. Choose with the arrows and YES. The starred preset applies to new kits after restart. Existing kits and your saved default take priority over a download's initial choice.

AutoEQ affects the master output including speakers. Turn MIX to 0 for bypass before switching presets or recording uncorrected audio. Flat bypasses the filters but leaves trim and limiter active. PRE is extra trim in tenths of a dB. AMT blends dry and corrected signals before the limiter. LIM turns soft limiting on at 64 and above. To disable, deselect the module and apply.

The starter contains original tones and opens on Flat. The browser builder can replace tones with headphone presets. See bank.json inside your generated package for names and sources. Kits store positions. Replacing the bank changes what those positions sound like. Back up your old file for rollback. If tak/autoeq already exists in the Workbench library, remove its old library entry before importing the new one.

Source and builder at https://github.com/Cartasiane/autoeq-digikit
Independent module by tak for digikit by Em D - https://github.com/ElekLabs/digikit
