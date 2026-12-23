const ADDRESS = /(https?:\/\/[^\s]+)/;

/** Shows text with each web address as a link, so a pasted call or chat address can be tapped; only http(s) becomes a link. */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(ADDRESS);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <a key={parts.slice(0, index).join('').length} href={part} target="_blank" rel="noopener noreferrer">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}
