import { memo } from 'react';

// Stable stars and ripples, even as the timer updates.
export const NightSea = memo(function NightSea() {
  let seed = 42;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  return <svg className="night-sea" aria-hidden="true" viewBox="0 0 1100 216" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#102342"/><stop offset=".43" stopColor="#24557a"/><stop offset=".71" stopColor="#67bfc8"/><stop offset="1" stopColor="#164768"/>
      </linearGradient>
      <linearGradient id="water" x2="0" y2="1"><stop stopColor="#34859d"/><stop offset="1" stopColor="#0b2746"/></linearGradient>
      <linearGradient id="beam"><stop stopColor="#ffeabe" stopOpacity="0"/><stop offset="1" stopColor="#fff4c7" stopOpacity=".76"/></linearGradient>
      <radialGradient id="halo"><stop stopColor="#eafff9" stopOpacity=".65"/><stop offset="1" stopColor="#b1edff" stopOpacity="0"/></radialGradient>
      <linearGradient id="shade"><stop stopColor="#11273e"/><stop offset=".34" stopColor="#11273e" stopOpacity=".97"/><stop offset=".72" stopColor="#11273e" stopOpacity="0"/></linearGradient>
      <path id="pine" d="M0 0l-5 17 3-2-6 14 5-3-7 14h20L3 26l5 3-6-14 3 2z"/>
    </defs>
    <path fill="url(#sky)" d="M0 0H1100V216H0z"/>
    {Array.from({length:150},(_,i)=><circle key={i} cx={340+rand()*760} cy={rand()*131} r={rand()*.95+.2} opacity={.25+rand()*.72} fill="white"/>)}
    <circle cx="763" cy="63" r="115" fill="url(#halo)"/>
    <circle cx="763" cy="63" r="26" fill="#e7fffa"/>
    <path fill="#a7dbe5" opacity=".27" d="M633 78l69-4 22-4 24 4 43 2zM779 90l39-6 14 2 64 5zM475 54l65-3 30-3 43 6z"/>
    <path fill="#437d99" d="M420 141L590 85l40 23 13-2 50 19 24-5 51 19 139-38 44 36v20H400"/>
    <path fill="#235170" d="M400 90l102-24 73 35 42 10 36 17 56 14H400M798 144l63-19 13 1 40-18 41 32z"/>
    <path fill="#143553" d="M370 69l97 9 55 34 37 4 33 19 65 11H370"/>
    <path fill="url(#water)" d="M0 144H1100V216H0z"/>
    {Array.from({length:270},(_,i)=>{
      const y=rand()*72, light=i<105;
      return <rect key={i} x={light?757+(rand()-.5)*(30+y*1.7):430+rand()*650} y={144+y} width={rand()*(light?24:63)} height={rand()*1.6+.3} rx="1" fill={light?'#c9fffa':'#83cada'} opacity={rand()*(light?.68:.33)}/>
    })}
    <path fill="url(#beam)" d="M949 60L593 12l-1 96 357-43z"/>
    <g transform="translate(949 62)">
      <circle r="35" fill="url(#halo)"/>
      <path fill="#c6dce0" d="M-6 7h12l7 65h-26z"/><path fill="#4d6a80" d="M1 7h5l7 65H3z"/>
      <path fill="#19334a" d="M-11 5h22v5h-22zM-10-5L0-14 10-5zM-2-17h3v6h-3zM-4 19h3v7h-3zM-5 38h3v7h-3z"/>
      <path fill="#ffedb4" d="M-6-5H6V5H-6z"/>
      <path stroke="#21374a" d="M-6-5V5M2-5V5M6-5V5"/>
      <path fill="#a3c1c6" d="M-37 57h29v14h-29z"/>
      <path fill="#14253e" d="M-41 58l9-10h19l8 10z"/>
      <path fill="#ffe6a2" d="M-33 61h5v6h-5zM-23 61h5v6h-5z"/>
    </g>
    <g fill="#0d253e">
      {Array.from({length:28},(_,i)=>{const x=973+i*5;return <use key={i} href="#pine" transform={`translate(${x} ${137-(x-973)*.36}) scale(${rand()*.94+.34}) translate(0 -40)`}/>})}
      <path d="M1100 66l-37 29-34 3-44 25-65 5-27 10-8 10-47 13 61 3 34 12 167-6z"/>
    </g>
    <path fill="#08192e" d="M1100 104l-53 33-36 4-28 23-58 7-23 13-34 3-22 10 58 5 22 14h174zM310 127l154 2 32 16 62 9 20 12 70 11-49 7-80 32H310z"/>
    <path d="M637 66q6-1 9 4 2-7 10-8m10-8q5 0 7 3 3-5 8-5m-14 24q5 0 7 3 3-5 8-5" fill="none" stroke="#132d48" strokeWidth="2"/>
    <path fill="url(#shade)" d="M0 0H1100V216H0z"/>
  </svg>
});
