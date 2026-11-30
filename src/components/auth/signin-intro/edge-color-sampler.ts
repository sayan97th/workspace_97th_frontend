/**
 * Letterbox helpers for the sign in intro. The video is always shown whole (never cropped),
 * so on screens of another shape there is empty space on two sides. That space is painted
 * with the background color of the video's own edge, sampled live, so the frame seems to
 * extend to the screen edges on any device.
 */

/** "y": bands above and below, "x": bands left and right, "none": the video fills the screen. */
export type BandAxis = "x" | "y" | "none";

/** Colors of the start band (top or left) and the end band (bottom or right). */
export type BandColors = { start: string; end: string };

/** Which sides are left empty when a video of `video_aspect` is fitted whole into the box. */
export const getBandAxis = (box_width: number, box_height: number, video_aspect: number): BandAxis => {
  if (box_width <= 0 || box_height <= 0) return "none";
  // Under a pixel and a half the bands would be invisible slivers, treat them as none.
  if (box_height - box_width / video_aspect > 1.5) return "y";
  if (box_width - box_height * video_aspect > 1.5) return "x";
  return "none";
};

const SAMPLE_COUNT = 24;
// Rows or columns this far in from the edge, encoders leave soft artifacts on the outermost pixels.
const EDGE_INSET = 2;
// Share of an edge the frame background needs to cover to win over shapes touching that edge.
const BACKGROUND_MIN_SHARE = 0.2;

type ColorBucket = { count: number; red: number; green: number; blue: number };
type EdgeName = "top" | "bottom" | "left" | "right";

// 16 levels per channel: compression noise lands in the same bucket.
const getBucketKey = (red: number, green: number, blue: number) => ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4);

const collectBuckets = (pixels: number[][]) => {
  const buckets = new Map<number, ColorBucket>();
  pixels.forEach(([red, green, blue]) => {
    const key = getBucketKey(red, green, blue);
    const bucket = buckets.get(key) ?? { count: 0, red: 0, green: 0, blue: 0 };
    bucket.count += 1;
    bucket.red += red;
    bucket.green += green;
    bucket.blue += blue;
    buckets.set(key, bucket);
  });
  return buckets;
};

const getLargestBucketKey = (buckets: Map<number, ColorBucket>) => {
  let largest_key = -1;
  let largest_count = 0;
  buckets.forEach((bucket, key) => {
    if (bucket.count > largest_count) {
      largest_key = key;
      largest_count = bucket.count;
    }
  });
  return largest_key;
};

const toCssColor = (bucket: ColorBucket) => {
  const average = (sum: number) => Math.round(sum / Math.max(bucket.count, 1));
  return `rgb(${average(bucket.red)} ${average(bucket.green)} ${average(bucket.blue)})`;
};

/**
 * The background color of one edge. The frame background is the most common color around
 * the whole perimeter; when it also shows on this edge it wins, so the wordmark cut by the
 * bottom of the closing scene does not tint the bottom band. When the edge has none of it
 * (the instant the video wipes from ink to red) the edge's own most common color is used.
 */
const getEdgeBackground = (edge_pixels: number[][], frame_background_key: number) => {
  const buckets = collectBuckets(edge_pixels);
  const background_bucket = buckets.get(frame_background_key);
  if (background_bucket && background_bucket.count >= edge_pixels.length * BACKGROUND_MIN_SHARE) {
    return toCssColor(background_bucket);
  }
  const own_bucket = buckets.get(getLargestBucketKey(buckets));
  return own_bucket ? toCssColor(own_bucket) : null;
};

/**
 * Returns a function that reads the two band colors of the current video frame along `axis`,
 * or null when the browser cannot sample (no canvas, frame not decoded yet).
 * Each call draws the four edge lines of the frame into a tiny canvas (nearest neighbor,
 * 24 samples per edge), cheap enough to run several times a second on a phone.
 */
export const createEdgeColorSampler = () => {
  // Rows 0 and 1 hold the top and bottom edges, columns 0 and 1 (from row 2) the left and right.
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_COUNT;
  canvas.height = SAMPLE_COUNT + 2;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.imageSmoothingEnabled = false;

  const readEdges = (video: HTMLVideoElement, video_width: number, video_height: number) => {
    context.drawImage(video, 0, EDGE_INSET, video_width, 1, 0, 0, SAMPLE_COUNT, 1);
    context.drawImage(video, 0, video_height - EDGE_INSET - 1, video_width, 1, 0, 1, SAMPLE_COUNT, 1);
    context.drawImage(video, EDGE_INSET, 0, 1, video_height, 0, 2, 1, SAMPLE_COUNT);
    context.drawImage(video, video_width - EDGE_INSET - 1, 0, 1, video_height, 1, 2, 1, SAMPLE_COUNT);
    const data = context.getImageData(0, 0, SAMPLE_COUNT, SAMPLE_COUNT + 2).data;

    const readPixel = (x: number, y: number) => {
      const index = (y * SAMPLE_COUNT + x) * 4;
      return [data[index], data[index + 1], data[index + 2]];
    };
    const samples = Array.from({ length: SAMPLE_COUNT }, (_, index) => index);

    const edges: Record<EdgeName, number[][]> = {
      top: samples.map((index) => readPixel(index, 0)),
      bottom: samples.map((index) => readPixel(index, 1)),
      left: samples.map((index) => readPixel(0, index + 2)),
      right: samples.map((index) => readPixel(1, index + 2)),
    };
    return edges;
  };

  return (video: HTMLVideoElement, axis: Exclude<BandAxis, "none">): BandColors | null => {
    const video_width = video.videoWidth;
    const video_height = video.videoHeight;
    if (!video_width || !video_height || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;

    try {
      const edges = readEdges(video, video_width, video_height);
      const frame_background_key = getLargestBucketKey(
        collectBuckets([...edges.top, ...edges.bottom, ...edges.left, ...edges.right])
      );
      const [start_edge, end_edge]: [EdgeName, EdgeName] = axis === "y" ? ["top", "bottom"] : ["left", "right"];
      const start = getEdgeBackground(edges[start_edge], frame_background_key);
      const end = getEdgeBackground(edges[end_edge], frame_background_key);
      return start && end ? { start, end } : null;
    } catch {
      // Frame not ready (Firefox throws while seeking) or a tainted canvas: keep the last colors.
      return null;
    }
  };
};
