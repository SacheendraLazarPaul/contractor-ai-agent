"""
Weather for project sites. Uses the free wttr.in JSON API (no API key).
Respects the global internet on/off toggle — returns offline status when disabled.
"""

import httpx
import settings_store

_CACHE: dict = {}   # location -> (timestamp, data)
_TTL = 1800         # 30 min cache


def get_weather(location: str | None = None) -> dict:
    if not settings_store.is_online():
        return {"online": False, "message": "Internet is turned off. Enable online mode to fetch weather."}

    loc = location or settings_store.get_settings().get("default_location", "Gwalior")

    import time
    now = time.time()
    if loc in _CACHE and now - _CACHE[loc][0] < _TTL:
        return _CACHE[loc][1]

    try:
        r = httpx.get(f"https://wttr.in/{loc}", params={"format": "j1"}, timeout=8.0,
                      headers={"User-Agent": "curl/8.0"})
        r.raise_for_status()
        j = r.json()
        cur = j["current_condition"][0]
        result = {
            "online": True,
            "location": loc,
            "temp_c": int(cur["temp_C"]),
            "feels_like_c": int(cur["FeelsLikeC"]),
            "humidity": int(cur["humidity"]),
            "description": cur["weatherDesc"][0]["value"],
            "wind_kmph": int(cur["windspeedKmph"]),
            "forecast": [
                {
                    "date": d["date"],
                    "max_c": int(d["maxtempC"]),
                    "min_c": int(d["mintempC"]),
                    "desc": d["hourly"][4]["weatherDesc"][0]["value"],
                }
                for d in j["weather"][:4]
            ],
        }
        _CACHE[loc] = (now, result)
        return result
    except Exception as e:
        return {"online": True, "error": f"Could not fetch weather: {e}", "location": loc}
