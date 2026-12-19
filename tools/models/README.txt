Scripts that turned the downloaded controller models into Padshift's
app/src/renderer/controllers/3d/*.glb files (Blender 5 Python API, "bpy" package).

Model contract: width 2, centred, front facing the player.
Part names: part_south/east/west/north/up/down/left/right/back/start/guide/misc1/
touchpad/lightbar. Hinges: empty part_lt/rt/lb/rb with child part_xx_mesh.
Stick pivots: empty part_ls/rs with child ls_cap/rs_cap.
Glow skins: thin meshes with material "hl" over painted buttons (overlay.py),
invisible until the button is pressed.

norm.py      import + clear animation + axis fix + normalise to width 2
overlay.py   builds the glow skins by projecting a 2D shape onto the surface
build_*.py   one per controller (ps3, ps5, x1 = Xbox One, 360, sp = Switch Pro)
convert.py   PS4 (with map-ps4.json); fit.py: Xbox Series
pose.py      test renders with chosen buttons pressed
