// Browser side of the pixel-exact renderer: drawing a page in a canvas and writing PNG files.
import type { Page } from '../core/page';
import { renderPage, type RenderPageOptions } from '../core/render';

/** Draws the page in a canvas, one canvas pixel per screen dot. Returns false when 2D canvas is not available. */
export function drawPage(canvas: HTMLCanvasElement, page: Page, options: Omit<RenderPageOptions, 'scale'> = {}): boolean {
  const context = canvas.getContext('2d');
  if (!context) return false;
  const { width, height, data } = renderPage(page, { ...options, scale: 1 });
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return true;
}

/** A PNG file of the page, identical to the screen without its CRT effect. `scale` is pixels per dot (default 2). */
export function pageToPng(page: Page, options: Omit<RenderPageOptions, 'visible'> = {}): Promise<Blob> {
  const { width, height, data } = renderPage(page, { ...options, scale: options.scale ?? 2 });
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const context = element.getContext('2d');
  if (!context) return Promise.reject(new Error('Canvas 2D is not available.'));
  context.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return new Promise((resolve, reject) => {
    element.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed.'))), 'image/png');
  });
}
