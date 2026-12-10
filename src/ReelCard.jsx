import { useEffect, useRef, useState } from "react";

const ROW_H = 48;       // height of one genre row in the center reel
const STEPS = 26;       // how many genre names scroll past before the winner
const SPIN_MS = 2800;   // reel scroll duration
const RING_MS = 3000;   // ring rotation, slightly longer so it coasts to a stop
const MASK =
  "linear-gradient(to bottom, transparent 0%, black 28%, black 72%, transparent 100%)";

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
// a random genre that differs from `not`, so the winner never sits next to a duplicate of itself
const pickNot = (arr, not) => {
  if (arr.length < 2) return arr[0];
  let g;
  do g = pick(arr); while (g === not);
  return g;
};
// long names need smaller text to fit inside the circle
const sizeFor = (n) => (n.length <= 8 ? "text-xl" : n.length <= 12 ? "text-base" : "text-sm");
const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Picks a genre with an even 50/50 shot at mainstream vs. niche,
// then a random pick within that tier. Falls back to the full pool
// if one tier is somehow empty.
function pickEvenMix(genres) {
  const mainstream = genres.filter((g) => g.tier === "mainstream");
  const niche = genres.filter((g) => g.tier === "niche");

  const useMainstream = Math.random() < 0.5;
  let pool = useMainstream ? mainstream : niche;

  if (pool.length === 0) {
    pool = genres;
  }

  return pool[Math.floor(Math.random() * pool.length)];
}

export default function ReelCard({ genres, onSettled }) {
  const [items, setItems] = useState([]);     // empty until the first spin
  const [target, setTarget] = useState(null); // index of the landed genre
  const [offset, setOffset] = useState(0);
  const [animating, setAnimating] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [landed, setLanded] = useState(false); // drives the landing flash/glow
  const [rotation, setRotation] = useState(0);
  const lastGenre = useRef(null);
  const timers = useRef([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  function spin() {
    if (spinning) return;
    const final = pick(genres);
    setLanded(false);

    // Reduced motion: skip the scroll and show the result immediately
    if (prefersReducedMotion()) {
      setAnimating(false);
      setItems([pickNot(genres, final), final, pickNot(genres, final)]);
      setOffset(0);
      setTarget(1);
      lastGenre.current = final;
      onSettled?.(final);
      return;
    }

    // [before, current, ...scrolling names, winner, after]
    const start = lastGenre.current ?? pick(genres);
    const run = Array.from({ length: STEPS }, () => pick(genres));
    run[STEPS - 1] = pickNot(genres, final);
    const list = [pick(genres), start, ...run, final, pickNot(genres, final)];
    const finalIdx = list.length - 2;

    setSpinning(true);
    setAnimating(false);
    setItems(list);
    setTarget(null);
    setOffset(0);
    setRotation((r) => r + 1080 + Math.floor(Math.random() * 360));

    // two frames so the browser paints the reset position before animating
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setAnimating(true);
        setOffset((finalIdx - 1) * ROW_H);
      });
    });

    timers.current.push(
      setTimeout(() => {
        lastGenre.current = final;
        setTarget(finalIdx);
        setSpinning(false);
        setLanded(true);
        onSettled?.(final);
        timers.current.push(setTimeout(() => setLanded(false), 1400));
      }, SPIN_MS + 50)
    );
  }

  return (
    <div>
      <div className="relative mx-auto w-[232px] h-[232px] my-6">
        {/* pointer */}
        <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-10 w-0 h-0 border-x-[8px] border-x-transparent border-t-[14px] border-t-accent" />

        {/* rotating ring: glows while spinning, flashes cyan on landing */}
        <div
          className={
            "absolute inset-0 rounded-full border-2 border-t-accent " +
            (landed ? "border-accent " : "border-brand ") +
            (spinning ? "shadow-[0_0_24px_rgba(29,107,239,0.5)]" : "")
          }
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: `transform ${RING_MS}ms cubic-bezier(0.15, 0.75, 0.25, 1), border-color 400ms, box-shadow 400ms`
          }}
        />

        {/* center circle holding the mini reel */}
        <div
          className={
            "absolute inset-[32px] rounded-full bg-panel border overflow-hidden transition-all duration-500 motion-reduce:transition-none " +
            (landed
              ? "border-accent scale-105 shadow-[0_0_36px_rgba(34,211,238,0.55)]"
              : "border-accent/60")
          }
        >
          {items.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <i className="ti ti-disc text-accent text-3xl" aria-hidden="true"></i>
            </div>
          ) : (
            <>
              {/* selection band marking the middle row */}
              <div
                className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-lg border-y border-accent/25 pointer-events-none"
                style={{ height: ROW_H }}
              />
              {/* viewport: 3 rows tall, faded top and bottom */}
              <div
                className="absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden"
                style={{ height: ROW_H * 3, WebkitMaskImage: MASK, maskImage: MASK }}
                aria-hidden="true"
              >
                <div
                  style={{
                    transform: `translateY(-${offset}px)`,
                    transition: animating
                      ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.7, 0.2, 1)`
                      : "none"
                  }}
                >
                  {items.map((name, i) => (
                    <div
                      key={i}
                      style={{ height: ROW_H }}
                      className="flex items-center justify-center px-5"
                    >
                      <span
                        className={
                          "text-center font-semibold uppercase tracking-wide leading-tight transition-colors duration-500 motion-reduce:transition-none " +
                          sizeFor(name) +
                          (!spinning && i !== target ? " text-muted" : " text-white")
                        }
                      >
                        {name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* announce only the final result to screen readers, not every name that scrolls by */}
        <p className="sr-only" aria-live="polite">
          {!spinning && target !== null ? `Selected genre: ${items[target]}` : ""}
        </p>
      </div>

      <p className="text-sm text-muted text-center mb-4">Your next discovery awaits.</p>

      <button
        onClick={spin}
        disabled={spinning}
        className="w-full py-3.5 rounded-xl bg-brand border border-blue-400/40 text-white text-sm font-semibold tracking-wide uppercase flex items-center justify-center gap-2 disabled:opacity-60"
      >
        <i
          className={"ti ti-refresh text-lg " + (spinning ? "animate-spin motion-reduce:animate-none" : "")}
          aria-hidden="true"
        ></i>
        <span>Spin the wheel</span>
      </button>
    </div>
  );
}