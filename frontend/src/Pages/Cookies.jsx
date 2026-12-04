export default function Cookies() {
  return (
    <article className="info-page">
      <span className="eyebrow">BROWSER STORAGE</span>
      <h1>Cookie policy</h1>
      <p>MediBook currently stores the signed-in session token and account display information in your browser’s local storage. The application does not use a login cookie for this session.</p>
      <p>Payment checkout and other third-party services may use their own storage technologies when you choose to use them. Their use is governed by the respective provider’s privacy information.</p>
      <p>You can sign out to clear MediBook’s saved session from this browser. The hospital operator should update this notice if analytics, advertising, or additional cookie-based services are enabled.</p>
    </article>
  );
}
