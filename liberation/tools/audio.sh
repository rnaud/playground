#!/bin/zsh
# Turn raw generated audio (art/audio) into game assets: trimmed, loudness-matched MP3s in assets/audio.
cd "${0:A:h}/.."; mkdir -p assets/audio
FF(){ mise x ffmpeg@latest -- ffmpeg -loglevel error -y "$@"; }
# voices: 24 kHz 16-bit mono PCM -> trim leading/trailing silence, normalise, mono 64k
for f in art/audio/v_*.pcm; do n=${${f:t}%.pcm}
  FF -f s16le -ar 24000 -ac 1 -i $f -af "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,loudnorm=I=-14:TP=-1.5:LRA=7" -ar 44100 -ac 1 -b:a 64k assets/audio/$n.mp3
done
# music: loudness-matched stereo 96k. Loops are trimmed to 90 s (the game crossfades them); stingers kept whole.
for n in title m1 m2 m3 boss win; do FF -i art/audio/$n.mp3 -t 90 -af "loudnorm=I=-18:TP=-1.5:LRA=11,afade=t=in:d=0.05" -ac 2 -b:a 96k assets/audio/$n.mp3; done
for n in clear over; do FF -i art/audio/$n.mp3 -t 14 -af "loudnorm=I=-18:TP=-1.5:LRA=11,afade=t=out:st=11:d=3" -ac 2 -b:a 96k assets/audio/$n.mp3; done
