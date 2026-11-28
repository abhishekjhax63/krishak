import {
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useScroll,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { useEffect, useRef, useState } from 'react';

export interface CarouselCard {
  title: string;
  desc: string;
  img: string;
  pos: string;
}

const STEP = 360 / 5;

function Card({
  i,
  rot,
  radius,
  title,
  img,
  pos,
}: {
  i: number;
  rot: MotionValue<number>;
  radius: number;
  title: string;
  img: string;
  pos: string;
}) {
  const angle = useTransform(rot, (r) => i * STEP + r);
  const transform = useTransform(angle, (a) => `rotateY(${a}deg) translateZ(${radius}px)`);
  const brightness = useTransform(angle, (a) => {
    const c = Math.cos((a * Math.PI) / 180);
    return `brightness(${0.55 + 0.45 * Math.max(c, 0)})`;
  });
  return (
    <motion.div
      style={{ transform, filter: brightness }}
      className="absolute inset-0 overflow-hidden rounded-[28px] shadow-card [backface-visibility:hidden]"
    >
      <img
        src={img}
        alt=""
        loading="lazy"
        draggable={false}
        style={{ objectPosition: pos }}
        className="size-full object-cover"
      />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-forest-deep/85 to-transparent" />
      <h3 className="absolute inset-x-6 bottom-7 text-2xl font-semibold leading-tight tracking-tight text-on-image">
        {title}
      </h3>
    </motion.div>
  );
}

/** 3D rotating feature carousel — drag, scroll-reaction and timed snapping. */
export function CardCarousel({ items }: { items: CarouselCard[] }) {
  const cards = items.slice(0, 5);
  const count = Math.max(cards.length, 1);
  const step = 360 / count;
  const wrap = useRef<HTMLDivElement>(null);
  const rot = useMotionValue(0);
  const [active, setActive] = useState(0);
  const [radius, setRadius] = useState(360);
  const dragging = useRef(false);
  const { scrollYProgress } = useScroll({ target: wrap, offset: ['start end', 'end start'] });
  const scrollRot = useTransform(scrollYProgress, [0, 1], [18, -18]);
  const total = useTransform(
    [rot, scrollRot] as MotionValue<number>[],
    (values: number[]) => (values[0] ?? 0) + (values[1] ?? 0)
  );

  useMotionValueEvent(total, 'change', (v) => {
    setActive(((Math.round(-v / step) % count) + count) % count);
  });

  useEffect(() => {
    const r = () => setRadius(window.innerWidth < 640 ? 230 : 380);
    r();
    window.addEventListener('resize', r);
    const id = window.setInterval(() => {
      if (!dragging.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        snap(Math.round(rot.get() / step) * step - step);
      }
    }, 4800);
    return () => {
      window.removeEventListener('resize', r);
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const snap = (to: number) => animate(rot, to, { type: 'spring', stiffness: 80, damping: 18 });
  const current = cards[active] ?? cards[0];

  return (
    <div ref={wrap}>
      <motion.div
        className="relative mx-auto h-[420px] cursor-grab touch-pan-y active:cursor-grabbing sm:h-[500px]"
        style={{ perspective: 1300 }}
        onPanStart={() => {
          dragging.current = true;
        }}
        onPan={(_, info) => rot.set(rot.get() + info.delta.x * 0.28)}
        onPanEnd={(_, info) => {
          dragging.current = false;
          snap(Math.round((rot.get() + info.velocity.x * 0.04) / step) * step);
        }}
      >
        <div className="preserve-3d absolute left-1/2 top-1/2 h-[340px] w-[230px] -translate-x-1/2 -translate-y-1/2 sm:h-[430px] sm:w-[310px]">
          <motion.div className="preserve-3d absolute inset-0" style={{ z: -radius }}>
            {cards.map((c, i) => (
              <Card key={c.title} i={i} rot={total} radius={radius} title={c.title} img={c.img} pos={c.pos} />
            ))}
          </motion.div>
        </div>
      </motion.div>
      <div className="mx-auto mt-6 h-20 max-w-md overflow-hidden text-center" aria-live="polite">
        <motion.p
          key={current?.desc}
          initial={{ y: 40, clipPath: 'inset(100% 0 0 0)' }}
          animate={{ y: 0, clipPath: 'inset(0% 0 0 0)' }}
          transition={{ type: 'spring', stiffness: 180, damping: 22 }}
          className="text-base leading-relaxed text-muted-foreground"
        >
          {current?.desc}
        </motion.p>
      </div>
      <div className="mt-2 flex justify-center gap-2">
        {cards.map((c, i) => (
          <button
            key={c.title}
            type="button"
            aria-label={c.title}
            onClick={() => snap(-i * step - scrollRot.get())}
            className={`h-1.5 rounded-full transition-all ${i === active ? 'w-8 bg-emerald' : 'w-1.5 bg-border'}`}
          />
        ))}
      </div>
    </div>
  );
}
