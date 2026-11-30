// Both preloaders share the wide, folded, black-line Agendita from the empty-state art.
export type CalendarAnimation = "running" | "waiting" | "sipping";

export default function RunningCalendar({ variant = "running" }: { variant?: CalendarAnimation }) {
  const sipping = variant === "sipping";
  return <svg className={`turnits-runner-animation is-${variant}`} viewBox="0 0 191 144" role="img" aria-label={sipping ? "Agendita tomando una malteada" : "Agendita corriendo"} fill="none" stroke="#202020" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <g className="agendita-character">
      <g className="agendita-side" strokeWidth="1.7">
        <path d="M39 18 16 115q-1 3 3 3l33 7 1-102Z" fill="#fff" />
        <path d="M18 116q19-7 31 2M39 20l8 97M23 112q11-4 21 2" strokeWidth="1" />
      </g>
      <g className="agendita-back-foot"><path d="M101 117q7 9 12 11"/><path d="M112 127q-3-12 3-15 6-2 10 6l-10 12q-2 2-3-3Z" fill="#fff"/></g>
      <g className="agendita-front-foot"><path d="M142 111q8 8 12 10"/><path d="M154 121q-1-12 8-16 5-2 5 5-1 9-10 15-4 2-3-4Z" fill="#fff"/></g>
      <g className="agendita-body">
        <path d="M43 17q-2-2 1-3l85 1q4 0 5 4l17 91q1 3-3 4l-94 12q-4 1-4-3Z" fill="#fff" />
        <path d="M48 69 139 62M55 77l86-8M60 84l82-9M62 91l82-9M64 99l81-9M67 107l79-9M67 70l10 48M83 67l8 48M99 66l7 47M116 65l7 46M132 64l8 45" strokeWidth=".9" />
        {[49,67,85,103,121].map(x => <path key={x} d={`M${x} 23q-5-11-1-12 7-2 8 10`} />)}
        <ellipse cx="87" cy="49" rx="1.6" ry="3.3" fill="#202020" stroke="none"/><ellipse cx="110" cy="47" rx="1.6" ry="3.3" fill="#202020" stroke="none"/>
        <path d="M94 58q5 4 10-1" strokeWidth="1.2" />
        <path d="M72 74q3 10 11 10t11-9M91 75q5 10 13 9t9-11" strokeWidth="1" />
      </g>
      <g className={sipping ? "agendita-sip-arm" : "agendita-front-arm"}>
        <path d="M122 70q-8 1-15 6l-12 3" />
        {sipping ? <><path d="M113 60h20l-3 18h-14Z" fill="#fff"/><path d="m122 60 7-16 5-2"/><path d="M112 60h22"/><path d="M122 66q-8-4-10 2-1 7 8 7" fill="#fff"/></> : <><path d="M115 65q5-8 12-4l8 4"/><path d="M134 60q7-4 9 1l-4 7q-5 3-9-2Z" fill="#fff"/></>}
      </g>
      <g className="agendita-back-arm"><path d="M51 69q-4 11 3 15l10 4"/><path d="M63 84q6-1 8 5l-5 5q-7 0-8-5Z" fill="#fff"/></g>
    </g>
    {variant === "running" && <g className="agendita-motion" strokeWidth="1.2"><path d="M154 48h10m-9 7 9 2M22 87h9m-11 6h7"/></g>}
    {sipping && <g className="agendita-sip-marks" strokeWidth="1.2"><path d="m154 59 8-7m-5 14 9-2m-14-18 4-8"/></g>}
  </svg>;
}
