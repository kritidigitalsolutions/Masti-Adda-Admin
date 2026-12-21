// Exact title+URL pairs from the retired demo loader; do not infer from names or domains alone.
const demoReels = Object.freeze([
  {
    "title": "Oceans & Marine Life Showcase",
    "videoUrl": "https://vjs.zencdn.net/v/oceans.mp4"
  },
  {
    "title": "Blooming Flowers in Springtime",
    "videoUrl": "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"
  },
  {
    "title": "Big Buck Bunny Classic Animation",
    "videoUrl": "https://www.w3schools.com/html/mov_bbb.mp4"
  },
  {
    "title": "Wild Bear in the River",
    "videoUrl": "https://www.w3schools.com/html/movie.mp4"
  },
  {
    "title": "Running Rabbit in the Grass",
    "videoUrl": "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/rabbit320.mp4"
  },
  {
    "title": "Sintel - Cinematic Trailer",
    "videoUrl": "https://media.w3.org/2010/05/sintel/trailer_hd.mp4"
  },
  {
    "title": "Big Buck Bunny - Movie Trailer",
    "videoUrl": "https://media.w3.org/2010/05/bunny/trailer.mp4"
  },
  {
    "title": "W3C Sample Film Reel",
    "videoUrl": "https://media.w3.org/2010/05/video/movie_300.mp4"
  },
  {
    "title": "Simple Geometric Animation",
    "videoUrl": "https://files.samples.dev/samples/video/mp4/sample-simple.mp4"
  },
  {
    "title": "Deep Sea Diving Exploration",
    "videoUrl": "https://vjs.zencdn.net/v/oceans.mp4"
  },
  {
    "title": "Vibrant Spring Garden In Bloom",
    "videoUrl": "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"
  },
  {
    "title": "Funny Bunny Playful Moments",
    "videoUrl": "https://www.w3schools.com/html/mov_bbb.mp4"
  }
]);
const nonDemoReelFilter = () => ({ $nor: demoReels.map((row) => ({ ...row })) });
module.exports = { nonDemoReelFilter };
