import './Management.css';

export function ClubSummaryBar({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="club-summary">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
