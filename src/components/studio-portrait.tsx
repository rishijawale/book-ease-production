export function portraitIndex(name: string) {
  return Array.from(name).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
}

export function Portrait({ i = 0 }) {
  const skin = ["#c48262", "#a9644c", "#e1a581", "#be7753"][i % 4];
  return (
    <svg className="portrait" viewBox="0 0 50 50" aria-hidden="true">
      <rect width="50" height="50" fill={["#ead2b5", "#e2c5cb", "#ccdbd1", "#edc7a7"][i % 4]} />
      <circle cx="25" cy="13" r="10" fill="#30181e" />
      <path fill="#30181e" d="M8 46Q6 5 25 6Q44 4 43 47Z" />
      <path
        fill={["#802945", "#275451", "#b96349", "#5a2141"][i % 4]}
        d="M3 51Q10 34 25 35Q42 34 47 51Z"
      />
      <path d="M21 29H29L30 38Q25 46 20 38Z" fill={skin} />
      <path fill={skin} d="M14 21Q14 9 25 9Q37 10 36 23Q34 34 25 35Q14 31 14 21Z" />
      <path
        d={
          i % 2
            ? "M12 24Q9 4 26 6Q41 6 37 24Q33 19 29 12Q24 18 12 24"
            : "M12 22Q10 5 25 6Q42 5 38 22Q29 21 25 12Q21 20 12 22"
        }
        fill="#321820"
      />
      <path d="M17 23q2 2 5 0m6 0q3 2 5 0" fill="none" stroke="#301515" strokeWidth="1.2" />
      <path d="M22 29Q25 33 28 29Z" fill="#963149" />
      <g fill="#ffdd95">
        <circle cx="13" cy="29" r="2" />
        <circle cx="37" cy="29" r="2" />
        <circle cx="25" cy="17" r="1.5" />
      </g>
    </svg>
  );
}
