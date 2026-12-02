'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CELL_HEIGHT, CELL_WIDTH } from '../core/grid';
import { imageToMosaic, type MosaicImage } from '../core/image';
import type { PaletteName } from '../core/palette';

export type CameraMosaicStatus = 'off' | 'starting' | 'on' | 'denied' | 'unavailable' | 'error';

export interface CameraMosaicOptions {
  /** Size of the picture in cells. Default: 40 × 24, a screen under its service row. */
  cols?: number;
  rows?: number;
  /** Default: 'color'. */
  palette?: PaletteName;
  /** Ordered dithering, for smoother gradients. Default: false. */
  dither?: boolean;
  /** Pictures per second. Default: 10. */
  fps?: number;
  /** Flips the picture, as in a mirror: the usual view of a front camera. Default: true. */
  mirror?: boolean;
  /** Which camera, on a phone. Default: 'user', the front one. */
  facingMode?: 'user' | 'environment';
}

export interface CameraMosaic {
  /** The last picture, in mosaic characters; null before the first one. */
  readonly image: MosaicImage | null;
  readonly status: CameraMosaicStatus;
  /** Asks for the camera (the browser asks the visitor), then converts its pictures. */
  start(): Promise<void>;
  /** Stops the camera and lets it go. */
  stop(): void;
}

/**
 * The camera of the device, in mosaic characters, as it films. Everything happens in the browser: the video
 * is neither sent nor kept. The picture is cut to the shape of the cells, then converted like `Mosaic` does.
 */
export function useCameraMosaic(options: CameraMosaicOptions = {}): CameraMosaic {
  const { cols = 40, rows = 24, palette = 'color', dither = false, fps = 10, mirror = true, facingMode = 'user' } = options;
  const [image, setImage] = useState<MosaicImage | null>(null);
  const [status, setStatus] = useState<CameraMosaicStatus>('off');
  const latest = useRef({ cols, rows, palette, dither, fps, mirror, facingMode });
  useEffect(() => {
    latest.current = { cols, rows, palette, dither, fps, mirror, facingMode };
  });
  const running = useRef<{ stream: MediaStream; frame: number } | null>(null);

  const stop = useCallback(() => {
    const current = running.current;
    running.current = null;
    if (current) {
      cancelAnimationFrame(current.frame);
      for (const track of current.stream.getTracks()) track.stop();
    }
    setStatus('off');
  }, []);

  const start = useCallback(async () => {
    if (running.current) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable');
      return;
    }
    setStatus('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: latest.current.facingMode, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      setStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'unavailable' : 'error');
      return;
    }
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      for (const track of stream.getTracks()) track.stop();
      setStatus('error');
      return;
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      for (const track of stream.getTracks()) track.stop();
      setStatus('error');
      return;
    }
    const state = { stream, frame: 0 };
    running.current = state;
    setStatus('on');
    let last = 0;
    const tick = (now: number) => {
      if (running.current !== state) return;
      state.frame = requestAnimationFrame(tick);
      const { cols: c, rows: r, palette: p, dither: d, fps: f, mirror: m } = latest.current;
      if (now - last < 1000 / Math.max(1, f) || video.videoWidth === 0) return;
      last = now;
      const width = c * CELL_WIDTH;
      const height = r * CELL_HEIGHT;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      // Cut the middle of the video to the shape of the picture, so that nothing is stretched.
      const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
      const sw = width / scale;
      const sh = height / scale;
      context.save();
      if (m) {
        context.translate(width, 0);
        context.scale(-1, 1);
      }
      context.drawImage(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, 0, 0, width, height);
      context.restore();
      setImage(imageToMosaic(context.getImageData(0, 0, width, height), { cols: c, rows: r, palette: p, dither: d }));
    };
    state.frame = requestAnimationFrame(tick);
  }, []);

  useEffect(() => stop, [stop]);

  return { image, status, start, stop };
}
