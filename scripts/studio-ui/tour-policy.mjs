export function shouldStartTour({ ready, setupOpen, seen }) {
  return ready && !setupOpen && !seen;
}
