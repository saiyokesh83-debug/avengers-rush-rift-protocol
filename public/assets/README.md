# Character GLB/GLTF Assets

Place your rigged PBR `.glb` character models inside this folder (`public/assets/`) using the exact filenames below. The game automatically checks for each file at runtime, loads it via `GLTFLoader` + `AnimationMixer`, and replaces the temporary procedural fallback model without requiring any gameplay code changes.

## Expected Filenames

- `iron-man.glb`
- `thor.glb`
- `captain-america.glb`
- `loki.glb`
- `ultron.glb`
- `thanos.glb`
- `doctor-doom.glb`
- `vision.glb`

## Animation Clips (Embedded or Separate Files)

The animation controller automatically maps clips by case-insensitive substring matching for:

- `idle` (`idle`, `stand`, `breath`, `rest`)
- `run` (`run`, `sprint`, `jog`, `walk`, `move`, `fly`)
- `attack` (`attack`, `jab`, `punch1`, `slash1`, `strike1`, `light`)
- `attack2` (`attack2`, `combo2`, `cross`, `hook`, `backhand`, `slash2`)
- `kick` (`kick`, `combo3`, `finisher`, `spin`, `roundhouse`, `uppercut`)
- `heavy` (`heavy`, `slam`, `bash`, `smash`, `charge`, `power`)
- `block` (`block`, `guard`, `shield`, `defend`)
- `parry` (`parry`, `deflect`, `counter`, `rip`)
- `dodge` (`dodge`, `roll`, `dash`, `evade`)
- `special` (`special`, `cast`, `skill`, `ability`, `ultimate`, `beam`)
- `hit` (`hit`, `hurt`, `damage`, `impact`, `stagger`)
- `defeat` (`defeat`, `die`, `death`, `fall`, `ko`)

To supply separate compatible animation files per character, add their paths under `animationFiles` inside `src/game/models/characterAssets.ts`.

## PBR Recommendations

- Export as binary `.glb` with embedded textures (Base Color sRGB, Roughness/Metallic/AO linear, Normal map linear).
- Characters are automatically grounded to `y = 0` and scaled to each hero/boss `targetHeight` and `scale` configured in `src/game/models/characterAssets.ts`.
