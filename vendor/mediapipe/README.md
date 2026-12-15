# MediaPipe Tasks Vision — локальная копия

Версия: `@mediapipe/tasks-vision@0.10.14` (зафиксирована, не обновлять без проверки).
Назначение: офлайн-работа распознавания позы без обращения к внешним CDN.

## Состав и источники

| Файл | Источник | SHA-256 |
|---|---|---|
| `vision_bundle.mjs` | `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs` | `e77f281f9619150d937023c355bae170e9120e3b9e43f1e23a2a7bee07197669` |
| `wasm/vision_wasm_internal.js` | `.../wasm/vision_wasm_internal.js` | `9440cf0cc0cea21800e31581ec32aeedcc5fbf9df4509796bbc7d3f99e52ab9c` |
| `wasm/vision_wasm_internal.wasm` | `.../wasm/vision_wasm_internal.wasm` | `f82a8e6c05e08a44cc9f9e7ec5f845935bcbb1b1500ebe8c2f4812fb4e2917dc` |
| `wasm/vision_wasm_nosimd_internal.js` | `.../wasm/vision_wasm_nosimd_internal.js` | `abe9b6fbeaf86fcb53a5edce3926c82ccb0619e18fed4d9d9ce561ee7f55e054` |
| `wasm/vision_wasm_nosimd_internal.wasm` | `.../wasm/vision_wasm_nosimd_internal.wasm` | `38b61feab2fd7934e05cbe9f68baa308978a5e3b7f85c1913bb8ae89b8ef8b97` |
| `pose_landmarker_lite.task` | `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task` | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |

Файлы `vision_bundle.mjs` и `wasm/*` побайтно сверены с npm-пакетом `@mediapipe/tasks-vision@0.10.14`
(интегрити npm-реестра `sha512-vOifgZhkndgybdvoRITzRkIueWWSiCKuE...`).

## Лицензии

- MediaPipe Tasks Vision — Apache License 2.0, текст в `LICENSE`.
- Модель Pose Landmarker — Google; условия лицензии проверяются перед пилотом (см. экран
  «О прототипе, источниках и правах»).

## Эксплуатация

- Приложение должно раздаваться по HTTP(S): ES-модули не загружаются со схемы `file://`.
  На Windows для этого есть `start.bat` в корне (локальный сервер `tools/serve.ps1`, адрес http://localhost:8080).
  Если открыть `index.html` двойным щелчком, камера включится без меток на теле и без автосчёта — приложение об этом предупреждает.
- Внешние CDN (jsDelivr, storage.googleapis.com) для камеры больше не нужны.
- wasm-загрузчик подключается как `<script src>`, поэтому относительный путь
  `./vendor/mediapipe/wasm` резолвится от `index.html` — папка `vendor/` должна лежать рядом с ним.
