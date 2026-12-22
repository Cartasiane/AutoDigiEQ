# AutoDigiEQ for Digikit

This package is built for the headset in bank.json. It contains your correction and a Flat comparison. Experimental for Digitone II 1.12 and Digitakt II 1.17 running Digikit with its FX service. No firmware included.

1. Pick your headphones at https://cartasiane.github.io/AutoDigiEQ/ and select Install via USB. You can also import the intact .dkmod in desktop Workbench under Transfer → Modules, then install AutoDigiEQ under Effects.
2. Lower the volume. Open FUNC + FX and move down to AEQ. Turn A (PROF) right for your headset or left for Flat. Start with PRE 0, AMT 127, LIM 127 and MIX 127. The correction includes its preamp.
3. To change the default for new kits, highlight TAK-AUTOEQ under Settings → Digikit → Modules, press RIGHT and open Settings. Select the name with the arrows and YES. The starred option applies after restart.

AutoDigiEQ affects the master output including speakers. Turn MIX to 0 for full bypass. Flat skips the EQ filters but leaves trim and limiter active. PRE is extra trim in tenths of a dB. AMT blends dry and corrected signals before the limiter. LIM turns soft limiting on at 64 and above.

AutoDigiEQ keeps the original tak/autoeq ID, AEQ tab and saved settings. Older installations can show AUTOEQ or AUTOEQ-DN2 in the module list. Keep one copy. Replacing the module changes how saved kits sound. Check PROF after changing headsets, especially when updating from a multi-preset version. Keep your previous file for rollback.

Source and builder at https://github.com/Cartasiane/AutoDigiEQ
Independent module by tak for digikit by Em D - https://github.com/ElekLabs/digikit
