import { useEffect, useRef } from 'react';

// Process a bounded frame locally. Stop after the first code, including invalid codes.
export function Camera({ read, failed }: { read: (value: string) => void; failed: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ read, failed });
  useEffect(() => {
    callbacks.current = { read, failed };
  });
  useEffect(() => {
    const preview = video.current!;
    let active = true,
      stream: MediaStream | undefined,
      timer: number | undefined;
    function stop() {
      active = false;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      preview.srcObject = null;
    }
    function fail() {
      if (active) {
        stop();
        callbacks.current.failed();
      }
    }
    async function start() {
      const { default: decode } = await import('jsqr');
      if (!active) return;
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (!active) {
        stop();
        return;
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', fail);
      preview.srcObject = stream;
      await preview.play();
      const frame = document.createElement('canvas');
      const ctx = frame.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('No camera canvas');
      function sample() {
        if (!active) return;
        try {
          if (preview.readyState >= 2 && preview.videoWidth) {
            const size = Math.min(preview.videoWidth, preview.videoHeight);
            frame.width = frame.height = Math.min(640, size);
            ctx!.drawImage(
              preview,
              (preview.videoWidth - size) / 2,
              (preview.videoHeight - size) / 2,
              size,
              size,
              0,
              0,
              frame.width,
              frame.height,
            );
            const pixels = ctx!.getImageData(0, 0, frame.width, frame.height);
            const code = decode(pixels.data, pixels.width, pixels.height, {
              inversionAttempts: 'dontInvert',
            });
            if (code) {
              stop();
              callbacks.current.read(code.data);
              return;
            }
          }
          timer = window.setTimeout(sample, 160);
        } catch {
          fail();
        }
      }
      sample();
    }
    void start().catch(fail);
    return stop;
  }, []);
  return <video ref={video} muted playsInline aria-label="Ticket camera" />;
}
