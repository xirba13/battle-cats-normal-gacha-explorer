// Runs the path search off the main thread so the page never freezes, even on
// slow phones. The page terminates this worker when the inputs change.
import { findPaths } from "./search.js";

self.onmessage = (e) => {
  const { id, input, options } = e.data;
  try {
    const result = findPaths(input, {
      ...options,
      // A preliminary order may still have hundreds of unnecessary steps.
      // Keep it off the tracker until the planner settles on a route.
      onUpdate: ({ paths, stats }) => self.postMessage({
        id, type: "progress", result: { paths: [], stats: { ...stats, hits: paths[0]?.appearances ?? 0 } },
      }),
    });
    self.postMessage({ id, type: "done", result });
  } catch (err) {
    self.postMessage({ id, type: "error", message: String(err?.message || err) });
  }
};
