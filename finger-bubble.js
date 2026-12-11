/* Source-coordinate annotation, driven only by the opening video's time. */
(() => {
  'use strict';
  const video = document.querySelector('#intro-video');
  const layer = document.querySelector('#finger-bubble-layer');
  const svg = layer?.querySelector('.finger-cartoon');
  const speech = layer?.querySelector('.finger-speech');
  if (!video || !layer || !svg || !speech) return;
  const opening = video.closest('.scroll-opening');

  const source = { width: 1920, height: 1080 };
  const part = { x: 710, y: 938, width: 69, height: 132 };
  const phone = matchMedia('(max-width: 760px), (max-aspect-ratio: 1/1)');
  const fullCrop = { x: 0, y: 0, width: 1920, height: 1080, encodedWidth: 1280, encodedHeight: 720 };
  const phoneCrop = { x: 520, y: 0, width: 1080, height: 1080, encodedWidth: 900, encodedHeight: 900 };
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const smoothstep = value => value * value * (3 - 2 * value);
  let scheduled = false;
  let frameCallback = null;
  function activeCrop() {
    // The scroll controller updates the poster alongside each selected source.
    // currentSrc may be a Blob URL, so it cannot identify the source crop.
    const poster = video.getAttribute('poster') || '';
    if (/lead-phone(?:\.|\?)/.test(poster)) return phoneCrop;
    if (/lead-(?:full|desktop|wide)(?:\.|\?)/.test(poster)) return fullCrop;
    return phone.matches ? phoneCrop : fullCrop;
  }

  function axisPosition(token, axis) {
    const keyword = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };
    if (token in keyword) return { fraction: keyword[token], pixels: 0 };
    if (token?.endsWith('%')) return { fraction: parseFloat(token) / 100, pixels: 0 };
    if (token?.endsWith('px')) return { fraction: 0, pixels: parseFloat(token) };
    return { fraction: axis === 'x' ? 0.45 : 0.5, pixels: 0 };
  }

  function update() {
    scheduled = false;
    const time = Number.isFinite(video.currentTime) ? Math.max(0, video.currentTime) : 0;
    const fade = 1 - clamp((time - 0.25) / 0.5, 0, 1);
    const pan = smoothstep(clamp((time - 0.25) / 1.25, 0, 1));
    const positionY = 100 - 70 * pan;
    // Keep the missing finger in view at the opening, then follow the action.
    const positionX = phone.matches ? 15 + 35 * pan : 45;
    // Use the same object position for the actual picture and its annotation.
    // No wall-clock animation or independent playback is introduced.
    video.style.objectPosition = `${positionX}% ${positionY}%`;
    layer.style.setProperty('--finger-opacity', String(fade));

    const crop = activeCrop();
    const rect = video.getBoundingClientRect();
    const parent = layer.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || parent.width <= 0 || parent.height <= 0) {
      delete layer.dataset.ready;
      return;
    }
    // On responsive source swaps, don't place an annotation for the incoming
    // square crop over an outgoing landscape video (or vice versa).
    if (video.readyState >= 1 && video.videoWidth && video.videoHeight &&
        Math.abs(video.videoWidth / video.videoHeight - crop.width / crop.height) > 0.01) {
      delete layer.dataset.ready;
      return;
    }

    const css = getComputedStyle(video);
    const encodedWidth = video.videoWidth || crop.encodedWidth;
    const encodedHeight = video.videoHeight || crop.encodedHeight;
    const fitX = rect.width / encodedWidth;
    const fitY = rect.height / encodedHeight;
    let renderedWidth, renderedHeight;
    if (css.objectFit === 'fill') {
      renderedWidth = rect.width;
      renderedHeight = rect.height;
    } else {
      let fit = css.objectFit === 'cover' ? Math.max(fitX, fitY) : Math.min(fitX, fitY);
      if (css.objectFit === 'none') fit = 1;
      if (css.objectFit === 'scale-down') fit = Math.min(1, fit);
      renderedWidth = encodedWidth * fit;
      renderedHeight = encodedHeight * fit;
    }
    const tokens = css.objectPosition.trim().split(/\s+/);
    const px = axisPosition(tokens[0], 'x');
    const py = axisPosition(tokens[1] || '50%', 'y');
    const offsetX = (rect.width - renderedWidth) * px.fraction + px.pixels;
    const offsetY = (rect.height - renderedHeight) * py.fraction + py.pixels;
    const sx = renderedWidth / crop.width;
    const sy = renderedHeight / crop.height;
    const originX = rect.left - parent.left + offsetX - crop.x * sx;
    const originY = rect.top - parent.top + offsetY - crop.y * sy;
    svg.style.left = `${originX}px`;
    svg.style.top = `${originY}px`;
    svg.style.width = `${source.width * sx}px`;
    svg.style.height = `${source.height * sy}px`;
    // The full original source coordinate space is always retained, including
    // on phone where only source x=520..1600 is present in the encoded video.
    svg.setAttribute('preserveAspectRatio', 'none');

    const bounds = {
      left: originX + part.x * sx,
      top: originY + part.y * sy,
      right: originX + (part.x + part.width) * sx,
      bottom: originY + (part.y + part.height) * sy
    };
    const visible = {
      left: Math.max(0, rect.left - parent.left),
      top: Math.max(0, rect.top - parent.top),
      right: Math.min(parent.width, rect.right - parent.left),
      bottom: Math.min(parent.height, rect.bottom - parent.top)
    };
    const margin = 16;
    const controlsSpace = video.controls ? 56 : 0;
    const width = speech.offsetWidth;
    const height = speech.offsetHeight;
    const maxX = Math.max(visible.left + margin, visible.right - margin - width);
    const maxY = Math.max(visible.top + margin, visible.bottom - margin - controlsSpace - height);
    // Keep the card on the part's upper right. Only the card is clamped to the
    // viewport; the colored finger always stays at its exact source position.
    const x = clamp(bounds.right + 14, visible.left + margin, maxX);
    const y = clamp(bounds.top - height * 0.55, visible.top + margin, maxY);
    speech.style.left = `${x}px`;
    speech.style.top = `${y}px`;
    const tailY = clamp((bounds.top + bounds.bottom) / 2 - y - 9, 10, Math.max(10, height - 28));
    speech.style.setProperty('--finger-tail-top', `${tailY}px`);
    layer.dataset.ready = 'true';
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  }

  function watchVideoFrame() {
    if (!video.requestVideoFrameCallback || frameCallback !== null) return;
    frameCallback = video.requestVideoFrameCallback(() => {
      frameCallback = null;
      schedule();
      watchVideoFrame();
    });
  }
  ['loadedmetadata', 'loadeddata', 'seeked', 'timeupdate', 'emptied', 'play', 'pause'].forEach(event => {
    video.addEventListener(event, () => { schedule(); watchVideoFrame(); });
  });
  new ResizeObserver(schedule).observe(video);
  new ResizeObserver(schedule).observe(layer);
  new MutationObserver(schedule).observe(video, {
    attributes: true,
    attributeFilter: ['poster', 'controls']
  });
  if (opening) new MutationObserver(schedule).observe(opening, {
    attributes: true,
    attributeFilter: ['class']
  });
  phone.addEventListener('change', schedule);
  addEventListener('resize', schedule, { passive: true });
  schedule();
  watchVideoFrame();
})();
