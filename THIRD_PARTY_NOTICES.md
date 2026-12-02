# Third-party notices

Flarefox bundles the runtime loader files from
[MrOtherGuy/fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig)
(`payload/firefox/` and `payload/profile/chrome/utils/`), identified by
`boot.sys.mjs` as version `0.10.15`. They are distributed under the
Mozilla Public License 2.0; the full text is in
[`third_party/fx-autoconfig/LICENSE`](third_party/fx-autoconfig/LICENSE).

The history page uses Lit, which ships inside Firefox
(`chrome://global/content/vendor/lit.all.mjs`); it is not bundled here.

Sidebery is **not** bundled. The installers only look for its public Firefox
extension ID (`{3c078156-979c-498b-8990-85f7987dd929}`) to stop the installation
while it is installed.

Everything else in this repository is © sanhua1, licensed under the
Apache License 2.0 (see [LICENSE](LICENSE)).
