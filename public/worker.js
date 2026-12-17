import { render } from "./audio.js";
const cache = new Map();
let assets = [];
onmessage = ({ data }) => {
  const next = data.p.assets;
  if (
    next.length !== assets.length ||
    next.some((a, i) => a.id !== assets[i].id || a.data !== assets[i].data)
  )
    cache.clear();
  assets = next;
  const audio = render(data.p, data.pattern, cache);
  postMessage({ ...audio, key: data.key }, [
    audio.left.buffer,
    audio.right.buffer,
  ]);
};
