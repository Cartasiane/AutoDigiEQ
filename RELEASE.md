**[Choose your headphones and install AutoDigiEQ](https://cartasiane.github.io/AutoDigiEQ/)**

AutoDigiEQ adds headphone correction to the master output of your Digitone II or Digitakt II running [Digikit](https://github.com/ElekLabs/digikit). Pick a model from 8,850 profiles, try a target curve, adjust bass, mids, treble and correction strength, then compare with a local audio file. The picker sets the preamp for you.

Install directly over USB in desktop Chrome or Edge, or download a personalized `.dkmod`. [Try the Neumann NDH 30](https://cartasiane.github.io/AutoDigiEQ/#ndh30-oratory).

- **Supported setups** include Digitone II 1.12 and Digitakt II 1.17 with Digikit 0.20.x or 0.17.1–0.17.x. The 0.17 builds need the matching port and FX service already on the card.
- **Before loading**, lower the volume and disable any earlier headphone EQ. AutoDigiEQ installs separately as `tak/autodigieq`.
- **On the instrument**, open **FUNC + FX → ADQ**. Turn **A** right for your headphones or left for Flat. For full preset names, open **Settings → Digikit → Modules → AUTODIGIEQ → Right → Settings**.

This is an experimental prerelease. Chromium and WebKit produced the same 40 device builds as the SDK. All three NDH 30 tunings passed the Digitone II emulator’s master output test with less than 0.034% relative RMS error. Physical audio measurements are from an earlier prototype.

[Installation and controls](https://github.com/Cartasiane/AutoDigiEQ/tree/v0.2.2#install) · [Test results](https://github.com/Cartasiane/AutoDigiEQ/blob/v0.2.2/VALIDATION.md) · [Report an issue](https://github.com/Cartasiane/AutoDigiEQ/issues/new/choose)

AGPL-3.0-or-later · USB tools derived from [digikit by Em D](https://github.com/ElekLabs/digikit).
