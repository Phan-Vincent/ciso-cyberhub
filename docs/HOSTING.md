# Hosting CyberHub on your own domain

CyberHub is a static site: `python3 -m hub.build` writes everything to `dist/`. Any static host works, but
the recommended setup is **Cloudflare Pages** with the domain registered or managed on Cloudflare.

Why Cloudflare Pages:
- Free plan with no bandwidth cap and 500 builds a month. The daily data refresh uses about 30.
- It reads the `dist/_headers` file the build writes, so visitors get the full security headers
  (no framing, no MIME sniffing, HSTS) that GitHub Pages cannot send.
- Cloudflare Registrar sells domains at cost, and HTTPS certificates are automatic.

Netlify also reads `_headers`, but its free plan (2025 onward) spends credits on every production deploy
and pauses the site when they run out, which the daily refresh would hit.

## Set it up

1. Buy the domain (Cloudflare Registrar, or anywhere and point its nameservers to Cloudflare).
2. Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git → pick this repository.
3. Build settings:
   - Build command: `python3 -m hub.build`
   - Build output directory: `dist`
   - Environment variables: `SITE_URL=https://your-domain.example`, `BASE_PATH=` (empty), `PYTHON_VERSION=3.12`, `NODE_VERSION=22`
4. Pages project → Custom domains → add the domain (and `www` if you want it to redirect).
5. Set `site_url` in `site.json` to the same address so canonical links and the sitemap use it.
6. In Supabase → Authentication → URL configuration, add the new domain to the redirect URLs so sign-in works.
7. Once the new domain works, turn off GitHub Pages (Settings → Pages) or leave it as a mirror.

## Security that ships with the site

- Every page carries a strict Content-Security-Policy meta tag: same-origin scripts and styles only, no inline
  code, no plugins, no frames, no form posts, and Trusted Types (`cyberhub-svg` is the only policy).
- `dist/_headers` adds `frame-ancestors 'none'`, `X-Frame-Options`, `X-Content-Type-Options`, HSTS,
  `Referrer-Policy`, `Permissions-Policy` and cross-origin isolation headers.
- `web/theme.ts` refuses to render inside another site's frame, for hosts that ignore `_headers`.
- `/.well-known/security.txt` tells researchers how to report a problem. Update its `Expires` date
  (`SECURITY_TXT_EXPIRES` in `hub/build.py`) before November 2027.
