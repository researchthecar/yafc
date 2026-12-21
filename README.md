# YAFC — Yet Another Fullscreen Camera

> **Experimental source branch for bench testing only. Do not install in a vehicle.**
> This branch changes how the popup and camera agree on a view. It has no matching
> vehicle binary or release ZIP. Upstream release downloads contain the older behavior.
> Keep the factory camera for road use.

YAFC is an unofficial fullscreen camera interface for portrait Ford SYNC 3.
This fork requires a current Ford stream report and a matching reply from the camera
process before taking over the popup. It also limits how long an abandoned crop can
persist while the camera process continues posting frames.

[Read the protocol, limitations and bench checklist](docs/ARCHITECTURE.md#the-sessionready-handshake).
Earlier vehicle reports in the documentation refer to upstream versions.

> **WARNING: install and use at your own risk.** YAFC is an unofficial hobby project provided
> **AS IS, without warranty of any kind, express or implied. No support is provided.**
> It modifies your vehicle's SYNC 3 unit and camera system. It can fail, “brick” the unit, or
> show a wrong or missing camera picture. It is for **off-road, parked or closed-course
> experimentation only, not for public roads.** Never rely on it to decide whether it is safe
> to move. Read the full [disclaimer](docs/DISCLAIMER.md) first. If you do
> not agree, do not use it.

**The rear camera is safety-critical.** A failure can obscure or interrupt it. Read
[SAFETY.md](docs/SAFETY.md) and [RECOVERY.md](docs/RECOVERY.md) before a first trial.

## Check the changes locally

These tests use simulated windows and synthetic interface files. The packaging test uses
placeholder files. No USB drive or vehicle is required.

```sh
sh toolchain/test/run-host-test.sh
python3 -I tools/test-hmi.py
sh tools/test-apply-hmi-fragments.sh
sh tools/test-make-release.sh
```

The longer `python3 -I tools/test-install.py` rehearsal uses a simulated filesystem
and mock utilities. See each test file for dependencies.

## What it does, in one paragraph

The factory launcher puts a writable directory on the camera's library search path, and the
camera binary requires one library from it. YAFC builds that library. Its start-up code decides
whether it is inside the camera — by the shape and content of the running program — and, if it
is, redirects exactly two of that program's Screen calls to its own. It exports no Screen
symbols of its own and it never touches any other process, so every other program that loads the
slot keeps working, and every failed check leaves the factory behaviour alone. The unit's own
library is preserved beside YAFC's under a second name, and the installer makes that copy on the
unit: nothing Ford ships is redistributed here. See
[ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Build status

The tracked upstream camera binary and its checksum were removed from this branch.
The packaging check now looks for the versioned session path. This check catches
accidental reuse of an older library. It cannot certify a build or verify its behavior.

## Troubleshooting and bug reports

Expect the FMods Installer screen within about two minutes, or a result popup if it cannot open.
Two minutes is not a completion timeout. If the install fails, **do not plug the stick in again**;
read `yafc-install/install.log`. Every log is in `yafc-install/` at the stick root; see
[TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

The [issue tracker](https://github.com/patubergods/yafc/issues/new/choose) is for bug reports
only, not support; no reply or fix is promised. If reporting a bug, attach the whole
`yafc-install` folder, zipped. Check it first and do not post your VIN or other personal data.
A security problem can be reported privately through the repository's Security tab (see [SECURITY.md](SECURITY.md)).
No email address is published.

## Undo

- **Fast:** create `/fs/rwdata/yafc/DISABLE` on the unit and restart SYNC so the library and
  popup stand down.
- **Complete:** insert the uninstall package. It deletes the overlay before restoring the unit's
  own library if a preserved copy exists. Follow the remove-USB prompt for automatic restart if
  available; otherwise restart SYNC manually.
- **Recover from interruption:** preserve the stick and logs. Recovery restores the journaled
  previous state only when every file and record authenticates; see [RECOVERY.md](docs/RECOVERY.md).
- **A stuck unit:** a soft reset (hold Power + Seek-Right about ten seconds) restores the boot
  layering. Details in [RECOVERY.md](docs/RECOVERY.md).

## Documentation

| File | What is in it |
|---|---|
| [docs/STATUS.md](docs/STATUS.md) | What is verified, what is unproven, and the current component state |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The slot mechanism, the identity checks, the failure counter |
| [docs/CAMERA-PIPELINE.md](docs/CAMERA-PIPELINE.md) | The frame buffer, the windows, the per-view rectangles, the timings |
| [docs/INSTALL.md](docs/INSTALL.md) | Build, stage, install, verify, write order |
| [docs/RECOVERY.md](docs/RECOVERY.md) | Kill switch, removal, soft reset |
| [docs/HMI-PATCH.md](docs/HMI-PATCH.md) | The on-screen edits, as fragments applied to your own files |
| [docs/TESTING.md](docs/TESTING.md) | The host suite, the loader probe, and what only a unit can show |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | The on-screen messages, where the logs are on the USB stick, and how to report a problem |
| [docs/BUILD.md](docs/BUILD.md) | Cross-building and running the tests |
| [docs/SAFETY.md](docs/SAFETY.md) | The safety position, plainly |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What is next |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | Dated changes |
| [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) | How to work on this |

## Evidence labels

Every claim in this repository is one of:

- **verified on one radio** — observed on one unit. Not a support claim.
- **tester-reported** — reported by a tester, not controlled compatibility verification.
- **host-verified** — checked on a host, not on a radio.
- **UNPROVEN** — no adequate evidence yet.

Host tests do not establish loader behaviour, live video or vehicle safety.

## Requires FMods, which is not included

YAFC runs on a unit with the **FMods jailbreak, USB installer and FMods Tools** already set up
([fmods.net](https://www.fmods.net/)). The FMods USB hook runs this project's
`SyncMyMod/autoinstall.sh`. No fullscreen CarPlay or Android Auto mod is required. Nothing from
FMods is included here. This project is not affiliated with or endorsed by FMods or Ford. See
[NOTICE](NOTICE).

## Scope and licence

MIT. See [LICENSE](LICENSE). It covers only the files in this repository: our own code, with no
Ford binary, no Ford QML and no third-party mod. The installer works on the unit's own files.

## Acknowledgements

Thanks to **Kaz Wolfe** ([github.com/KazWolfe](https://github.com/KazWolfe)) for help with key
parts of the functionality, and for the independent implementation of the child-window geometry
rule this project's window placement follows. Thanks also to **FMods**, the SYNC 3 modding
platform this mod is installed on top of.

No third-party camera mod is included. Ford's binaries and QML stay on their owner's unit.

## How this was written

Most of this project - the code, the tests, the installer and the documentation - was written by
large language models working under the owner's direction, including models from Anthropic,
OpenAI and DeepSeek, and others. The owner chose the goals, ran the checks and decided what to
keep. That is also why the evidence labels above are strict: a model's account of how a system
behaves is not evidence. Read the code and the tests before you trust either, and do not rely on
this mod for safe maneuvering.
