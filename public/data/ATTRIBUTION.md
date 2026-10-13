# HYG v4.1 星表

`stars.json` derives from the HYG Database v4.1, compiled by David Nash / Astronexus, combining Hipparcos, Yale Bright Star, and Gliese catalogue data.

- Source: https://github.com/astronexus/HYG-Database
- Original file: https://raw.githubusercontent.com/astronexus/HYG-Database/main/hyg/CURRENT/hygdata_v41.csv
- Upstream license: https://github.com/astronexus/HYG-Database/blob/main/hyg/CURRENT/LICENSE
- License of this adapted dataset: Creative Commons Attribution-ShareAlike 4.0 International, https://creativecommons.org/licenses/by-sa/4.0/
- Retrieved: 2026-10-13.
- Original CSV SHA-256: `d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd`.
- Adaptation: filter to entries with a Hipparcos identifier and visual magnitude ≤ 6.5; retain HIP, proper name, J2000 RA (hours), declination (degrees), magnitude, constellation, Bayer/Flamsteed designations, and B−V color index. Missing color indices receive a display-only fallback of 0.6. 8,870 entries remain. Coordinates are not randomly generated and proper motion is not applied.

Redistribution and further adaptation of this dataset must preserve attribution, identify changes, and use CC BY-SA 4.0. The original download is retained only in the ignored local development directory; the shipped dataset is this filtered JSON.

## All-sky constellation figures

`constellations.json` contains the 88 modern constellation line figures from the Stellarium team's Modern sky culture.

- Source: https://github.com/Stellarium/stellarium/blob/master/skycultures/modern/index.json
- License declaration: https://github.com/Stellarium/stellarium/blob/master/skycultures/modern/description.md#license
- Source and adapted data license: CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/
- Retrieved: 2026-10-13.
- Original JSON SHA-256: `1f2f5ffd6c9e25a7d0dcfdbf1f756e2db03dd3b8ed4ec016a2839b09f6b0fe1e`.
- Adaptation: retain constellation identifiers, names, and HIP polylines only; omit illustrations, boundaries and asterisms. Chinese display labels are supplied by this project.
- Add two HYG v4.1 coordinates (HIP 30665 at magnitude 6.60 and HIP 33165 at magnitude 6.65) needed as line anchors, because these lie just beyond the main catalogue's magnitude cutoff. They retain their real coordinates and magnitudes. Their display color index uses a neutral fallback. The viewer therefore renders 8,872 stars in total.

The line figures are cultural drawing conventions, not IAU constellation boundaries.
