# Changelog

## [1.4.0](https://github.com/s3ntin3l8/aerie-media-dashboard/compare/aerie-v1.3.0...aerie-v1.4.0) (2027-01-02)


### Features

* **admin:** record operations that change other services ([2aa1a85](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/2aa1a858b1244d99628c5070005b5363a570b758))
* **admin:** rework the Admin screen ([b86b03b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b86b03b86583a8123d834f2c3fd5a3f318fe5da3))
* **artwork:** small posters and backgrounds from Radarr and Sonarr ([ebbcb5e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ebbcb5ef8181869df88217052a8b53015819659c))
* **demo:** create the admin automatically; follow the audit demo contract ([#273](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/273)) ([7121f8a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7121f8a87e7a5c6aa571dc4f8c73de2dde6c43e4))
* **demo:** drawn covers and the titles from the mockups ([#445](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/445)) ([01d9231](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/01d923151aa765ae607a97ff2a3978b034f9ce91))
* **demo:** reproducible screenshot pipeline (make screenshots-landing) ([#268](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/268)) ([febc62f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/febc62f2d531d84cd4c5116a27e3c0d498b477fd))
* **demo:** run the demo as a branch preview, with a friend login ([ae4c30d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ae4c30d90be4ab7d0855456dd3eb6121017f181a))
* **demo:** sign in to a preview with one click ([f798ab5](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f798ab5e8962228dd06c07310f47f52f8aa4fcb7))
* **media:** free up space without losing quality ([3391746](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/3391746ab27a5cc2b15c5e9ee6d671e308fd5e68))
* **media:** manage movies and series from Aerie ([2c83d1e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/2c83d1ea9bf693a6acaa2d59abf10e826938387e))
* **portal:** follow-up fixes, and more ways to look around ([5de6ec2](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5de6ec2ad2ab423a116a9ff1fb4b09da9cde5d47))
* **portal:** foundation, navigation and start page ([b30b495](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b30b495b98fd9843f4decf6f2d7a464c83d2ff0b))
* **portal:** improvements from everyday use ([d84af18](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d84af1891d77c4970555bf0757e0380e361ecab9))
* **portal:** pages for requests, status and streams ([6f1022a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/6f1022a6ba76d284197e98573929471f7b98df96))
* **portal:** polish the new design ([ac44097](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ac44097ac1bb84c5541541723042a1862d254b02))
* **portal:** title pages, downloads, notifications and problem reports ([b411718](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b4117186b40b45f6e492a820bad981a4ee5364de))
* **pwa:** iOS splash screens and manifest screenshots; opt in to detect-secrets ([#285](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/285)) ([8f004a8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8f004a87b5254d2b104328829322e605f6c1f658))
* **requests:** keep requests in the history when Aerie removes the title ([a5d203f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a5d203f09f8fd54d3201fb82871417ce9be2477d))


### Bug Fixes

* **a11y:** audit backlog: palette, focus, motion, landmarks, admin table, mobile 404, phone polish ([#283](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/283)) ([9efecf3](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9efecf343385abc6b3a307d2e5e9ecc8a49696ce))
* **a11y:** portal UI/UX audit: P1 fixes, report, axe in the capture ([#282](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/282)) ([25b97c2](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/25b97c2436013c87e618b5c1d284d5a3d0022d1d))
* **admin:** the admin group is listed twice when it has another name ([187ad7c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/187ad7cc5c25e02f2ae46bec91756b46b3d91238))
* dev CSP allows eval for React; Sparkline draws no path for &lt;2 points ([#269](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/269)) ([2d0e626](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/2d0e626bdb83d3672bf002af10f611371fbb10a2))
* **downloads:** a refused speed limit fills the operations log ([69e37af](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/69e37af3d877b0781bde70adde90f43064ff681b))
* **downloads:** a successful import by hand says it's still stuck ([28d5ab7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/28d5ab714685dda63abf3428cc9e7df619eab1df))
* **downloads:** Aerie locks itself out of qBittorrent after a wrong password ([475b1d8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/475b1d8a8ef063ff8756eff6de1655c8cb969de3)), refs [#521](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/521)
* **downloads:** progress stands still for up to a minute ([7bf25c6](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7bf25c61e401a320791a353060abfc172b6be9db)), refs [#523](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/523)
* **eslint:** ignore .wt/ worktrees ([#360](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/360)) ([e6a7a56](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e6a7a56c5733ac432748a074db5bb076eb7abf18)), refs [#359](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/359)
* **gatus:** count errored results as down instead of trusting Gatus's success flag ([#318](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/318)) ([11e05f7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/11e05f78ed2a1c44cc70f469728c83b5bf2b2558))
* **integrations:** API keys end up in the server log when a call fails ([30b2d3d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/30b2d3d07ffab25939085da499a07991c57d2b5a))
* **portal:** send members only their own streams and requests ([bfe124e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/bfe124e3a1a6c0af2e89a82b4caa5e4f934022f7))
* **requests:** a member's cancelled last request stays on screen ([27a087b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/27a087b9558469ee98fa15d72edf8d1993e048b2))
* **requests:** an old waiting request is missing from the inbox ([4778984](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/4778984800bafdee54333dd098715f8d0638af3f))
* **requests:** asking for a title fails because Overseerr refuses the format ([c9b742c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c9b742ce01ae46164f62131bab38c881f427ca53))
* **requests:** cancelling a request reports an error after it succeeded ([1a9c7ae](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/1a9c7ae0c86f7eb4ce5e5e817c579642407c7fbb))
* **requests:** reporting a problem fails because Overseerr refuses the filter ([bae7d08](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/bae7d08904a10d3dc1788ea7230df1f0ee83321a))
* **system:** a disk's path can name a service hidden from the viewer ([64c4ba8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/64c4ba819a193738442f9ee6b765eab5e66378ca))
* **tests:** pin Date.now in the demo-upstream history test ([#293](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/293)) ([e041d35](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e041d35b5eb12d39f748c2a9d3d8e6c5daee02fe))


### Documentation

* **media:** confirm that a hand-picked release can replace a file ([#541](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/541)) ([f752ae8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f752ae8d316ad27dc7ce15bddb15e1b1cb05926e))
* **mockups:** add pictures for the design refinements ([#601](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/601)) ([ea6ccc1](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ea6ccc1ae7ea27afda94b1575f89b64b44fd5b12))
* **mockups:** add pictures for the follow-up fixes ([#650](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/650)) ([29a9b8c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/29a9b8c1c0662f17efff17b5288a27058b670878))
* **mockups:** add pictures for the new Admin ([#568](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/568)) ([16425a2](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/16425a2957b7f04b5363df387ae4a331fa75f61a))
* **mockups:** add reference pictures for the new interface ([#444](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/444)) ([b3914d7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b3914d787238fe2f1ee52d308cdb001deb5dbc4e))
* state copyright and the AGPL "or any later version" grant in the README ([#265](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/265)) ([b844b1c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b844b1cbc68e8914b2a0bf13f29eaeda2614588c))

## [1.3.0](https://github.com/s3ntin3l8/aerie-media-dashboard/compare/aerie-v1.2.1...aerie-v1.3.0) (2026-10-12)


### Features

* **dashboard:** tablet layout tier for foldables ([#244](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/244)) ([8cd2ef1](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8cd2ef15df99807f9ac30a57c35b0cad70ecb6bb))

## [1.2.1](https://github.com/s3ntin3l8/aerie-media-dashboard/compare/aerie-v1.2.0...aerie-v1.2.1) (2026-08-27)


### Bug Fixes

* **hooks:** reset pagination page during render instead of in an effect ([#201](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/201)) ([962b8f2](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/962b8f2e70ec870562c500e77bfdfdad5ccddd8a))

## [1.2.0](https://github.com/s3ntin3l8/aerie-media-dashboard/compare/aerie-v1.1.1...aerie-v1.2.0) (2026-07-04)


### Features

* **security:** lock script-src to a per-request CSP nonce ([#151](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/151)) ([ccd5841](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ccd58417d780f6082592a3b4d4b39839c306cfa9))
* **security:** pin secure session cookies and stop artwork proxy following redirects ([#154](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/154)) ([5b27588](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5b27588f44ae440e2e74f77f1102c357e6cdeac5))


### Bug Fixes

* **portal:** make live-time renders hydration-safe (React [#418](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/418)) ([#153](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/153)) ([c6fd6bb](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c6fd6bb389dcbb3cd86c98889532360552753e96))
* **portal:** stop hydration mismatch from localStorage-seeded prefs ([#152](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/152)) ([3fac658](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/3fac658dc91611ef8b28194b8ce62394d08ba334))
* **security:** ship HSTS by default and add server-side /admin guard ([#149](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/149)) ([ec3a696](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ec3a6968c74941db7f495672e690590366cf2f83))

## [1.1.1](https://github.com/s3ntin3l8/aerie-media-dashboard/compare/aerie-v1.1.0...aerie-v1.1.1) (2026-07-01)


### Bug Fixes

* **admin:** icon-only mobile service buttons, fold Metrics into Services tab ([#141](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/141)) ([d8dbd9d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d8dbd9df73a04d1c695e29e667d123960d53f9c4))
* **admin:** spacing above Metrics panel on desktop, cover new lines in tests ([#143](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/143)) ([3585236](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/35852368e447a851971e5b9c7dda01418d73fd93))
* **embed:** delegate fullscreen + media perms to service iframe ([#144](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/144)) ([683031a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/683031a6b640c41746c60dcbb110a3d6a9cc35cc))
* **requests:** guard undefined member so first login doesn't crash ([#148](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/148)) ([955efb1](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/955efb127df416b6685c19f4005e112e6b8d236b))

## [1.1.0](https://github.com/s3ntin3l8/aerie-media-dashboard/compare/aerie-v1.0.0...aerie-v1.1.0) (2026-06-22)


### Features

* **admin:** move metrics settings to Admin tab, per-mount FS cards on /services ([#139](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/139)) ([040c2a2](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/040c2a2bc0e19a94c6ab75a7e6cb4abf2dae3cba))
* **admin:** restart a service's container from Status (Portainer route) ([#126](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/126)) ([6244457](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/6244457a55572c4076e318e69f87c5c8af2031f0))
* **admin:** restart button in the Admin services actions column ([#128](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/128)) ([9ab88ba](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9ab88bafe1cc7be64e77a932f8654d1ba0da6a5e))
* **admin:** zero-config container restart across Portainer endpoints ([#132](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/132)) ([dc2155c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/dc2155c2320e82f41649fe8b13cf3f6291a37aa5))
* **service-card:** show 30d heartbeat strip filling full width ([#131](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/131)) ([d4cf991](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d4cf991e79a178dc71dd857ac1ed8aded36a6c7e))
* **services:** merge Launcher into Status as a unified Services page ([#130](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/130)) ([5c23f04](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5c23f0439424c5637c663c99d80d6aa7f20ca284))


### Bug Fixes

* **admin:** use fr units for the container/endpoint field split ([#129](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/129)) ([da4c3c6](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/da4c3c673ee0f898d137ec560536bfaca01eb5f5))
* **admin:** wire Portainer into the connection test (version probe) ([#127](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/127)) ([4896796](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/489679615e51632aac74700167dfe9db9642ee60))
* **dashboard:** eliminate load-time width flash with CSS Grid view mode ([#121](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/121)) ([98cabec](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/98cabec91167bf3aeb3d1dae715f6d7ed9f6ca15))
* **now-playing-chip:** inline play/pause icon with title to reduce indentation ([#133](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/133)) ([7381591](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7381591709fe943fd8a56b9fcf5f64050c5776a3))
* **security:** harden internet-exposure surface (SSRF, auth gates, CSP) ([#123](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/123)) ([315327a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/315327ad452d15ace1d4d0ffa0f42d4de58d92b6))


### Documentation

* sync documentation with current code ([#124](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/124)) ([ba620fb](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ba620fb0b03ada8aca49e48fadc96aa6b4541f99))

## 1.0.0 (2026-06-17)


### Features

* **admin:** add Plex maintenance actions panel ([#83](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/83)) ([9a5892b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9a5892b36283b3d8f98fa54ee60e559c797b653e))
* **admin:** auto-save on "Test connection" so add-service tests work pre-save ([d24476e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d24476ec070a100c08ba6f2d29f976b40dff2f9d))
* **admin:** clarify credential-pair fields + surface stored-key state ([#39](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/39)) ([a3f287e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a3f287e0d11a0803f18459837c5675dc15daa103))
* **admin:** declutter desktop services table with dedicated columns ([f187778](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f187778cec81dff7a66180877c7a9787c829b860))
* **admin:** make "Discovered via Traefik" section collapsible, collapsed by default ([#57](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/57)) ([9bf7450](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9bf74509855dc7d17c7d40896ecfcf49f4c15fe6))
* **admin:** mobile-responsive layout for Services, Visibility, and Members tabs ([ca2fa6a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ca2fa6aadcc833426690b72b9462936f67b2a1e9))
* **admin:** per-service active toggle + Gatus status light ([644005b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/644005b5d49f8974911bc41f4d9d55522033d2f4))
* **admin:** show service logo in edit modal header ([d32456a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d32456a33ad7e0dc23108a700c7bf394fd023d14))
* **admin:** split "API base URL" into scheme selector + host input ([0f97ec6](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/0f97ec6cda8f128d7124fee646faa87d5a43dea1))
* adopt org reusable CI/CD workflows ([#19](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/19)) ([ccf09d3](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ccf09d36a9899d2f7a26a169fcaf5e70c3678199))
* **audiobookshelf:** detect server version from /status ([13da4be](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/13da4bebaf61731ccb4d96f65c7159e1c2db46cb))
* **audiobookshelf:** show active listening in Now Playing ([5f3b6d3](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5f3b6d34d18e6b7027c488eb745f54c3449b324f))
* auto-refresh service versions ([#23](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/23)) ([3ba0815](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/3ba08156b01a35efaa2a321b4597db75721ef78e))
* **brand:** redesign logo to layered ridge mark + add viewport meta ([8f8c690](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8f8c690fa760ebc2f153f3208b3f517e3c913617))
* Coming Soon detail modal + generic embed deep-linking ([0709293](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/070929314585496bab2ebad5c0aba846311ac659))
* consistent genres/studio + watchlist status + state-aware quality ([cc3ce0f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/cc3ce0fa0218cf6bda419eab59242ee9de45d211))
* **dashboard:** snap-to-fit resize and vertical centering for poster widgets ([375045d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/375045d7470ae71d7cb2a69450d89792ea61b724))
* **discover:** viewable detail for approved/in-library tiles + layout fixes ([5e8c459](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5e8c45941c330398815da3f40167833125394d79))
* **downloads:** add pagination to DownloadsPanel ([810431f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/810431f136acd4a987b8727d6e3ffb21678d3f1e))
* **downloads:** increase history fetch cap from 15 to 30 ([23b1d59](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/23b1d5963be888ba4c0856c638136d8b0e02a38e))
* **embed:** live now-playing chip in the service-view header ([#49](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/49)) ([#52](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/52)) ([3c64dd1](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/3c64dd12bb5f5974d9e48a42fe68f4894cf4568b))
* **home:** add CardSettingsModal for per-card widget configuration ([6f16f78](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/6f16f78ca8c6451627aa6faeadbd6f7db332fd64))
* **home:** add limit/title/dense/filter props to configurable panels ([916f6f0](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/916f6f065a3077e5c5527970a995f6bd0cca049b))
* **home:** add settings field to DashboardTile for per-card configuration ([0014701](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/0014701051edd536bb369c9c491e772405e09f48))
* **home:** add settings gear button to GridDashboard edit mode ([8815199](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8815199eb904e44242e0d3cdb82d7e8e6c45bd3d))
* **home:** add settings spec system to widget catalog ([1cad48f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/1cad48fc66cf12331a3d0bba0e6e51b3856f81de))
* **home:** configurable services widget with per-service filter ([836071f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/836071f9cec4c5b3e8b29741aa5a7bd964cb2eca))
* **home:** configurable shortcuts widget with quick-launch links ([6ea2c12](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/6ea2c12a9431cf20c9ebaa3931122ef98c05de35))
* **home:** drag-and-drop reorder for the Services widget ([8be91ca](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8be91cacd12d525d85caf4dc9c9bae38c8b43d4e))
* **home:** modular widget-grid homescreen ([ff790c9](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ff790c9a18fc2eb320ac94b6dcf23c2dd4b411e1))
* **home:** per-card settings for modular homescreen widgets ([afcd55d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/afcd55df169065f522cc154959dc802792ae2576))
* **home:** trending/popular/upcoming/watchlist discovery widgets ([527e86a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/527e86a20c20294d1b8a65faef434350fcc93bdd))
* **home:** wire CardSettingsModal into Home for per-card settings ([a1e7b8a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a1e7b8a367f490fdd2eba46028c7bba27bcf4b54))
* **integrations:** add NZBHydra2 indexer-health widget ([9628d34](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9628d3481f39272b01d7d440c201211f114c22ba))
* **integrations:** authenticate to upstreams behind authentik forward-auth ([#67](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/67)) ([2f4588b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/2f4588b4ae339882f38cf303d07af3ff117e9421))
* **integrations:** Authentik per-service SSO app-access ([#46](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/46)) ([#51](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/51)) ([5dbeca5](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5dbeca5a3e808a44b6cf0f58584aa8d37b02b72e))
* **integrations:** fix connect-test for *arr family + add Wizarr/Prowlarr/Agregarr/Bazarr panels & Audiobookshelf ([eb240c0](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/eb240c04554d9a16d866bb20ae1f1374f80d6475))
* **integrations:** read-only Traefik route, SSO & TLS-cert insight ([#42](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/42)) ([#45](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/45)) ([f5d445f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f5d445f1f6b3749e4b0a91592c7e7f82c0a2c867))
* keep-alive for embedded services ([815e19e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/815e19eb345de22f9d59d0f443fc9f1ac8751920))
* keep-alive for embedded services ([d145537](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d14553780b5d5f1af00f5ecfd6a5dd2416df0bcb))
* **layout:** hybrid desktop width tiers ([#101](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/101)) ([#106](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/106)) ([8faa7e3](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8faa7e348ea3512adf55553c3e35cf031a7d1b91))
* **lazylibrarian:** add configurable stats widget; slim library cards ([03f8706](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/03f870689d5f48f636714d31f7f85c4f11fafa01))
* **lazylibrarian:** detect version via getVersion API ([af605bf](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/af605bf755f9697b3e3162506c58be22bd53a81e))
* **lazylibrarian:** surface book/audiobook library stats ([f0912f0](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f0912f073faad2719242b0cf07cb1250df1f1098))
* **listenarr:** version detect, queue, downloads feed, health + stats widget ([ef20bcc](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ef20bcce798218fd63be6cf9c7d199a6a4e24962))
* **loki:** admin-only per-service log viewer via Loki ([#63](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/63)) ([a20b0c3](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a20b0c37cd7b771298f44044af458a6b12e1c9f9)), closes [#40](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/40)
* media detail modals — shared body + state-aware links ([#25](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/25) [#26](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/26) [#27](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/27)) ([9657d3c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9657d3c2421b9be6905596bd383f2e1ee77db05f))
* merge *arr stats into detail modal + footer/back/header fixes ([058ab83](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/058ab83c236456ae5c3c43e4e16a7fcbe4f771da))
* **mobile+login:** implement mobile UI, SSO login redesign, streams route ([13d30c6](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/13d30c6bc16eb66f678f7ad82e8960253ba361a6))
* **mobile:** bring streams/requests/status/services screens to desktop parity ([#102](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/102)) ([0add958](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/0add9585e2bbe991a13d71bca8fee9241eea9da1))
* **mobile:** render the modular widget dashboard on the phone home screen ([#96](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/96)) ([3c32bb8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/3c32bb85301a3915f033cf2f4c9fd2ed78330664))
* **mobile:** request detail modal + new media FAB on Requests screen ([a95a002](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a95a002a3931bdb29bdea493c05316606e8dc18b))
* **mobile:** surface security + keep-alive signals on mobile services/status/admin ([#50](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/50), [#71](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/71)) ([7305d70](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7305d70f4ac8ce5370bc1fe6bd624a62831d9fe5))
* **nzbget:** queue + status via JSON-RPC, with an Arr/NZBGet queue source toggle ([8b0eea5](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8b0eea5fc2a603b24bc6e09262e939715b160948))
* open the detail modal from Now Playing & Recently Added (#item4) ([dcea7e4](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/dcea7e4e815a39108864d101f6b373246c26d1a6))
* **ops:** health endpoint, error/not-found boundaries, Docker HEALTHCHECK ([#118](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/118)) ([a68ba0d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a68ba0de268063e4440143383d0878ff46f95d86))
* **overseerr:** sync per-user quotas with native Overseerr quota API ([440a0d3](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/440a0d3901dd86d744e39bf151b781ae94fc6c3e))
* **panels:** add usePagination hook and PageControls component ([f9f4076](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f9f4076c67928639ff03f940c5400ebdfd1e600f))
* Plex account avatars across the app ([84c5f13](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/84c5f132c89f658895d905c84cd3adfadfa953d9))
* **portal:** Cert/SSO sorts on Status + single-line aligned card notes ([#82](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/82)) ([9589c59](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9589c59bd9aa1ddc4e47f64e960ba024699e5e7e))
* **portal:** make the mobile dashboard modular (reorder + hide + persist) ([#89](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/89)) ([32e75b7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/32e75b7329b152f9a30147fb00f969e300479cb9))
* **portal:** mobile widget density — stacked flag + tighter chrome ([#90](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/90)) ([2c7d3c7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/2c7d3c7c246a84afbbca8d790e1d01263f33717b)), closes [#88](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/88)
* **pwa:** add manifest shortcuts and install metadata fields ([#103](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/103)) ([5520c1c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5520c1c7e4a3933b43422a72ffeaeadfeead91de))
* **pwa:** web app manifest, icon set, and minimal service worker ([#98](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/98)) ([e575fcc](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e575fccf1d7b57fcf9f71e4261971786ee921f5b))
* **qbittorrent:** version detect, stats widget + 3-way queue source toggle ([9a6d463](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9a6d463381dd3de9aff0e99bd95d77160ef73872))
* **queue:** add pagination to QueuePanel ([126b332](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/126b3322655545f2d1a6fcaf113d87faeca4b7ea))
* redesign media detail modal + fix Plex links ([#26](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/26)/[#27](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/27) follow-up) ([7d87cee](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7d87ceee3f51225ef646ac8100c8c9a30d9d9bc5))
* **request-modal:** add Overseerr deep-link button in review header ([8c35fd8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8c35fd832861410aefedc2da0f0151eeb9ba7f62))
* **request-modal:** show Overseerr link for discover picks too ([6d39556](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/6d3955656c7a243d4a28e35689f9aaf1123f287e))
* **requests:** live quality profiles, cancel/edit, enriched states and sort ([d5aaed4](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d5aaed4981c8cfb06b338b40a0b0c88016b4fc1c))
* **requests:** review notes, quality profiles and richer request details ([d13b5bf](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d13b5bf98625097dce4cc173944aff54eacf6f07))
* **requests:** surface Radarr file quality on request cards and review modal ([3e07fa1](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/3e07fa1f622c493e7aa3901bdfbdb47b128dca8a))
* self-healing iframe re-auth for embedded services ([#29](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/29)) ([76eb9d7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/76eb9d7725d0194d6283e69a7dd3255d9a753a8a))
* **services:** separate internal API URL from public host ([d9419dc](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d9419dc60078693c40a879bcf4f12ab8a78782d9))
* **services:** separate internal API URL from public host ([6348e9b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/6348e9bc6df89509bed4bb5339d09aeb8ae959c2))
* **services:** show TLS lock + SSO shield on service cards ([#71](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/71)) ([c405f9a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c405f9ab61bd596af45152fd687bf298ce0fee5d))
* **services:** Unraid version detection + self-signed TLS option ([c786b81](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c786b81c7cdb2089050782c2cc07f754876119e1))
* state-aware "open in" links across media detail surfaces ([#27](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/27)) ([7273dce](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7273dce6a89dc2ee6996ec6c7d92f0537b6e477b))
* **status:** add Beszel as a second source for host metrics ([29b7b64](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/29b7b642ad0b35ad45beb8d106e19f28304f3dc5))
* **status:** dedicated cert/SSO columns + 24h uptime on Service Health ([#66](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/66)) ([2c27299](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/2c27299204825ea2948a8f93c16ef24ebe9c7355))
* **status:** dedicated cert/SSO columns + 24h uptime on Service Health ([#66](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/66)) ([535c8d8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/535c8d8a2fe136f6fced8dde0366bc9810f927cc))
* **status:** fluid metric sparklines and width-packed card grid ([#113](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/113)) ([5040775](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5040775e13ae3172d192dc521f4dea544fb3fd77))
* **streams:** artwork-forward Now Playing detail card ([fd32edc](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/fd32edc68b1ff58a33aaa6ff845926180d532a42))
* **streams:** compact audio cards, chapters, readable rich card ([4aa3ac5](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/4aa3ac5af723176a7edd4198861d50ef8e2764ed))
* **streams:** now-playing enrichment — detailed stream metadata ([eb1ef0b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/eb1ef0bf8314079ad7034d50e4c02c1d8ca53dd1))
* **streams:** stream history tab with Tautulli data ([e061a5d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e061a5d5a66e2984c37f86d3e346770359807436))
* **traefik:** aggregator as a Traefik source + scoped node/cert/middleware enrichment ([#58](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/58)) ([5e072f9](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5e072f92935ec739a766a4d4e034e2aaef573eca))
* **traefik:** auto-detect aggregator by endpoint; sort discovered hosts ([#64](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/64)) ([eeafe47](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/eeafe47c9aa4c293741cbbf71b379c5991aa8cc1))
* **traefik:** version + connectivity probe so "Save and test" works through forward-auth ([#68](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/68)) ([122e3ef](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/122e3effb900fe62cfc8813ce5fa603e61dc1f77))
* **ui:** surface reachability + keep-alive state on rail, status & services ([#50](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/50)) ([964c790](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/964c79067916cc2eee1142bfc09a73c93462b077))
* **ui:** surface security + keep-alive signals on service cards, rail & status ([#71](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/71), [#50](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/50)) ([1f4696e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/1f4696e7543f8123c24416dc2f4857adfaaf5a66))
* **visibility:** default infra/monitor/automation services to admin-only ([21ad079](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/21ad079316918065a294c59212b59ddcff403b4a))
* **widgets:** card-filling empty placeholder for idle list widgets ([#109](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/109)) ([#112](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/112)) ([a1d5527](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a1d5527a1a6318e2d34a27dc2749947dab46b60c))
* **widgets:** functional widgets, per-tile source picking & new widgets ([#31](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/31)) ([#33](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/33)) ([315639d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/315639de039238e6cb8ad5adc407826ee05135b9))
* **widgets:** six UX improvements across dashboard widgets ([1f66298](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/1f66298d3f3302d3f39114a7cc5a2c65fe6ba30a))
* **widgets:** standardize download-client widget + add NZBGet ([#34](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/34)) ([b618291](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b6182911c41649aed133cf8af81fb2a250289efb))


### Bug Fixes

* **admin:** align Plex maintenance table columns ([#93](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/93)) ([8758d8d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/8758d8d0e1d3759d5fdcabf373031cbc3b303c4d))
* **admin:** align Services table columns and expand header sorting ([#79](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/79)) ([22b120b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/22b120b51951eef6f168cf347dc79c52dd1591a4))
* **admin:** consolidate desktop services table so it stops squeezing ([a8e057c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a8e057cd4f1cc84d9ddda1164e53e1cd41a691b9))
* **admin:** correct Plex task interval units + sortable maintenance tables ([#86](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/86)) ([60c9ff6](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/60c9ff6d63bb8bb4ea48228ea693a84ef03f4fb3))
* **admin:** icon-only actions in Plex maintenance tables, left-aligned ([#94](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/94)) ([d57ece3](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d57ece3410fb1c2a7ef6147b5cd5e6ef7e7cb4ec))
* **admin:** mark Plex key-optional so it stops warning "Not set" ([#43](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/43)) ([#44](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/44)) ([ff32b10](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ff32b10d41b935e88ce2e65d4c2aad6338c46246))
* **admin:** reflect stored forward-auth on edit + drop spurious Traefik key warning ([#69](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/69)) ([7cf8c01](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7cf8c01c4814733b5be5513ba502d4e944d75488))
* **admin:** remove spurious scrollbar from tab bar ([4a9e77e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/4a9e77ec3b44c0eed51d06b9ebad6fc0362cc46d))
* **admin:** vertically align the Keep toggle with the Active toggle ([#81](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/81)) ([91bdb6f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/91bdb6f27955062d21d8489cd9f3d6684bf6c46a))
* **authentik:** real connection test + forward-auth outpost correlation ([#55](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/55)) ([b430a89](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b430a894e9cedae6d49d03faa3a888bff14bbaa3))
* **coming-soon:** show cover art for sonarr/radarr upcoming items ([3a2bb70](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/3a2bb70295f32c3782c9f612806c49b8e6ac8b74))
* **deps:** bump esbuild override to &gt;=0.28.1 (GHSA-g7r4-m6w7-qqqr) ([#54](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/54)) ([f291847](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f291847309b889cde470ea499708bb2940cee88f))
* **discover:** move status badge into meta row in InfoStep ([c8471a5](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c8471a55f1d874de0a991e50f1b16ba802a0a127))
* **gatus:** use real 30-day uptime endpoint, not the recent results window ([#56](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/56)) ([5d1b28d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5d1b28d3a368356e5212bfa5cb6b7241ea5f7869))
* **grid:** gate tile transitions on editing to kill load animation ([4132bbe](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/4132bbe29e323c278f817d9d6c0cbe8fe2548a26))
* **grid:** prevent widget width animation on initial load; add sortable tables and requester filter ([f1d3247](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f1d324742fffb859ca35c52139ef658315a06ca3))
* **grid:** suppress tile transitions until after first measured render ([d983318](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d9833187d9ddd45077d0b0e1b47139f65fc6a966))
* **home:** coerce window setting string to number in upcoming render ([9887463](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/98874632e6c23e396c4efa67e42d904847f8a8b7))
* **home:** fix UpcomingPanel count display and coerce limit to number ([0ea734d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/0ea734d5589b6d9f500198875974d32681af7915))
* **home:** guard request queue view to admins only; correct Auto hints ([32b231b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/32b231b730165f4bfca520568495555410f0733a))
* **home:** seed CardSettingsModal draft from spec default when no stored value ([02182bc](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/02182bc4a304cca4d8dcb5783ad4ae71fa64fb7c))
* **icons:** fall back to PNG/WEBP when a dashboard-icon has no SVG ([e1ee41e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e1ee41efa3623db57cfd4f9db7e65300273ea5b9))
* **leaderboard:** extend top-media scrollbar to full panel width ([b86d4cb](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b86d4cb47f4bc8dec8b9472c2ad45c68386027a6))
* **leaderboard:** move scrollbar to bottom of Most Active panel ([a59d2aa](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/a59d2aa06382d3666f3ffec84404eed03e02bc19))
* **mobile:** make 'Manage Services & Settings' link functional ([07729bb](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/07729bba1691d6be4ed0ea14c20b390b7c96e5a2))
* **mobile:** remove doubled safe-area, fix SSR default, clarify shell CSS ([47d9fd5](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/47d9fd595c548d7c6777993e5cca015a5c069962))
* **mobile:** seed shell from User-Agent to stop desktop-UI flash on PWA ([#108](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/108)) ([7bf56d7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7bf56d7b9b10ae9d6019f718efc2f92c5088a48f))
* **mobile:** size stacked widgets to content instead of reserving desktop height ([#110](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/110)) ([#111](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/111)) ([b432c98](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b432c9888a0ae5334effe6e4a3acf09c98c7b426))
* **mobile:** stop dashboard widgets overlapping on the single-column stack ([#88](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/88)) ([#107](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/107)) ([4d5ece8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/4d5ece8627d37b7695465e8e62f354f4e1f854fe))
* **nzbget:** show in queue toggle and work without credentials ([5a8d444](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5a8d4448f8f9cc583ff9738e9e59abbbd6ffde3c))
* **overseerr:** live-fetch version in snapshot so it self-heals ([b9241ae](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b9241ae4a1fdd9e459a8cd5d73dbbcd618a09f51))
* **panels:** cap MyRequestsPanel home preview to 5 items ([b7bcfc2](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b7bcfc29f195dc45a869f811d8da0539d2cce0a2))
* pin artwork proxy upstream origin to close SSRF alert ([9fb2f54](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9fb2f5468c782f9155bde892b978d052751ba90b))
* pin artwork proxy upstream origin to close SSRF alert ([653378f](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/653378fe211b0c4bf4dc3cef0d4623dca507de5b))
* pin artwork upstream by hostname so CodeQL recognizes the SSRF barrier ([ba85c6b](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ba85c6b283773a37db94117df70b6a151759f8bc))
* **portal:** round uptime percentage to 2 decimals ([#92](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/92)) ([7b83e71](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7b83e71a6daa345fa9d2271b11961113e924b34f)), closes [#91](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/91)
* **qbittorrent:** handle QBT_SID_&lt;port&gt; cookie name in qBittorrent 5.x ([ca6c7d4](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/ca6c7d43621844b90a6810d68743cdb7967c2413))
* **rail:** pin bottom controls, scroll the pinned services list ([c90646a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c90646abde20d9ed227a799756c087f6468fce1e))
* **request-modal:** align title with top of cover art ([c9d0ef4](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c9d0ef4b13c4195dd683950d724e1c785640c8d8))
* **request-modal:** move review synopsis next to the cover ([bf6aa14](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/bf6aa140f545cb89328f1d019f57ca57780c801e))
* **requests:** crash when pressing + due to live quality profile ID mismatch ([e723c5e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e723c5ed0540338c620e56df0d3f4be13577fa1f))
* **requests:** increase service-proxy timeout to 20s, stale-action reload, Profile N fallback ([bd0f987](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/bd0f987a97f013e490a3b10359b1af4f300be111))
* **requests:** pre-fetch quality profiles, fix per-type lookup, hide actions on non-pending ([22c055c](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/22c055c5ef3ece97a7251e619fff79f5821a294f))
* **requests:** reflect real Overseerr outcome (approved vs pending vs failed) ([6151336](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/61513368d54ce191c2994c7a7bd4d5cc0e261873))
* **requests:** resolve all quality profiles via direct *arr API, fix space, widen search timeout ([50fe207](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/50fe207dd2bd9583700bdbab056af3c5f118604c))
* **requests:** resolve quality profile names from Overseerr settings (no *arr ping) ([9da95e0](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9da95e0ee041c9e89d875740c53719a5ef72f522))
* **requests:** show quality profile for requests created via AERIE ([4eb8659](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/4eb86597a622ac4b176539fe289f2371603a4c46))
* resolve code scanning alerts and dependabot vulnerabilities ([#21](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/21)) ([4b7a6f9](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/4b7a6f972d0861b69266f48750d572854eda9793))
* security hardening, rate limiting, cache eviction, and clients refactor ([#115](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/115)) ([06aa900](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/06aa900ea5ffc94137f396bc1748e23d8cf09132))
* **security:** apply security headers to all responses including /login ([#117](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/117)) ([b4b1fc4](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b4b1fc486ee92345558d22537861d4faa75e10b5))
* snapshot member filtering (allowlist), mount perf, abort controller, lint cleanup ([#116](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/116)) ([0dffba0](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/0dffba0dc3415e9f92942c9ec71eee9c434032b9))
* **streams:** surface Now Playing in desktop rail + add back button ([f7cc3d2](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f7cc3d2540bac11984c6080d0b5a96115a13758e))
* **streams:** track StreamDetail.tsx + dedup empty-state title ([7cd0115](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/7cd01154b2f56fdcaa39211964638a02baae5d20))
* **test:** install in-memory Storage so jsdom tests pass on Node 22+ ([#99](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/99)) ([5182a42](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5182a4269ed041b31a5646edc1ee8a82cb74e6e7))
* **theme:** persist last-used theme on login screen ([e05cb27](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e05cb27c0d6bd0c47d24234d3940e0d003bbaa42))
* **traefik:** identify sources by logo/id/name so the icon is fully cosmetic ([#65](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/65)) ([f10e880](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f10e8802e4509b7f14d2e68ad88ce845cf718dc3))
* **ui:** rail account menu + request-card badge layout ([#30](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/30)) ([b1ca1ec](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b1ca1ec2b83851eeed6822ce4c2e7eaa0ddf4b22))
* v1.0.0 pre-release security and correctness fixes ([#114](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/114)) ([f6c3305](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f6c3305d1b5d3d2e62259d4ad15dd3ee54e44787))
* **version:** improve version detection for NZBHydra2, Wizarr, Plex, Gatus, Beszel ([309d4aa](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/309d4aabd466d8da3f44b85245253cf2d1d14afb))
* **widgets:** Agregarr shows real collection count + next-sync time ([0d55a71](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/0d55a7158f4813f62c7aa7266ab0862f0b2a10f4))
* **widgets:** Coming Soon defaults to 1 poster row ([b9278c7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/b9278c7a6b738b999d6d6d55c5875c643bfdf3ba))
* **widgets:** top-align poster grid rows so covers share the same baseline ([d34e36a](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/d34e36a986107561d96ad2da7b544f98801db601))
* **widgets:** tweak default sizes for Agregarr and Bazarr tiles ([e0d3a03](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/e0d3a03beca831b17722d3eda38330770f74d12b))
* **widgets:** tweak default tile sizes for NZBHydra2 and Indexers ([169dd4d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/169dd4dd55c14f13005c0889af0d16b968822603))


### Performance Improvements

* **artwork:** cache posters/backdrops hard in the browser ([47385fb](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/47385fb5cb319505762ea0eba1bc0803f8c76515))
* **shell:** non-blocking portal render + remove ineffective warm-up ([5dbd72d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/5dbd72de3738b7c5558f46d21fd999c085d5c750))
* **snapshot:** batch per-poll secret reads into one pass ([6bcc664](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/6bcc664d85245abb83dba27b1b250444b73dc6fb))
* **snapshot:** stop cold Overseerr from blocking the dashboard load ([c7e8dda](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c7e8ddad4027729ccce13730717979ec2456048e))
* **startup:** prime the snapshot cache on server start ([eafca4d](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/eafca4d94c021b3a4250c875521c0cca54c414ef))


### Documentation

* clarify AERIE_ADMIN_GROUP accepts any IdP group name ([c7d7664](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/c7d7664d7ff112794ba26800765b006e9280e813))
* clean up README, CLAUDE.md, and remove design bundle ([f3578be](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f3578be2470b0b2a3ce1943eeb335b8ab85985a6))
* correct snapshot polling interval, missing clients, and Prometheus/Beszel notes ([05ca714](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/05ca714a1df8f3d6ac04eff0bca983cfac36ff33))
* **embedding:** document split-horizon internal router option ([397aee7](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/397aee7bf2c313c41b3a9f36af7a872a49549692))
* per-service integration guides + untrack docs/superpowers ([637ce1e](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/637ce1e637a32409be59a741cac48b5b041f86e0))
* record branch→gates→commit→push→PR as the standard working mode ([#87](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/87)) ([68a2984](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/68a298418c50b3325754aa225a2d6433175e80ca))
* rename OIDC.md → AUTH.md, drop stale migration section ([f70bfd8](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/f70bfd8059ad6199434932671769fab31e80d514))
* sanitize host URL in CLAUDE.md; document edge-image deploy flow ([9965945](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/9965945845d53a150dbd8718dd9521dd29ae44d8))
* **v1:** add SECURITY.md, CONTRIBUTING.md, and operations runbook ([#119](https://github.com/s3ntin3l8/aerie-media-dashboard/issues/119)) ([099c494](https://github.com/s3ntin3l8/aerie-media-dashboard/commit/099c4945db11a199fb240386ec1e317f79371479))
