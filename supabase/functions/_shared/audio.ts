export const wrapPcmAsWav = (pcm: Uint8Array, sampleRate = 24000): Uint8Array => {
  const dataLength = pcm.byteLength - (pcm.byteLength % 2);
  const wav = new Uint8Array(44 + dataLength);
  const view = new DataView(wav.buffer);

  const writeText = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeText(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeText(36, "data");
  view.setUint32(40, dataLength, true);
  wav.set(pcm.subarray(0, dataLength), 44);
  return wav;
};

export const hasWaveHeader = (audio: Uint8Array) =>
  audio.length >= 12 &&
  String.fromCharCode(...audio.subarray(0, 4)) === "RIFF" &&
  String.fromCharCode(...audio.subarray(8, 12)) === "WAVE";