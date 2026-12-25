/** Bandera sencilla de cada país con liga (dibujada aquí, sin imágenes). Es un adorno: el nombre del país va siempre al lado */
const bands = (colors: string[], vertical: boolean) => colors.map((c, i) => (vertical
  ? <rect key={i} x={i * (30 / colors.length)} width={30 / colors.length + 0.2} height="20" fill={c} />
  : <rect key={i} y={i * (20 / colors.length)} width="30" height={20 / colors.length + 0.2} fill={c} />));

const FLAGS: Record<string, React.ReactNode> = {
  esp: <><rect width="30" height="20" fill="#aa151b" /><rect y="5" width="30" height="10" fill="#f1bf00" /></>,
  ita: bands(['#008c45', '#f4f5f0', '#cd212a'], true),
  fra: bands(['#0055a4', '#ffffff', '#ef4135'], true),
  ger: bands(['#111111', '#dd0000', '#ffcc00'], false),
  gre: (
    <>
      {bands(['#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf', '#fff', '#0d5eaf'], false)}
      <rect width="11.1" height="11.1" fill="#0d5eaf" /><path d="M5.55 0v11.1M0 5.55h11.1" stroke="#fff" strokeWidth="2.2" />
    </>
  ),
  tur: (
    <>
      <rect width="30" height="20" fill="#e30a17" /><circle cx="11" cy="10" r="5" fill="#fff" /><circle cx="12.3" cy="10" r="4" fill="#e30a17" />
      <path d="m15.2 10 4.5 1.45-2.8-3.8v4.7l2.8-3.8z" fill="#fff" />
    </>
  ),
};

export function Flag({ id }: { id: string }) {
  return <svg className="flag" viewBox="0 0 30 20" width="36" height="24" aria-hidden="true" focusable="false">{FLAGS[id]}</svg>;
}
