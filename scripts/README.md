# APKs without the PICO store

`apkguard.py` decides what may be installed on the headset. An APK passes only if:

1. `apksigner` verifies its signature (the bytes are unchanged since signing),
2. its package name is listed in `apk-sources.json`,
3. it is signed by one of the certificates pinned for that package.

```bash
scripts/apkguard.py info    vrassist-pico.apk          # package, version, cert, sha256
scripts/apkguard.py verify  vrassist-pico.apk          # exit 0 = allowed, 3 = rejected
scripts/apkguard.py install vrassist-pico.apk          # verify, then adb install -r
```

## Our own apps

`.github/workflows/apks.yml` builds both apps from source on every push, runs the gateway tests,
the MR smoke test and the apkguard tests, and uploads the APKs with `SHA256SUMS`. A `v*` tag
publishes a GitHub release, but only when the build was signed with the real release key.

One-time setup of the release key (keep the keystore safe; losing it means users must uninstall
to update):

```bash
keytool -genkeypair -keystore vrassist-release.keystore -alias vrassist -keyalg RSA -keysize 4096 -validity 10000
gh secret set VRASSIST_KEYSTORE_B64 < <(base64 -w0 vrassist-release.keystore)
gh secret set VRASSIST_KEYSTORE_PASSWORD; gh secret set VRASSIST_KEY_ALIAS; gh secret set VRASSIST_KEY_PASSWORD
```

After the first release, pin its certificate:

```bash
scripts/apkguard.py pin vrassist-pico.apk --source https://github.com/sparesparrow/vrassist/releases
scripts/apkguard.py pin vrassist-mr-pico.apk --source https://github.com/sparesparrow/vrassist/releases
```

## Third-party apps

Add an app the same way, with the URL it came from. Pinning trusts the first APK you pin, so
check its fingerprint against what the publisher states (Tailscale, Termux and F-Droid publish
theirs) before you pin it. Updates signed by the same key then pass automatically; a different
key is rejected.

Next steps are in `docs/roadmap.md` ("APKs without the PICO store"): fetching from GitHub
releases and F-Droid repos, update checks, and an assistant command that installs only after
the user confirms.
