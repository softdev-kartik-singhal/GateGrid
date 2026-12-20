import type { EventInfo } from './api';
export function Wave() {
  return (
    <svg
      className="wave"
      aria-hidden="true"
      viewBox="0 0 1100 360"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="thread" x2=".85" y2=".45">
          <stop stopColor="#3157ff" />
          <stop offset=".55" stopColor="#76dbff" />
          <stop offset="1" stopColor="#ab80ff" />
        </linearGradient>
        <pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".8" fill="#819aff" opacity=".52" />
        </pattern>
      </defs>
      <path d="M0 0 H1100V360H0Z" fill="url(#dots)" />
      {Array.from({ length: 94 }, (_, i) => {
        const t = i / 93;
        return (
          <path
            key={i}
            d={
              'M 230 ' +
              (415 - 160 * t) +
              ' C 530 ' +
              (440 - 430 * t) +
              ' 580 ' +
              (30 + 550 * t) +
              ' 805 ' +
              (167 - 192 * t) +
              ' S 1100 ' +
              (115 + 470 * t) +
              ' 1230 ' +
              (65 + 180 * t)
            }
            fill="none"
            stroke="url(#thread)"
            strokeWidth="1.15"
            opacity={0.45 + 0.5 * t}
          />
        );
      })}
    </svg>
  );
}
export function Poster({ event: e }: { event: EventInfo }) {
  const music = e.category === 'Music',
    design = e.category === 'Design';
  return (
    <div className={'poster ' + e.category} aria-hidden="true">
      <svg viewBox="0 0 380 186" preserveAspectRatio="xMidYMid slice">
        {music
          ? Array.from({ length: 35 }, (_, i) => (
              <path
                key={i}
                d={'M' + (i * 12 - 160) + ' 205 q200 -120 120 -250'}
                stroke="currentColor"
                strokeWidth="6"
                fill="none"
                transform={'rotate(' + i * 1.5 + ' 220 90)'}
              />
            ))
          : design
            ? Array.from({ length: 20 }, (_, i) => (
                <rect
                  key={i}
                  x="176"
                  y="-25"
                  width="177"
                  height="180"
                  rx="20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  transform={
                    'rotate(' +
                    7 * i +
                    ' 262 86) scale(' +
                    (1 - i * 0.025) +
                    ') translate(' +
                    8 * i +
                    ' ' +
                    4 * i +
                    ')'
                  }
                />
              ))
            : Array.from({ length: 28 }, (_, i) => (
                <ellipse
                  key={i}
                  cx="282"
                  cy="90"
                  rx="132"
                  ry="54"
                  transform={'rotate(' + i * 6.43 + ' 282 90)'}
                  stroke="currentColor"
                  strokeWidth="2"
                  fill="none"
                />
              ))}
      </svg>
      <b>{e.name}</b>
    </div>
  );
}
