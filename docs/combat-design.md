# Combat design notes

The references here describe released games, public developer discussions and change logs. They don't disclose either game's full physics solver. The simulation and artwork in Ronin are original. All constants in this project describe game balance.

## What the references show

| Source | Relevant observation | Decision for Ronin |
| --- | --- | --- |
| [Kubold's Hellish Quart press kit](https://www.hellishquart.com/presskit) | Motion-captured techniques, active ragdolls and physical blade contact work together. A defender in a guard pose can still lose the exchange. Input offers four attack angles and automatic defense. | Retain contact as the deciding factor. Replace automatic guarding and the four buttons with independent left and right mouse drags. |
| [Kubold on early injury and fatigue design](https://steamcommunity.com/app/1000360/discussions/0/2923353977060931755/) | In this 2020 description, injury thresholds vary across regions. Fatigue and injury affect the speed and strength of subsequent actions. | Use separate target shapes and damage scales, a shared vitality pool and recoverable stamina. Low stamina slows tracking. A successful contact can stagger a fighter. Permanent limb impairment during a round is outside this model. |
| [Hellish Quart developer announcements](https://steamcommunity.com/app/1000360/announcements/) | The October 2026 updates discuss fixed physics, rendering interpolation, stability across refresh rates and transitions between guard poses. | Run a fixed 120 Hz simulation in both training and the world. Interpolate the networked display separately. Sample moving contacts in smaller increments during fast motion. |
| [Half Sword Games' combat overview](https://halfswordgames.com/games/halfsword/) | Mouse motion, the weight of actions and timing determine the contact. A player has to recover from committed movement. | A mouse delta changes the intended pose. Damped springs carry the blade through it. Continuing to drag can redirect it, and releasing preserves momentum briefly. |
| [Half Sword developer notes on combat and physics](https://steamcommunity.com/app/2397300/announcements/) | The developers describe grip transitions, chaining, tuning perceived weight and the distinction between visual geometry and collision geometry. | Use one two-handed grip. A second stroke can come from reversing a sustained drag. Position both hands from the solved blade and animate elbows, clothing and armor around those targets. |
| [Hellish Quart on Steam](https://store.steampowered.com/app/1000360/Hellish_Quart/) and [Half Sword on Steam](https://store.steampowered.com/app/2397300/Half_Sword/) | The reference games focus on local combat or single-player play. | Use an authoritative simulation for each online province. Every browser receives the result of each contact from the same process. |

## How a gesture becomes an exchange

1. The controller accumulates movement in CSS pixels. In combat the mouse directs the blade, while a focus target steers the camera. Releasing focus lets the player turn freely.
2. The shared solver integrates the grip position and blade angles with velocity limits. An initial drag loads a stroke, then drives it along the player's changing input. Holding a button with no drag cannot cause an attack. Stamina changes the response.
3. A tick compares previous and current segments. Adaptive samples bound relative endpoint travel between checks. The solver collects blade contacts and contacts with seven upright character capsules, then resolves earlier contacts first. A hit on an intervening guard can cancel an attack before the body contact is reached.
4. The guard has a continuously adjustable pose. Timed movement can add recoil and stun, or interrupt a visible windup. Static contact can block at a stamina cost. A misplaced guard can miss. Opposing attacks can also meet without either player guarding.
5. A single stroke normally spends its contact on the first qualifying injury. The character's remaining vitality, the region, and relative contact velocity determine whether it is fatal. The renderer uses the resulting zone for the corresponding wound, detachment or abdominal effect. The gore toggle changes presentation only.
6. Each AI submits movement, drag and guard inputs to the same simulation. Its visible preparations leave a reaction window. A seed and the training round select variations. In training, a brief local slowdown emphasizes the finish. Online play keeps running in real time.

## Model boundaries

Hands and blade have simulated motion. The rest of the character uses joint solving, gait cycles and posed reactions. The rendered curved edge is approximated by a straight collision segment. Body capsules follow position and facing, with no triangle-level armor collision. Death combines authored falls, detached part trajectories and particles. This is a deliberately smaller model than a full articulated ragdoll. The server uses current inputs without historical rewind or lag compensation, so high network latency affects parry timing.

For executable examples, see [combat tests](../tests/combat.test.js), [visual alignment tests](../tests/warrior.test.js) and [multiplayer tests](../tests/network.test.js).
