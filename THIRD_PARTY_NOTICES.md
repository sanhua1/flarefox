# Third-party notices

Flarefox bundles the runtime loader files from
[MrOtherGuy/fx-autoconfig](https://github.com/MrOtherGuy/fx-autoconfig)
(`payload/firefox/` and `payload/profile/chrome/utils/`), identified by
`boot.sys.mjs` as version `0.10.15`. They are distributed under the
Mozilla Public License 2.0; the full text is in
[`third_party/fx-autoconfig/LICENSE`](third_party/fx-autoconfig/LICENSE).

The history page uses Lit, which ships inside Firefox
(`chrome://global/content/vendor/lit.all.mjs`); it is not bundled here.

Most of the search-engine line icons on the new tab page
(`payload/profile/chrome/settings/newtab/newtab.html`, symbols `ei-*`) are taken from
[Tabler Icons](https://tabler.io/icons) (outline brand icons), © 2020-2026 Paweł Kuna,
under the MIT License; the full text is in
[`third_party/tabler-icons/LICENSE`](third_party/tabler-icons/LICENSE).
The DuckDuckGo and Perplexity line icons were drawn for Flarefox.

The new tab page can show shortcut icons from [Simple Icons](https://simpleicons.org) (CC0) and
[homarr-labs/dashboard-icons](https://github.com/homarr-labs/dashboard-icons) (Apache-2.0). They are
**not** bundled: icons are loaded by link from a public CDN when a shortcut matches.

The mouse gestures are modelled on the behaviour of
[Gesturefy](https://github.com/Robbendebiene/Gesturefy) (GPL-3.0); no Gesturefy code or artwork is
included.

Sidebery is **not** bundled. The installers only look for its public Firefox
extension ID (`{3c078156-979c-498b-8990-85f7987dd929}`) to stop the installation
while it is installed.

Everything else in this repository is © sanhua1, licensed under the
Apache License 2.0 (see [LICENSE](LICENSE)).
