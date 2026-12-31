import { useLocale } from '../context';

/** The line that opens a form's optional fields, saying which fields those are. */
export function MoreOptionsSummary({ inside }: { inside: string }) {
  const { t } = useLocale();
  return (
    <summary>
      {t.moreOptions}
      <small>{inside}</small>
    </summary>
  );
}
