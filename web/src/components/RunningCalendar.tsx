// One seamless loading loop for the panel and public booking routes.
export type CalendarAnimation = "running" | "waiting" | "sipping";

export default function RunningCalendar({ variant: _variant = "running" }: { variant?: CalendarAnimation }) {
  return <svg className="turnits-runner-animation turnits-morph-loader" viewBox="0 0 191 144" aria-hidden="true" focusable="false" fill="none" stroke="#202020" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <g className="loader-orbit">
      <circle cx="96" cy="72" r="28" stroke="#202020" strokeWidth="2" strokeDasharray="126 50" />
      <circle cx="96" cy="44" r="3" fill="#202020" stroke="none" />
    </g>
    <g className="loader-calendar">
      <path d="M39 18 16 115q-1 3 3 3l33 7 1-102Z" fill="#fff" strokeWidth="1.7" />
      <path d="M18 116q19-7 31 2M39 20l8 97M23 112q11-4 21 2" strokeWidth="1" />
      <path d="M101 117q7 9 12 11M142 111q8 8 12 10" />
      <path d="M112 127q-3-12 3-15 6-2 10 6l-10 12q-2 2-3-3ZM154 121q-1-12 8-16 5-2 5 5-1 9-10 15-4 2-3-4Z" fill="#fff" />
      <path d="M43 17q-2-2 1-3l85 1q4 0 5 4l17 91q1 3-3 4l-94 12q-4 1-4-3Z" fill="#fff" />
      <path d="M48 69 139 62M55 77l86-8M60 84l82-9M62 91l82-9M64 99l81-9M67 107l79-9M67 70l10 48M83 67l8 48M99 66l7 47M116 65l7 46M132 64l8 45" strokeWidth=".9" />
      {[49, 67, 85, 103, 121].map(x => <path key={x} d={`M${x} 23q-5-11-1-12 7-2 8 10`} />)}
      <ellipse cx="87" cy="49" rx="1.6" ry="3.3" fill="#202020" stroke="none" /><ellipse cx="110" cy="47" rx="1.6" ry="3.3" fill="#202020" stroke="none" />
      <path d="M94 58q5 4 10-1M72 74q3 10 11 10t11-9M91 75q5 10 13 9t9-11" strokeWidth="1" />
      <path d="M51 69q-4 11 3 15l10 4M122 70q-8 1-15 6l-12 3" />
      <path d="M63 84q6-1 8 5l-5 5q-7 0-8-5ZM115 65q5-8 12-4l8 4M134 60q7-4 9 1l-4 7q-5 3-9-2Z" fill="#fff" />
    </g>
  </svg>;
}
