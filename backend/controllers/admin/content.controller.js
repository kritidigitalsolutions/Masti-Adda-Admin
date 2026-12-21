const Movie = require("../../models/movie.model");
const Series = require("../../models/series.model");
// Preserve the existing collection while exposing the product name used by the app.
const Microdrama = require("../../models/microdrama.model");

const getContentStats = async (req, res) => {
  try {
    const [movies, series, microdramas] = await Promise.all([
      Movie.countDocuments(),
      Series.countDocuments(),
      Microdrama.countDocuments(),
    ]);

    return res.json({
      success: true,
      stats: {
        movies,
        series,
        microdramas,
        total: movies + series + microdramas,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const getAllContent = async (req, res) => {
  try {
    const [movies, series, microdramas] = await Promise.all([
      Movie.find().sort({ createdAt: -1 }).lean(),
      Series.find().sort({ createdAt: -1 }).lean(),
      Microdrama.find().sort({ createdAt: -1 }).lean(),
    ]);

    const content = [
      ...movies.map((item) => ({ ...item, contentType: "movie" })),
      ...series.map((item) => ({ ...item, contentType: "series" })),
      ...microdramas.map((item) => ({ ...item, contentType: "microdrama" })),
    ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.json({ success: true, content });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const catalogSources = { movies: [Movie, "movie"], series: [Series, "series"], microdramas: [Microdrama, "microdrama"] };
function makeCatalogQuery(query) {
  const type = Object.hasOwn(catalogSources, query.type) ? query.type : "all";
  const sources = type === "all" ? Object.values(catalogSources) : [catalogSources[type]];
  const page = Math.min(1000000, Math.max(1, Number.parseInt(query.page, 10) || 1));
  const limit = Math.min(50, Math.max(1, Number.parseInt(query.limit, 10) || 10));
  const match = {};
  if (query.audience === "adult") match.is18plus = true;
  if (query.audience === "non-adult") match.is18plus = { $ne: true };
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 100) : "";
  if (q) {
    const literal = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    match.$or = [{ title: literal }, { slug: literal }];
  }
  const branch = (itemType) => [{ $match: match }, { $addFields: { _type: itemType } }];
  const [[model, firstType], ...others] = sources;
  const pipeline = [
    ...branch(firstType),
    ...others.map(([source, itemType]) => ({ $unionWith: { coll: source.collection.name, pipeline: branch(itemType) } })),
    { $facet: {
      items: [{ $sort: { priority: 1, createdAt: -1, _type: 1, _id: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }],
      count: [{ $count: "total" }],
    } },
  ];
  return { model, pipeline, page, limit };
}

const listCatalog = async (req, res) => {
  try {
    const { model, pipeline, page, limit } = makeCatalogQuery(req.query);
    const [row] = await model.aggregate(pipeline);
    const total = row?.count[0]?.total ?? 0;
    return res.json({ success: true, items: row?.items ?? [], total, page, pages: Math.max(1, Math.ceil(total / limit)) });
  } catch (error) {
    console.error("Admin catalog fetch failed", error);
    return res.status(500).json({ success: false, message: "Catalog unavailable" });
  }
};

module.exports = { getContentStats, getAllContent, listCatalog, makeCatalogQuery };
