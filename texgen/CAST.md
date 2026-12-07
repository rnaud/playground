# Coastal cast: proportions, expression, and movement

Open **Menu → Character shapes · cast workshop**. Choose a family, enter an individual seed, and press Generate. The same family and seed reproduce the same individual. Adjust the independent body controls below, then **Explore as this character** to try it in the current world. **Menu → Character emotions · close-up** shows the face and body performances; the in-world Feeling control performs them near other residents.

The [visual study](studies/wind-waker/#cast) compares our eight original families at the same camera scale. Gullwind Coast uses six of them among seven residents and starts with the articulated Wayfarer. All eight are also in the normal player selector.

## What the reference study changes

Wind Waker does not use a universal “small person with a big head.” The relationships between masses matter more than a single head multiplier. A narrow waist below a broad chest, a wide pelvis below small shoulders, and a large forward head above a compact body describe different people even with all colours removed.

The references are official character illustrations reproduced in the [Grandma gallery](https://zeldawiki.wiki/wiki/Grandma), [pirate crew gallery](https://zeldawiki.wiki/wiki/Tetra%27s_Pirate_Crew), and [Outset character sheet](https://pbs.twimg.com/media/FQOWBTnWYAId5YC.jpg), alongside the original Link resources inspected for the rendering study. The HD Grandma render is used for shape, not its added lighting. The initial pass used qualitative silhouette observations. The torso correction below adds direct neutral-pose geometry and joint measurements from six extracted body models. The generated recipes remain original interpretations. No Nintendo model or texture is included in the generator. The study publishes labeled, texture-free renders of original geometry for direct comparison.

| Reference contrast | Shape relationship | Generator consequence |
| --- | --- | --- |
| Link, Aryll, Joel and Zill | Large head, compact trunk, small limb segments; children can still differ in jaw, hair, clothing and stance | Wayfarer family; independent head width/depth and upper/lower limb ratios |
| Grandma | Head dominates the silhouette; forward head and rounded middle; dress conceals most of the legs, tiny exposed feet | Harbor grandmother; slouch, broad head, rounded waist, narrow hem, short legs |
| Gonzo, Senza and Nudge | Large upper-body masses, substantial necks and hands; clothing, face and posture distinguish related bodies | Shipwright; broad shoulder span and chest depth, narrower pelvis, heavy forearms |
| Tetra and the smaller pirates | Compact figures with strong face, hair, hand and waist shapes | Young skipper; squared shoulders, tucked waist, angular face, larger hands |
| Rose versus Sue-Belle | Broad rounded clothing mass versus a long, narrow vertical silhouette | Market keeper versus Reed keeper; independent girth, depth and hem, without imposing a narrow waist on the broad family |
| Abe versus Mesa | Stockier torso versus a straighter, leaner body and visibly longer thin limb segments | Dockhand and slender-family variation; girth independent of leg length |
| Sturgeon versus Orca | Both elderly, but Sturgeon concentrates mass in head/hair/beard over a tiny body, while Orca has a longer, wirier body | Age is not one preset: grandmother and sage are separate shape families, with independently chosen posture and head proportions |

The current **Carpenter (Ocarina recipe)** was already based on Ocarina of Time. The new Shipwright is an original coastal design informed by the broad Wind Waker pirate family, not a mislabeled extraction of a Wind Waker carpenter.

A useful production insight comes from Yoshiki Haruhana's [Zelda Box interview, translated by GlitterBerri](https://glitterberri.com/character-commentary/the-secondary-characters/): the large pirates shared one height and the small pirates another, yet their clothing and faces gave different impressions. Our variation system similarly keeps a coherent family before adding individual differences. It does not uniformly randomize every anatomical slider.

This is a representative humanoid cast study, not a census or exact reconstruction of every Wind Waker character. Rito, Koroks, monsters and other nonhuman body plans remain separate work.

## Our authored proportions

The values below are **our recipe targets**, in fractions of standing height before seeded variation. Head share excludes hair; shoulder span is twice the joint offset, and hip width describes the outer torso rather than joint spacing. Clothing and posture affect the visible silhouette.

| Family | Height | Head share | Shoulder span | Hip width | Hip height | Upper/lower arm length |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Wayfarer | 1.42 | .37 | .23 | .235 | .29 | .13 / .12 |
| Harbor grandmother | 1.30 | .43 | .28 | .35 | .32 | .12 / .115 |
| Shipwright | 2.05 | .21 | .41 | .28 | .28 | .17 / .16 |
| Dockhand | 1.65 | .31 | .32 | .35 | .28 | .135 / .13 |
| Reed keeper | 2.15 | .18 | .15 | .16 | .48 | .20 / .18 |
| Market keeper | 1.85 | .22 | .34 | .40 | .40 | .17 / .15 |
| Young skipper | 1.48 | .33 | .26 | .25 | .31 | .14 / .13 |
| Harbor sage | 1.85 | .24 | .20 | .23 | .42 | .19 / .16 |

`proportions.js` owns these families and deterministic `varyCast(family, seed)`. The coastal controls add head width/depth, chest/waist/hip width, torso depth and length, neck length, separate upper-arm/forearm and thigh/calf thicknesses, the upper-segment share of each limb, waist height, and torso cross-section roundness. Existing height, head size, build, shoulders, hands, feet, belly, slouch and stance remain available.

The generator moves joints with their geometry. All eight families have real knees and elbows, articulated hands, a shared pose vocabulary, and independently animated eye/mouth panels. Coastal shoulders and limbs have additional cross-sections; lower clothing stays outside the torso instead of intersecting it. Skirt rings interpolate from hip to hem rather than pinching inward below a wide pelvis. The earlier Mariner and Islander now use the corrected articulated coastal body construction too. The older Mario and Ocarina recipes remain selectable.

Generated relatives use bounded, correlated variation: shared girth influences build and limb thickness; length changes remain modest; face proportions vary within the family; colour shifts preserve its palette. The seed does not randomly replace hair, outfit, or body family. Manual sliders can deliberately go beyond these restrained ranges. Extreme combinations may need artistic adjustment; numerical validity is not a promise of collision-free anatomy for every possible combination.

## Torso correction: why the first pass looked inflated

The first pass exposed the right controls but still imposed an older torso construction on every family: a high waist, elliptical cross-sections, a flared pelvis, and closed shirt/pelvis shells overlapping at the middle. That made otherwise different characters share a swollen midsection. Looking only at front views or head/height ratios missed it.

The follow-up decoded the original neutral-pose geometry for Link (`Link/bdl/cl.bdl`, 2,874 triangles), Grandma (`Ba/bdlm/ba.bdl`, 785), the shared large-pirate body (`P1/bdl/p1.bdl`, 582), Rose's body (`Ob/bdl/ob.bdl`, 534), Mesa/Abe's shared body (`Ym/bdlm/ym.bdl`, 730), and Sturgeon (`Aj/bdlm/aj.bdl`, 839). Detached heads are absent from the shared body archives; these are body comparisons, not total-height comparisons. Their T-pose arms were excluded by choosing slices below the armpits. Clothing and attached details remain in the slices.

`analysis/wind_waker_bodies.py` reconstructs the INF1 joint hierarchy, JNT1 neutral transforms, DRW1 rigid/envelope matrices, EVP1 inverse binds, VTX1 positions and SHP1 GX primitives. It rejects non-unit joint scales instead of pretending to implement J3D segment-scale compensation; every inspected joint has unit scale. The local front/side renders were reviewed against the reference art. No original mesh is published. The direct reference sheet contains only rendered front and side views of Link, Grandma and the large-pirate body.

In five of these bodies, the original waist pivot lies **20–30% of the way from the thigh root to the shoulder**, versus the first generated recipe's visible waist at roughly 38–40%. Measurements: Link 30.1%, Grandma 20.2%, large pirate 23.0%, Rose 23.0%, Mesa/Abe 25.9%. Sturgeon is the more compressed exception at 11.8%. This is a joint relationship, not a universal anatomical definition of a waist.

| Original surface section | Width change | Implication |
| --- | --- | --- |
| Link, source Y 40 → 68 | 28.29 → 27.28 | Almost straight-sided trunk; don't force a pinched waist and spherical hips |
| Grandma, Y 25 → 42 | 42.19 → 42.92 | Broad compact column beneath the enormous head; not an hourglass |
| Large pirate, Y 68 → 110 | 43.11 → 70.43 | Chest-to-waist wedge; preserve the longer taper |
| Rose, Y 50 → 95 | 77.25 → 76.87 (81.58 at Y 80) | Broad through the middle, modest fullness; don't exaggerate a narrow waist into a hip balloon |
| Mesa/Abe, Y 59 → 90 | 34.65 → 34.70 | Relatively straight trunk with a small waist/hem change |

These are source-coordinate surface bounds, including clothing, **not** body circumferences. The [measurement data](analysis/wind-waker-body-sections.json) includes hashes, joint landmarks and sample heights for reproduction. Original neutral poses differ from the in-game acting poses.

The correction gives coastal bodies a lower authored waist, flatter front/back planes, one meeting ring between shirt and lower garment, a shallower pelvis, and family-specific width/depth profiles. The Wayfarer's short tunic bridges the waist in a straight silhouette and drapes over moving knees. Grandma becomes a compact tapered column; the market keeper stays broad through the middle instead of pinching into a tiny waist. The shipwright keeps a long chest-to-waist wedge. Generated width-slice tests guard these relationships against future regressions.

To reproduce one model inspection after extracting its archive:

```sh
python3 texgen/analysis/wind_waker_bodies.py /path/Link/bdl/cl.bdl /tmp/link-body.json --sections 30,40,45,50,60,68
```

The existing `dtk` extraction instructions in [WIND_WAKER.md](WIND_WAKER.md) apply to `Ba.arc`, `P1.arc`, `Ob.arc`, `Ym.arc` and `Aj.arc` as well. Format references: [noclip J3DLoader](https://github.com/magcius/noclip.website/blob/2cebac2a5d1d7c44535397a14f51e764ca823767/src/Common/JSYSTEM/J3D/J3DLoader.ts); [original Grandma actor](https://github.com/zeldaret/tww/blob/ebb9a6cca231f82e3f9addea9b058f2d1b68b88e/src/d/actor/d_a_npc_ba1.cpp); [shared large-pirate actor](https://github.com/zeldaret/tww/blob/ebb9a6cca231f82e3f9addea9b058f2d1b68b88e/src/d/actor/d_a_npc_p1.cpp).

## Shoulder and joint correction

The [direct reference comparison](studies/wind-waker/index.html#originals) pairs original neutral geometry with our generated front/side views. Height is normalized per row, poses differ (T-pose versus lowered arms), and the headless pirate source is compared with a neck-cropped generated body. It is a shape study, not a recreation of original lighting or textures.

The first direct comparison identified a flat Wayfarer head and oversized ears; a boxy grandmother head, strong back lean and prominent feet; and a shipwright with a flat shoulder line, simple ribcage and generic forearms. The following shape pass addresses each of these observations. The before/after front and side sliders preserve that earlier state.

Original decoded vertex records include chest/shoulder envelopes: Link has 72 chest/right-shoulder and 64 chest/left-shoulder records; Grandma has 17 backbone/right-shoulder records, and the large pirate 31 right and 30 left. These are decoded vertex records, not unique welded-vertex counts. They confirm that the original attachment blends across joints.

Our coastal shoulder balls were removed. The upper sleeve now blends from a chest-anchored root into the upper arm, and the torso shoulder ring covers that root. The sleeve and torso remain separate surfaces; this repairs separation without claiming to reproduce Nintendo's tailored topology.

The V/W wrist and ankle artifacts came from four-sided trim intersecting six-sided limbs, compounded by mismatched shoe rings and overlapping knee caps. Bands now partition one loft into adjacent materials with identical seam positions and normals. Knee and boot boundaries share matching six-sided rings, attached to the parent joint during bending. Toe flare rotates below the ankle while the ankle ring stays aligned.

`tests/joints.test.mjs` checks six matching vertices at each elbow, cuff, knee, ankle-trim and boot seam, then verifies they stay coincident during run, jump, happy, scared and greeting clips. It covers eight families and the two coastal aliases, both default and seeded proportions. Flat-color and final-light captures, raised-arm poses and real controller run/jump sequences supplement the numerical checks. All 34 unit tests and the mobile WebKit cast audit passed for this revision.

## Closing the character-shape gap

- **Wayfarer:** a dedicated 16-sided cranium with independent cheek width and depth, a deeper profile, shorter pointed ears, a fitted hairline and shorter, rounded hands. Mariner inherits the family construction.
- **Harbor grandmother:** a broad rounded head (width/depth targets .58/.48 of recipe height), a restrained forward offset and slight downward tilt, an upright compact dress, a longer hem and foot length reduced from .14 to .085. Hair follows the same head surface, with a swept hairline and a rear bun rather than block-shaped side locks.
- **Shipwright:** forward chest and waist sections, additional ribcage sections, a recessed upper shoulder plane and sloped outer shoulders. Forearms broaden in their middle, flatten in depth and taper into the cuff. The chest-anchored sleeve roots and shared limb rings are retained.

The original grandmother's decoded head records span about 70 units in width and 58.5 in depth over a roughly 117-unit complete model; those bounds include ears and hair. They motivate a head that dominates the dress in both views, rather than widening only the face. The large-pirate front surface reaches its maximum projection below the shoulder line, so the generator shapes the ribcage and upper shoulder plane independently. These are reference-informed generated profiles, not imported Nintendo topology.

The eye/mouth patches and hair use the same cranium profile and angular divisions. An independent scalp loft was rejected during visual iteration because it cut through the cranium. The shipped scalp clips the actual head triangles against an authored hairline before expanding them slightly. Tests raycast against the face surface to guard against skin breaking through hair, including wide/shallow and narrow/deep head variants.

Validation for this pass: **43 unit tests** after integrating the concurrent text-motion work, all eight families and seeded relatives in mobile WebKit, all twelve expressions and independent eye/material behavior in Chrome, front/side/raised-arm renders, and actual running/jumping with Wayfarer, Harbor grandmother, Shipwright and Market keeper. Shape tests also guard compact ear span, cranium depth, grandmother head-to-dress and foot-to-head ratios, head placement, shoulder slope and ribcage projection. The original-model comparison, cast gallery and continuous performance recording were refreshed. Physical iPhone testing remains outstanding.

## A cast that responds

Twelve expressions: calm, happy, laughing, curious, surprised, worried, sad, angry, frightened, shy, sleepy and proud. Each combines eyelids, eyebrows, pupil size, gaze, mouth shape and a body performance. Facial weights ease between moods; each actor has its own blink clock. Speaking has phrases and rests rather than a constant mouth flap.

The eleven non-neutral gestures use anticipation, a readable hold and a release. Greeting, listening and conversation add three social body clips. The controller still owns travel and jumping. Movement or a jump immediately cancels a voluntary gesture. Pickups briefly brighten the face without forcing a body animation.

Coastal residents greet an arriving player once, turn toward conversation partners, take speaking/listening turns, notice jumps, and respond to player feelings. A sad gesture produces concern; a happy gesture invites a positive response. Sunny, shy and thoughtful personalities have different idle moods. Social cooldowns and separate enter/leave distances prevent repeated greeting spam.

Emotion and cast close-ups preserve player position, collected items, counters and resident state when returning to the same world and seed. Choosing another world or rebuilding the world seed starts that world afresh. This is session state, not a saved game.

## Validation and limits

- Unit coverage checks distinct silhouettes, deterministic relatives, independent proportions, ordered knees/ankles, finite geometry and animation poses across every new control's endpoints. Existing controller and imported Mario run checks remain in place.
- Browser audits exercise all eight families, seeded generation, entering the world as a generated grandmother, walking and jumping, and preserving collectible progress.
- Expression audits render twelve distinct faces with the body held fixed, check mirrored eye gaze, shared-material isolation, real in-world greetings, sadness responses, jump reactions and immediate movement cancellation.
- Chrome and mobile WebKit are checked separately. The broader mobile experience audit covers 37 characters, 11 worlds, swapping, touch controls, 320/390/844-pixel layouts, Deep dive and PNG export. A physical iPhone has not been tested.
- Front, side and emotional-pose comparisons plus continuous performance recordings are reviewed. On the local Chrome audit, seven residents' social/animation CPU work measured about 0.3 ms median and 0.4 ms p95; this excludes rendering and is not an iPhone frame-rate claim.
- These are original approximations of the design principles. They do not reproduce Nintendo's authored facial texture sequences, acting library, clothing tailoring, or every character-specific rig. GLB exports contain static base art; the live expression shader and social state are not embedded in that export.

Run `node --test texgen/tests/*.test.mjs`. Browser checks: `cast-browser.mjs`, `emotions-browser.mjs`, `experience-browser.mjs`, and `waker-coast-browser.mjs`, with `PLAYWRIGHT_MODULE` pointing to Playwright and `TEXGEN_URL` pointing to the served demo.
