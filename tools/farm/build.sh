#!/bin/sh
# Rebuilds everything under assets/farm from its sources. Run from the project's root:
#   sh tools/farm/build.sh <download directory>
# The download directory gets one sub-directory per polyhaven.com asset (all CC0).
set -e
DL="${1:?give a directory for the downloads}"
IDS="weathered_plank_siding weathered_planks brown_planks_03 brown_planks_09 clay_roof_tiles_03 painted_plaster_wall medieval_blocks_03 rustic_stone_wall cobblestone_floor_13 concrete_floor_02 asbestos_sheet_02 reed_roof_04 bark_brown_02 brown_mud_03"
# 1. the scans: colour as JPEG, normal and roughness/occlusion as PNG, 1k
python3 -I tools/farm/fetch.py "$DL" 1k jpg Diffuse $IDS
python3 -I tools/farm/fetch.py "$DL" 1k png nor_gl,arm $IDS
# 2. the texture layers the farm's materials read (assets/farm/<name>_c.jpg, <name>_n.jpg, surfaces.json)
python3 -I tools/farm/build-textures.py "$DL" assets/farm
# 3. how much sky every place in the yard sees (assets/farm/occlusion.png, occlusion.json);
#    run this again whenever the buildings change
node tools/farm/bake-occlusion.mjs
# to try the layout without a browser: node tools/farm/lay.mjs [house|barn|granary|shed|yard|roadside]
