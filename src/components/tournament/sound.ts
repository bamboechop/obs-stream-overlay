const files = {
  opening: 'opening.mp3',
  coin: 'coin.wav',
  result: 'result.mp3',
  champion: 'champion.mp3',
};
type Cue = keyof typeof files;
const gains = {
  opening: 0.7,
  coin: 0.85,
  result: 0.65,
  champion: 0.62,
};

export function createSoundtrack() {
  const buffers = new Map<Cue, AudioBuffer>();
  const playing = new Set<AudioBufferSourceNode>();
  const context = new AudioContext({ latencyHint: 'interactive' });
  for (const [cue, file] of Object.entries(files)) {
    void fetch(`/audio/tournament/${file}`)
      .then(response => response.arrayBuffer())
      .then(bytes => context.decodeAudioData(bytes))
      .then(buffer => buffers.set(cue as Cue, buffer))
      .catch(error => console.warn('Tournament cue unavailable', cue, error));
  }

  // Never queue a missed cue for late decode, autoplay approval or reconnect.
  function play(cue: Cue, at: number) {
    const buffer = buffers.get(cue);
    if (!buffer || context.state !== 'running') {
      return;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = gains[cue];
    source.connect(gain).connect(context.destination);
    source.onended = () => playing.delete(source);
    playing.add(source);
    source.start(context.currentTime + Math.max(0, at - performance.now()) / 1000);
  }

  function stop() {
    for (const source of playing) {
      source.stop();
    }
    playing.clear();
  }

  return {
    play,
    stop,
    resume: () => {
      void context.resume();
    },
    close() {
      stop();
      void context.close();
    },
  };
}
