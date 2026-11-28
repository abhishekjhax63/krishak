import { CLOUD } from './assets';

type Layer = { className: string; drift: string; flip?: boolean };

const layers: Layer[] = [
  { className: '-left-[14%] bottom-[-12%] w-[50%] opacity-80', drift: '52s' },
  { className: '-right-[16%] bottom-[-14%] w-[52%] opacity-80', drift: '60s', flip: true },
  { className: 'left-[6%] bottom-[-26%] w-[70%] opacity-55', drift: '72s' },
];

export function Clouds({ compact = false }: { compact?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%]" aria-hidden="true">
      {layers.slice(compact ? 1 : 0).map((l) => (
        <img
          key={l.drift}
          src={CLOUD}
          alt=""
          decoding="async"
          style={{ ['--drift' as string]: l.drift }}
          className={`cloud-drift absolute max-w-none select-none ${l.className} ${l.flip ? '-scale-x-100' : ''}`}
        />
      ))}
    </div>
  );
}
