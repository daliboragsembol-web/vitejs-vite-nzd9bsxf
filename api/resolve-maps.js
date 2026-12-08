export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const urls = Array.isArray(req.body?.urls) ? req.body.urls.slice(0, 60) : [];
  if (!urls.length) {
    return res.status(200).json({ results: {} });
  }

  const extractCoords = (text) => {
    if (!text) return null;
    const at = text.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    if (at) return { lat: Number(at[1]), lng: Number(at[2]) };

    const d34 = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (d34) return { lat: Number(d34[1]), lng: Number(d34[2]) };

    const q = text.match(/[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)(?:%2C|,)(-?\d{1,3}\.\d+)/i);
    if (q) return { lat: Number(q[1]), lng: Number(q[2]) };

    const pair = text.match(/(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})/);
    if (pair) {
      const lat = Number(pair[1]);
      const lng = Number(pair[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return { lat, lng };
      }
    }
    return null;
  };

  const results = {};

  await Promise.all(
    urls.map(async (rawUrl) => {
      const url = String(rawUrl || '').trim();
      if (!url.startsWith('http')) return;

      const direct = extractCoords(url);
      if (direct) {
        results[url] = direct;
        return;
      }

      try {
        const resp = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          },
        });
        const finalUrl = resp.url || '';
        const fromFinal = extractCoords(finalUrl);
        if (fromFinal) {
          results[url] = fromFinal;
          return;
        }
        const html = await resp.text();
        const fromHtml = extractCoords(html);
        if (fromHtml) {
          results[url] = fromHtml;
        }
      } catch {
        // Игнорирај поединечен неуспешен линк
      }
    })
  );

  return res.status(200).json({ results });
}
