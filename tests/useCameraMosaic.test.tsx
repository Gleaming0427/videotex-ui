// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCameraMosaic } from '../src/react/useCameraMosaic';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const withCamera = (getUserMedia: () => Promise<MediaStream>) =>
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } });

describe('useCameraMosaic', () => {
  it('is off, with no picture, until started', () => {
    const { result } = renderHook(() => useCameraMosaic());
    expect([result.current.status, result.current.image]).toEqual(['off', null]);
  });

  it('says when the visitor refuses the camera', async () => {
    withCamera(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
    const { result } = renderHook(() => useCameraMosaic());
    await act(() => result.current.start());
    expect(result.current.status).toBe('denied');
  });

  it('says when there is no camera, or no camera API', async () => {
    withCamera(() => Promise.reject(new DOMException('none', 'NotFoundError')));
    const first = renderHook(() => useCameraMosaic());
    await act(() => first.result.current.start());
    expect(first.result.current.status).toBe('unavailable');
    first.unmount();
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: undefined });
    const second = renderHook(() => useCameraMosaic());
    await act(() => second.result.current.start());
    expect(second.result.current.status).toBe('unavailable');
  });

  it('lets the camera go when the video cannot play', async () => {
    const stopTrack = vi.fn();
    withCamera(() => Promise.resolve({ getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream));
    // jsdom cannot play videos: play() rejects.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('not supported'));
    const { result } = renderHook(() => useCameraMosaic());
    await act(() => result.current.start());
    expect(result.current.status).toBe('error');
    expect(stopTrack).toHaveBeenCalledOnce();
  });
});
