/**
 * Jamendo Music API Service
 * Free music for stories and content
 */

const JAMENDO_CLIENT_ID = '4180c5bd'
const JAMENDO_API_BASE = 'https://api.jamendo.com/v3.0'

/**
 * Search for tracks
 * @param {string} query - Search query
 * @param {number} limit - Number of results
 * @returns {Promise} - Track results
 */
export const searchTracks = async (query = '', limit = 20) => {
  try {
    const url = `${JAMENDO_API_BASE}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&limit=${limit}&search=${encodeURIComponent(query)}&include=musicinfo&audioformat=mp32`
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    })
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }
    
    const data = await response.json()
    
    return {
      success: true,
      tracks: data.results || []
    }
  } catch (error) {
    console.error('Jamendo search error:', error)
    return {
      success: false,
      error: error.message,
      tracks: []
    }
  }
}

/**
 * Get popular tracks
 * @param {number} limit - Number of results
 * @returns {Promise} - Track results
 */
export const getPopularTracks = async (limit = 20) => {
  try {
    const url = `${JAMENDO_API_BASE}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&limit=${limit}&order=popularity_total&include=musicinfo&audioformat=mp32`
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    })
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }
    
    const data = await response.json()
    
    return {
      success: true,
      tracks: data.results || []
    }
  } catch (error) {
    console.error('Jamendo popular tracks error:', error)
    return {
      success: false,
      error: error.message,
      tracks: []
    }
  }
}

/**
 * Get tracks by genre
 * @param {string} genre - Genre name
 * @param {number} limit - Number of results
 * @returns {Promise} - Track results
 */
export const getTracksByGenre = async (genre, limit = 20) => {
  try {
    const url = `${JAMENDO_API_BASE}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&limit=${limit}&tags=${encodeURIComponent(genre)}&include=musicinfo&audioformat=mp32`
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    })
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }
    
    const data = await response.json()
    
    return {
      success: true,
      tracks: data.results || []
    }
  } catch (error) {
    console.error('Jamendo genre tracks error:', error)
    return {
      success: false,
      error: error.message,
      tracks: []
    }
  }
}

/**
 * Get track by ID
 * @param {string} trackId - Track ID
 * @returns {Promise} - Track data
 */
export const getTrackById = async (trackId) => {
  try {
    const url = `${JAMENDO_API_BASE}/tracks/?client_id=${JAMENDO_CLIENT_ID}&format=json&id=${trackId}&include=musicinfo&audioformat=mp32`
    
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    })
    
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }
    
    const data = await response.json()
    
    return {
      success: true,
      track: data.results?.[0] || null
    }
  } catch (error) {
    console.error('Jamendo get track error:', error)
    return {
      success: false,
      error: error.message,
      track: null
    }
  }
}

/**
 * Popular genres
 */
export const POPULAR_GENRES = [
  'pop',
  'rock',
  'electronic',
  'jazz',
  'classical',
  'hiphop',
  'ambient',
  'indie',
  'folk',
  'dance'
]

export default {
  searchTracks,
  getPopularTracks,
  getTracksByGenre,
  getTrackById,
  POPULAR_GENRES
}
