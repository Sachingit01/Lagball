/** Structured data. "<" is escaped, so that a text can never end the script element. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script type="application/ld+json">
      {JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c")}
    </script>
  );
}
