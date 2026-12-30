# Dispatch

Live demo: https://dispatch-delivery-woad.vercel.app

Delivery pricing and live rider tracking for Nigerian shops: checkout quote, merchant order list, rider page and customer tracking page.

    npm install
    npm test
    npm run dev     # http://127.0.0.1:3080

Needs Node 22.19+.

## Demo and production

Without `SECRET` the app runs as a **demo**: anyone can place a pretend order, and the merchant list is kept in that visitor's browser. Do not enter real customer details.

| Variable | Purpose |
|---|---|
| `SECRET` | 32+ random characters, shared with your shop backend. Turns demo mode off |
| `STORE` | `{"name":"My Shop","lat":6.59,"lng":3.34}` |
| `RATES` | `{"base":800,"km":140,"delay":30,"night":400,"maxKm":35}` |
| `ROUTES_KEY` | Google Routes key, for live traffic. Without it, traffic is a time-of-day estimate |
| `SHOP_ORIGIN` | Origin of the shop page that embeds the checkout |

## Before taking real orders

- **Database.** On Vercel, orders live in Runtime Cache, which can evict data. Replace `lib/store.mjs` (get, set, del) with Redis or Postgres. Self-hosted runs use SQLite.
- **Merchant list.** It reads the browser's demo orders. Connect it to your order system and add a login.
- **Payments.** None included. Use `shop-server.mjs` after verifying payment on your backend.
- **Map services.** Tiles (OpenStreetMap), routing (OSRM demo server) and search (Photon) are free shared services for light use. Use paid providers for real traffic. Check Google's terms before showing Google route data beside a non-Google map.
- **Rate limits** are per server instance. Add limits at the edge.
- Browser GPS pauses when the rider locks the phone or switches app. Reliable background tracking needs a native app.
