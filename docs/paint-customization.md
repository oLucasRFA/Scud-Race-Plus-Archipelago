# GT factory paint references

These HEX values are editable starting points inferred from screenshots of the
four selectable GT cars in Scud Race Plus. They are not official Sega palette
values. The original in-game liveries remain the factory default until a local
override is chosen.

| Car | Primary | Secondary | Reference |
|---|---|---|---|
| Porsche 911 GT2 #22 Elf Haberthur Racing | Yellow `#FFD330` | Red `#C92F35` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/187.jpg) |
| Ferrari F40 GTE #27 Ennea/Igol | Yellow `#F5DC20` | Blue `#183F8A` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/185.jpg) |
| Dodge Viper GTS-R #32 Viper Team Oreca | White `#F2F0E9` | Blue `#2861A8` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/191.jpg) |
| McLaren F1 GTR #2 Gulf Racing | Blue `#174778` | Orange `#F07828` | [IGCD gameplay screenshot](https://www.igcd.net/images/290/186.jpg) |

## How the client identifies paint

The two paint areas often have the same white vertex tint. Their factory
colors come from adjacent 128 × 128 reflection maps. The table gives the
packed texture words observed with the pinned renderer and a local
Scud Race Plus ROM. The Ferrari stores its yellow primary in the second slot.

| Car | Selection primary | Selection secondary | Race primary | Race secondary |
|---|---|---|---|---|
| Porsche 911 GT2 | `0x4800400` | `0x4800480` | `0x4a00400` | `0x4a00480` |
| Ferrari F40 | `0x4800680` | `0x4800600` | `0x4a00480` | `0x4a00400` |
| Dodge Viper GTS-R | `0x4880400` | `0x4880480` | `0x4a00400` | `0x4a00480` |
| McLaren F1 GTR | `0x4880600` | `0x4880680` | `0x4a00400` | `0x4a00480` |

During selection the texture pair identifies the model. During the race
the player uses a shared pair, so the client reads the active GT car from
RAM. The studio preview uses the same mapping as selection.

The client tags only opaque, textured, specular body triangles in a copy
of the CPU vertex stream. It packs RGB into the upper 24 bits of the
micro-texture field and preserves the low byte. The shader replaces the
factory hue while retaining reflection brightness, highlights and scene
lighting. Static geometry, the third reflection map (glass) and protected
materials such as lights keep their original appearance. With no override
the renderer uploads the original data.

## Selection thumbnails

The four pictures are part of the game's 496 × 384 front layer. During car
selection and confirmation the compose shader reads that layer in HUD
coordinates. It uses a mask around the body panels and the factory colors
to separate the two paint areas. It reads the original card border to keep
the game's highlighting and dimming. The mask is specific to the pinned
game layout. The 2D pictures retain their own shading, so small details
may differ from the 3D models.

The studio supplies both paint overrides for every card in display order
(Porsche, Ferrari, Viper, McLaren). Each channel keeps the original pixels
until the player chooses a color. The same shader runs with CPU and GPU tile
generation. No ROM images are bundled with the client.

## Checking both colors with a local ROM

Run `npm run test:paint` from `client` to check the mapping with synthetic
vertices. Then use a local ROM ZIP to verify the rendered result. Keep
the ROM out of the repository and CI artifacts.

1. Start Single Player, insert a credit and choose a course. Highlight each
   GT car long enough for its 3D model to rotate.
2. Open **Settings → Experimental → GT paint studio**. Choose **Factory
   paint** and compare the two factory areas with the table above.
3. Apply magenta (`#FF00FF`) to primary only. Reset and apply green
   (`#00FF00`) to secondary only. Each change should affect a different
   area. Apply both and compare the thumbnail, rotating model and studio
   preview. Move the cursor across all four cars and check the highlighted
   and dimmed pictures. The names, frames and backgrounds should stay intact.
4. Confirm the car and transmission. Compare the paint during the opening
   camera sequence and while driving. Check that the windows, sponsor
   logos, lamps and other cars retain their original appearance.
5. Repeat for all four GT cars. Restart with saved paint and try **Factory
   paint** on one car. Only that thumbnail and its 3D paint should reset.

## Save and share a paint job

In **Experimental → GT paint studio**, choose a car and one of its five local
preset slots. **Save preset** replaces the selected slot. **Load** applies
the saved colors, finish, wheels and race number. **Delete** frees that slot and keeps the current paint.
Use **Copy code** to share a livery. Paste it in **Paint code** and select
**Apply code** to switch to its car and apply the design. For example,
`SRP1-0-FFD330-STOCK` sets the Porsche primary to yellow and restores the
factory secondary. No login, seed, unlock or ROM data is part of the code.

## Team garage

Connect to a slot and open **Items → Team garage**. Select a vehicle in the
GT paint studio first. **Share selected car** sends one code for that vehicle
to the team's Archipelago DataStorage key. A new share replaces the slot's
previous design for that car. **Unshare selected car** removes the entry.
Use **Refresh** on another device or team slot, select a design and press
**Apply to my car**. This changes only the local paint. Save your existing
colors to a preset first if you want to keep them.

Publishing is optional. The team selector is a convenience filter. Anyone
with access to the room's DataStorage may see or modify codes. No files,
account details or ROM data are part of a design.

## Paint finish

Select **Standard**, **Matte** or **Metallic** in the studio. Finish changes
the shading of custom colors on the 3D preview, selector model and race car.
Matte softens reflections. Metallic increases contrast and highlights. Stock
panels, decals and the flat selection cards keep their original shading.
Presets and share codes carry the finish with the colors. Old codes load as
Standard. **Factory paint** clears the finish and both color overrides.

## Wheel color

Select **Wheel color** in the GT paint studio to tint the rims independently.
**Factory wheels** clears just that color. **Factory paint** clears all overrides.
Presets and share codes store the optional rim color. Earlier codes restore stock wheels.
The 3D selector and race renderer verify all four axle positions before applying
the color. Only the rim textures on the selected GT receive the override. Tyres
and the flat selection cards keep their original appearance.

## Race numbers

In **Experimental → GT paint studio**, enter **00** through **99** in
**Race number**. A single digit gains a leading zero when you leave the
field. Clear the field to restore the car's original number and keep your
other changes. **Factory paint** resets the whole design for that car.

The studio, 3D selector and race use the car's existing number plates.
Rotate the preview to see the door. The chase camera can hide the plates.
The flat selection cards still show the original markings.

Presets and the team garage share the number with the rest of the design.
For example, `SRP1-0-STOCK-STOCK-N07` gives the Porsche number 07 with
factory paint and wheels. Codes without the number suffix restore the
original race number.

## Back up your designs

Use **Settings backup → Export backup** to keep the saved paint colors,
finish, wheel color, race number and up to five presets per car.
**Import backup** applies the saved settings immediately. Import only
updates fields present in the file, so older backups leave newer options
untouched. An invalid number or a preset for the wrong car cancels the import.
