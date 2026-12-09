#!/bin/zsh
# Generate all music and voice for Libération into art/audio (raw), 6 at a time. Needs GEMINI_API_KEY.
cd "${0:A:h}/.."; mkdir -p art/audio
M(){ [[ -f art/audio/$1.mp3 ]] || node tools/sound.mjs music art/audio/$1 "Instrumental only, no vocals, no singing. $2" ${3:-lyria-3.5}; }
V(){ [[ -f art/audio/v_$1.wav ]] || node tools/sound.mjs voice art/audio/v_$1 "$2" $3; }
M title "Heroic, cinematic 1940s French theme for the title screen of an arcade action game: bold brass fanfare, snare rolls, accordion countermelody, warm strings, hopeful and defiant, 112 bpm, steady tempo all the way through." &
M m1 "Upbeat 1940s Parisian musette march for a run-and-gun arcade level: lively accordion melody, snare drum march pattern, tuba bass, brass stabs, playful and energetic, 138 bpm, constant energy, no intro, no ending." &
M m2 "Acoustic orchestral instruments only, no synthesizers, no electronic drums. Tense, suspenseful 1940s war-film underscore for sneaking through Paris metro tunnels: pizzicato double bass ostinato, low cellos, muted trumpets, snare drum played with brushes, timpani rumbles, eerie accordion drone. Dark, driving, 120 bpm, constant energy, no intro, no ending." &
M m3 "Rousing, heroic 1940s march for the final arcade level along the Seine: full brass section, timpani, snare drum, soaring strings, accordion, triumphant and urgent, 144 bpm, constant energy, no intro, no ending." &
M boss "Acoustic orchestra only, no synthesizers, no accordion. Intense, menacing 1940s war-film battle music for fighting a giant armoured tank: pounding timpani, thundering low brass riffs, frantic staccato strings, snare rolls, cymbal crashes, dissonant horn stabs. Dramatic, relentless, fast 160 bpm, constant energy, no intro, no ending." &
M clear "Short triumphant brass and snare fanfare, 1940s French military band, celebratory mission-complete jingle, then a warm sustained final chord." lyria-3-clip-preview &
wait
M over "Short sad, slow accordion and muted trumpet lament, 1940s Paris, game over jingle, ends quietly." lyria-3-clip-preview &
M win "Joyful celebratory finale: 1940s French brass band, church bells ringing, crowd-like festive energy, accordion, snare, liberation day celebration, majestic and happy." &
# voices: "Direction: line" (gemini-3.1 TTS follows the direction and speaks only the line). Sequential: 10 requests/min.
V(){ [[ -f art/audio/v_$1.pcm ]] || { node tools/sound.mjs voice art/audio/v_$1 "$2" $3; sleep 6; }; }
A="Shout excitedly like an arcade announcer"
V heavy "$A: Mitrailleuse !" Fenrir
V shotgun "$A: Fusil à pompe !" Fenrir
V rocket "$A: Bazooka !" Fenrir
V bombs "$A: Molotov !" Fenrir
V m1 "$A: Mission un !" Fenrir
V m2 "$A: Mission deux !" Fenrir
V m3 "$A: Mission trois !" Fenrir
V go "$A: Allez, allez !" Fenrir
V clear "$A: Mission accomplie !" Fenrir
V danger "$A, with alarm: Attention ! Danger !" Fenrir
V win "$A, overjoyed: Paris libérée !" Fenrir
V over "Say slowly and dramatically like an arcade announcer: Fin de partie." Fenrir
V cont "$A: Continuer ?" Fenrir
V car "$A: En voiture !" Fenrir
V merci_f "Say warmly and gratefully: Merci !" Kore
V merci_m "Say warmly, like a grateful old man: Merci, mon ami !" Charon
V josette "Say bravely and confidently: Josette, à vos ordres !" Kore
V lucien "Say bravely and confidently: Lucien, en avant !" Puck
V hurt_m "Cry out in pain, short: Argh !" Puck
V hurt_f "Cry out in pain, short: Aïe !" Kore
V die1 "Scream like a cartoon soldier who has been hit: Aaargh !" Orus
V die2 "Yelp in surprise and pain like a cartoon character: Waaah !" Orus
V die3 "Scream in cartoonish panic: Aaaah !" Charon
V alert "Gasp, startled, like a sentry woken up: Hein ?!" Orus
