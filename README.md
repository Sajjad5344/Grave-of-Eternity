# Grave of Eternity

A dark 2D soulslike platformer framework inspired by *Blasphemous* — gothic
moonlit ruins, candle-lit crypts, and a hooded Penitent carrying a sword and a
longbow. **Phase 1 (this build): the world and the character's movement.**
Enemies and story come in later phases.

Everything is procedural: all pixel art, lighting and sound are generated in
code (no external assets), rendered on a 640×360 buffer through a zoomed
camera (1.7×) so the Penitent reads larger with finer detail.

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
| Roll / air dash (i-frames; one air dash per jump) | C                   |
| Sprint          | Shift               |
| Sword attack (tap) | J or left mouse     |
| Heavy attack (hold to charge, release) | hold J / LMB |
| Spin attack (360°) | Ctrl + attack (or roll key + attack) |
| Dash strike | Attack while rolling, or while sprinting |
| Air slash down / up | hold S / W in air + attack |
| Ground up-slash | hold W + attack (S on ground stays a side swing) |
| Bow (hold to draw, release to loose; aim with mouse) | hold K or right mouse |
| Rebind any key/button | Settings → Controls |
| Interact (sit at shrine / gate) | E       |
| Pause menu      | Esc or P            |
| Settings        | Tab                 |
| Mute            | M                   |
| Hide help       | H                   |
| Rise again after death | R              |

Arrows are finite (40) — sitting at a shrine refills them. Sword swings and
arrows smash candle clusters (their light goes out). The bow's power follows
your draw: tap for a weak lob, hold for a full-speed shot.**

## The world

One hand-authored level (130×34 tiles), left to right: spawn plaza with a
rest shrine → stair ascent → high terrace with arches and a banner → a dip →
second terrace → a chasm crossed by a broken bridge → graveyard → a crypt
carved into a hill (second shrine inside) → the sealed gate.

Soulslike systems already in place: stamina for attacks/rolls/shots, roll
i-frames and a 3-hit sword combo with input buffering, coyote time + jump
buffering, one-way platforms, the sword rests in a back scabbard and is drawn
with a flourish on the first swing (sheathing again when the combo ends),
movement continues while swinging if a direction is held (no automatic
forward lunge), charged heavy attacks and Ctrl+attack spins cost extra
stamina (30 / 28 vs 13 for a light swing),
sitting at a shrine (the Penitent walks to the bench and really sits —
HP/stamina/arrows refill while seated, and your respawn point moves) and
death sends you back to the last shrine. Airborne sword attacks go up with
W held and down with S held — the blade, arc effect and hit sector all sweep
the upper/lower hemisphere, never forward.

Settings (Tab, or from the pause menu): sound, graphics quality
(Low/Medium/High — High adds film grain, foreground grass & stones, denser
fog/ash/embers, drizzle outdoors), screen shake, control hints, fullscreen,
and a Controls page where every action can be rebound to any key or mouse
button (saved automatically; Esc cancels a capture, "Reset keys" restores
defaults).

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
                      (physics + code-drawn character), arrows, effigies,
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
