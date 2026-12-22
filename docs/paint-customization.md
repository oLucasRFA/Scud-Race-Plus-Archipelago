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

## Rendering approach

The desktop client tags only the two most frequent eligible body materials.
Primary is the dominant material. Secondary is the most frequent separate
chromatic body material, avoiding neutral trim as a secondary paint candidate.
The target RGB is packed into the unused upper 24 bits of the Model 3 micro
texture field; the game's low byte remains unchanged.

The fragment shader uses a texture mask for textured materials. Neutral
mid-tone texels receive the selected paint and retain their luminance.
Saturated, near-white and near-black texels remain untouched. Opaque
untextured body panels use the selected paint directly. Luminous, alpha-tested
and texture-alpha materials are excluded in both paths. This preserves the
visual information for most decals, lights and trim that share a body mesh.
It should still be verified in-game against the complete vehicle and all
camera angles.
