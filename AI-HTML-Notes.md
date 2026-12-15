# HTML Files Created By AI

## magnetic-field-simulator.html

Created by Claude Opus 5.5 (Max) on 2026-11-04 based on this prompt:

```markdown
Create a magnetic field simulator using plain HTML, CSS, and JavaScript.

Features:

- A bar magnet in the centre. The user can choose how magnetic flux lines are indicated:
  - Using fine dense iron ore powder.
  - Using plain densely packed lines.
- The earth's magnetic field and its resultant effect on the magnet's flux are also indicated. Magnetic null points will be displayed when in line mode.
- A compass that can be placed anywhere and will align itself based on either the magnet's field or the earth's field depending on which one is stronger at its location. It can also indicate the magnetic null points.
- Strength of the magnet, density of iron ore/flex lines, size of compass, etc. can be customised.
- A light/dark mode toggle which can persist over reloads and defaults to system preference.
- A "Reset" button that will resets all customisations to their default values.
```

The below features were provided automatically by the AI itself:

- Sprinkle fresh fillings
- Change magnet strength, length, and direction
- Toggle Earth's magnetic field
- Choose the strength of Earth's magnetic field
- Trace field line through compass
- Move compass to a null point
- Keyboard controls
- Field probe legend

## mag-fld-sim/index.html

Created by GPT 6.2 Astra (Extra High) on 2026-12-03. Originally, the compass needle pointed straight north outside the magnet's field, I corrected it manually (with help from GPT-6 Luna via Copilot Fusion) to always align to the vector sum of the fields.

## Magnetic-Field-Simulator/index.html

Created by GPT 6.2 Astra (Max) on 2026-12-09. First one where I edited the magnet's appearance manually. It was because, at smaller sizes, the force field's inner lines were visible outside the magnet's body. Also changed the calculation `this.k = 130 * settings.magnetStrength;` to `this.k = 260 * settings.magnetStrength;` for better field line curvature.

## magnetic-field-simulator-v3.html

Created by GPT 6.3 Astra (Max) on 2026-12-12. Not a big fan of this one because the force lines get distributed unevenly when the magnet's strength changes.

## projectile-simulator.html

Created by Claude Opus 5.5 (Max) on 2026-10-07. Revised with theming, world choice, and air drag preference on 2026-11-03.

## cross_reed_caustic.html

Created by Claude Opus 5.5 (Max) on 2026-11-19 in response to the below prompt:

```markdown
I remember looking through a glass pane — with a fine cross-reed pattern on it — at a distant light source (like a street light) and seeing the said light source as a peculiar pattern: a super-ellipse that looks like a four-armed star with concave sides, inscribed inside a circle (or possibly another super-ellipse with a circle-like shape?). Can you explain the reason behind this phenomenon? (Attaching a sample image resembling the pattern observed.)
```

## cross_reed_caustic_simulator.html

Created by Claude Opus 5.5 (via Microsoft Copilot) on 2026-11-19 in a conversation starting with the same prompt as above after explicitly asking for a simulation.