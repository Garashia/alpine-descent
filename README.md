# ALPINE DESCENT — Mt. Garashia 5,600 m Open World

[Play online](https://garashia.github.io/alpine-descent/)

An open-world Three.js alpine freeride skiing simulation spanning an irregular **5,600 m** mountain massif (~15 km average radius, **11.1–19.5 km** asymmetric perimeter, zero circular symmetry). Slalom gates and linear course boundaries have been removed — the entire mountain is skiable from summit to valley.

## Highlights

- **Irregular 5,600 m Alpine Massif**: Domain-warped ridges, secondary peaks, glacial valleys/cirques, high blue-ice faces, deep powder bowls, natural halfpipe canyon, frozen irregular lake, and timberline forests extending from ~1,367 m base village to the 5,600 m summit.
- **Seamless 9-Tier Nested Clipmap Terrain**: Renders ~53 km of horizon with 4 m near-field precision, T-junction-free edge stitching, analytical normals, and dynamically streamed pine forests/boulders.
- **Enterable 3D Caves & 15 Landmarks / Easter Eggs**:
  - **Azure Ice Through-Cave (`青氷の貫通洞窟`)**: ~450 m curved ski-through glacier tunnel with cyan crystals and hanging icicles.
  - **Crystal Sanctuary Cave (`水晶の隠し洞窟`)**: Secret dead-end cavern holding a hidden Golden Skis reward.
  - **Cloud-Sea Hot Spring (`雲海の秘湯`)**, **Crimson Torii Shrine (`紅の雪中鳥居と社`)**, **Obsidian Monolith (`黒曜石のモノリス`)**, **Crashed UFO (`墜落した円盤`)**, **Abandoned Weather Radar (`旧気象レーダー廃墟`)**, **Glacier Stone Arch (`天然の氷石アーチ`)**, **Natural Halfpipe Canyon (`天然ハーフパイプ氷峡`)**, **Giant Snowman Trio (`巨大雪だるま三兄弟`)** with Yeti footprints leading toward the Crystal Cave, **Abandoned Cabin (`雪の廃キャビン`)**, **Frozen Mirror Lake (`凍結した鏡湖`)**, **Stratospheric Weather Probe (`成層圏観測プローブ`)**, **Summit Peak (`主峰・ガラシア頂`)**, and **Base Village & Parking (`山麓ビレッジ・駐車場`)**.
- **Two-Stage Gondola Network**: Base Village (1,367 m) ↔ Mid-Mountain Hub (2,782 m) ↔ Summit Station (~5,397 m).
- **Dynamic Atmosphere**: Altitude-responsive fog, drifting cloud sea (~2,040 m), soft snowfall/powder spray, and 3 lighting modes (Noon / Golden Hour Alpenglow / Twilight Aurora).
- **Interactive Topographic Map (`M`)**: Shaded-relief contour map of the entire mountain massif with click-to-drop-in anywhere and landmark fast travel.

## Controls

- `A / D` or `← / →`: carve & edge (turn in walk mode)
- `W / ↑`: tuck / push forward
- `S / ↓`: brake / walk backward
- `Space`: jump
- `X`: toggle walk / skiing at low speed
- `E`: board / exit gondola near a station (premature exit drops you in transit)
- `G`: drop equipment inside the gondola
- `F`: cycle gondola speed (`×1` / `×8` / `×24`)
- `C`: switch camera (`3RD` / `1ST` / `WIDE`)
- `L`: cycle lighting (`昼` / `夕方・モルゲンロート` / `薄暮・オーロラ`)
- `M`: open/close full-screen topographic map & drop-in selector
- `R`: return to the summit
- `Esc`: pause

## Local Preview

```bash
python3 -m http.server 8000
```

Requires WebGL and an internet connection to load Three.js (`0.160.1`) from CDN.
