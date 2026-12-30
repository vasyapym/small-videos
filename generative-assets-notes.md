# Generative asset notes

Photo → stylised character/asset kit, one worked instance 2026-12-31 on the family film «Тот же кадр» (round 2): real family photo 827×619 → painted layered 1080×1920 RGBA kit. Full task report with task-specific measurements stays in that task's `assets/ASSET-REPORT.md`.

## Where this comes from (read first)
- **Task context:** a private family New Year 2027 greeting, 22 s vertical mobile film built in Bloodshot (`bloodshot-notes.md`), starting on a real 4:3 family photo and turning it into a painted animated scene with four characters, then a side-by-side old/new print ending. It needed a single pixel-locked 1080×1920 asset kit (room/table plates, per-person pose layers, felt-wall ending) and an owner-approved likeness proof before code design.
- **Provenance:** the `ASSET-REPORT.md`, raw generations and `_work/*.py` scripts came from the Claude Opus 5.6-high asset sub-agent. The **Recipe** below is the orchestrator's distillation/generalization of what that task did and verified — not Opus's verbatim advice and not a universal law. The "Cost" facts come from the image-model catalog; the rest is one case.
- **How to read it:** a starting checklist for photo-anchored layered asset kits; adapt to the job (a one-image still, 3D, or a scene without people may take a different route). Verify any API/model claim before relying on it.
- **Keeping it current:** every new generative-asset task appends one dated line under Instances (date · model(s)/tool · task · result and owner verdict · what it confirmed or changed) and fixes the Recipe/Cost tables in place when a case contradicts or extends them — append findings, fix wrong notes in place (same rule as `technology-notes.md`).

## Instances
- 2026-12-31 · Nano Banana 3 high (`opencode/gemini-nano-banana-3#high`) + Python keying + Apple Vision · «Тот же кадр» 22 s vertical family film, 1080×1920 layered kit (room, table, 4 characters × poses, felt wall, clothespin) from one 827×619 photo · owner approved likeness on first kit ("yeah do code design") · established the Recipe above; no model comparison (GPT Image 2.5 / Seedream 5.5 requests dropped).

## Tools that worked
- **Painting:** the image-generation tool with reference-image input — **Nano Banana 3 high** (`opencode/gemini-nano-banana-3#high`) for all painted layers. GPT Image 2.5 and Seedream 5.5 were each tried once; both connections dropped, so there is no model comparison yet.
- **Cut-outs / compositing:** Python 3.11 (OpenCV, SciPy, Pillow) — flat chroma-background keying, edge decontamination, colour bleed under transparent pixels, registration, compositing.
- **Checks:** macOS Apple Vision through a small Swift script (`VNDetectFaceLandmarksRequest` face boxes/landmarks, `VNGeneratePersonInstanceMaskRequest` / `VNGenerateForegroundInstanceMaskRequest` masks, `VNRecognizeTextRequest` OCR).
- **Output:** RGBA8 PNG layers on one 1080×1920 coordinate grid, `manifest.json` (photo rect, layer order, face boxes/head centres/pivots, anchor points), `likeness_proof.png` contact sheet.

## Cost — image/video generation is paid
- Image (and video) generation runs through the **`opencode`** provider image models — billed separately from the opencode-go text subscription. The model catalog (`tools.opencode.models` with `type: "image"` / `"video"`) lists per-model input/output prices; actual spend shows in the owner's OpenCode billing, not in the session.
- Catalog on 2026-12-31 (image, input/output units as listed): `opencode/gemini-nano-banana-3` (variants minimal/medium/high) 1.5 / 7.5 — used for the film above at `#high`; `opencode/minimax-h3-image` 2.3 / 3.8; `opencode/gpt-image-2.5-sunburst` 8 / 30. `muse-image-2.0`, `seedream-5.5`, `grok-imagine-image-2.0` list no price — do not assume free.
- Rules: before a generation run, check the listed price and get the owner's go-ahead when it is not trivial; reuse the raw generations saved in `_work/` and composite locally instead of regenerating when possible; experiments with unlisted-price models still count as a spend — say which model and how many calls you plan.

## Recipe (distilled from that one task — adapt, not a rule)
1. Fix the photo's exact placement rect on the output canvas (`photo_rect`) before generating anything.
2. Generate the hero full-scene paint-over with the real photo as reference (composition, poses, clothes, faces preserved; no text). Judge likeness on face crops before spending on the layer kit.
3. Paint each character/pose as a layer on a flat chroma background (green/blue) and key it in Python. Reuse the calm body pixels below the collar for glance/pose variants so cross-fades do not shimmer. Add an extra hand/arm layer if an occluded limb must draw above another character.
4. Rebuild all layers from saved generations (Python scripts in `_work/`); run gates: 1080×1920 RGBA, clean alpha, registration delta vs the photo (photo rect, face boxes), OCR finds no text — then eyeball every generated layer (OCR missed one early label).
5. Emit `manifest.json` with measured head/face boxes and pivots checked visually; emit `likeness_proof.png` (real photo / painted calm / painted final + zoomed faces) and get the owner's sign-off before code design.
6. Likeness fallback: photo-anchored light paint-over directly on the photo; if still weak, stop and ask the owner before design (do not silently switch concept).

## Gotchas
- Generated poses drift: record each character's head/body registration in `manifest.json` (one film: a head moved ~28 px between child and teen layers; the mid layer had both arms down while the teen raised one — fade the hand in late).
- Additions creep into the painting (fairy lights, spruce sprig, patterned runner, extra fruit) — decide whether they are harmless or regenerate.
- Do not paint text into any asset; typography belongs to the film code.
- Personal photos and generated assets stay in the task folder / `out/`; never commit them to the public `small-videos` repo unless the owner asks.
- The image tool returns a still, not a rig/animation; the film code animates layers (see `bloodshot-notes.md` for image layers/LayerTransform/shaders).
