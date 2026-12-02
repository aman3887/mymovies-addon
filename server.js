
require("dotenv").config();

const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");

const TMDB_API_KEY = process.env.TMDB_API_KEY;
const PORT = process.env.PORT || 7000;
const TMDB_BASE = "https://api.themoviedb.org/3";
const CINEMETA_BASE = "https://cinemeta-live.strem.io";

const manifest = {
  id: "community.mymovies.addon",
  version: "1.3.0",
  name: "My Movies",
  description:
    "Discover Bollywood, Hollywood, South Indian, trending, latest and Hindi-dubbed discovery movies. Hindi audio availability is not guaranteed.",
  logo: "https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_1-7c8b4e4f8c9f8f7c4b4a4f3b2c1d0e9f.svg",
  resources: ["catalog", "meta", "stream"],
  types: ["movie"],
  idPrefixes: ["tmdb_movie_"],
  catalogs: [
    {
      type: "movie",
      id: "popular",
      name: "Popular Movies",
      extra: [{ name: "search", isRequired: false }]
    },
    {
      type: "movie",
      id: "trending",
      name: "Trending Movies",
      extra: [{ name: "search", isRequired: false }]
    },
    {
      type: "movie",
      id: "latest",
      name: "Latest Releases",
      extra: [{ name: "search", isRequired: false }]
    },
    {
      type: "movie",
      id: "bollywood",
      name: "Bollywood Movies",
      extra: [{ name: "search", isRequired: false }]
    },
    {
      type: "movie",
      id: "hollywood",
      name: "Hollywood Movies",
      extra: [{ name: "search", isRequired: false }]
    },
    {
      type: "movie",
      id: "south_indian",
      name: "South Indian Movies",
      extra: [{ name: "search", isRequired: false }]
    },
    {
      type: "movie",
      id: "hindi_dubbed",
      name: "Hindi Dubbed Discovery",
      extra: [{ name: "search", isRequired: false }]
    }
  ]
};

const builder = new addonBuilder(manifest);

async function tmdb(path, params = {}) {
  if (!TMDB_API_KEY) {
    throw new Error("TMDB_API_KEY missing. Check your .env file.");
  }

  const url = new URL(`${TMDB_BASE}${path}`);
  url.searchParams.set("api_key", TMDB_API_KEY);
  url.searchParams.set("language", "en-US");

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`TMDB API error: ${response.status}`);
  }

  return response.json();
}

function formatMovie(movie) {
  if (!movie || !movie.id) return null;

  const releaseDate = movie.release_date || "";
  const year = releaseDate ? releaseDate.slice(0, 4) : "";

  return {
    id: `tmdb_movie_${movie.id}`,
    type: "movie",
    name: movie.title || movie.original_title || "Unknown Movie",
    poster: movie.poster_path
      ? `https://image.tmdb.org/t/p/w500${movie.poster_path}`
      : undefined,
    background: movie.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${movie.backdrop_path}`
      : undefined,
    description: movie.overview || "No description available.",
    releaseInfo: year || undefined,
    imdbRating:
      typeof movie.vote_average === "number"
        ? movie.vote_average.toFixed(1)
        : undefined
  };
}

function getCatalogRequest(id, search) {
  if (search) {
    return {
      path: "/search/movie",
      params: { query: search, include_adult: false }
    };
  }

  switch (id) {
    case "popular":
      return {
        path: "/movie/popular",
        params: {}
      };

    case "trending":
      return {
        path: "/trending/movie/week",
        params: {}
      };

    case "latest":
      return {
        path: "/movie/now_playing",
        params: { region: "IN" }
      };

    case "bollywood":
      return {
        path: "/discover/movie",
        params: {
          with_original_language: "hi",
          sort_by: "popularity.desc",
          include_adult: false
        }
      };

    case "hollywood":
      return {
        path: "/discover/movie",
        params: {
          with_original_language: "en",
          sort_by: "popularity.desc",
          include_adult: false
        }
      };

    case "south_indian":
      return {
        path: "/discover/movie",
        params: {
          with_original_language: "ta|te|ml|kn",
          sort_by: "popularity.desc",
          include_adult: false
        }
      };

    case "hindi_dubbed":
      return {
        path: "/discover/movie",
        params: {
          with_original_language: "en|ta|te|ml|kn",
          sort_by: "popularity.desc",
          include_adult: false
        }
      };

    default:
      return null;
  }
}

builder.defineCatalogHandler(async ({ type, id, extra }) => {
  if (type !== "movie") return { metas: [] };

  const request = getCatalogRequest(id, extra?.search);

  if (!request) return { metas: [] };

  try {
    const data = await tmdb(request.path, {
      ...request.params,
      page: 1
    });

    const metas = (data.results || [])
      .map(formatMovie)
      .filter(Boolean);

    return { metas };
  } catch (error) {
    console.error(`Catalog error (${id}):`, error.message);
    return { metas: [] };
  }
});

builder.defineMetaHandler(async ({ type, id }) => {
  if (type !== "movie") return { meta: null };

  if (!id.startsWith("tmdb_movie_")) {
    try {
      const response = await fetch(
        `${CINEMETA_BASE}/meta/movie/${encodeURIComponent(id)}.json`
      );

      if (response.ok) {
        const data = await response.json();
        return { meta: data.meta || null };
      }
    } catch (error) {
      console.error("Cinemeta error:", error.message);
    }

    return { meta: null };
  }

  const tmdbId = id.replace("tmdb_movie_", "");

  try {
    const movie = await tmdb(`/movie/${tmdbId}`, {
      append_to_response: "external_ids"
    });

    const meta = formatMovie(movie);

    if (!meta) return { meta: null };

    meta.genres = (movie.genres || []).map((genre) => genre.name);

    if (movie.runtime) {
      meta.runtime = `${movie.runtime} min`;
    }

    if (movie.external_ids?.imdb_id) {
      meta.imdb_id = movie.external_ids.imdb_id;
    }

    return { meta };
  } catch (error) {
    console.error("Movie metadata error:", error.message);
    return { meta: null };
  }
});

builder.defineStreamHandler(async ({ type, id }) => {
  if (type !== "movie") return { streams: [] };

  // No streaming providers are connected yet.
  return { streams: [] };
});

serveHTTP(builder.getInterface(), { port: PORT });

console.log("=================================");
console.log("MY MOVIES ADDON v1.3.0");
console.log("TMDB API Loaded:", Boolean(TMDB_API_KEY));
console.log("Server Port:", PORT);
console.log("=================================");
console.log(`Addon URL: http://127.0.0.1:${PORT}/manifest.json`);
