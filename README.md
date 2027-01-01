# Grave of Eternity

A dark 2D soulslike platformer framework inspired by *Blasphemous* — gothic
moonlit ruins, candle-lit crypts, and a hooded Penitent carrying a sword and a
crossbow. **Phase 1 (this build): the world and the character's movement.**
Enemies and story come in later phases.

Everything is procedural: all pixel art, lighting and sound are generated in
code (no external assets), rendered on a 480×270 canvas scaled up with
nearest-neighbour filtering.

## Run

```bash
npm run serve        # python3 http.server on 0.0.0.0:8080
# then open http://localhost:8080
```

Just open `index.html` in a browser works too (ES modules need a server in
most browsers, so prefer the command above).

## Controls

| Action          | Keys                |
| --------------- | ------------------- |
| Move            | A / D or ← / →      |
| Jump            | Space               |
| Drop through platform | S + Space       |
| Roll (i-frames) | C                   |
| Sprint          | Shift               |
| Sword attack    | J or left mouse     |
| Crossbow (aim with mouse) | K or right mouse |
| Interact (rest at shrine / gate) | E       |
| Pause           | Esc or P            |
| Mute            | M                   |
| Hide help       | H                   |
| Rise again after death | R              |

## The world

One hand-authored level (130×34 tiles), left to right: spawn plaza with a
rest shrine → stair ascent → high terrace with arches and a banner → a dip →
second terrace → a chasm crossed by a broken bridge → graveyard → a crypt
carved into a hill (second shrine inside) → the sealed gate.

Soulslike systems already in place: stamina for attacks/rolls/shots, roll
i-frames and a 3-hit sword combo with input buffering, coyote time + jump
buffering, one-way platforms, resting refills HP and moves your respawn point,
death sends you back to the last shrine.

Training effigies stand in the world so combat feel can be tested before real
enemies exist.

## Layout

```
index.html            canvas shell, letterboxed scaling
src/main.js           fixed-timestep loop (60 Hz)
src/core/             engine: constants, palette, gfx helpers, RNG, input,
                      camera, particles, dynamic lighting, parallax sky,
                      procedural sprites (tiles/decor/flames)
src/game/             level generation + static pre-render, player controller
                      (physics + code-drawn character), bolts, effigies,
                      synthesized WebAudio, HUD, game orchestration
tools/headless.js     render the game in Node (@napi-rs/canvas) -> shots/*.png
tools/qa.js           scripted gameplay QA: walk/stair test, full bot
                      traversal spawn->gate, rest/roll/sword/bow/death checks
```

## QA

```bash
node tools/qa.js       # gameplay assertions (exit 0 = all pass)
node tools/headless.js # screenshot tour into shots/
```
