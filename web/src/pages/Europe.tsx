// Quién juega en Europa: los clubes de la Euroliga según cómo entran y, en verano, las plazas de la temporada siguiente.
import { EUROPE, type EuroClub, type EuroEntry, seasonText } from '../api';

export interface NextPlaces { season: number; mine: string | null; EL: EuroEntry; EC: Countries; BCL: Countries }
type Countries = { country: string; clubs: EuroClub[] }[];

const Names = ({ clubs, userId }: { clubs: EuroClub[]; userId: string | null }) => (
  <>{clubs.map((c, i) => <span key={c.id}>{i > 0 && ', '}<a className={c.id === userId ? 'strong' : ''} href={'#/club/' + c.id}>{c.name}</a></span>)}</>
);

/** Clubes de la Euroliga, por cómo entran */
export function EuroEntries({ entry, userId }: { entry: EuroEntry; userId: string | null }) {
  const title = { franquicia: 'Con franquicia', licencia: `Con licencia hasta ${seasonText(entry.until)}`, eurocup: 'Por la final de la Eurocup', invitacion: 'Por invitación' };
  return <dl className="euro-list">{entry.groups.map(g => <div key={g.way}><dt>{title[g.way]}</dt><dd><Names clubs={g.clubs} userId={userId} /></dd></div>)}</dl>;
}

/** Formato de la Euroliga de 24 equipos y qué hace falta para jugarla */
export function EuroFormat({ entry, userId }: { entry: EuroEntry; userId: string | null }) {
  return (
    <aside className="panel euro-side">
      <h2>Cómo se juega</h2>
      <p>Treinta y cuatro jornadas: ida y vuelta con los once rivales de la conferencia y un partido con cada uno de los doce de la otra. La clasificación es única.</p>
      <p>Los seis primeros pasan a cuartos. Del 7.º al {entry.playIn}.º juegan el play-in: quien gana el 7.º contra 8.º es séptimo, y quien lo pierde recibe por la octava plaza al que salga de los otros cuatro. Cuartos al mejor de cinco y Final Four en mayo.</p>
      <h2>Quién la juega</h2>
      <EuroEntries entry={entry} userId={userId} />
      <h2>Cómo se entra</h2>
      <p>Las franquicias no dependen de los resultados. Sin ella hay que llegar a la final de la Eurocup, con un pabellón de 10.000 asientos o una exención. Para repetir, acabar entre los {entry.playIn} primeros y ser el mejor de los que no tienen plaza fija.</p>
      <p>Las tres licencias acaban en {seasonText(entry.until)}. Las siguientes, para otras tres temporadas, serán para los tres mejores clasificados sin franquicia.</p>
    </aside>
  );
}

const Places = ({ list, userId }: { list: Countries; userId: string | null }) => (
  <dl className="euro-list">{list.map(g => <div key={g.country}><dt>{g.country}</dt><dd><Names clubs={g.clubs} userId={userId} /></dd></div>)}</dl>
);

/** Con la temporada acabada: quién juega cada competición en la siguiente */
export function NextEurope({ next, userId }: { next: NextPlaces; userId: string | null }) {
  const n = (l: Countries) => l.reduce((s, g) => s + g.clubs.length, 0);
  return (
    <section className="panel euro-next">
      <h2>Europa {seasonText(next.season)}</h2>
      {userId && <p>{next.mine ? <>Tu equipo jugará la <strong>{EUROPE[next.mine]}</strong>.</> : 'Tu equipo no jugará en Europa.'} Los grupos y los calendarios se hacen en agosto.</p>}
      <div className="euro-cols">
        <div><h3>Euroliga <small>{next.EL.groups.reduce((s, g) => s + g.clubs.length, 0)} equipos</small></h3><EuroEntries entry={next.EL} userId={userId} /></div>
        <div><h3>Eurocup <small>{n(next.EC)} equipos</small></h3><Places list={next.EC} userId={userId} /></div>
        <div><h3>Basketball Champions League <small>{n(next.BCL)} equipos</small></h3><Places list={next.BCL} userId={userId} /></div>
      </div>
    </section>
  );
}
