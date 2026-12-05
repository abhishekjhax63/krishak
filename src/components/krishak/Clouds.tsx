import { CLOUD } from './assets';

type Layer = { className: string; drift: string; flip?: boolean };
const layers: Layer[] = [
  { className: '-left-[22%] bottom-[-8%] w-[82%] opacity-90', drift: '30s' },
  { className: '-right-[24%] bottom-[-10%] w-[84%] opacity-95', drift: '36s', flip: true },
  { className: 'left-[-8%] bottom-[-26%] w-[116%] opacity-100', drift: '44s' },
];

export function Clouds({ compact = false }: { compact?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%]" aria-hidden="true">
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
