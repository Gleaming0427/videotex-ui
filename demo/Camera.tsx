import { useMemo, useState } from 'react';
import { mosaicToPng, PageBuilder, Screen, StatusRow, useCameraMosaic, type PaletteName } from '../src';

const STATUS_TEXT = {
  off: '',
  starting: 'Waiting for the camera…',
  on: '',
  denied: 'The camera was not allowed.',
  unavailable: 'No camera here.',
  error: 'The camera could not start.',
} as const;

/** The visitor's camera, in mosaic characters, on a screen. */
export function Camera({ palette, crt }: { readonly palette: PaletteName; readonly crt: boolean }) {
  const [dither, setDither] = useState(false);
  const camera = useCameraMosaic({ palette, dither });
  const page = useMemo(() => {
    const b = new PageBuilder();
    if (camera.image) b.moveTo(1, 0).mosaicImage(camera.image);
    return b.build();
  }, [camera.image]);
  const on = camera.status === 'on';

  const snapshot = async () => {
    if (!camera.image) return;
    const url = URL.createObjectURL(await mosaicToPng(camera.image, { palette, scale: 4 }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'minitel-camera.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="demo-camera" aria-labelledby="camera-heading">
      <h2 id="camera-heading">Your camera on a Minitel</h2>
      <p className="demo-note">
        Each picture becomes 960 mosaic characters in 8 colors, 10 times a second, with <code>useCameraMosaic</code>. The
        video stays in your browser: it is neither sent nor kept.
      </p>
      <div className="demo-converter-actions">
        <button type="button" onClick={on ? camera.stop : () => void camera.start()} disabled={camera.status === 'starting'}>
          {on ? 'Stop the camera' : 'Start the camera'}
        </button>
        <label>
          <input type="checkbox" checked={dither} onChange={(event) => setDither(event.target.checked)} /> Dithering
        </label>
        <button type="button" onClick={() => void snapshot()} disabled={!camera.image}>
          Take a picture
        </button>
        <span className="demo-status" role="status">
          {STATUS_TEXT[camera.status]}
        </span>
      </div>
      <div className="demo-camera-screen">
        <Screen page={page} palette={palette} crt={crt} renderer="canvas" aria-label="Your camera, in mosaic characters">
          <StatusRow left="VIDEOTEX-UI" message={on ? 'LIVE' : ''} right="CAMERA" />
        </Screen>
      </div>
    </section>
  );
}
