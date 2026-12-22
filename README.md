# Ronin • Way of the Blade

An original, over-the-shoulder Three.js fighting game. Enter a shared province, fight other players and roaming opponents, or practice a duel at your own pace. The default presentation includes stylized blood, dismemberment and disembowelment. Switch these off in **Settings**.

![An over-the-shoulder duel in the autumn valley](docs/training.jpg)

## Play locally

Use Node.js 22.14 or newer, npm and a browser with WebGL 2. A mouse and keyboard give you the most control.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:5193](http://127.0.0.1:5193). The Node process serves the browser game and the WebSocket world together. A separate browser profile or a second device on the same server can play as a different character. Two tabs in the same profile share their saved identity.

For an optimized build, stop the development process and run the following commands.

```sh
npm run build
npm start
```

## First duel

Choose **Armory** to change your name, helmet and scarf. You can drag the preview to rotate it. **Training** starts a local practice duel and waits for your first action. You can change difficulty through the pause menu. Move into range before starting a stroke. The red bar is vitality and the gold bar is stamina. A red diamond beside a name signals an opponent's preparation.

| Control | Action |
| --- | --- |
| Hold left mouse and drag | Pull out in any direction until the gold meter says **Swing through**. Keep holding and reverse through the target. A full, fast swing can win in one hit. Release during the backswing to cancel. |
| Hold right mouse and drag | Aim toward the incoming swing. Drag down to cover both legs. The dial shows your blade in white and grip in gold. Moving into the swing just before contact gives a stronger parry. |
| W A S D | Move relative to your facing. With focus on, A and D circle the opponent. |
| Space plus movement | Quickstep. Space alone retreats. |
| Q | Cycle opponents. |
| E | Release focus for free mouse turning or reacquire a target. |
| R | Reset a training duel. |
| M | Open or close the province map and renown board in the shared world. |
| Escape | Release the cursor and open the menu. Only training pauses. |

After a block, **Counter** shows how long the other fighter's attack is delayed. Start a fresh backswing while you have the opening. If you see **Attack delayed**, you can still guard immediately. Block the counter to get your turn back.

Touch support is basic. Drag on the left third to move, the lower middle to attack and the lower right to guard. Drag on the upper right to look around while unfocused.

## World

**Enter World** joins the first available province. Other humans have pale blue names. Each province supports 64 humans and seven AI opponents. Akane, Kasumi and Yamato share a valley layout with sunset, moonlight and dawn lighting. New provinces open as capacity fills. You can travel from the map.

Stand alone inside a shrine's marked circle for three seconds to claim it and raise a banner in your scarf color. An opponent in the circle interrupts the claim. A claim earns 35 renown. A player victory earns 25 and a victory over an AI earns 10. Standings span all provinces. Renown changes your rank without increasing combat power.

Your browser stores a random guest identity and preferences. The server saves renown, victories, defeats and shrine owners to `.world/state.json` every two seconds when changed and on graceful exit. Clearing site data loses access to your guest profile. Empty provinces reset their AI. Position and wounds reset when rejoining. There is no password-based recovery.

## Networking and hosting

- The server defaults to `127.0.0.1:5193`. Override `HOST`, `PORT` or `WORLD_DIR` to change the bind address, port or save directory. To share a production build on a trusted LAN, set `$env:HOST='0.0.0.0'` in PowerShell before `npm start`, then use the host machine's LAN address. Keep the same origin for HTTP and WebSocket requests.
- Use the Node server for multiplayer. A static file host alone cannot run the authoritative simulation. A reverse proxy must preserve the host and support WebSocket upgrades at `/realm`. The server has a status endpoint at `/api/realm`.
- Each province simulates at 120 Hz. Position updates arrive at 30 Hz as binary snapshots with 31 bytes per visible fighter plus event and profile data. Clients interpolate remote poses and use simpler models at distance.
- This is a single-process multiplayer build with local storage and guest identities. It has no account service, multi-host coordination or internet lag compensation. Private hosting and durable backups are appropriate before committing to persistent play. The load test exercises a short local burst, without public network latency.

## Verification

| Command | Checks |
| --- | --- |
| `npm test` | Collision timing, AI, deterministic replay, injury meshes, blade alignment, shrine and respawn rules, binary snapshots, live multiplayer and persistence across server restarts |
| `npm run test:browser` | Builds the game and checks the menu, saved preferences, mouse gestures, pause and restart, and two rendered clients traveling between provinces. Uses installed Windows Chrome or Playwright Chromium. For the latter, install it with `npx playwright install chromium`. |
| `npm run test:load` | Starts an isolated temporary server and drives 200 local WebSocket clients for four seconds. Reports actual update rates, payload sizes and drops. |

[Combat research and engineering decisions](docs/combat-design.md) · [Title artwork and generation prompts](docs/art.md) · [Third-party licenses](public/licenses.txt)

All scenery, characters, cloth, motion, effects and audio are generated by the game. The title illustration and brush lettering are local image assets. The seal uses a two-glyph subset of Shippori Mincho SemiBold.
