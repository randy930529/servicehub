export default function Home() {
  return (
    <main
      style={{
        fontFamily: "system-ui, sans-serif",
        padding: "2rem",
        lineHeight: 1.6,
      }}
    >
      <h1>ServiceHub API</h1>
      <p>Minimal backend for the services catalog.</p>
      <ul>
        <li>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages --
              /api/services is a JSON endpoint, not a page: `<Link>` would
              client-side navigate to a response the router cannot render. */}
          <a href="/api/services">GET /api/services</a> — paginated catalog
        </li>
        <li>
          <a href="/api-doc">/api-doc</a> — Swagger UI
        </li>
        <li>
          <a href="/api/openapi.json">/api/openapi.json</a> — OpenAPI spec
        </li>
      </ul>
    </main>
  );
}
