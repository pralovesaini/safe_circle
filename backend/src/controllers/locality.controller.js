import { Locality } from '../models/locality.model.js';

const NOMINATIM_HEADERS = {
  'User-Agent': 'SafeCircleSafetyPlatform/1.0',
  Accept: 'application/json'
};

function buildAreaCode(name, lat, lon) {
  const slug = String(name || 'LOC')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 12);
  const latTag = Math.round(Math.abs(Number(lat) || 0) * 100);
  const lonTag = Math.round(Math.abs(Number(lon) || 0) * 100);
  return `${slug || 'AREA'}_${latTag}_${lonTag}`;
}

function formatPlaceName(item) {
  const addr = item?.address || {};
  const primary =
    addr.suburb ||
    addr.neighbourhood ||
    addr.city_district ||
    addr.town ||
    addr.village ||
    addr.city ||
    item?.name ||
    item?.display_name?.split(',')[0];
  const city = addr.city || addr.town || addr.state_district || addr.county || addr.state || '';
  if (primary && city && primary.toLowerCase() !== city.toLowerCase()) {
    return `${primary}, ${city}`;
  }
  return primary || city || item?.display_name?.split(',').slice(0, 2).join(', ') || 'Selected Locality';
}

export const getAllLocalities = async (req, res, next) => {
  try {
    const localities = await Locality.find({}).sort({ name: 1 });
    res.status(200).json({
      success: true,
      data: { localities }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/localities/search?q=<city or neighborhood>
 * Live geospatial lookup via OpenStreetMap Nominatim (plus matching saved localities)
 */
export const searchLocalities = async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.status(200).json({
        success: true,
        data: { results: [] }
      });
    }

    const dbMatches = await Locality.find({
      $or: [
        { name: { $regex: q, $options: 'i' } },
        { areaCode: { $regex: q, $options: 'i' } }
      ]
    })
      .limit(5)
      .lean();

    let osmResults = [];
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=8`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const resp = await fetch(url, { headers: NOMINATIM_HEADERS, signal: controller.signal });
      clearTimeout(timeout);

      if (resp.ok) {
        const raw = await resp.json();
        if (Array.isArray(raw)) {
          osmResults = raw
            .filter((item) => item?.lat != null && item?.lon != null)
            .map((item) => {
              const name = formatPlaceName(item);
              const lat = Number(item.lat);
              const lon = Number(item.lon);
              return {
                _id: null,
                name,
                fullAddress: item.display_name || name,
                areaCode: buildAreaCode(name, lat, lon),
                centerLatitude: Math.round(lat * 10000) / 10000,
                centerLongitude: Math.round(lon * 10000) / 10000,
                source: 'OpenStreetMap Live Search'
              };
            });
        }
      }
    } catch (e) {
      // Fallback gracefully to DB matches if external Nominatim times out
    }

    const combined = [
      ...dbMatches.map((d) => ({ ...d, fullAddress: d.name, source: 'Community Directory' })),
      ...osmResults
    ];

    // Deduplicate by formatted name + rounded coordinates
    const seen = new Set();
    const results = [];
    for (const r of combined) {
      const key = `${r.name.toLowerCase()}_${Number(r.centerLatitude).toFixed(2)}_${Number(r.centerLongitude).toFixed(2)}`;
      if (!seen.has(key)) {
        seen.add(key);
        results.push(r);
      }
    }

    res.status(200).json({
      success: true,
      data: { results }
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/localities/resolve
 * Find or create a real Locality record from selected search place or GPS coordinates
 */
export const resolveLocality = async (req, res, next) => {
  try {
    let { name, latitude, longitude, areaCode } = req.body || {};

    if (latitude === undefined || longitude === undefined || Number.isNaN(Number(latitude)) || Number.isNaN(Number(longitude))) {
      return res.status(400).json({
        success: false,
        message: 'Valid latitude and longitude are required to resolve locality.'
      });
    }

    const lat = Math.round(Number(latitude) * 10000) / 10000;
    const lon = Math.round(Number(longitude) * 10000) / 10000;

    // Reverse-geocode if no clean locality name provided (e.g. Detect GPS flow)
    if (!name || !String(name).trim()) {
      try {
        const revUrl = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=jsonv2&addressdetails=1`;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        const revResp = await fetch(revUrl, { headers: NOMINATIM_HEADERS, signal: controller.signal });
        clearTimeout(timeout);
        if (revResp.ok) {
          const revData = await revResp.json();
          name = formatPlaceName(revData);
        }
      } catch (e) {}
    }

    const cleanName = String(name || `Area (${lat.toFixed(2)}, ${lon.toFixed(2)})`).trim().slice(0, 140);
    const computedCode = areaCode ? String(areaCode).toUpperCase().trim() : buildAreaCode(cleanName, lat, lon);

    // Check existing locality within ~1.5 km or matching exact areaCode / name
    let existing = await Locality.findOne({
      $or: [
        { areaCode: computedCode },
        {
          centerLatitude: { $gte: lat - 0.015, $lte: lat + 0.015 },
          centerLongitude: { $gte: lon - 0.015, $lte: lon + 0.015 },
          name: { $regex: `^${cleanName.split(',')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, $options: 'i' }
        }
      ]
    });

    if (!existing) {
      // Guarantee unique areaCode
      const codeTaken = await Locality.findOne({ areaCode: computedCode });
      const finalCode = codeTaken ? `${computedCode}_${Date.now().toString().slice(-4)}` : computedCode;
      existing = await Locality.create({
        name: cleanName,
        areaCode: finalCode,
        centerLatitude: lat,
        centerLongitude: lon
      });
    }

    res.status(200).json({
      success: true,
      data: { locality: existing }
    });
  } catch (error) {
    next(error);
  }
};

export const getLocalityById = async (req, res, next) => {
  try {
    const locality = await Locality.findById(req.params.id);
    if (!locality) {
      return res.status(404).json({
        success: false,
        message: 'Locality not found.'
      });
    }
    res.status(200).json({
      success: true,
      data: { locality }
    });
  } catch (error) {
    next(error);
  }
};

