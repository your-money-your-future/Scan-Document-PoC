const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function dimensions(source) {
  return {
    width: source.videoWidth || source.width,
    height: source.videoHeight || source.height
  };
}

function median(values) {
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] || 0;
}

function fitLine(samples) {
  if (samples.length < 4) return null;
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;
  for (const [x, y] of samples) {
    sumX += x;
    sumY += y;
    sumXX += x * x;
    sumXY += x * y;
  }
  const denominator = samples.length * sumXX - sumX * sumX;
  if (Math.abs(denominator) < 0.001) return { slope: 0, intercept: sumY / samples.length };
  const slope = (samples.length * sumXY - sumX * sumY) / denominator;
  return { slope, intercept: (sumY - slope * sumX) / samples.length };
}

function intersection(vertical, horizontal) {
  // vertical: x = slope*y + intercept; horizontal: y = slope*x + intercept
  const denominator = 1 - vertical.slope * horizontal.slope;
  if (Math.abs(denominator) < 0.01) return null;
  const x = (vertical.slope * horizontal.intercept + vertical.intercept) / denominator;
  return { x, y: horizontal.slope * x + horizontal.intercept };
}

export function detectDocumentEdges(source, maxDimension = 320) {
  const sourceSize = dimensions(source);
  if (!sourceSize.width || !sourceSize.height) return null;
  const scale = Math.min(1, maxDimension / Math.max(sourceSize.width, sourceSize.height));
  const width = Math.max(80, Math.round(sourceSize.width * scale));
  const height = Math.max(80, Math.round(sourceSize.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  context.drawImage(source, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i += 1) {
    const offset = i * 4;
    gray[i] = Math.round(pixels[offset] * 0.299 + pixels[offset + 1] * 0.587 + pixels[offset + 2] * 0.114);
  }

  const cornerSamples = [];
  const patchX = Math.max(4, Math.floor(width * 0.08));
  const patchY = Math.max(4, Math.floor(height * 0.08));
  for (let y = 0; y < patchY; y += 2) {
    for (let x = 0; x < patchX; x += 2) {
      cornerSamples.push(gray[y * width + x]);
      cornerSamples.push(gray[y * width + width - 1 - x]);
      cornerSamples.push(gray[(height - 1 - y) * width + x]);
      cornerSamples.push(gray[(height - 1 - y) * width + width - 1 - x]);
    }
  }
  const background = median(cornerSamples);
  const threshold = clamp(background + 22, 145, 225);
  const mask = new Uint8Array(gray.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const smooth = (gray[index] + gray[index - 1] + gray[index + 1] + gray[index - width] + gray[index + width]) / 5;
      mask[index] = smooth >= threshold ? 1 : 0;
    }
  }

  const visited = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  let best = null;
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    let count = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    queue[tail++] = start;
    visited[start] = 1;
    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);
      count += 1;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      const neighbours = [index - 1, index + 1, index - width, index + width];
      for (const next of neighbours) {
        if (next < 0 || next >= mask.length || visited[next] || !mask[next]) continue;
        const nextX = next % width;
        if (Math.abs(nextX - x) > 1) continue;
        visited[next] = 1;
        queue[tail++] = next;
      }
    }
    if (!best || count > best.count) best = { count, minX, maxX, minY, maxY };
  }

  if (!best) return null;
  const areaRatio = best.count / (width * height);
  const boxWidth = best.maxX - best.minX + 1;
  const boxHeight = best.maxY - best.minY + 1;
  const boxRatio = (boxWidth * boxHeight) / (width * height);
  if (areaRatio < 0.16 || boxRatio < 0.24 || boxRatio > 0.96 || boxWidth < width * 0.35 || boxHeight < height * 0.35) return null;

  const left = [];
  const right = [];
  for (let y = best.minY; y <= best.maxY; y += 1) {
    let rowMin = width;
    let rowMax = -1;
    for (let x = best.minX; x <= best.maxX; x += 1) {
      if (mask[y * width + x]) {
        rowMin = Math.min(rowMin, x);
        rowMax = Math.max(rowMax, x);
      }
    }
    if (rowMax - rowMin > boxWidth * 0.55) {
      left.push([y, rowMin]);
      right.push([y, rowMax]);
    }
  }
  const top = [];
  const bottom = [];
  for (let x = best.minX; x <= best.maxX; x += 1) {
    let columnMin = height;
    let columnMax = -1;
    for (let y = best.minY; y <= best.maxY; y += 1) {
      if (mask[y * width + x]) {
        columnMin = Math.min(columnMin, y);
        columnMax = Math.max(columnMax, y);
      }
    }
    if (columnMax - columnMin > boxHeight * 0.55) {
      top.push([x, columnMin]);
      bottom.push([x, columnMax]);
    }
  }

  const leftLine = fitLine(left);
  const rightLine = fitLine(right);
  const topLine = fitLine(top);
  const bottomLine = fitLine(bottom);
  if (!leftLine || !rightLine || !topLine || !bottomLine) return null;
  const rawCorners = [
    intersection(leftLine, topLine),
    intersection(rightLine, topLine),
    intersection(rightLine, bottomLine),
    intersection(leftLine, bottomLine)
  ];
  if (rawCorners.some(point => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y))) return null;
  const corners = rawCorners.map(point => ({
    x: clamp(point.x / width, 0, 1),
    y: clamp(point.y / height, 0, 1)
  }));
  return { corners, confidence: clamp((areaRatio - 0.16) / 0.55, 0, 1), areaRatio };
}

export function cropToDetectedDocument(sourceCanvas, detection, maxDimension = 2048) {
  if (!detection?.corners?.length) return sourceCanvas;
  const xs = detection.corners.map(point => point.x * sourceCanvas.width);
  const ys = detection.corners.map(point => point.y * sourceCanvas.height);
  const paddingX = sourceCanvas.width * 0.008;
  const paddingY = sourceCanvas.height * 0.008;
  const left = clamp(Math.min(...xs) - paddingX, 0, sourceCanvas.width - 1);
  const top = clamp(Math.min(...ys) - paddingY, 0, sourceCanvas.height - 1);
  const right = clamp(Math.max(...xs) + paddingX, left + 1, sourceCanvas.width);
  const bottom = clamp(Math.max(...ys) + paddingY, top + 1, sourceCanvas.height);
  const cropWidth = right - left;
  const cropHeight = bottom - top;
  const scale = Math.min(1, maxDimension / Math.max(cropWidth, cropHeight));
  const output = document.createElement("canvas");
  output.width = Math.round(cropWidth * scale);
  output.height = Math.round(cropHeight * scale);
  output.getContext("2d", { alpha: false }).drawImage(
    sourceCanvas,
    left,
    top,
    cropWidth,
    cropHeight,
    0,
    0,
    output.width,
    output.height
  );
  return output;
}
