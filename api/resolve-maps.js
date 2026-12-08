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

  const isInRegion = (lat, lng) =>
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 40.0 &&
    lat <= 43.5 &&
    lng >= 19.5 &&
    lng <= 24.0;

  const extractCoords = (text) => {
    if (!text) return null;

    const patterns = [
      /@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/g,
      /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/g,
      /[?&](?:q|query|ll|destination)=(-?\d{1,2}\.\d+)(?:%2C|,)(-?\d{1,3}\.\d+)/gi,
      /(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})/g,
    ];

    for (const regex of patterns) {
      let match;
      while ((match = regex.exec(text)) !== null) {
        const lat = Number(match[1]);
        const lng = Number(match[2]);
        if (isInRegion(lat, lng)) {
          return { lat, lng };
        }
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
        // Игнорирај неуспешен линк
      }
    })
  );

  return res.status(200).json({ results });
}
