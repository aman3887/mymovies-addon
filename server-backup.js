
require("dotenv").config();

const { addonBuilder, serveHTTP } = require("stremio-addon-sdk");

const API_KEY = process.env.TMDB_API_KEY;

if (!API_KEY) {
    throw new Error("TMDB API key missing. Check your .env file.");
}

const BASE_URL = "https://api.themoviedb.org/3";
const IMAGE_URL = "https://image.tmdb.org/t/p/w500";

// Addon manifest
const manifest = {
    id: "com.mymoviesaddon.catalog",
    version: "1.1.0",
    name: "My Movies",
    description: "Movies from TMDB with Cinemeta metadata fallback",

    resources: ["catalog", "meta", "stream"],
    types: ["movie"],

    catalogs: [
        {
            type: "movie",
            id: "popular",
            name: "Popular Movies"
        },
        {
            type: "movie",
            id: "trending",
            name: "Trending Movies"
        },
        {
            type: "movie",
            id: "bollywood",
            name: "Bollywood"
        },
        {
            type: "movie",
            id: "hollywood",
            name: "Hollywood"
        },
        {
            type: "movie",
            id: "south_indian",
            name: "South Indian Movies"
        }
    ]
};

const builder = new addonBuilder(manifest);

// TMDB API helper
async function tmdb(endpoint, params = {}) {
    const url = new URL(BASE_URL + endpoint);

    url.searchParams.set("api_key", API_KEY);

    for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, value);
    }

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(`TMDB API error: ${response.status}`);
    }

    return response.json();
}

// Convert TMDB result to Stremio catalog item
function formatMovie(movie) {
    return {
        id: `tmdb_movie_${movie.id}`,
        type: "movie",
        name: movie.title || movie.original_title,
        poster: movie.poster_path
            ? IMAGE_URL + movie.poster_path
            : undefined,
        background: movie.backdrop_path
            ? "https://image.tmdb.org/t/p/w1280" + movie.backdrop_path
            : undefined,
        description: movie.overview || "No description available",
        releaseInfo: movie.release_date
            ? movie.release_date.slice(0, 4)
            : undefined,
        imdbRating: movie.vote_average
            ? movie.vote_average.toFixed(1)
            : undefined
    };
}

// Catalog handler
builder.defineCatalogHandler(async ({ type, id, extra = {} }) => {
    try {
        if (type !== "movie") {
            return { metas: [] };
        }

        let data;

        // Search movies
        if (extra.search) {
            data = await tmdb("/search/movie", {
                query: extra.search,
                include_adult: "false"
            });
        }

        // Popular movies
        else if (id === "popular") {
            data = await tmdb("/movie/popular", {
                region: "IN"
            });
        }

        // Trending movies
        else if (id === "trending") {
            data = await tmdb("/trending/movie/week");
        }

        // Bollywood movies
        else if (id === "bollywood") {
            data = await tmdb("/discover/movie", {
                with_original_language: "hi",
                region: "IN",
                sort_by: "popularity.desc",
                include_adult: "false"
            });
        }

        // Hollywood movies
        else if (id === "hollywood") {
            data = await tmdb("/discover/movie", {
                with_original_language: "en",
                region: "US",
                sort_by: "popularity.desc",
                include_adult: "false"
            });
        }

        // South Indian movies
        else if (id === "south_indian") {
            data = await tmdb("/discover/movie", {
                with_original_language: "ta,te,ml,kn",
                sort_by: "popularity.desc",
                include_adult: "false"
            });
        }

        else {
            return { metas: [] };
        }

        return {
            metas: (data.results || []).map(formatMovie)
        };

    } catch (error) {
        console.error("Catalog error:", error.message);
        return { metas: [] };
    }
});

// Metadata handler
builder.defineMetaHandler(async ({ type, id }) => {
    try {
        // Cinemeta fallback for IMDb IDs
        if (id.startsWith("tt")) {
            const response = await fetch(
                `https://cinemeta-live.strem.io/meta/movie/${id}.json`
            );

            if (response.ok) {
                const result = await response.json();
                if (result.meta) {
                    return result;
                }
            }

            return { meta: null };
        }

        // Our TMDB movie IDs
        const match = id.match(/^tmdb_movie_(\d+)$/);

        if (!match || type !== "movie") {
            return { meta: null };
        }

        const movieId = match[1];

        const movie = await tmdb(`/movie/${movieId}`, {
            append_to_response: "external_ids"
        });

        return {
            meta: {
                id,
                type: "movie",
                name: movie.title,
                poster: movie.poster_path
                    ? IMAGE_URL + movie.poster_path
                    : undefined,
                background: movie.backdrop_path
                    ? "https://image.tmdb.org/t/p/w1280" + movie.backdrop_path
                    : undefined,
                description: movie.overview,
                releaseInfo: movie.release_date
                    ? movie.release_date.slice(0, 4)
                    : undefined,
                imdbRating: movie.vote_average
                    ? movie.vote_average.toFixed(1)
                    : undefined,
                genres: movie.genres?.map(genre => genre.name),
                runtime: movie.runtime,
                imdb_id: movie.external_ids?.imdb_id
            }
        };

    } catch (error) {
        console.error("Metadata error:", error.message);
        return { meta: null };
    }
});

// Streaming handler - no sources configured yet
builder.defineStreamHandler(async () => {
    return { streams: [] };
});

// Start server
serveHTTP(builder.getInterface(), {
    port: 7000
});

console.log("My Movies Addon is running!");
console.log("TMDB API Key Loaded:", Boolean(API_KEY));
